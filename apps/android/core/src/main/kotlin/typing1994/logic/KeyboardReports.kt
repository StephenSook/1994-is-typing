// The phone as a Bluetooth keyboard: which keys give which letters on the old computer, and the reports that press them.
// The layout is the one of the OLD COMPUTER, because it decides what a key means.
package typing1994.logic

import java.text.Normalizer
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive

/** One key with what is held down beside it. usage is the number of the key in the USB HID tables. */
data class Stroke(val usage: Int, val held: Int = 0)

const val SHIFT = 0x02
const val ALT_GR = 0x40

/** A keyboard with 6 keys at a time, as every BIOS since the nineties reads it. */
val KEYBOARD_DESCRIPTOR: ByteArray = intArrayOf(
    0x05, 0x01, 0x09, 0x06, 0xA1, 0x01, 0x85, 0x01, 0x05, 0x07, 0x19, 0xE0, 0x29, 0xE7, 0x15, 0x00, 0x25, 0x01, 0x75, 0x01, 0x95, 0x08, 0x81, 0x02,
    0x95, 0x01, 0x75, 0x08, 0x81, 0x01, 0x95, 0x05, 0x75, 0x01, 0x05, 0x08, 0x19, 0x01, 0x29, 0x05, 0x91, 0x02, 0x95, 0x01, 0x75, 0x03, 0x91, 0x01,
    0x95, 0x06, 0x75, 0x08, 0x15, 0x00, 0x26, 0xE7, 0x00, 0x05, 0x07, 0x19, 0x00, 0x29, 0xE7, 0x81, 0x00, 0xC0,
).map(Int::toByte).toByteArray()

fun report(stroke: Stroke): ByteArray = byteArrayOf(stroke.held.toByte(), 0, stroke.usage.toByte(), 0, 0, 0, 0, 0)
val NOTHING_PRESSED = ByteArray(8)

val NAMED_KEYS: Map<String, Stroke> = mapOf(
    "Enter" to 0x28, "Esc" to 0x29, "Backspace" to 0x2A, "Tab" to 0x2B, "Insert" to 0x49, "Home" to 0x4A, "PageUp" to 0x4B, "Delete" to 0x4C, "End" to 0x4D,
    "PageDown" to 0x4E, "Right" to 0x4F, "Left" to 0x50, "Down" to 0x51, "Up" to 0x52,
).mapValues { Stroke(it.value) } + (1..10).associate { "F$it" to Stroke(0x39 + it) } + mapOf("BackTab" to Stroke(0x2B, SHIFT), "CtrlW" to Stroke(0x1A, 0x01), "CtrlEnter" to Stroke(0x28, 0x01), "CtrlEnd" to Stroke(0x4D, 0x01))

/** The keys of the letter field from left to right and from top to bottom, then the key left of Z and the one right of the last mark. */
private val PLACES = (listOf(0x35) + (0x1E..0x27) + listOf(0x2D, 0x2E)) + // ` 1 to 0 - =
    listOf(0x14, 0x1A, 0x08, 0x15, 0x17, 0x1C, 0x18, 0x0C, 0x12, 0x13, 0x2F, 0x30) + // Q to P [ ]
    listOf(0x04, 0x16, 0x07, 0x09, 0x0A, 0x0B, 0x0D, 0x0E, 0x0F, 0x33, 0x34, 0x31) + // A to L ; ' \
    listOf(0x64, 0x1D, 0x1B, 0x06, 0x19, 0x05, 0x11, 0x10, 0x36, 0x37, 0x38, 0x87) // key left of Z, Z to / and the extra Brazilian key

/** Blank = no letter there, or a dead key. A dead key waits for the next one, so it is only used together with it. */
enum class Layout(plain: String, shifted: String, altGr: String = "", private val dead: Map<Char, Stroke> = emptyMap()) {
    US("`1234567890-=" + "qwertyuiop[]" + "asdfghjkl;'\\" + " zxcvbnm,./ ", "~!@#$%^&*()_+" + "QWERTYUIOP{}" + "ASDFGHJKL:\"|" + " ZXCVBNM<>? "),
    German(
        " 1234567890\u00df " + "qwertzuiop\u00fc+" + "asdfghjkl\u00f6\u00e4#" + "<yxcvbnm,.- ", "\u00b0!\"\u00a7$%&/()=? " + "QWERTZUIOP\u00dc*" + "ASDFGHJKL\u00d6\u00c4'" + ">YXCVBNM;:_ ",
        "  \u00b2\u00b3   {[]}\\ " + "@          ~" + "            " + "|           ", mapOf('\u0301' to Stroke(0x2E), '\u0300' to Stroke(0x2E, SHIFT), '\u0302' to Stroke(0x35)),
    ),
    French(
        "\u00b2&\u00e9\"'(-\u00e8_\u00e7\u00e0)=" + "azertyuiop $" + "qsdfghjklm\u00f9*" + "<wxcvbn,;:! ", " 1234567890\u00b0+" + "AZERTYUIOP \u00a3" + "QSDFGHJKLM%\u00b5" + ">WXCVBN?./\u00a7 ",
        "   #{[| \\^@]}" , mapOf('\u0302' to Stroke(0x2F), '\u0308' to Stroke(0x2F, SHIFT)),
    ),
    Brazilian(
        "'1234567890-=" + "qwertyuiop [" + "asdfghjkl\u00e7 ]" + "\\zxcvbnm,.;/", "\"!@#$% &*()_+" + "QWERTYUIOP {" + "ASDFGHJKL\u00c7 }" + "|ZXCVBNM<>:?", "",
        mapOf('\u0301' to Stroke(0x2F), '\u0300' to Stroke(0x2F, SHIFT), '\u0303' to Stroke(0x34), '\u0302' to Stroke(0x34, SHIFT), '\u0308' to Stroke(0x23, SHIFT)),
    );

