// One message with all the details, spread over the boxes. The same rules as apps/web/src/phone/paste.ts. A guess never approves a value.
package typing1994.logic

import typing1994.contract.Field
import typing1994.contract.FieldKind
import typing1994.contract.Form

enum class Confidence { Sure, Unsure, Missing }
data class Suggestion(val value: String, val confidence: Confidence)
data class Suggestions(val boxes: Map<String, Suggestion>, val unused: List<String>)

private val LABEL = Regex("([^:]+):[ \\t]*(.+)")
private val DATE = Regex("[0-9]{1,4}[./-][0-9]{1,2}[./-][0-9]{1,4}")
private val PHONE = Regex("[0-9 ()-]+")
private val NUMBER = Regex("-?[0-9]+([.,][0-9]+)*")
private val STREET = Regex("[0-9]+\\s+\\p{L}.*", RegexOption.DOT_MATCHES_ALL)
private val NAME = Regex("[\\p{L} '-]+")
// An amount stays whole, so that its first part cannot pass as a smaller amount.
private val CUTS = Regex("[\\n;]|(?<![0-9]),|,(?![0-9]+(?:\\.[0-9]+)?\\s*(?:\\z|[,;\\n]))")
private val THOUSANDS = Regex("[.,][0-9]{3}\\z")

private fun digits(s: String) = s.filter { it in '0'..'9' }

private fun targets(fields: List<Field>, part: String): List<Field> {
    LABEL.matchEntire(part)?.let { m ->
        val name = m.groupValues[1].trim()
        return fields.filter { f -> listOf(f.label, f.oldLabel, f.key).any { it.equals(name, ignoreCase = true) } }
    }
    fields.filter { it.box.choices?.contains(part) == true }.ifEmpty { null }?.let { return it }
    if (DATE.matches(part)) return fields.filter { it.kind == FieldKind.Date }
    if (!part.startsWith("-") && PHONE.matches(part) && digits(part).length >= 7) {
        val phones = fields.filter { f -> f.kind == FieldKind.Text && (f.key == "phone" || f.box.mask.orEmpty().count { it == '9' } >= 7) }
        if (phones.isNotEmpty()) return phones
    }
    if (NUMBER.matches(part)) return fields.filter { it.kind == FieldKind.Number }
    if (STREET.matches(part)) return fields.filter { it.key == "address" }
    if (NAME.matches(part)) return fields.filter { it.key == "name" }
    return emptyList()
}

/** Pass only the fields that this reader may see. */
fun paste(form: Form, message: String, reader: Reader = Reader()): Suggestions {
    val boxes = linkedMapOf<String, Suggestion>()
    val unused = mutableListOf<String>()
    for (piece in message.split(CUTS)) {
        val part = piece.trim().ifEmpty { continue }
        val candidates = targets(form.fields, part)
        val match = candidates.find { it.key !in boxes }
        val fallback = form.fields.find { it.kind == FieldKind.Text && it.box.mask == null && it.key !in boxes }
        val field = match ?: if (':' in part || part.any { it in '0'..'9' } && candidates.isNotEmpty()) null else fallback
        if (field == null) { unused += part; continue }
        var value = part.replace(Regex("^[^:]+:\\s*"), "")
        val mask = field.box.mask
        if (field.kind == FieldKind.Text && mask != null && mask.none { it in "AX" } && PHONE.matches(value) && !value.startsWith("-")) {
            value = digits(value)
            if (value.isEmpty()) { unused += part; continue }
        }
        val ambiguous = field.kind == FieldKind.Number && THOUSANDS.containsMatchIn(value)
        val sure = match != null && candidates.size == 1 && !ambiguous && check(field, form.text, value, reader).problems.isEmpty()
        boxes[field.key] = Suggestion(value, if (sure) Confidence.Sure else Confidence.Unsure)
    }
    for (f in form.fields) if (f.box.required && f.key !in boxes) boxes[f.key] = Suggestion("", Confidence.Missing)
    return Suggestions(boxes, unused)
}
