// The letters of 1994: words in them, and the whole old screen drawn from its cells. The font is Spleen, the same picture files as on the web.
package typing1994

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import typing1994.logic.OldLetters
import typing1994.logic.OldScreen
import typing1994.logic.lettersOf

/** The pictures of all letters in one size, as dots that are on or off. */
class Dots(val w: Int, val h: Int, private val across: Int, private val wide: Int, private val on: BooleanArray) {
    fun lit(picture: Int, x: Int, y: Int) = on[(picture / across * h + y) * wide + picture % across * w + x]

    companion object {
        fun read(context: Context, name: String, w: Int, h: Int, across: Int): Dots {
            val sheet = checkNotNull(context.assets.open(name).use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inScaled = false }) })
            val pixels = IntArray(sheet.width * sheet.height).also { sheet.getPixels(it, 0, sheet.width, 0, 0, sheet.width, sheet.height) }
            return Dots(w, h, across, sheet.width, BooleanArray(pixels.size) { pixels[it] and 0xff > 127 })
        }
    }
}

/** The 16 colours of a VGA card. They are the old program's own, so no theme changes them. */
private val VGA = intArrayOf(0x000000, 0x0000aa, 0x00aa00, 0x00aaaa, 0xaa0000, 0xaa00aa, 0xaa5500, 0xaaaaaa, 0x555555, 0x5555ff, 0x55ff55, 0x55ffff, 0xff5555, 0xff55ff, 0xffff55, 0xffffff)
    .map { it or (0xff shl 24) }.toIntArray()

/** The whole old screen, one dot for one dot. */
fun picture(screen: OldScreen, letters: OldLetters, dots: Dots): ImageBitmap {
    val wide = screen.cols * dots.w
    val out = IntArray(wide * screen.rows * dots.h)
    val table = letters.table(screen.table)
    val pictures = IntArray(256) { letters.picture(table[it]) }
    // The two low lines of 16, the shape a PC starts with.
    val bar = dots.h * 13 / 16 until dots.h * 15 / 16
    for (row in 0 until screen.rows) for (col in 0 until screen.cols) {
        val at = row * screen.cols + col
        val picture = pictures[screen.cells[at].toInt() and 255]
        val colour = screen.colours[at].toInt()
        val front = VGA[colour and 15]
        val back = VGA[colour shr 4 and 7]
        val cursor = row == screen.cursorRow && col == screen.cursorCol
        for (y in 0 until dots.h) {
            val to = (row * dots.h + y) * wide + col * dots.w
            for (x in 0 until dots.w) out[to + x] = if (cursor && y in bar || dots.lit(picture, x, y)) front else back
        }
    }
    return Bitmap.createBitmap(out, wide, screen.rows * dots.h, Bitmap.Config.ARGB_8888).asImageBitmap()
}

private fun words(text: List<Int>, dots: Dots): ImageBitmap {
    val wide = maxOf(1, text.size * dots.w)
    val out = IntArray(wide * dots.h)
    val white = Color.White.toArgb()
    text.forEachIndexed { i, picture -> for (y in 0 until dots.h) for (x in 0 until dots.w) if (dots.lit(picture, x, y)) out[y * wide + i * dots.w + x] = white }
    return Bitmap.createBitmap(out, wide, dots.h, Bitmap.Config.ARGB_8888).asImageBitmap()
}

/** Scripts that the old letters cannot write: from right to left, or with letters that join. */
private val JOINED = Regex("[\u0530-\u1cff\u2c00-\ud7ff\uf900-\uffff]")

/** Words in the letters of the old program. cell is the width of one letter in dp. A script that 1994 cannot write stays in the phone's own letters. */
@Composable
fun PixelText(text: String, colour: Color, modifier: Modifier = Modifier, cell: Int = 12, spoken: Boolean = true) {
    val parts = LocalParts.current
    val letters = remember(text) { lettersOf(text) }
    val pictures = remember(text) { letters.map(parts.letters::picture) }
    if (JOINED.containsMatchIn(text) || pictures.any { it == 0 }) {
        return BasicText(text, modifier, (if (cell > 8) Type.answer else Type.label).copy(color = colour))
    }
    val density = LocalDensity.current
    BoxWithConstraints(modifier.then(if (spoken) Modifier.semantics { contentDescription = text } else Modifier.clearAndSetSemantics { })) {
        val room = if (constraints.hasBoundedWidth) constraints.maxWidth else Int.MAX_VALUE
        val wanted = (cell * density.density * density.fontScale).toInt()
        // The largest whole size that is not wider than wanted. Half dots would make the old letters soft.
        fun fit(width: Int) = parts.dots.flatMap { d -> (1..8).map { d to it } }.filter { (d, k) -> d.w * k <= maxOf(width, 8) }.maxWith(compareBy({ (d, k) -> d.w * k }, { (d, _) -> d.w == cell }))
        var (dots, times) = fit(wanted)
        // One short line that does not fit gets smaller. A long one is broken at its spaces.
        if (letters.size <= 22 && letters.size * dots.w * times > room) fit(room / letters.size).let { dots = it.first; times = it.second }
        val perLine = maxOf(1, room / (dots.w * times))
        val lines = remember(text, perLine) { broken(letters, pictures, perLine) }
        Column {
            for (line in lines) {
                val image = remember(line, dots) { words(line, dots) }
                val size = IntSize(image.width * times, image.height * times)
                Canvas(Modifier.size(with(density) { size.width.toDp() }, with(density) { size.height.toDp() })) {
                    drawImage(image, dstOffset = IntOffset.Zero, dstSize = size, colorFilter = ColorFilter.tint(colour), filterQuality = FilterQuality.None)
                }
            }
        }
    }
}

private fun broken(letters: List<String>, pictures: List<Int>, perLine: Int): List<List<Int>> {
    val lines = mutableListOf<List<Int>>()
    var from = 0
    while (from < letters.size) {
        var to = minOf(letters.size, from + perLine)
        if (to < letters.size) (to downTo from + 1).firstOrNull { letters[it] == " " }?.let { to = it }
        lines += pictures.subList(from, to)
        from = if (to < letters.size && letters[to] == " ") to + 1 else to
    }
    return lines.ifEmpty { listOf(emptyList()) }
}
