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
    val jobs: Map<String, JobInSnapshot> = emptyMap(),
    /** Versions of jobs that fell out of the snapshot, so that a late message cannot bring an old state back. */
    val omitted: Map<String, Long> = emptyMap(),
    /** What the machine said about jobs while a new snapshot was on its way. It is never shown, but its versions count. */
    val early: Map<String, JobInSnapshot> = emptyMap(),
    val boxes: Map<String, Map<String, BoxPhase>> = emptyMap(),
    val keyboard: KeyboardSaid? = null,
    val power: Power? = null,
    val paused: Boolean = false,
    val lineReason: String? = null,
    val screen: OldScreen? = null,
    val needSnapshot: Boolean = true,
    /** A word was lost or could not be placed, so nobody knows what it said, until the next picture. A new connection alone is no such doubt. */
    val doubt: Boolean = false,
    val needFullScreen: Boolean = false,
)

/** Numbers of messages start again on every connection. The versions of the jobs do not. */
fun reconnect(page: Page) = page.copy(seq = 0, needSnapshot = true, keyboard = null, needFullScreen = page.needFullScreen || page.screen != null)

/**
 * Nothing that was shown stays, because another person may be there now or this one may see less. Only the versions do, so that an older picture
 * is not believed later.
 */
fun Page.emptied(answers: Map<String, JobInSnapshot> = emptyMap()): Page {
    val known = omitted.toMutableMap()
    for (job in jobs.values + early.values + answers.values) known[job.id] = maxOf(known[job.id] ?: 0, job.stateVersion)
    return Page(shopId, fence = fence, headRev = headRev, eventNo = eventNo, omitted = known)
}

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

/** The newer of two answers about one job. */
internal fun latest(old: JobInSnapshot?, next: JobInSnapshot) = when {
    old == null || old.stateVersion < next.stateVersion -> next
    // The same word with a receipt that shows less. This person may not see the rest any more.
    old.stateVersion == next.stateVersion && old.receipt?.hidden == false && next.receipt?.hidden == true -> next
    // Other jobs that move can change a place in the line without a new state of this job.
    old.stateVersion == next.stateVersion && old.state == JobState.Waiting && next.state == JobState.Waiting -> next
    else -> old
}

fun receive(page: Page, e: LiveEvent): Page {
    if (e.shopId != page.shopId || e.fence < page.fence) return page
    if (e.fence == page.fence && e.seq <= page.seq) return page
    val base = if (e.fence > page.fence) reconnect(page) else page
    val gap = e.seq != base.seq + 1
    val next = base.copy(fence = e.fence, seq = e.seq, needFullScreen = base.needFullScreen || gap && base.screen != null)
    if (e is Snapshot) return snapshot(page, next, e)
    if (base.needSnapshot || gap) return next.copy(
        needSnapshot = true,
        // The first word of a new connection comes before its picture. That is no loss.
        doubt = next.doubt || gap && base.seq > 0, needFullScreen = next.needFullScreen || base.screen != null || e is ScreenSaid,
    ).let { late ->
        // Nothing is said from it before the snapshot. But its version is known now, so an older snapshot cannot bring back what was before it.
        // An undo names itself and not what it took back, and a record names no entry at all. After those every picture of an older book is too old.
        val rev = when (e) { is RecordSaid -> e.rev; is JobSaid -> if (changesOthers(e)) e.headRev else 0; else -> 0 }
        val known = late.copy(headRev = maxOf(page.headRev, rev))
        if (e !is JobSaid) known else known.copy(early = page.early + (e.id to latest(page.early[e.id], e.job)), omitted = page.omitted + (e.id to maxOf(page.omitted[e.id] ?: 0, e.stateVersion)))
    }
    return when (e) {
        is Snapshot -> next
        is ScreenSaid -> screenUpdate(next, e)
        // The box that spoke last goes to the end, so that the last "started" is the one being typed.
        is BoxSaid -> next.copy(boxes = page.boxes + (e.jobId to (page.boxes[e.jobId].orEmpty() + (e.key to e.phase))))
        is JobSaid -> {
            val old = page.jobs[e.id]
            val job = latest(old, e.job)
            when {
                job === old || e.stateVersion <= (page.omitted[e.id] ?: 0) -> next
                e.state == JobState.Saved && e.headRev < page.headRev -> next.copy(needSnapshot = true, doubt = true, omitted = page.omitted + (e.id to e.stateVersion))
                else -> next.copy(
                    jobs = page.jobs + (e.id to job), headRev = maxOf(page.headRev, e.headRev),
                    // A restore or an undo can also change jobs that nobody spoke about yet.
                    needSnapshot = changesOthers(e), doubt = changesOthers(e),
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

private fun changesOthers(e: JobSaid) = e.state == JobState.Saved && (e.kind == JobKind.Restore || e.kind == JobKind.Undo)

private fun snapshot(page: Page, next: Page, e: Snapshot): Page {
    if (e.eventNo < page.eventNo || e.headRev < page.headRev) return next.copy(needSnapshot = true, doubt = true)
    val omitted = page.omitted.toMutableMap()
    for (job in page.jobs.values) omitted[job.id] = maxOf(omitted[job.id] ?: 0, job.stateVersion)
    val jobs = linkedMapOf<String, JobInSnapshot>()
    for (job in e.jobs) {
        if ((page.omitted[job.id] ?: 0) > job.stateVersion) continue
        jobs[job.id] = latest(jobs[job.id] ?: page.jobs[job.id], job)
        omitted.remove(job.id)
    }
    return next.copy(headRev = e.headRev, eventNo = e.eventNo, power = e.power, paused = e.paused, lineReason = null, boxes = emptyMap(), jobs = jobs, omitted = omitted, early = emptyMap(), needSnapshot = false, doubt = false)
}
