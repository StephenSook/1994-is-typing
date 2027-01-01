// The rules of the form on the phone: what is checked, what goes out, and what a record looks like when it is opened.
package typing1994.logic

import java.text.Normalizer
import java.util.Locale
import kotlinx.serialization.Serializable
import typing1994.contract.*

/** One entry of this person. The words stay on this phone, so that "Change it" works after a restart. */
@Serializable data class Mine(
    val id: String, val kind: JobKind, val formId: String, val formVersion: Int,
    /** As the person wrote them. */
    val values: Vals = emptyMap(),
    /** As they go to the old program. */
    val send: Vals = emptyMap(),
    /** Set for a change of a record that was already there. */
    val row: EditsRow? = null,
    /** What the person saw on the old screen when the check could not tell: "there" or "missing". It is a note and changes nothing. */
    val noted: String? = null,
    /** The shop it was written for. It never goes to another one. Null = there was no shop yet. */
    val shopId: String? = null,
    /** The person said No to sending it to the shop of somebody else. It stays here until they send it or throw it away. */
    val held: Boolean = false,
    /**
     * The whole record as it stood when the person opened it. So "Change it" stays a change of that record. It goes when the rights of this
     * person go up, and then "Change it" reads the record again.
     */
    val record: RecordRow? = null,
    /** The last thing the shop said about it, and when. It is never shown as the present state. */
    val last: JobInSnapshot? = null,
    val lastAt: Long? = null,
    /** Its version, its rights, and whether two different things were said. So the next start goes on from there. */
    val mark: Proofs.Mark? = null,
    /** Since when the form could say Saved, with a good receipt beside a picture of the book. Any newer word takes it away. */
    val proven: Long? = null,
    /** The refused entry whose words the person took up again in this one. It makes room for this one in the same step. */
    val replaces: String? = null,
    /** The entry that this one takes back or insists on. So a second tap finds the first try, also under another number. */
    val over: String? = null,
    /** The key of the record that goes away with the entry it takes back, from the preview that the person said yes to. */
    val goneRow: String? = null,
    /** The first entry with these words, and every number under which they may be in a book. Set when they were taken up again. */
    val kin: String? = null,
    val heirs: List<String>? = null,
    /** The order of day, month and year in which the person wrote the dates of `values`. */
    val order: String? = null,
    /** Nobody can read what this phone kept of it. That it is there still counts, and it goes nowhere by itself. */
    val unread: Boolean = false,
) {
    /** The machine had it in its hands, by the last word of the shop. So it can stand in the book, whatever the shop says about its number now. */
    val mayBeTyped get() = last?.state in setOf(JobState.Typing, JobState.Checking, JobState.Saved, JobState.Unsure)
    /** Some shop spoke about it. */
    val known get() = last != null
    /** With the newest thing the shop said, as far as its own evidence agrees with these words. The highest version stays, whatever comes late. */
    fun heard(job: JobInSnapshot, at: Long): Mine {
        var next = Proofs.weigh(mark, job) ?: return this
        // The receipt holds what stands in the book. What stays on this phone is only the word about the entry, and when it was said.
        var word = job.believed(this).copy(receipt = null, receiptTooLarge = null)
        if (mark != null && last != null && mark.version == next.version && last.stateVersion == mark.version && mark.rights == next.rights && !last.unread && last.receiptTooLarge != true && !job.unread && mark.state == job.state) {
            // The same state once more. Another reason, or a receipt that proves it no more, is a second content of one version.
            if (last.reason != word.reason || last.state != JobState.Unsure && word.state == JobState.Unsure) next = next.copy(torn = true)
        }
        if (next.torn && !word.unread) word = neither(word)
        word = word.copy(stateVersion = next.version)
        return if (word == last && next == mark) this else copy(last = word, lastAt = at, mark = next, proven = proven.takeIf { word.state == JobState.Saved })
    }
    /** Only the version and the state of an answer whose receipt nobody can read. The last word stays as it is, but Saved is proven no more by an older one, or by one that another speaks against. */
    fun noted(job: JobInSnapshot) = Proofs.weigh(mark, job)?.let { copy(mark = it, proven = proven.takeIf { _ -> !it.torn && it.version == last?.stateVersion }) } ?: this
    /** The shop does not know this number any more. Its last word stays as what was known, but nothing that comes now is weighed against it. */
    fun ended() = copy(mark = null, proven = null)
    /** What this phone knows already, for a disk that had no room before. */
    fun take(newer: Mine) = if ((newer.mark?.version ?: 0) < (mark?.version ?: 0)) this else copy(last = newer.last, lastAt = newer.lastAt, mark = newer.mark, proven = newer.proven)
    /** The same words under a new number. Nothing that was heard under the old one is about this one. */
    fun begin(id: String, kind: JobKind) = copy(id = id, kind = kind, noted = null, last = null, lastAt = null, mark = null, proven = null)
    /** The right to see the book is gone, and with it what the record held. The person's own words stay. */
    fun letGo() = copy(record = record?.copy(values = emptyMap())).forget()
    /** Of the last word of the shop only the state and its time stay. Its reason can be a line of the old screen. */
    fun forget() = if (last == null || last.receipt == null && last.reason == null) this
        // So that the next answer of the same version counts, and is not one that speaks against this.
        else copy(last = last.copy(receipt = null, reason = null, receiptTooLarge = true))
    /** Only what the person wrote in the form can go back into it, or go out once more. Taking back an entry is no such thing. */
    val mayChange get() = kind == JobKind.Add || kind == JobKind.Edit && row != null
}

