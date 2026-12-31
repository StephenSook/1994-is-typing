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
private fun formOf(entry: Mine) = CUSTOMER.takeIf { it.id == entry.formId && it.version == entry.formVersion }
private fun Form?.field(key: String) = this?.fields?.find { it.key == key }

fun shownRight(b: ReceiptField, form: Form? = CUSTOMER) = b.asked != null && b.shown != null && agrees(b.asked, b.shown, form.field(b.key))
fun foundRight(b: ReceiptField, form: Form? = CUSTOMER) = b.asked != null && b.found != null && agrees(b.asked, b.found, form.field(b.key))
/** Two things that stand there and are not the same. */
private fun contradicts(b: ReceiptField, form: Form?): Boolean = listOfNotNull(b.asked, b.shown, b.found).let { there -> there.drop(1).any { !agrees(there[0], it, form.field(b.key)) } }
/** The whole evidence for one box. */
private fun proves(b: ReceiptField, form: Form?) = foundRight(b, form) && if (b.notSeenOnScreen == true) !contradicts(b, form) else shownRight(b, form)

/** Does the evidence agree with itself, and with the entry that this phone sent? Boxes that the machine filled by itself may stand there too. */
fun agrees(r: ReceiptView, entry: Mine?): Boolean {
    if (entry != null && entry.kind != r.kind) return false
    if (r.kind != JobKind.Add && r.kind != JobKind.Edit) return true
    val form = if (entry == null) CUSTOMER else formOf(entry)
    if (r.rowsBefore != null && r.rowsAfter != null && r.rowsAfter != r.rowsBefore + if (r.kind == JobKind.Add) 1 else 0) return false
    // For this role some boxes can be taken out. What is left must not speak against itself, and a box that was sent is never one of them.
    if (!r.hidden && r.fields.isEmpty() || !r.fields.all { if (r.hidden) !contradicts(it, form) else proves(it, form) }) return false
    if (entry == null) return true
    return entry.send.isNotEmpty() && entry.send.all { (key, value) -> r.fields.any { it.key == key && it.asked == value && proves(it, form) } }
}

/** What may be believed of a job. Saved without evidence that agrees is an open question, and never a success. */
fun JobInSnapshot.believed(entry: Mine?): JobInSnapshot = if (state == JobState.Saved && (receipt == null || !agrees(receipt, entry))) copy(state = JobState.Unsure) else this

/** The checks, from the receipt and nothing else. added is null when the rows were not counted. */
data class Checks(val shown: Int, val shownOf: Int, val hidden: Int, val found: Int, val of: Int, val added: Long?, val rowsRight: Boolean) {
    val screenRight get() = shown == shownOf && of > 0
    val fileRight get() = found == of && of > 0
}
fun checksOf(r: ReceiptView): Checks {
    val seen = r.fields.filter { it.notSeenOnScreen != true }
    val (before, after) = r.rowsBefore to r.rowsAfter
    val added = if (before == null || after == null) null else after - before
    return Checks(seen.count { shownRight(it) }, seen.size, r.fields.size - seen.size, r.fields.count { foundRight(it) }, r.fields.size, added, added == if (r.kind == JobKind.Add) 1L else 0L)
}
