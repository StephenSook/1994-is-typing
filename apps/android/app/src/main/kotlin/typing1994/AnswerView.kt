// The foot of the phone after Save. One fact, one next step.
package typing1994

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import typing1994.contract.Field
import typing1994.contract.Form
import typing1994.contract.JobKind
import typing1994.contract.Letters
import typing1994.contract.ReceiptView
import typing1994.contract.RecordRow
import typing1994.logic.Link
import typing1994.logic.Mine
import typing1994.logic.Now
import typing1994.logic.Say
import typing1994.logic.checksOf
import typing1994.logic.foundRight
import typing1994.logic.shownRight
import typing1994.logic.wordsOf

private enum class Tone { Plain, Good, Warn, Stop }
private fun toneOf(say: Say) = when (say) {
    Say.Saved, Say.ReadBack -> Tone.Good
    Say.Refused -> Tone.Stop
    Say.Conflict, Say.Unsure, Say.SetAside, Say.PowerCut, Say.WaitingOnPhone, Say.Offline, Say.Dropped, Say.OldApp -> Tone.Warn
    else -> Tone.Plain
}
/** A code such as strange_screen is for us. Everything else is what the old program really said. */
private val CODE = Regex("[a-z0-9_]+")

/** One button of the answer. main = the next step, stop = it takes something away or types something again, key = what it does, if its words alone do not tell that. */
private class Way(val label: String, val main: Boolean = false, val stop: Boolean = false, val ready: Boolean = true, val mark: ImageVector? = null, val key: String = "", val go: () -> Unit)

/**
 * The ways on from an answer. steps: the lowest one first, so that one more comes above and moves nothing. null keeps a place empty. start and end stand in the quiet row under them.
 * asks: the words that have to be read first.
 */
private class Ways(val steps: List<Way?>, val start: Way? = null, val end: Way? = null, val asks: @Composable () -> Unit = { })

/**
 * The answer in its two parts. The words grow and shrink by themselves while the person looks. So the buttons stand under them at the foot of the
 * screen, each in a place of its own, and nothing that comes by itself moves one of them.
 */
class Answer(val words: @Composable () -> Unit, val buttons: @Composable () -> Unit)

