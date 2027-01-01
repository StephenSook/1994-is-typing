// What this phone knows about the old computer. The same steps as apps/web/src/phone/store.ts.
package typing1994.logic

import java.util.Base64
import typing1994.contract.*

class OldScreen(val rows: Int, val cols: Int, val frame: Long, val cells: ByteArray, val colours: ByteArray, val cursorRow: Int, val cursorCol: Int, val table: String)

/** What the live line said, apart from what the entries are: those are in Book. */
data class Page(
    val shopId: String,
    /** The highest number of this person's rights that was ever named. */
    val rights: Long = 0,
    val fence: Long = 0,
    val seq: Long = 0,
    val headRev: Long = 0,
    val eventNo: Long = 0,
    val boxes: Map<String, Map<String, BoxPhase>> = emptyMap(),
    val keyboard: KeyboardSaid? = null,
    val power: Power? = null,
    val paused: Boolean = false,
    val lineReason: String? = null,
    /** Not for the screens of the app: they ask Now.screen, which knows if this person may see it now. */
    internal val screen: OldScreen? = null,
    val needSnapshot: Boolean = true,
    val needFullScreen: Boolean = false,
)

/** What one event means for the entries. */
sealed interface Told {
    /** A word before this one never came. */
    data object Lost : Told
    data class Picture(val rights: Long) : Told
    /** A picture that was made for lower rights than the known ones. Its line is given up. */
    data object OldRights : Told
    data object Job : Told
}

/** Numbers of messages start again on every connection. */
fun reconnect(page: Page) = page.copy(seq = 0, needSnapshot = true, keyboard = null, needFullScreen = page.needFullScreen || page.screen != null)

/** This person's rights are others now, so nothing that was shown stays. What was read before anybody knew the rights is from this connection. */
fun Page.raised(to: Long): Page {
    if (to <= rights) return this
    val page = copy(rights = to, needSnapshot = true)
    return if (rights == 0L) page else page.copy(boxes = emptyMap(), screen = null, needFullScreen = false)
}
/** The shop's values go. What is known about the entries stays. */
fun Page.hidden() = copy(needFullScreen = needFullScreen || screen != null, screen = null)
/** The session is over, and the machine types for this phone no more. */
fun Page.quiet() = copy(boxes = emptyMap(), keyboard = null, needSnapshot = true)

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

fun receive(page: Page, e: LiveEvent): Page = page.hear(e).first

/** The page after one more event, and what it says about the entries. An event from before, from another shop or from an old machine changes nothing. */
internal fun Page.hear(e: LiveEvent): Pair<Page, List<Told>> {
    if (e.shopId != shopId || e.fence < fence || e.fence == fence && e.seq <= seq) return this to emptyList()
    val base = if (e.fence > fence) reconnect(this) else this
    val gap = e.seq != base.seq + 1
    // The first word of a new connection can come before its picture. That is no loss.
    val lost = if (gap && base.seq > 0) listOf(Told.Lost) else emptyList()
    var next = base.copy(fence = e.fence, seq = e.seq, needFullScreen = base.needFullScreen || gap && base.screen != null)
    if (e is Snapshot) {
        if (e.rightsVersion < rights) return next to lost + Told.OldRights
        // It was made before something that was heard already. So it says nothing, and a new one is asked for.
        if (e.eventNo < eventNo || e.headRev < headRev) return next.copy(needSnapshot = true) to if (base.needSnapshot) lost else listOf(Told.Lost)
        return next.raised(e.rightsVersion).copy(headRev = e.headRev, eventNo = e.eventNo, power = e.power, paused = e.paused, lineReason = null, boxes = emptyMap(), needSnapshot = false) to lost + Told.Picture(e.rightsVersion)
    }
    val told = if (e is JobSaid) lost + Told.Job else lost
    // In a gap only what changes other entries makes every older picture too old.
    if (e is JobSaid && (!(base.needSnapshot || gap) || e.kind == JobKind.Undo || e.kind == JobKind.Restore)) next = next.copy(headRev = maxOf(headRev, e.headRev))
    if (e is RecordSaid) next = next.copy(headRev = maxOf(headRev, e.rev))
    if (base.needSnapshot || gap) return next.copy(needSnapshot = true, needFullScreen = next.needFullScreen || base.screen != null || e is ScreenSaid) to told
    return when (e) {
        is ScreenSaid -> screenUpdate(next, e)
        // The box that spoke last goes to the end, so that the last "started" is the one being typed.
        is BoxSaid -> next.copy(boxes = boxes + (e.jobId to (boxes[e.jobId].orEmpty().let { it - e.key + (e.key to e.phase) })))
        is PowerSaid -> next.copy(power = e.state, needSnapshot = e.state != Power.On)
        is KeyboardSaid -> next.copy(keyboard = e)
        is LineSaid -> next.copy(paused = e.paused, lineReason = e.reason)
        is Snapshot, is JobSaid, is RecordSaid, is BytesSaid, is HereSaid -> next
    } to told
}