/** Goes up with every change of the shop's place. A guest shop is new, so it stands at its first one. */
const val FIRST_PLACE = 1

/** The job that the shop gets. Everything in it stood in the entry before, so sending it twice sends the same. */
fun bodyOf(e: Mine, shopId: String, deviceId: String) = Job(
    id = e.id, deviceId = deviceId, shopId = shopId, placeVersion = FIRST_PLACE, place = Place.Cloud, kind = e.kind,
    formId = e.formId, formVersion = e.formVersion, values = e.send, editsRow = e.row,
)

@Serializable data class DraftEntry(val values: Vals = emptyMap(), val row: RecordRow? = null, val unsure: Set<String> = emptySet(), /** The shop where the record is, or where these words were written. Null = there was none. */ val shopId: String? = null, /** The refused entry whose words these were. */ val replaces: String? = null, /** Set when these words were in an entry before. */ val origin: Origin? = null, /** The order of day, month and year in which the dates are written. */ val order: String? = null) {
    val isEmpty get() = row == null && values.values.none { it.isNotEmpty() }
    /** A change whose record nobody may show any more. Only the boxes are there that the person wrote in. It is read again before it goes out. */
    val isBare get() = row != null && row.values.isEmpty()
    /** The record as it is now, with what the person typed on top. It stays the version that they opened, so the shop can still tell when somebody else changed it. */
    fun readAgain(now: RecordRow, form: Form) = copy(values = asRead(now, form, order) + values, row = now.copy(rowVersion = checkNotNull(row).rowVersion, hash = row.hash))
}

/** The same day in the order of another language. What is not a whole date yet stays as it is, and the check of the box speaks about it. */
fun dateTurned(text: String, from: String?, to: String?): String {
    if (from == null || to == null || from == to) return text
    val parts = text.trim().split(NO_DIGITS)
    return if (parts.size != 3 || parts.any { it.isEmpty() }) text else to.map { parts[from.indexOf(it)] }.joinToString("/")
}
private val NO_DIGITS = Regex("[^0-9]+")

/** Words from before, with their dates in the order of now. */
fun turned(words: Vals, form: Form, from: String?, to: String?): Vals {
    val dates = form.fields.filter { it.kind == FieldKind.Date }.map { it.key }.toSet()
    return words.mapValues { (key, text) -> if (key !in dates) text else dateTurned(text, from, to) }
}
fun DraftEntry.inOrder(form: Form, now: String?) = if (order == now) this else copy(values = turned(values, form, order, now), order = now)

/** The boxes of a record as this person reads them: every date in the order of their language, and not in the one of the old program. */
fun asRead(record: RecordRow, form: Form, order: String?): Vals {
    val dates = form.fields.filter { it.kind == FieldKind.Date }.associateBy { it.key }
    return record.values.mapValues { (key, text) -> dates[key]?.let { dateTurned(text, it.box.date?.order, order) } ?: text }
}
/** Of a change only the boxes stay that the person wrote in. What came out of the book goes. */
fun DraftEntry.letGo(form: Form): DraftEntry {
    val old = row?.takeIf { it.values.isNotEmpty() } ?: return this
    return copy(values = values.filter { (key, text) -> form.fields.find { it.key == key }?.let { differs(text, it, old, form, order) } == true }, row = old.copy(values = emptyMap()))
}