/** scrolls = the words have a part of the screen of their own. Otherwise they are a part of a page that scrolls. */
@Composable
fun answerOf(now: Now, entry: Mine, told: Told, scrolls: Boolean, onGo: (Page) -> Unit): Answer {
    val look = LocalLook.current
    val words = LocalWords.current
    val phone = LocalParts.current.phone
    val say = told.say
    val tone = toneOf(say)
    val (ground, ink) = when (tone) { Tone.Good -> look.okSoft to look.text; Tone.Warn -> look.warnSoft to look.warn; Tone.Stop -> look.stopSoft to look.stop; Tone.Plain -> look.paper to look.text }
    val feel = LocalHapticFeedback.current
    LaunchedEffect(say) { if (say == Say.Saved) feel.performHapticFeedback(HapticFeedbackType.Confirm) else if (say == Say.Refused) feel.performHapticFeedback(HapticFeedbackType.Reject) }
    var open by rememberSaveable(entry.id) { mutableStateOf(false) }
    val receipt = if (say == Say.Saved) now.receipt(entry.id)?.takeIf { checksIn(it) } else null
    val ways = waysOf(now, entry, told, onGo).let { w -> if (receipt == null || w.start != null) w else Ways(w.steps, Way(words.t(R.string.receipt), mark = if (open) Marks.up else Marks.down) { open = !open }, w.end, w.asks) }
    return Answer(words = {
        Column(Modifier.fillMaxWidth().testTag("answer")) {
            if (tone == Tone.Plain) Line()
            Column(Modifier.fillMaxWidth().background(ground).then(if (scrolls) Modifier.verticalScroll(rememberScrollState()) else Modifier).sideSpace().padding(start = 20.dp, end = 20.dp, top = 16.dp, bottom = 12.dp), Arrangement.spacedBy(12.dp)) {
                // This stays while its words change, so a screen reader says each change once.
                Row(Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }, Arrangement.spacedBy(14.dp), Alignment.CenterVertically) {
                    when (say) {
                        Say.Waiting -> Slips((told.status.position ?: 1) - 1)
                        Say.WaitingOnPhone, Say.Offline -> Mark(Marks.noSignal, 28.dp, ink)
                        Say.Refused, Say.Dropped -> Mark(Marks.cross, 26.dp, ink)
                        Say.Saved, Say.ReadBack -> Mark(Marks.tick, 40.dp, look.ok)
                        else -> Unit
                    }
                    if (say == Say.Typing) Bubble(told.title)
                    else Column(Modifier.weight(1f)) {
                        Say(told.title, Type.answer, colour = ink)
                        told.more?.let { Say(it, Type.label, Modifier.padding(top = 2.dp), if (tone == Tone.Plain || tone == Tone.Good) look.muted else look.text) }
                        told.line?.let { Say(it, Type.label, Modifier.padding(top = 2.dp).testTag("line"), look.muted) }
                    }
                }
                if (say == Say.Typing) told.more?.let { Say(it, Type.label, colour = look.muted) }
                if (say == Say.Checking || say == Say.Refreshing) Reading()
                if (say == Say.WaitingOnPhone) Battery()
                if (say == Say.Refused) now.reason(entry.id)?.takeIf { !CODE.matches(it) }?.let { reason ->
                    Box(Modifier.background(Color.Black).padding(horizontal = 12.dp, vertical = 9.dp)) { PixelText(reason, Color.White, cell = if (reason.length > 22) 8 else 12) }
                }
                if (open) receipt?.let { Proof(it, phone.seen(it), entry) }
                if (say == Say.Unsure && entry.noted != null) Say(words.t(R.string.noted), Type.label)
                phone.trouble?.let { Say(words.t(sayOf(it)), Type.label, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, look.stop) }
                ways.asks()
            }
        }
    }, buttons = { Buttons(ways, ground) })
}

/**
 * The place of every button is the same in every state. The words of all that can stand in a place keep it as high as the highest of them. Each button is
 * known by its words: when another one takes its place, a finger that is still down was on a button that is gone, and it does nothing.
 */
@Composable
private fun Buttons(ways: Ways, ground: Color) {
    val words = LocalWords.current
    // A phone on its side has room beside a button and none over it.
    val across = if (LocalConfiguration.current.screenHeightDp < 480) 2 else 1
    Column(Modifier.fillMaxWidth().background(ground).testTag("answer").footSpace().padding(start = 20.dp, end = 20.dp, bottom = 4.dp)) {
        Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) {
            val rows = ways.steps.withIndex().chunked(across)
            for (row in rows.reversed()) Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp), Alignment.Bottom) {
                for ((place, way) in row) Box(Modifier.weight(1f), Alignment.BottomCenter) {
                    if (place == 0) for (id in FIRST) Keeps { Box(Modifier.fillMaxWidth().defaultMinSize(minHeight = 56.dp).padding(horizontal = 16.dp, vertical = 12.dp)) { Say(words.t(id), Type.button, centred = true) } }
                    if (way != null) key(way.label, way.key) {
                        if (way.main) MainButton(way.label, enabled = way.ready, onClick = way.go)
                        else SecondButton(way.label, Modifier.fillMaxWidth(), way.ready, if (way.stop) LocalLook.current.stop else LocalLook.current.text, way.go)
                    }
                }
                if (row.size < across) Spacer(Modifier.weight(1f))
            }
        }
        // Under a phone without a button in it the row is kept too, because one can come by itself.
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
            for ((way, all) in listOf(ways.start to START, ways.end to END)) Box(Modifier.weight(1f), if (way === ways.start) Alignment.CenterStart else Alignment.CenterEnd) {
                for (id in all) Keeps { QuietWords(words.t(id)) }
                if (way != null) key(way.label) { QuietButton(way.label, mark = way.mark, enabled = way.ready, onClick = way.go) }
            }
        }
    }
}
/** What can stand in the lowest place, and on each side of the quiet row. */
private val FIRST = listOf(R.string.buttonAnother, R.string.buttonChange, R.string.buttonNewShop)
private val START = listOf(R.string.receipt, R.string.windowProgram)
private val END = listOf(R.string.buttonUndo, R.string.buttonDelete, R.string.buttonThrowAway)
/** It keeps its room, and nobody sees, hears or touches it. */
@Composable private fun Keeps(content: @Composable () -> Unit) = Box(Modifier.alpha(0f).clearAndSetSemantics { }) { content() }

