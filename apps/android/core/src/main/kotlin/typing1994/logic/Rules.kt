// What may go into a box of the old program. The same rules as apps/web/src/phone/rules.ts.
package typing1994.logic

import java.time.DateTimeException
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale
import typing1994.contract.Calendar
import typing1994.contract.DateRule
import typing1994.contract.Field
import typing1994.contract.FieldKind
import typing1994.contract.Letters
import typing1994.contract.NumberRule
import typing1994.contract.TextRule

/** The month of a date in the calendar of the box, as a short word of the reader's language. */
fun interface MonthWord { fun of(calendar: Calendar, year: Int, month: Int, locale: Locale): String }

private val PERSIAN = listOf("Farvardin", "Ordibehesht", "Khordad", "Tir", "Mordad", "Shahrivar", "Mehr", "Aban", "Azar", "Dey", "Bahman", "Esfand")
val PLAIN_MONTHS = MonthWord { calendar, _, month, locale ->
    if (calendar == Calendar.Persian) PERSIAN[month - 1] else java.time.Month.of(month).getDisplayName(TextStyle.SHORT, locale)
}

/** How this person writes. order is "dmy", "mdy" or "ymd". */
data class Reader(val order: String? = null, val locale: Locale = Locale.ENGLISH, val allowMinus: Boolean = false, val months: MonthWord = PLAIN_MONTHS)

enum class Wrong { Required, Mask, Choice, Date, Century, Number, Minus, Places, Unsupported, Letter, Length }

/** at and letter come with Letter, bytes and limit with Length. at counts whole letters, not halves of an emoji. */
data class Problem(val code: Wrong, val at: Int = 0, val letter: String = "", val bytes: Int = 0, val limit: Int = 0)

/** send is null when the entry may not go out. Nothing is cut or changed in silence. */
data class Checked(val send: String?, val shown: String, val problems: List<Problem>)

private sealed interface Made
private data class Formatted(val value: String, val shown: String) : Made
private data class No(val code: Wrong) : Made

/** The letters of a text, each as one piece, also those outside the first 65536. */
fun lettersOf(text: String): List<String> = buildList {
    var at = 0
    while (at < text.length) { val size = Character.charCount(text.codePointAt(at)); add(text.substring(at, at + size)); at += size }
}

private val ZEROS = Regex("^(-?)0+(?=[0-9])")
private val AMOUNT = Regex("(-?[0-9]+)(?:([.,])([0-9]+))?")

private fun numberValue(written: String, rule: NumberRule?, reader: Reader, mask: String?): Made {
    if (rule?.stored != "dbf-N") return No(Wrong.Unsupported)
    // The program prints the marks of a pattern itself, so they may be written or left out.
    val raw = if (mask != null && rule.places == 0) withoutMarks(written) else written
    if (raw.startsWith("-") && !reader.allowMinus) return No(Wrong.Minus)
    val (whole, mark, fraction) = (AMOUNT.matchEntire(raw) ?: return No(Wrong.Number)).destructured
    if (fraction.length == 3 && mark != rule.decimal) return No(Wrong.Number) // it could be a thousands mark
    if (fraction.length > rule.places) return No(Wrong.Places)
    // Text only, so that a long balance never passes through a rounded number.
    // A number in the old file has no zeros in front.
    val value = whole.replace(ZEROS, "$1") + if (rule.places > 0) rule.decimal + fraction.padEnd(rule.places, '0') else ""
    return Formatted(value, value)
}

private fun isDate(calendar: Calendar, year: Int, month: Int, day: Int): Boolean {
    if (calendar == Calendar.Persian) {
        val leap = Math.floorMod(25 * year + 11, 33) < 8
        return month in 1..12 && day in 1..(if (month <= 6) 31 else if (month < 12 || leap) 30 else 29)
    }
    return try { LocalDate.of(if (calendar == Calendar.Buddhist) year - 543 else year, month, day); true } catch (_: DateTimeException) { false }
}

private val YEAR = Regex("[0-9]{2}|[0-9]{4}")
private val SHORT = Regex("[0-9]{1,2}")

