// What each byte of the old screen is, from the one table file of the web app (apps/web/src/look/crt/letters.json).
package typing1994.logic

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

private val LENIENT = Json { ignoreUnknownKeys = true }

class OldLetters(json: String) {
    @Serializable private class Table(val high: String, val sha: String, val other: Map<String, String> = emptyMap())
    @Serializable private class All(val across: Int, val letters: String, val own: String = "", val missing: String = "", val low: String, val tables: Map<String, Table>)

    private val all = LENIENT.decodeFromString<All>(json)
    /** Pictures in one row of the picture file. Picture 0 is the empty box. */
    val across = all.across
    val names get() = all.tables.keys
    private val pictures = lettersOf(all.letters).withIndex().associate { (i, c) -> c to i + 1 }
    private val made = mutableMapOf<String, Array<String?>>()

    /** The 256 letters of a table. A byte that nobody proved is null and shows an empty box, never a guess. */
    fun table(name: String): Array<String?> = made.getOrPut(name) {
        val found = all.tables[name]
        val low = lettersOf(all.low)
        val high = found?.high?.let(::lettersOf)
        Array(256) { b ->
            when {
                b < 32 -> low[b]
                b < 127 -> found?.other?.get("$b") ?: b.toChar().toString()
                b == 127 -> "\u2302"
                else -> high?.get(b - 128)?.takeIf { it != "\ufffd" }
            }
        }
    }
    fun picture(letter: String?): Int = letter?.let(pictures::get) ?: 0

    fun text(screen: OldScreen, row: Int, col: Int, length: Int): String {
        val letters = table(screen.table)
        return (col until minOf(col + length, screen.cols)).joinToString("") { c -> letters[screen.cells.getOrElse(row * screen.cols + c) { 32 }.toInt() and 255] ?: " " }
    }

    /** What the old program holds in this box up to its own cursor, or the whole box when the cursor has left it. */
    fun typedSoFar(screen: OldScreen, box: List<Int>): String {
        val (row, col, length) = box
        val text = text(screen, row, col, length)
        return if (screen.cursorRow == row && screen.cursorCol in col..col + length) text.take(screen.cursorCol - col) else text.trimEnd()
    }
}