@Composable
private fun waysOf(now: Now, entry: Mine, told: Told, onGo: (Page) -> Unit): Ways {
    val words = LocalWords.current
    val phone = LocalParts.current.phone
    fun another(main: Boolean = false) = Way(words.t(R.string.buttonAnother), main, go = phone::another)
    if (entry.held) return held(now, entry)
    if (told.over && told.say !in setOf(Say.Saved, Say.Undone, Say.ReadBack)) return left(entry, told)
    if (phone.preparing || phone.takingBack || phone.preview != null) return undo()
    phone.theirs?.let { return compare(entry, it) }
    if (phone.mayDouble && (told.say == Say.SetAside || told.say == Say.Unsure)) return twice(entry)
    val end = if (phone.mayUndo(entry, now)) Way(words.t(R.string.buttonUndo)) { phone.askUndo(entry) } else null
    val start = if (told.say == Say.Unsure && now.screen != null) Way(words.t(R.string.windowProgram)) { onGo(Page.Glass) } else null
    val steps = when (told.say) {
        Say.Saved, Say.Undone, Say.ReadBack -> listOf(another(main = true))
        Say.Typing -> listOf(null)
        Say.Refused, Say.Dropped -> listOf(if (entry.mayChange) Way(words.t(R.string.buttonChange), main = true) { phone.changeIt(entry) } else another(main = true))
        Say.SetAside -> if (entry.mayChange) listOf(another(), Way(words.t(R.string.buttonRetry), main = true, ready = canRead("again ${entry.id}"), key = "again") { phone.tryAgain(entry) }) else listOf(another(main = true))
        Say.Conflict -> if (entry.row == null) listOf(another(main = true)) else listOf(Way(words.t(R.string.buttonTheirs), go = phone::another), Way(words.t(R.string.buttonMine), main = true) { phone.askMine(entry) })
        Say.Unsure -> when {
            // The same number asks again. A new one could type the entry twice.
            told.asks -> listOf(another(), Way(words.t(R.string.buttonRetry), main = true) { phone.ask(entry) })
            entry.noted == null -> listOf(Way(words.t(R.string.buttonMissing)) { phone.note(entry, "missing") }, Way(words.t(R.string.buttonThere)) { phone.note(entry, "there") })
            entry.noted == "missing" && entry.mayChange -> listOf(another(), Way(words.t(R.string.buttonRetry), ready = canRead("again ${entry.id}"), key = "again") { phone.tryAgain(entry) })
            else -> listOf(another())
        }
        // The old screen shows what the person can compare. Everything else only waits.
        else -> listOf(another())
    }
    // The shop did not answer three times in a row. The same number asks again.
    return Ways(if (told.silent && told.asks && told.say != Say.Unsure) steps + Way(words.t(R.string.buttonRetry), main = true) { phone.ask(entry) } else steps, start, end)
}

/**
 * An entry of a shop that is over for this phone. Nobody can be asked about it, so there is nothing to try again and no screen to look at. Its words can
 * go into the next shop, and the person can delete it. A record of that shop cannot be changed any more.
 */