    private val keys: Map<Char, Stroke> = buildMap {
        for ((letters, held) in listOf(plain to 0, shifted to SHIFT, altGr to ALT_GR)) letters.forEachIndexed { i, c -> if (c != ' ') putIfAbsent(c, Stroke(PLACES[i], held)) }
        put(' ', Stroke(0x2C))
    }

    /** The keys for one letter. Null when this keyboard has no sure way to write it. */
    fun strokes(letter: String): List<Stroke>? {
        letter.singleOrNull()?.let(keys::get)?.let { return listOf(it) }
        val parts = Normalizer.normalize(letter, Normalizer.Form.NFD)
        if (parts.length != 2) return null
        return listOf(dead[parts[1]] ?: return null, keys[parts[0]] ?: return null)
    }
}

/** Even reconnecting to the same device gives a new number. */
data class KeyConnection(val number: Long, val device: Any)

interface KeyRoad {
    val connection: KeyConnection?
    /** One owner for the whole typing, not only for one key. False when somebody else has the line. */
    fun hold(by: Any): Boolean
    fun leave(by: Any)
    /** Checks the owner and the connection and sends, all under the same lock. */
    fun send(by: Any, expected: KeyConnection, report: ByteArray): Boolean
    fun interrupted()
    /** A key may still be held down on this connection. End it, because the old computer then lets the key go. */
    fun drop(expected: KeyConnection)
}

sealed interface Typed
data object AllTyped : Typed
/** Nothing was pressed, because the layout has no key for this letter. */
data class NoKey(val letter: String) : Typed
/** The line broke after this many whole letters. What stands on the old screen must be read before anything else is typed. */
data class Stopped(val after: Int) : Typed

/**
 * Types one group of letters and never two groups at once. With its first key it takes the whole line, and no other typer can
 * put a key in between until this one is closed.
 */
class KeyTyper(private val road: KeyRoad, private val layout: Layout, private val pause: Long = 15) : AutoCloseable {
    private val busy = AtomicBoolean()

    /** The job is over. Now somebody else may type. */
    override fun close() {
        check(!busy.get()) { "A key group is still going" }
        road.leave(this)
    }

    suspend fun text(group: String): Typed {
        val link = road.connection ?: return Stopped(0)
        val strokes = lettersOf(group).map { layout.strokes(it) ?: return NoKey(it) }
        return press(link, strokes)
    }

    suspend fun key(name: String): Typed {
        val stroke = NAMED_KEYS[name] ?: return NoKey(name)
        return press(road.connection ?: return Stopped(0), listOf(listOf(stroke)))
    }

    private suspend fun press(link: KeyConnection, all: List<List<Stroke>>): Typed {
        check(busy.compareAndSet(false, true)) { "One key group at a time" }
        var complete = false
        try {
            if (!road.hold(this)) {
                complete = true // The line of the other one is not broken by this.
                error("Somebody else is typing on this line")
            }
            all.forEachIndexed { i, strokes ->
                for ((index, stroke) in strokes.withIndex()) {
                    currentCoroutineContext().ensureActive()
                    if (!road.send(this, link, report(stroke))) {
                        // The system said no, but nobody knows whether the key went down.
                        road.drop(link)
                        return Stopped(i)
                    }
                    // Release even if the delay is cancelled.
                    val released: Boolean
                    try {
                        delay(pause)
                    } finally {
                        released = road.send(this, link, NOTHING_PRESSED)
                        if (!released) road.drop(link)
                    }
                    if (!released) return Stopped(i)
                    delay(pause)
                    if (road.connection != link) return Stopped(if (index == strokes.lastIndex) i + 1 else i)
                }
            }
            complete = true
            return AllTyped
        } finally {
            if (!complete) road.interrupted()
            busy.set(false)
        }
    }
}
