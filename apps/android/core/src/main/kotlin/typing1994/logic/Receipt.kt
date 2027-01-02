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
        // An empty box shows its pattern with spaces in it, so the fill goes once more.
        if (box.readBack == "masked" && !mask.isNullOrEmpty()) s = unmasked(s, mask, fromRight = field.kind == FieldKind.Number).trimEnd(' ')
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

internal fun Form?.isPicked(key: String) = this != null && rowKey.picked && rowKey.box == key
private val PLAIN = Regex("[1-9][0-9]*")
/** A number as the program counts its records: digits, no zero in front, and it fits the column. */
private fun Form?.isNumberOf(text: String, key: String) = PLAIN.matches(text) && text.length <= (field(key)?.box?.maxBytes ?: 0)

/** What has to stand in the box. Nobody asks for the number that the program picks, so there the file says which one it is. */
private fun wanted(b: ReceiptField, form: Form?) = b.asked ?: b.found?.takeIf { form.isPicked(b.key) && form.isNumberOf(it, b.key) }

fun shownRight(b: ReceiptField, form: Form? = CUSTOMER) = wanted(b, form)?.let { b.shown != null && if (form.isPicked(b.key)) b.shown == it else agrees(it, b.shown, form.field(b.key)) } ?: false
/** The file holds the very same text. The marks and the zeros that the form allows are only there on the screen. */
fun foundRight(b: ReceiptField, form: Form? = CUSTOMER) = b.found != null && b.found == wanted(b, form)

/** The box with the key names the record that changed, in the file and on the screen. Nothing may be hidden here. */
internal fun namesItsRecord(b: ReceiptField, r: ReceiptView, form: Form): Boolean {
    if (b.notSeenOnScreen == true || b.found == null || b.found != r.changedRowKey) return false
    if (!form.rowKey.picked) return proves(b.copy(asked = b.asked ?: b.found), form)
    return b.shown == b.found && if (b.asked == null) form.isNumberOf(b.found, b.key) else r.kind == JobKind.Edit && b.asked == b.found
}
/** All three values are there and agree. Nothing is excused. */
internal fun allThree(b: ReceiptField, form: Form?) = foundRight(b, form) && shownRight(b, form)
/** The whole evidence for one box. Where the screen cannot show it, `shown` is missing. A box with both contradicts itself. */
internal fun proves(b: ReceiptField, form: Form?) = if (b.notSeenOnScreen == true) foundRight(b, form) && b.shown == null else allThree(b, form)

/** The checks, from the receipt and nothing else. rowsRight is null when the rows were not counted, and for a job that no rule counts rows for. */
data class Checks(val shown: Int, val shownOf: Int, val hidden: Int, val found: Int, val of: Int, val rowsRight: Boolean?) {
    val screenRight get() = shown == shownOf && of > 0
    val fileRight get() = found == of && of > 0
}
fun checksOf(r: ReceiptView): Checks {
    val seen = r.fields.filter { it.notSeenOnScreen != true }
    val (before, after) = r.rowsBefore to r.rowsAfter
    // One more after an add, one less after an undo, and the same after a change.
    val more = when (r.kind) { JobKind.Add -> 1L; JobKind.Undo -> -1L; JobKind.Edit -> 0L; else -> null }
    return Checks(seen.count { shownRight(it) }, seen.size, r.fields.size - seen.size, r.fields.count { foundRight(it) }, r.fields.size, if (before == null || after == null || more == null) null else after - before == more)
}
