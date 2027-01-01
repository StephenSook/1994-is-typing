// The one decision about Saved. The form, the list, the lock screen, the history and everything on the disk ask only here.
// The same questions as apps/ios/Kit/Sources/Kit/Phone/Proof.swift.
package typing1994.logic

import typing1994.contract.*

/** What the evidence behind a "saved" is worth. */
enum class Proof {
    /** It is the receipt of this very entry. */
    Good,
    /** It speaks against the words that were sent. Nobody can say what is in the book. */
    Bad,
    /** There is none yet: the receipt is not there, it is about something else, or it is from after the book that this phone has seen. */
    Open,
}

/**
 * Whose job, which kind, which place, which revision, and every box. entry = what this phone sent, null for a job that is not its own.
 * head = the revision of the book in the picture of now, null for what is kept and only shown with its time.
 */
fun JobInSnapshot.proof(entry: Mine?, head: Long? = null, at: Place = Place.Cloud): Proof {
    val r = receipt
    return when {
        r == null || r.jobId != id || r.kind != kind || r.place != at -> Proof.Open
        entry != null && (entry.id != id || entry.kind != kind) -> Proof.Bad
        !agrees(r, entry) -> Proof.Bad
        head != null && r.rev > head -> Proof.Open
        else -> Proof.Good
    }
}

/** What may be believed and kept of a job. Saved without evidence that is good is an open question, and never a success. */
fun JobInSnapshot.believed(entry: Mine?): JobInSnapshot {
    // "Undone" under the number of this entry, but about another kind of job, is no word about it.
    val wrong = state == JobState.Undone && entry != null && entry.kind != kind
    return if (wrong || state == JobState.Saved && proof(entry) != Proof.Good) copy(state = JobState.Unsure) else this
}

/**
 * Does the receipt agree with itself, and with the whole entry that this phone sent? The rules stand in docs/plan/CONTRACT.md, under
 * "The key of a record in a receipt".
 */
internal fun agrees(r: ReceiptView, entry: Mine?): Boolean {
    if (r.kind == JobKind.Undo) return entry == null || takesBack(r, entry)
    if (r.kind != JobKind.Add && r.kind != JobKind.Edit) return true
    val form = if (entry == null) CUSTOMER else formOf(entry)
    if (r.rowsBefore != null && r.rowsAfter != null && r.rowsAfter != r.rowsBefore + if (r.kind == JobKind.Add) 1 else 0) return false
    // A box that stands there twice says two things, and nobody can tell which one is in the file.
    if (r.fields.distinctBy { it.key }.size != r.fields.size) return false
    val key = form?.rowKey?.box
    if (r.kind == JobKind.Add && key != null && form.rowKey.picked && r.fields.none { it.key == key }) return false
    // For this role some boxes can be taken out. What is left must not speak against itself, and a box that was sent is never one of them.
    if (!r.hidden && r.fields.isEmpty()) return false
    if (!r.fields.all { if (key != null && it.key == key) namesItsRecord(it, r, form) else if (r.hidden) !contradicts(it, form) else proves(it, form) }) return false
    return entry == null || isOf(r, entry, form)
}

private fun isOf(r: ReceiptView, entry: Mine, form: Form?): Boolean {
    // Without the form of the entry nobody knows which file and which record it was about.
    if (form == null || r.file != form.file || entry.send.isEmpty()) return false
    fun same(key: String, value: String) = r.fields.any { it.key == key && it.asked == value && proves(it, form) }
    fun isHidden(key: String) = r.hidden && r.fields.all { it.key != key || it.asked == null && it.shown == null && it.found == null }
    if (!entry.send.all { (key, value) -> same(key, value) }) return false
    if (entry.kind == JobKind.Edit) return entry.row != null && r.changedRowKey == entry.row.key
    val (box, picked) = form.rowKey
    if (r.changedRowKey == null || !picked && box != null && r.changedRowKey != entry.send[box]) return false
    // In a new record the database fills the boxes with a fixed value, and any other box was filled by nobody that we know of.
    return form.fields.all { f -> f.fixed == null || same(f.key, f.fixed) || isHidden(f.key) } &&
        r.fields.all { it.key in entry.send || form.field(it.key)?.fixed != null || form.isPicked(it.key) || isHidden(it.key) }
}

/** Undone is said of this wish only when the right entry and the right record are gone, and one row less is there. */
private fun takesBack(r: ReceiptView, entry: Mine): Boolean =
    r.file == formOf(entry)?.file && r.targetJobId == entry.over && r.goneRowKey == entry.goneRow && r.rowsBefore != null && r.rowsAfter == r.rowsBefore - 1
