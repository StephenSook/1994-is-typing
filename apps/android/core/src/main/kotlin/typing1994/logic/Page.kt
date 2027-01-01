// What this phone knows about the old computer. The same rules as apps/web/src/phone/store.ts:
// an old state never replaces a newer one, and a gap asks for a new snapshot.
package typing1994.logic

import java.util.Base64
import typing1994.contract.*

class OldScreen(val rows: Int, val cols: Int, val frame: Long, val cells: ByteArray, val colours: ByteArray, val cursorRow: Int, val cursorCol: Int, val table: String)

data class Page(
    val shopId: String,
    val fence: Long = 0,
    val seq: Long = 0,
    val headRev: Long = 0,
    val eventNo: Long = 0,
    /** The number of what this person may see and do. Nothing that was said under another one stands here. 0 = no picture yet. */
    val rights: Long = 0,
    val jobs: Map<String, JobInSnapshot> = emptyMap(),
    /** Versions of jobs that fell out of the snapshot, so that a late message cannot bring an old state back. */
    val omitted: Map<String, Long> = emptyMap(),
    /** What the machine said about jobs while a new snapshot was on its way. It is never shown, but its versions count. */
    val early: Map<String, JobInSnapshot> = emptyMap(),
    /** Entries of which two different things were said under one version. Nobody can tell until a higher version comes. */
    val torn: Map<String, Long> = emptyMap(),
    val boxes: Map<String, Map<String, BoxPhase>> = emptyMap(),
    val keyboard: KeyboardSaid? = null,
    val power: Power? = null,
    val paused: Boolean = false,
    val lineReason: String? = null,
    val lastSignal: Long? = null,
    val screen: OldScreen? = null,
    val needSnapshot: Boolean = true,
    val needFullScreen: Boolean = false,
)

/** Numbers of messages start again on every connection. The versions of the jobs do not. */
fun reconnect(page: Page) = page.copy(seq = 0, needSnapshot = true, keyboard = null, needFullScreen = page.needFullScreen || page.screen != null)

fun signalAge(page: Page, now: Long): Long? = page.lastSignal?.let { maxOf(0, now - it) }

private fun bytes(text: String) = Base64.getDecoder().decode(text)

private fun screenUpdate(page: Page, e: ScreenSaid): Page {
    val (row, col) = e.cursor
    if (e.full) return page.copy(screen = OldScreen(e.rows!!, e.cols!!, e.frame, bytes(e.cells!!), bytes(e.colours!!), row, col, e.table!!), needFullScreen = false)
    val prior = page.screen
    val changed = e.changed.orEmpty()
    if (prior == null || page.needFullScreen || prior.frame != e.baseFrame || changed.any { it.row >= prior.rows }) return page.copy(needFullScreen = true)
    val cells = prior.cells.copyOf()
    val colours = prior.colours.copyOf()
    for (part in changed) {
        bytes(part.cells).copyInto(cells, part.row * prior.cols)
        bytes(part.colours).copyInto(colours, part.row * prior.cols)
    }
    return page.copy(screen = OldScreen(prior.rows, prior.cols, e.frame, cells, colours, row, col, prior.table))
}

/** One version of an entry has one content: its state, its reason and its receipt. Only the place of a waiting entry moves without a new version. */
private fun sameContent(a: JobInSnapshot, b: JobInSnapshot) = a.state == b.state && a.reason == b.reason && a.receipt == b.receipt
/** What is left of an entry when two things that were said under one version speak against each other. */
private fun neither(job: JobInSnapshot) = JobInSnapshot(job.id, job.kind, JobState.Unsure, job.stateVersion, rights = job.rights, torn = true)

/** The newer of two answers about one job. What was said under other rights is not compared. */
internal fun latest(old: JobInSnapshot?, next: JobInSnapshot) = when {
    // Nobody can read what the machine says now. That counts at once, also over a newer word, and keeps the version of that one.
    next.unread -> next.copy(stateVersion = maxOf(next.stateVersion, old?.stateVersion ?: 0))
    old == null -> next
    old.rights != 0L && next.rights != 0L && old.rights != next.rights -> if (next.rights > old.rights) next else old
    old.stateVersion != next.stateVersion -> if (next.stateVersion > old.stateVersion) next else old
    // Nobody could read the old one, so this word of the same version counts.
    old.unread || old.receiptTooLarge == true -> next
    old.torn || next.receiptTooLarge == true -> old
    !sameContent(old, next) -> neither(next)
    // Other jobs that move can change a place in the line without a new state of this job.
    next.state == JobState.Waiting -> next
    else -> old
}
/** The same for the page, which also remembers the entries that fell out of the picture. */
private fun Page.newer(old: JobInSnapshot?, next: JobInSnapshot): JobInSnapshot {
    val job = latest(old, next.copy(rights = rights))
    return if (!job.unread && (torn[job.id] ?: 0) >= job.stateVersion) neither(job) else job
}
private fun tornOf(jobs: Map<String, JobInSnapshot>) = jobs.filterValues { it.torn }.mapValues { it.value.stateVersion }

