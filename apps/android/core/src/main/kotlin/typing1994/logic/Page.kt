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
    /** The highest versions, the torn ones and the rights of this person. Nothing that was said under other rights stands in this page. */
    val proofs: Proofs = Proofs(shopId),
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
) {
    /** With what was written down before the app was closed. */
    constructor(proofs: Proofs) : this(proofs.shopId, proofs = proofs, omitted = proofs.marks.mapValues { it.value.version })
    val rights get() = proofs.rights
}

/** Numbers of messages start again on every connection. The versions of the jobs do not. */
fun reconnect(page: Page) = page.copy(seq = 0, needSnapshot = true, keyboard = null, needFullScreen = page.needFullScreen || page.screen != null)

/**
 * Nothing that was shown stays, because another person may be there now or this one may see less. Only the versions do, so that an older picture
 * is not believed later.
 */
fun Page.emptied(answers: Map<String, JobInSnapshot> = emptyMap()): Page {
    val page = Page((jobs.values + early.values + answers.values).fold(proofs) { book, job -> book.note(job) })
    return page.copy(fence = fence, headRev = headRev, eventNo = eventNo, omitted = highest(page.omitted, omitted))
}
/** The shop has no such job. So no version and no contradiction of it counts any more, and the same number can begin again at version 1. */
fun Page.ended(id: String) = copy(proofs = proofs.ended(id), jobs = jobs - id, early = early - id, boxes = boxes - id, omitted = omitted - id)
private fun highest(a: Map<String, Long>, b: Map<String, Long>) = a + b.mapValues { (id, version) -> maxOf(a[id] ?: 0, version) }

/**
 * The rights of this person went up. What was read under other rights is not compared and not kept, so the machine has to tell it all again. Only
 * the versions stay. What was read before anybody knew the rights is from this connection too, and stays.
 */
fun Page.raised(to: Long): Page {
    if (to <= rights) return this
    val page = copy(proofs = proofs.raise(to), needSnapshot = true)
    if (rights == 0L) return page
    val known = (jobs.values + early.values).groupBy { it.id }.mapValues { (_, all) -> all.maxOf { it.stateVersion } }
    return page.copy(omitted = highest(omitted, known), jobs = emptyMap(), early = emptyMap(), boxes = emptyMap(), screen = null, needFullScreen = false)
}