/** Is this another word than the one in the record? Two dates are the same when they are the same day, however they are written. */
private fun differs(typed: String, f: Field, record: RecordRow, form: Form, order: String?): Boolean {
    if (typed == asRead(record, form, order)[f.key].orEmpty()) return false
    if (f.kind != FieldKind.Date) return true
    val now = check(f, form.text, typed, Reader(order)).send
    return now.isNullOrEmpty() || check(f, form.text, record.values[f.key].orEmpty(), Reader(f.box.date?.order)).send != now
}

/** The boxes this draft sends. Of an old record only the changed ones go, so nothing else in it can be touched. */
fun sends(draft: DraftEntry, form: Form, fields: List<Field>): List<Field> = fields.filter { f -> if (draft.isBare) f.key in draft.values else draft.row?.let { differs(draft.values[f.key].orEmpty(), f, it, form, draft.order) } ?: true }

fun checkAll(draft: DraftEntry, form: Form, fields: List<Field>, reader: Reader): Map<String, Checked> =
    sends(draft, form, fields).associate { it.key to check(it, form.text, draft.values[it.key].orEmpty(), reader) }

sealed interface Ready
data class Go(val entry: Mine) : Ready
data class Fix(val key: String) : Ready
data object Same : Ready

/**
 * The first box that the old program needs and that this entry would leave empty. Null = it can be typed.
 * A change of a record sends only some boxes, so there only an emptied one counts.
 */
fun missing(entry: Mine, form: Form): String? = form.fields.filter { it.box.required && form.asks(it) }.find { f ->
    when (entry.kind) {
        JobKind.Add -> entry.send[f.key].isNullOrBlank()
        JobKind.Edit -> entry.send[f.key]?.isBlank() == true
        else -> false
    }
}?.key

/** An entry ready to go, or the first box that needs the person. The shop fills the boxes that nobody is asked for, so they never go out. */
fun ready(draft: DraftEntry, form: Form, fields: List<Field>, checks: Map<String, Checked>, id: String): Ready {
    fields.find { checks[it.key]?.problems?.isNotEmpty() == true }?.let { return Fix(it.key) }
    val values = linkedMapOf<String, String>()
    val send = linkedMapOf<String, String>()
    for (f in sends(draft, form, fields)) {
        val raw = draft.values[f.key].orEmpty()
        // Every box goes out, also an empty one, so that the shop knows that the person left it empty. In the list of words it is nothing.
        send[f.key] = checks.getValue(f.key).send.orEmpty()
        if (raw.isNotBlank() || draft.row != null) values[f.key] = raw
    }
    if (draft.row != null && send.isEmpty()) return Same
    return Go(Mine(id, if (draft.row == null) JobKind.Add else JobKind.Edit, form.id, form.version, values, send, draft.row?.let { EditsRow(it.key, it.rowVersion, it.hash) }, shopId = draft.shopId, record = draft.row, replaces = draft.replaces, order = draft.order))
}

/** Keeps one number for one intent. A second tap on Save sends the same job, a new intent gets a new number. */
class JobNumbers(private val next: () -> String) {
    private var current: String? = null
    fun save(): String = current ?: next().also { current = it }
    fun start(): String = next().also { current = it }
}

// ---------- small helps for the boxes of any learned form ----------

/** Every box that must be filled in, or the first four when there is none. The others wait behind "More". */
fun firstBoxes(fields: List<Field>): List<Field> = fields.filter { it.box.required }.ifEmpty { fields.take(4) }

/** Nobody is asked for a fixed value, or for a key that the program picks. */
private fun Form.asks(field: Field) = field.fixed == null && !isPicked(field.key)
/** The boxes that this person fills. */
fun fieldsFor(form: Form, role: Role) = form.fields.filter { role !in it.hiddenFor && form.asks(it) }

/** A number pad has no slash. So the app puts it in while the person types, and never when they take letters away. */
fun dateTyped(before: String, now: String, order: String): String {
    if (now.length < before.length || now.any { it !in '0'..'9' && it != '/' }) return now
    val sizes = order.map { if (it == 'y') 4 else 2 }
    if ('/' in now && now.split('/').withIndex().any { (i, part) -> i < 2 && part.length < sizes[i] }) return now
    var rest = now.filter { it != '/' }
    val parts = sizes.map { size -> rest.take(size).also { rest = rest.drop(size) } }.filter { it.isNotEmpty() }
    val full = parts.isNotEmpty() && parts.size < 3 && parts.last().length == sizes[parts.size - 1]
    // A digit too many stays, so that the person sees it and the check of the date refuses it.
    return parts.joinToString("/") + if (full) "/" else rest
}

