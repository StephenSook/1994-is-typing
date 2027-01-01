// The checks behind Saved. They compare what this phone sent with what the receipt holds, letter by letter.
package typing1994.logic

import typing1994.contract.*

private val ZEROS = Regex("^(-?)0+(?=[0-9])")

/**
 * Is that the same as what was asked for in this box? Letters and signs count. Only what the form itself says about the box is allowed for:
 * spaces at the end, the signs of its pattern, and zeros in front of a number.
 */
internal fun agrees(asked: String, other: String, field: Field?): Boolean {
    if (asked == other) return true
    if (field == null) return false
    fun plain(text: String): String {
        val box = field.box
        val mask = box.mask
        var s = if (box.readBack == "same") text else text.trimEnd(' ')
        if (box.readBack == "masked" && !mask.isNullOrEmpty()) s = unmasked(s, mask, fromRight = field.kind == FieldKind.Number)
        return if (field.kind == FieldKind.Number && box.number != null) s.trimStart(' ').replace(ZEROS, "$1") else s
    }
    return plain(asked) == plain(other)
}

/** The letters without the signs that the pattern of the box puts between them. A sign anywhere else is one of the letters. */
private fun unmasked(shown: String, mask: String, fromRight: Boolean): String {
    fun List<String>.way() = if (fromRight) reversed() else this
    val letters = lettersOf(shown).way()
    val out = mutableListOf<String>()
    var at = 0
    for (slot in lettersOf(mask).way()) {
        if (at == letters.size) break
        if (slot in listOf("9", "A", "X")) out += letters[at++] else if (letters[at] == slot) at++
    }
    return (out + letters.drop(at)).way().joinToString("")
}

/** The rules of the boxes that an entry was written for. Without them only the very same letters agree. */
internal fun formOf(entry: Mine) = CUSTOMER.takeIf { it.id == entry.formId && it.version == entry.formVersion }
internal fun Form?.field(key: String) = this?.fields?.find { it.key == key }

fun shownRight(b: ReceiptField, form: Form? = CUSTOMER) = b.asked != null && b.shown != null && agrees(b.asked, b.shown, form.field(b.key))
/** The file holds the very same text. The marks and the zeros that the form allows are only there on the screen. */
fun foundRight(b: ReceiptField) = b.asked != null && b.found == b.asked
/** Two things that stand there and are not the same. What the screen says of a box that it cannot show is no evidence, for or against. */
internal fun contradicts(b: ReceiptField, form: Form?): Boolean {
    if (b.asked != null && b.found != null && !foundRight(b)) return true
    val text = b.asked ?: b.found
    return b.notSeenOnScreen != true && b.shown != null && text != null && !agrees(text, b.shown, form.field(b.key))
}
/** The whole evidence for one box. */
internal fun proves(b: ReceiptField, form: Form?) = foundRight(b) && (b.notSeenOnScreen == true || shownRight(b, form))

/** The checks, from the receipt and nothing else. rowsRight is null when the rows were not counted, and when nothing was typed: no rule says how many rows an undo takes out. */
data class Checks(val shown: Int, val shownOf: Int, val hidden: Int, val found: Int, val of: Int, val rowsRight: Boolean?) {
    val screenRight get() = shown == shownOf && of > 0
    val fileRight get() = found == of && of > 0
}
fun checksOf(r: ReceiptView): Checks {
    val seen = r.fields.filter { it.notSeenOnScreen != true }
    val (before, after) = r.rowsBefore to r.rowsAfter
    val more = when (r.kind) { JobKind.Add -> 1L; JobKind.Edit -> 0L; else -> null }
    return Checks(seen.count { shownRight(it) }, seen.size, r.fields.size - seen.size, r.fields.count { foundRight(it) }, r.fields.size, if (before == null || after == null || more == null) null else after - before == more)
}