/** An answer of the database about one job. Null = something newer was heard before. answer = what the database said of it last. */
internal fun Page.weigh(job: JobInSnapshot, answer: JobInSnapshot?): Pair<Page, JobInSnapshot>? {
    val said = jobs[job.id]
    val (book, now) = proofs.weigh(if (said != null && said.stateVersion >= (answer?.stateVersion ?: 0)) said else answer, job) ?: return null
    return copy(proofs = book, jobs = if (now.torn && said?.stateVersion == now.stateVersion) jobs + (now.id to now) else jobs) to now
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

/** One version of an entry has one content: its state, its reason and its receipt. Only the place of a waiting entry moves without a new version. */
private fun sameContent(a: JobInSnapshot, b: JobInSnapshot) = a.state == b.state && a.reason == b.reason && a.receipt?.inOrder() == b.receipt?.inOrder()
/** What is left of an entry when two things that were said under one version speak against each other. */
internal fun neither(job: JobInSnapshot) = JobInSnapshot(job.id, job.kind, JobState.Unsure, job.stateVersion, rights = job.rights, torn = true)

/** The newer of two answers about one job. Everything that is heard of a job goes through Proofs.weigh, and that one asks here. What was said under other rights is not compared. */
internal fun latest(old: JobInSnapshot?, next: JobInSnapshot) = when {
    old == null -> next
    old.rights != 0L && next.rights != 0L && old.rights != next.rights -> when {
        next.rights < old.rights || next.stateVersion < old.stateVersion -> old
        // The receipt may look different under other rights. The state may not.
        old.stateVersion == next.stateVersion && (old.torn || old.differs(next)) -> neither(next)
        else -> next
    }
    // The state belongs to its version, also when the receipt of one of the two is missing, too large or damaged.
    old.stateVersion == next.stateVersion && old.differs(next) -> neither(next)
    // Nobody can read what the machine says now. That counts at once, also over a newer word, and keeps the version of that one.
    next.dark || next.unread && next.stateVersion >= old.stateVersion -> next.copy(stateVersion = maxOf(next.stateVersion, old.stateVersion))
    old.stateVersion != next.stateVersion -> if (next.stateVersion > old.stateVersion) next else old
    // Nobody could read the old one, so this word of the same version counts.
    old.unread || old.receiptTooLarge == true -> next
    old.torn || next.receiptTooLarge == true -> old
    !sameContent(old, next) -> neither(next)
    // Other jobs that move can change a place in the line without a new state of this job.
    next.state == JobState.Waiting -> next
    else -> old
}
private fun JobInSnapshot.differs(other: JobInSnapshot) = claim != null && other.claim != null && claim != other.claim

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
        if (e !is JobSaid) return known
        val seen = known.copy(omitted = page.omitted + (e.id to maxOf(page.omitted[e.id] ?: 0, e.stateVersion)))
        page.proofs.weigh(page.early[e.id], e.job)?.let { (book, job) -> seen.copy(proofs = book, early = page.early + (e.id to job)) } ?: seen
    }
    return when (e) {
        is Snapshot -> next
        is ScreenSaid -> screenUpdate(next, e)
        // The box that spoke last goes to the end, so that the last "started" is the one being typed.
        is BoxSaid -> next.copy(boxes = page.boxes + (e.jobId to (page.boxes[e.jobId].orEmpty() + (e.key to e.phase))))
        is JobSaid -> {
            val old = page.jobs[e.id]
            val (book, job) = page.proofs.weigh(old, e.job) ?: return next
            val known = next.copy(proofs = book)
            when {
                job == old || e.stateVersion <= (page.omitted[e.id] ?: 0) && !e.job.dark -> known
                e.state == JobState.Saved && e.headRev < page.headRev -> known.copy(needSnapshot = true, doubt = true, omitted = page.omitted + (e.id to maxOf(page.omitted[e.id] ?: 0, e.stateVersion)))
                else -> known.copy(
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

private fun changesOthers(e: JobSaid) = (e.state == JobState.Saved || e.unread) && (e.kind == JobKind.Restore || e.kind == JobKind.Undo)

private fun snapshot(was: Page, after: Page, e: Snapshot): Page {
    // It was made for older rights, so it says nothing and what was known stays. A new one is asked for.
    if (e.rightsVersion < was.rights) return after.copy(needSnapshot = true)
    if (e.eventNo < was.eventNo || e.headRev < was.headRev) return after.copy(needSnapshot = true, doubt = true)
    val page = was.raised(e.rightsVersion)
    val next = if (was.rights == 0L || was.rights == page.rights) after else after.copy(screen = null, needFullScreen = false)
    val omitted = page.omitted.toMutableMap()
    for (job in page.jobs.values) omitted[job.id] = maxOf(omitted[job.id] ?: 0, job.stateVersion)
    var book = page.proofs
    val jobs = linkedMapOf<String, JobInSnapshot>()
    for (job in e.jobs) {
        if ((page.omitted[job.id] ?: 0) > job.stateVersion) continue
        // An older word than the one that is known takes nothing away.
        val (proofs, now) = book.weigh(jobs[job.id] ?: page.jobs[job.id], job) ?: (book to (page.jobs[job.id] ?: continue))
        book = proofs
        jobs[job.id] = now
        omitted.remove(job.id)
    }
    return next.copy(proofs = book, headRev = e.headRev, eventNo = e.eventNo, power = e.power, paused = e.paused, lineReason = null, boxes = emptyMap(), jobs = jobs, omitted = omitted, early = emptyMap(), needSnapshot = false, doubt = false)
}