/** Digits of any script as 0 to 9. A Persian or an Arabic keyboard has its own, and the old program does not know them. */
fun latinDigits(text: String) = lettersOf(text).joinToString("") { c ->
    val code = c.codePointAt(0)
    // One that this Android does not know stays as it is, and the check of the box refuses it.
    val digit = if (Character.getType(code) == Character.DECIMAL_DIGIT_NUMBER.toInt()) Character.digit(code, 10) else -1
    if (digit in 0..9) "$digit" else c
}

enum class Keys { Text, Numeric, Phone, Decimal }
/** Which keys the phone shows for a box. A pattern of digits opens the number pad. */
fun keysFor(field: Field): Keys {
    val mask = field.box.mask
    return when {
        field.kind == FieldKind.Number -> if ((field.box.number?.places ?: 0) > 0) Keys.Decimal else Keys.Numeric
        field.kind == FieldKind.Date -> Keys.Numeric
        mask.isNullOrEmpty() || mask.any { it in "AX" } -> Keys.Text
        else -> if (mask.startsWith("(")) Keys.Phone else Keys.Numeric
    }
}

private val YES = mapOf("pt" to "SN", "es" to "SN", "it" to "SN", "en" to "YN", "fr" to "ON", "de" to "JN", "nl" to "JN", "pl" to "TN", "cs" to "AN")
/** True or false when the two choices of a box are yes and no in the old program's language, else null. */
fun yesOrNo(choice: String, field: Field, form: Form): Boolean? {
    val pair = YES[form.oldLanguage.substringBefore('-')] ?: return null
    val first = field.box.choices?.map { it.uppercase(Locale.ROOT).firstOrNull() } ?: return null
    if (first.size != 2 || !pair.all { it in first }) return null
    return choice.uppercase(Locale.ROOT).firstOrNull() == pair[0]
}

private val TWINS = mapOf(
    "\u0142" to "l", "\u0141" to "L", "\u00f8" to "o", "\u00d8" to "O", "\u0111" to "d", "\u0110" to "D", "\u00df" to "ss", "\u00e6" to "ae", "\u00c6" to "AE",
    "\u0153" to "oe", "\u0152" to "OE", "\u0131" to "i", "\u2019" to "'", "\u2018" to "'", "\u2013" to "-", "\u2014" to "-",
)
private val MARKS = Regex("\\p{M}")

/**
 * A plain letter to offer in place of one that this box cannot take. The person still chooses. Only one that the box takes: not every old
 * program takes every plain letter.
 */
fun twinOf(letter: String, field: Field, text: TextRule): String? = plainTwin(letter)?.takeIf { twin -> field.kind == FieldKind.Text && check(field, text, twin).problems.none { it.code == Wrong.Letter } }
private fun plainTwin(letter: String): String? {
    TWINS[letter]?.let { return it }
    val plain = Normalizer.normalize(letter, Normalizer.Form.NFD).replace(MARKS, "")
    return plain.takeIf { it != letter && it.isNotEmpty() && it.all { c -> c in ' '..'~' } }
}

fun replaceAt(value: String, at: Int, by: String) = lettersOf(value).toMutableList().apply { set(at, by) }.joinToString("")

/** A letter without its accent and its case, so that an accent on the phone meets a plain capital in 1994. */
private fun plain(letter: String) = Normalizer.normalize(letter, Normalizer.Form.NFD).replace(MARKS, "").uppercase(Locale.ROOT)
private fun counts(letter: String) = Character.isLetterOrDigit(letter.codePointAt(0))

/** The part of the phone's word that the old program does not have yet. Marks that the old box prints by itself are no letters of the word. */
fun stillToCome(mine: String, typed: String): String {
    val letters = lettersOf(mine)
    var at = 0
    for (old in lettersOf(typed)) {
        if (counts(old)) (at until letters.size).firstOrNull { counts(letters[it]) && plain(letters[it]) == plain(old) }?.let { at = it + 1 }
        else if (at < letters.size && !counts(letters[at])) at++
    }
    return letters.drop(at).joinToString("")
}
