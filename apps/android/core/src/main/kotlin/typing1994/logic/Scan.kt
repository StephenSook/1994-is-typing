// What a scanned code means. A code fills a box only when one box clearly asks for it. In every other case the person is asked.
package typing1994.logic

import typing1994.contract.Field
import typing1994.contract.FieldKind
import typing1994.contract.Form

sealed interface Scanned
data class Fill(val key: String, val value: String) : Scanned
data class OpenRecord(val formId: String, val key: String) : Scanned
/** Only a scan that was opened to join gives this. A sticker that somebody put on a shelf cannot. */
data class Join(val invitation: String) : Scanned
/** An invitation in front of a camera that looks for the value of a box. It changes nothing. */
data object StrayInvitation : Scanned
/** Another code in front of a camera that looks for an invitation. */
data object NoInvitation : Scanned
/** No box, or more than one. fits are the boxes that could take it. */
data class Ask(val value: String, val fits: List<Field>) : Scanned
/** 17 letters of a car number, but its check digit is wrong. So it was read wrong, or written wrong. */
data class BadVin(val value: String) : Scanned

private const val VIN_LETTERS = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789"
private const val VIN_VALUES = "12345678123457923456789" // of A to Z without I, O and Q
private val WEIGHTS = intArrayOf(8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2)

fun looksLikeVin(text: String) = text.length == 17 && text.all { it in VIN_LETTERS } && text.any { it in 'A'..'Z' }

/** The ninth place holds the rest of the sum divided by 11, with X for 10. */
fun vinIsRight(vin: String): Boolean {
    if (vin.length != 17 || vin.any { it !in VIN_LETTERS }) return false
    val sum = vin.indices.sumOf { i -> WEIGHTS[i] * if (vin[i] in '0'..'9') vin[i] - '0' else VIN_VALUES[VIN_LETTERS.indexOf(vin[i])] - '0' }
    return vin[8] == if (sum % 11 == 10) 'X' else '0' + sum % 11
}

private val RECORD = Regex("1994:record:([^:]{1,80}):(.{1,80})")
private val INVITATION = Regex("https://[^\\s#]+/join#([A-Za-z0-9_-]{20,200})")

private fun isVinBox(f: Field) = listOf(f.key, f.box.column, f.label, f.oldLabel).any { name -> name.lowercase().let { it == "vin" || it.contains("chassi") || it.contains("fahrgestell") || it.startsWith("vin") } }
/** A box with a pattern asks for this code only when the code fills it to the end. */
private fun fillsPattern(f: Field, value: String) = f.box.mask?.let { m -> m.count { it in "9AX" } == value.count(Char::isLetterOrDigit) } ?: false

fun scanned(raw: String, form: Form, fields: List<Field>, reader: Reader = Reader(), joins: Boolean = false): Scanned {
    val text = raw.trim()
    val invitation = INVITATION.matchEntire(text)?.groupValues?.get(1)
    if (joins) return if (invitation == null) NoInvitation else Join(invitation)
    if (invitation != null) return StrayInvitation
    RECORD.matchEntire(text)?.let { return OpenRecord(it.groupValues[1], it.groupValues[2]) }
    // The bar code in a car door may start with an I for "import". It is no part of the number.
    val car = text.uppercase().let { if (it.length == 18 && it[0] == 'I') it.drop(1) else it }
    val vin = looksLikeVin(car)
    if (vin && !vinIsRight(car)) return BadVin(car)
    val value = if (vin) car else text
    val fits = fields.filter { (it.kind == FieldKind.Text || it.kind == FieldKind.Number) && it.box.choices == null && check(it, form.text, value, reader).problems.isEmpty() }
    val sure = fits.filter { if (vin) isVinBox(it) else !isVinBox(it) && fillsPattern(it, value) }
    return if (sure.size == 1) Fill(sure[0].key, value) else Ask(value, fits)
}