@Composable
private fun left(entry: Mine, told: Told): Ways {
    val words = LocalWords.current
    val phone = LocalParts.current.phone
    var asked by rememberSaveable(entry.id) { mutableStateOf(false) }
    if (asked) return Ways(listOf(
        Way(words.t(R.string.buttonKeep)) { asked = false },
        Way(words.t(R.string.buttonThrowAway), stop = true, ready = canRead("throw ${entry.id}")) { phone.throwAway(entry) },
    )) { Say(words.t(when (told.say) { Say.Refused, Say.Conflict -> R.string.goesRefused; Say.Dropped -> R.string.leaveUnsent; else -> R.string.goesUnknown }, 1), Type.label) }
    val open = told.say == Say.Unsure || told.say == Say.SetAside
    val further = told.ended && (open || told.say == Say.Dropped)
    val goes = phone.wouldLose
    if (further && goes != null) return lose(goes)
    val first = when {
        entry.kind == JobKind.Add && open -> Way(words.t(R.string.buttonNewShop)) { phone.changeIt(entry) }
        entry.kind == JobKind.Add && (told.say == Say.Refused || told.say == Say.Dropped) -> Way(words.t(R.string.buttonChange)) { phone.changeIt(entry) }
        else -> Way(words.t(R.string.buttonAnother), go = phone::another)
    }
    // Without a count of what goes nothing may go. The tap says so.
    return Ways(listOfNotNull(first, if (further) Way(words.t(R.string.buttonReload), main = true, go = phone::openShop) else null), end = Way(words.t(R.string.buttonThrowAway)) { asked = true })
}
/** What goes with the shop is said first, and it is asked for once more. */
@Composable
private fun lose(goes: Leaving): Ways {
    val words = LocalWords.current
    val phone = LocalParts.current.phone
    val ripe = canRead(goes)
    return Ways(listOfNotNull(
        Way(words.t(R.string.buttonKeep)) { phone.wouldLose = null },
        Way(words.t(R.string.buttonDelete), stop = true, ready = ripe) { phone.lose(goes, taking = false) },
        if (goes.writing == Writing.Words) Way(words.t(R.string.keepDraft), main = true, ready = ripe) { phone.lose(goes, taking = true) } else null,
    )) { Losing(goes) }
}

/** What the other person wrote beside what this one wrote. Only then can the person say that theirs counts. */
@Composable
private fun compare(entry: Mine, theirs: RecordRow): Ways {
    val words = LocalWords.current
    val look = LocalLook.current
    val phone = LocalParts.current.phone
    val names = remember(words) { words.inWords(phone.form).fields.associate { it.key to it.label } }
    return Ways(listOf(
        Way(words.t(R.string.buttonTheirs), go = phone::another),
        Way(words.t(R.string.buttonMine), main = true, ready = canRead("mine ${entry.id} ${theirs.hash}"), key = theirs.hash) { phone.keepMine(entry, theirs) },
    )) {
        for (box in phone.compared(entry, theirs)) Column(Modifier.fillMaxWidth().testTag("both-${box.field.key}").semantics(mergeDescendants = true) { }, Arrangement.spacedBy(2.dp)) {
            Say(names[box.field.key] ?: box.field.label, Type.button)
            for ((label, text) in listOfNotNull(R.string.found to box.theirs, box.mine?.let { R.string.yours to it })) Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp)) {
                Say(words.t(label), Type.label, Modifier.weight(1f), look.muted)
                Say(if (text.isEmpty()) "-" else isolate(text), Type.label, Modifier.weight(2f))
            }
        }
    }
}

/** The shop has the number of this entry, and nobody knows whether its words are in the book. So a second one is only made after this question. */
@Composable
private fun twice(entry: Mine): Ways {
    val words = LocalWords.current
    val phone = LocalParts.current.phone
    return Ways(listOf(
        Way(words.t(R.string.buttonKeep)) { phone.mayDouble = false },
        Way(words.t(R.string.buttonTwice), stop = true, ready = canRead("twice ${entry.id}")) { phone.typeTwice(entry) },
    )) {
        Say(words.t(R.string.twiceAsk), Type.button)
        Say(words.t(R.string.twiceHint), Type.label)
    }
}