private fun dateValue(raw: String, rule: DateRule?, reader: Reader): Made {
    if (rule == null) return No(Wrong.Unsupported)
    val parts = raw.split('.', '/', '-')
    val order = reader.order ?: rule.order
    if (parts.size != 3) return No(Wrong.Date)
    fun get(part: Char) = parts[order.indexOf(part)]
    if (!YEAR.matches(get('y')) || !SHORT.matches(get('m')) || !SHORT.matches(get('d'))) return No(Wrong.Date)
    var year = get('y').toInt()
    if (get('y').length == 2 || rule.yearDigits == 2) {
        val start = (rule.century ?: return No(Wrong.Century)).from
        val resolved = start + Math.floorMod(year - start, 100)
        if (get('y').length == 4 && year != resolved) return No(Wrong.Century)
        year = resolved
    }
    val month = get('m').toInt()
    val day = get('d').toInt()
    if (year !in 1..9999 || !isDate(rule.calendar, year, month, day)) return No(Wrong.Date)
    val value = rule.order.map { k -> if (k == 'y') "$year".padStart(4, '0').takeLast(rule.yearDigits) else get(k).padStart(2, '0') }.joinToString("/")
    return Formatted(value, "$day ${reader.months.of(rule.calendar, year, month, reader.locale)} $year")
}

private fun isLetter(c: String) = Character.isLetter(c.codePointAt(0))
private fun isDigit(c: String) = c.length == 1 && c[0] in '0'..'9'

private fun masked(value: String, pattern: String, formatted: Boolean): String? {
    val chars = lettersOf(value)
    var at = 0
    val shown = StringBuilder()
    var printed = ""
    for (slot in pattern) {
        if (slot !in "9AX") {
            printed += slot
            if (formatted && chars.getOrNull(at) == slot.toString()) at++
            continue
        }
        if (at == chars.size) return shown.toString()
        val c = chars[at++]
        if (slot == '9' && !isDigit(c) || slot == 'A' && !isLetter(c)) return null
        shown.append(printed).append(c)
        printed = ""
    }
    return if (at == chars.size) shown.append(printed).toString() else null
}

/** A number stands at the right end of its pattern. */
private fun fromRight(digits: String, pattern: String): String? {
    val left = digits.toMutableList()
    val shown = StringBuilder()
    for (slot in pattern.reversed()) if (left.isNotEmpty()) shown.append(if (slot == '9' || left.last() == slot) left.removeAt(left.lastIndex) else slot)
    return if (left.isEmpty()) shown.reverse().toString() else null
}

fun check(field: Field, text: TextRule, raw: String, reader: Reader = Reader()): Checked {
    val box = field.box
    if (raw.isBlank()) return if (box.required) Checked(null, "", listOf(Problem(Wrong.Required))) else Checked("", "", emptyList())
    val problems = mutableListOf<Problem>()
    fun capital(s: String) = if (box.letters == Letters.Capitals) s.uppercase(Locale.ROOT) else s
    val mask = box.mask?.takeIf { it.isNotEmpty() }
    var value = capital(raw)
    var shown = value
    val made = when (field.kind) { FieldKind.Date -> dateValue(raw, box.date, reader); FieldKind.Number -> numberValue(raw, box.number, reader, mask); else -> null }
    val formatted = made as? Formatted
    when {
        made is No -> problems += Problem(made.code)
        formatted != null -> { value = formatted.value; shown = formatted.shown }
        // The program prints the marks of a pattern itself. So a number may be written with its own marks or spaces.
        mask != null && 'X' !in mask -> value = withoutMarks(value)
    }
    if ((field.kind == FieldKind.Choice || box.choices != null) && box.choices?.contains(value) != true) problems += Problem(Wrong.Choice)

    // Without a proven table only the plain letters go, because they are the same in every table.
    val plain = listOf(text.input, text.screen, text.storage).any { it.proof == "none" }
    fun fits(c: String) = (!plain || c.length == 1 && (c[0] in 'A'..'Z' || c[0] in 'a'..'z' || c[0] in '0'..'9' || c[0] == ' ')) && c in text.provenLetters
    lettersOf(if (formatted != null) value else raw).forEachIndexed { at, letter ->
        if (!lettersOf(capital(letter)).all(::fits)) problems += Problem(Wrong.Letter, at = at, letter = letter)
    }
    // Each proven letter of an old table is one byte.
    val bytes = lettersOf(value).size
    if (bytes > box.maxBytes) problems += Problem(Wrong.Length, bytes = bytes, limit = box.maxBytes)
    if (mask != null) {
        val preview = if (field.kind == FieldKind.Number) fromRight(value, mask) else masked(value, mask, formatted != null)
        if (preview == null) problems += Problem(Wrong.Mask) else if (field.kind != FieldKind.Date) shown = preview
    }
    return Checked(if (problems.isEmpty()) value else null, shown, problems)
}
private fun withoutMarks(text: String) = lettersOf(text).filter { isLetter(it) || Character.getType(it.codePointAt(0)) in NUMBERS }.joinToString("")
private val NUMBERS = setOf(Character.DECIMAL_DIGIT_NUMBER.toInt(), Character.LETTER_NUMBER.toInt(), Character.OTHER_NUMBER.toInt())