fun receive(page: Page, e: LiveEvent, now: Long): Page {
    if (e.shopId != page.shopId || e.fence < page.fence) return page
    if (e.fence == page.fence && e.seq <= page.seq) return page
    val base = if (e.fence > page.fence) reconnect(page) else page
    val gap = e.seq != base.seq + 1
    val next = base.copy(fence = e.fence, seq = e.seq, lastSignal = now, needFullScreen = base.needFullScreen || gap && base.screen != null)
    if (e is Snapshot) return snapshot(page, next, e)
    if (base.needSnapshot || gap) return next.copy(needSnapshot = true, needFullScreen = next.needFullScreen || base.screen != null || e is ScreenSaid).let { late ->
        // Nothing is said from it before the snapshot. But its version is known now, so an older snapshot cannot bring back what was before it.
        // An undo names itself and not what it took back, and a record names no entry at all. After those every picture of an older book is too old.
        val rev = when (e) { is RecordSaid -> e.rev; is JobSaid -> if (changesOthers(e)) e.headRev else 0; else -> 0 }
        val known = late.copy(headRev = maxOf(page.headRev, rev))
        if (e !is JobSaid) known else known.copy(early = page.early + (e.id to page.newer(page.early[e.id], e.job)), omitted = page.omitted + (e.id to maxOf(page.omitted[e.id] ?: 0, e.stateVersion)))
    }
    return when (e) {
        is Snapshot -> next
        is ScreenSaid -> screenUpdate(next, e)
        // The box that spoke last goes to the end, so that the last "started" is the one being typed.
        is BoxSaid -> next.copy(boxes = page.boxes + (e.jobId to (page.boxes[e.jobId].orEmpty() + (e.key to e.phase))))
        is JobSaid -> {
            val old = page.jobs[e.id]
            val job = page.newer(old, e.job)
            when {
                job === old || e.stateVersion <= (page.omitted[e.id] ?: 0) && !e.unread -> next
                e.state == JobState.Saved && e.headRev < page.headRev -> next.copy(needSnapshot = true, omitted = page.omitted + (e.id to e.stateVersion))
                else -> next.copy(
                    jobs = page.jobs + (e.id to job), torn = page.torn + tornOf(mapOf(e.id to job)), headRev = maxOf(page.headRev, e.headRev),
                    // A restore or an undo can also change jobs that nobody spoke about yet.
                    needSnapshot = changesOthers(e),
                )
            }
        }
        is PowerSaid -> next.copy(power = e.state, needSnapshot = e.state != Power.On)
        is KeyboardSaid -> next.copy(keyboard = e)
        is LineSaid -> next.copy(paused = e.paused, lineReason = e.reason)
        is RecordSaid -> next.copy(headRev = maxOf(page.headRev, e.rev))
        is BytesSaid, is HereSaid -> next
    }
}

private fun changesOthers(e: JobSaid) = (e.state == JobState.Saved || e.unread) && (e.kind == JobKind.Restore || e.kind == JobKind.Undo)

private fun snapshot(was: Page, after: Page, e: Snapshot): Page {
    if (e.rightsVersion < was.rights || e.eventNo < was.eventNo || e.headRev < was.headRev) return after.copy(needSnapshot = true)
    // What was read under other rights is not compared and not kept.
    fun Page.now() = if (was.rights == 0L || was.rights == e.rightsVersion) copy(rights = e.rightsVersion)
        else copy(rights = e.rightsVersion, jobs = emptyMap(), omitted = emptyMap(), early = emptyMap(), torn = emptyMap(), screen = null, needFullScreen = false)
    val page = was.now()
    val next = after.now()
    val omitted = page.omitted.toMutableMap()
    for (job in page.jobs.values) omitted[job.id] = maxOf(omitted[job.id] ?: 0, job.stateVersion)
    val jobs = linkedMapOf<String, JobInSnapshot>()
    for (job in e.jobs) {
        if ((page.omitted[job.id] ?: 0) > job.stateVersion) continue
        jobs[job.id] = page.newer(jobs[job.id] ?: page.jobs[job.id], job)
        omitted.remove(job.id)
    }
    return next.copy(headRev = e.headRev, eventNo = e.eventNo, power = e.power, paused = e.paused, lineReason = null, boxes = emptyMap(), jobs = jobs, omitted = omitted, torn = page.torn + tornOf(jobs), early = emptyMap(), needSnapshot = false)
}