internal fun sayOf(trouble: Trouble) = when (trouble) { Trouble.Full -> R.string.phoneFull; Trouble.Failed -> R.string.didNotWork; Trouble.Elsewhere -> R.string.wordsElsewhere; Trouble.UndoSlow -> R.string.undoSlow; Trouble.UndoCannot -> R.string.undoCannot; Trouble.TooWide -> R.string.findWide; Trouble.TooLarge -> R.string.findLarge; Trouble.Gone -> R.string.recordGone }

/** An entry that the person did not want to send to the shop of somebody else. It stays until they send it or throw it away. */
@Composable
private fun held(now: Now, entry: Mine): Ways {
    val words = LocalWords.current
    val phone = LocalParts.current.phone
    var asked by rememberSaveable(entry.id) { mutableStateOf(false) }
    if (asked) return Ways(listOf(
        Way(words.t(R.string.buttonKeep)) { asked = false },
        Way(words.t(R.string.buttonDelete), stop = true, ready = canRead("throw ${entry.id}")) { phone.throwAway(entry) },
    )) { Say(words.t(R.string.leaveUnsent, 1), Type.label) }
    return Ways(listOfNotNull(
        Way(words.t(R.string.buttonAnother), main = true, go = phone::another),
        if (now.shop && now.link != Link.Ended) Way(words.t(R.string.buttonNewShop)) { phone.sendHeld(entry) } else null,
    ), end = Way(words.t(R.string.buttonDelete)) { asked = true })
}

/** The way on after the end of a shop. What goes with it is said first, and it is asked for once more when that is something. */
@Composable
fun Again(now: Now) {
    val words = LocalWords.current
    val phone = LocalParts.current.phone
    val goes = phone.wouldLose
    if (goes == null) {
        // Without a count nothing may go. The tap says so.
        return MainButton(words.t(R.string.buttonReload), onClick = phone::openShop)
    }
    Losing(goes)
    val ripe = canRead(goes)
    if (goes.writing == Writing.Words) MainButton(words.t(R.string.keepDraft), enabled = ripe) { phone.lose(goes, taking = true) }
    Pair { side ->
        SecondButton(words.t(R.string.buttonKeep), side) { phone.wouldLose = null }
        SecondButton(words.t(R.string.buttonDelete), side, ripe, LocalLook.current.stop) { phone.lose(goes, taking = false) }
    }
}

@Composable
private fun Losing(goes: Leaving) {
    val words = LocalWords.current
    Say(words.t(R.string.goesAsk), Type.button)
    // The words of a new entry can go into the next shop. A change of a record cannot, the record stays where it is.
    for (line in words.goes(goes, draft = goes.writing == Writing.Change)) Say(line, Type.label)
}

/** The blue bubble of the old program, in its own letters. */
@Composable
private fun Bubble(title: String) {
    val blue = LocalLook.current.blue
    val step = 4.dp
    val turn = androidx.compose.ui.platform.LocalLayoutDirection.current == androidx.compose.ui.unit.LayoutDirection.Rtl
    Row(
        Modifier.padding(start = step * 2).drawBehind {
            val s = step.toPx()
            drawRect(blue, Offset(0f, s), Size(size.width, size.height - 2 * s))
            drawRect(blue, Offset(s, 0f), Size(size.width - 2 * s, size.height))
            for (i in 0..2) { val w = s * (3 - i); val y = size.height - s * (3 - i) + s; drawRect(blue, Offset(if (turn) size.width else -s * i, y - s), Size(if (turn) s * i else s * i + s, s)); if (w < 0) return@drawBehind }
        }.padding(horizontal = 16.dp, vertical = 12.dp),
        Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
    ) {
        PixelText(title, Color.White, Modifier.weight(1f, fill = false))
        TypingDots()
    }
}

@Composable
private fun TypingDots() {
    val turn = rememberInfiniteTransition(label = "dots")
    val at by turn.animateFloat(0f, 4f, infiniteRepeatable(tween(1200, easing = LinearEasing), RepeatMode.Restart), label = "at")
    Canvas(Modifier.size(28.dp, 14.dp)) {
        val s = 5.dp.toPx()
        // Steps, as on a computer that has no half dots.
        for (i in 0..2) drawRect(Color.White, Offset(i * (s + 4.dp.toPx()), size.height / 2 - s / 2 - if (at.toInt() == i) 4.dp.toPx() else 0f), Size(s, s))
    }
}

/** The file is read: blue dots that go through the row. */
@Composable
fun Reading() {
    val look = LocalLook.current
    val turn = rememberInfiniteTransition(label = "reading")
    val at by turn.animateFloat(0f, 1f, infiniteRepeatable(tween(1600, easing = LinearEasing), RepeatMode.Restart), label = "at")
    val lit = if (look.paper.red > 0.5f) look.blue else Color(0xFF5555FF)
    Canvas(Modifier.fillMaxWidth().height(6.dp)) {
        val s = 6.dp.toPx()
        val n = (size.width / (s * 1.6f)).toInt()
        val head = (at * (n + 5)).toInt()
        for (i in 0 until n) drawRect(if (i in head - 5..head) lit else look.line, Offset(i * s * 1.6f, 0f), Size(s, s))
    }
}

/** Paper slips on a pile, one for each entry ahead, and the person's own on top. */
@Composable
private fun Slips(ahead: Long) {
    val look = LocalLook.current
    val under = ahead.coerceIn(0, 5).toInt()
    Canvas(Modifier.size(56.dp, (14 + under * 7).dp)) {
        val u = 1.dp.toPx()
        for (i in 0 until under) {
            val at = Offset((if (i % 2 == 1) 1 else 5) * u, size.height - (8 + i * 7) * u)
            drawRect(look.paper, at, Size(50 * u, 7 * u))
            drawRect(look.fieldLine, at, Size(50 * u, 7 * u), style = Stroke(u))
        }
        drawRect(look.main, Offset(2 * u, size.height - (13 + under * 7) * u), Size(50 * u, 12 * u))
    }
}

/** Entries that wait on a phone that is nearly empty can be lost. So the phone says how full it is. */
@Composable
private fun Battery() {
    val context = LocalContext.current
    val words = LocalWords.current
    var level by remember { mutableStateOf<Int?>(null) }
    // An entry can wait for hours with this answer open, so the phone is listened to for as long as it is.
    DisposableEffect(context) {
        val news = object : BroadcastReceiver() { override fun onReceive(context: Context, said: Intent) { level = unplugged(said) } }
        // The last word of the phone comes back at once.
        level = context.registerReceiver(news, IntentFilter(Intent.ACTION_BATTERY_CHANGED))?.let(::unplugged)
        onDispose { context.unregisterReceiver(news) }
    }
    level?.takeIf { it <= 15 }?.let { Say(words.t(R.string.battery, it), Type.label, colour = LocalLook.current.warn) }
}

/** How full the phone is, or null while it is charging. */
private fun unplugged(said: Intent): Int? {
    val (level, of) = said.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) to said.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
    return if (level < 0 || of <= 0 || said.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0) null else level * 100 / of
}

// ---------- the one line above Save ----------

/**
 * What keeps Save from taking the words always stands first. An error of something else never hides it, and stands under it.
 * Two facts are never mixed: this phone, and the old computer.
 */
@Composable
fun NoteLine(now: Now, form: Form) {
    val phone = LocalParts.current.phone
    val words = LocalWords.current
    val why = phone.whyNot(now)
    val also = phone.also(why)
    when (why) {
        WhyNot.Over -> { Say(words.t(R.string.droppedHint), Type.label, colour = LocalLook.current.warn); Again(now) }
        WhyNot.Elsewhere -> Wrong(Trouble.Elsewhere)
        WhyNot.Doubt -> Column(Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }, Arrangement.spacedBy(4.dp), Alignment.CenterHorizontally) {
            Say(words.t(R.string.twiceAsk), Type.button, colour = LocalLook.current.warn)
            // A change that is written twice makes no second record.
            if (phone.draft.row == null) Say(words.t(R.string.twiceHint), Type.label)
            QuietButton(words.t(R.string.buttonTwice), enabled = canRead("save")) { phone.saveTwice(words.reader) }
        }
        WhyNot.Same -> OneLine(words.t(R.string.noChange))
        WhyNot.Gone -> Column(Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }, Arrangement.spacedBy(4.dp), Alignment.CenterHorizontally) {
            Say(words.t(R.string.recordGone), Type.button, colour = LocalLook.current.warn)
            QuietButton(words.t(R.string.buttonAnother)) { phone.asNew() }
        }
        // Nothing failed yet, so the line is the whole reason, or it takes a moment. Else its state stands under the reason.
        is WhyNot.Unread -> if (why.trouble == null) LineNote(now, otherwise = words.t(R.string.moment)) else { Wrong(why.trouble); LineNote(now, otherwise = null) }
        null -> if (also == null) News(now, form)
    }
    also?.let { Wrong(it) }
}
@Composable
private fun Wrong(trouble: Trouble) = OneLine(LocalWords.current.t(sayOf(trouble)), LocalLook.current.stop)

/** What came by itself: the entries that wait, this phone, the line, and how the old program writes. */
@Composable
private fun News(now: Now, form: Form) {
    val words = LocalWords.current
    val parts = LocalParts.current
    if (now.waiting > 0 && (now.phone.offline || now.link != Link.Open)) return OneLine(words.t(R.string.waiting_on_phone, now.waiting) + ". " + words.t(R.string.ifLost), LocalLook.current.warn, waits = true)
    LineNote(now, if (parts.phone.draft.values.values.any { it.isNotEmpty() } && form.fields.all { it.box.letters == Letters.Capitals }) words.t(R.string.capitals, words.name(parts.program)) else null)
}
/** What this phone and its line say. When they say nothing, `otherwise`. */
@Composable
private fun LineNote(now: Now, otherwise: String?) {
    val words = LocalWords.current
    val parts = LocalParts.current
    if (now.phone.offline) return OneLine(words.t(R.string.offline) + ". " + words.t(R.string.offlineHint), LocalLook.current.warn, waits = true)
    val text = when (now.link) {
        Link.Off -> words.t(R.string.notConnected)
        Link.Busy -> words.t(R.string.full)
        Link.Lost -> words.hidden(now, stood = parts.phone.draft.row != null)
        Link.Opening, Link.Resting -> words.t(R.string.writeNow)
        Link.Closed -> return OneLine(words.t(R.string.off), act = words.t(R.string.buttonRetry) to parts.line::again)
        Link.OldApp -> words.t(R.string.tooOld)
        else -> otherwise
    }
    if (text != null) OneLine(text)
}
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OneLine(text: String, colour: Color = LocalLook.current.muted, waits: Boolean = false, act: Pair<String, () -> Unit>? = null) {
    FlowRow(Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }, Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), Arrangement.Center, Alignment.CenterVertically) {
        if (waits) Box(Modifier.padding(top = 1.dp)) { Mark(Marks.noSignal, 18.dp, colour) }
        Say(text, Type.label, Modifier.weight(1f, fill = false), colour, centred = !waits)
        act?.let { (label, run) -> QuietButton(label, onClick = run) }
    }
}

// ---------- what stands behind Saved ----------

/** Is there anything behind Saved to show? */
private fun checksIn(r: ReceiptView) = r.fields.isNotEmpty() || checksOf(r).rowsRight != null

/** The checks that the receipt carries, its boxes, and the way to the page about the checks. Closed until somebody wants to know. */
@Composable
private fun Proof(r: ReceiptView, seen: ReceiptView, entry: Mine) {
    val look = LocalLook.current
    val words = LocalWords.current
    val c = remember(r) { checksOf(r) }
    val checks = buildList {
        if (r.fields.isNotEmpty()) {
            add(c.screenRight to words.t(R.string.checkScreen, c.shown, c.shownOf) + if (c.hidden > 0) ". " + words.t(R.string.hidden, c.hidden) else "")
            add(c.fileRight to words.t(R.string.checkFile, c.found, c.of))
        }
        c.rowsRight?.let { add(it to words.t(R.string.checkRows)) }
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for ((right, text) in checks) Row(Modifier.semantics(mergeDescendants = true) { }, Arrangement.spacedBy(10.dp)) {
            Mark(if (right) Marks.tick else Marks.cross, 20.dp, if (right) look.ok else look.stop, if (right) null else words.t(R.string.failed))
            Say(text, Type.label)
        }
    }
    if (seen.fields.isNotEmpty() && (r.kind == JobKind.Add || r.kind == JobKind.Edit)) Boxes(seen, entry)
    LocalParts.current.site?.let { site ->
        val pages = LocalUriHandler.current
        // A phone without a browser cannot open it, and then nothing happens.
        QuietButton(words.t(R.string.howKnow)) { try { pages.openUri(site.proof) } catch (_: IllegalArgumentException) { } }
    }
}

/** Each box three times: sent, on the old screen, in the file. */
@Composable
private fun Boxes(r: ReceiptView, entry: Mine) {
    val look = LocalLook.current
    val words = LocalWords.current
    val form = LocalParts.current.form
    val fields = remember(words) { words.inWords(form).fields }
    Say(words.t(R.string.boxesMatch, r.fields.count { (it.notSeenOnScreen == true || shownRight(it)) && foundRight(it) }, r.fields.size), Type.button)
    for (b in r.fields) Column(Modifier.fillMaxWidth().background(look.paper, androidx.compose.foundation.shape.RoundedCornerShape(10.dp)).padding(14.dp), Arrangement.spacedBy(8.dp)) {
        Say(fields.find { it.key == b.key }?.label ?: b.key, Type.button)
        // The machine finds the customer number itself, so this phone never sent it.
        if (b.key in entry.send) Fact(words.t(R.string.sent), null) { Say(b.asked.orEmpty(), Type.value) }
        // What the old screen hides was not seen by anybody. So it is neither right nor wrong there.
        if (b.notSeenOnScreen == true) Say(words.t(R.string.hidden, 1), Type.small, colour = look.muted)
        else Fact(words.t(R.string.shown), shownRight(b)) { Box(Modifier.background(Color.Black).padding(horizontal = 8.dp, vertical = 5.dp)) { PixelText(b.shown.orEmpty().ifEmpty { " " }, Color.White, cell = 8) } }
        Fact(words.t(R.string.found), foundRight(b)) { Say(b.found.orEmpty(), Type.value) }
    }
}

@Composable
private fun Fact(label: String, right: Boolean?, value: @Composable () -> Unit) {
    val look = LocalLook.current
    Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) { }, Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
        Column(Modifier.weight(1f), Arrangement.spacedBy(2.dp)) { Say(label, Type.small, colour = look.muted); value() }
        if (right != null) Mark(if (right) Marks.tick else Marks.cross, 20.dp, if (right) look.ok else look.stop, LocalWords.current.t(if (right) R.string.typed else R.string.failed))
    }
}

/** Takes one entry back. First a machine finds out what would go, and the person can say no at once. Then it shows that, from the shop's own answer. */
@Composable
private fun undo(): Ways {
    val words = LocalWords.current
    val phone = LocalParts.current.phone
    val preview = phone.preview
    val keep = Way(words.t(R.string.buttonKeep), go = phone::keepIt)
    // After the yes nobody can keep it any more.
    if (preview == null) return Ways(if (phone.preparing) listOf(keep) else emptyList()) { Say(words.t(R.string.moment), Type.button, Modifier.semantics { liveRegion = LiveRegionMode.Polite }) }
    return Ways(listOf(keep, Way(words.t(R.string.buttonUndo), stop = true, ready = canRead("undo ${preview.previewId}")) { phone.undo(preview) })) {
        Say(words.t(R.string.undoAsk), Type.button)
        for (row in preview.gone) Say(wordsOf(row, phone.fields.map { it.key }).joinToString(", ") { isolate(it) }, Type.value)
        if (preview.laterJobs > 0) Say(words.n(R.plurals.undoLater, preview.laterJobs.toLong()), Type.label)
    }
}
