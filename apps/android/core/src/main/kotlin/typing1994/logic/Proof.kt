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
fun JobInSnapshot.proof(entry: Mine?, head: Long? = null, at: Place = Place.Cloud, form: Form = CUSTOMER): Proof {
    val r = receipt
    return when {
        r == null || r.jobId != id || r.kind != kind || r.place != at -> Proof.Open
        entry != null && (entry.id != id || entry.kind != kind) -> Proof.Bad
        !agrees(r, entry, form) -> Proof.Bad
        head != null && r.rev > head -> Proof.Open
        else -> Proof.Good
    }
}

/** What may be believed and kept of a job. Saved without evidence that is good is an open question, and never a success. */
fun JobInSnapshot.believed(entry: Mine?, form: Form = CUSTOMER): JobInSnapshot {
    // "Undone" under the number of this entry, but about another kind of job, is no word about it.
    val wrong = state == JobState.Undone && entry != null && entry.kind != kind
    return if (wrong || state == JobState.Saved && proof(entry, form = form) != Proof.Good) copy(state = JobState.Unsure) else this
}

/** Nobody signs in on this phone yet: everybody has the credential of a guest. Whoever brings a sign-in brings the role with the form. */
private val ROLE = Role.Guest
/** A box may be kept from this person only when the form keeps this very role from it, and the one that names the record never is. */
private fun Form.mayHide(key: String) = key != rowKey.box && field(key)?.hiddenFor?.contains(ROLE) == true

/**
 * Does the receipt agree with itself and with the form, and with the whole entry that this phone sent? The rules stand in docs/plan/CONTRACT.md,
 * under "The key of a record in a receipt". today = the form as it is now.
 */
internal fun agrees(r: ReceiptView, entry: Mine?, today: Form = CUSTOMER): Boolean {
    if (r.kind == JobKind.Restore) return entry == null || r.sameAsRev?.toString() == entry.over
    if (r.kind != JobKind.Add && r.kind != JobKind.Edit && r.kind != JobKind.Undo) return true
    // Without the form of the entry nobody knows which file and which record it was about.
    val form = today.takeIf { entry == null || it.id == entry.formId && it.version == entry.formVersion } ?: return false
    if (r.file != form.file) return false
    val rows = if (r.rowsBefore == null || r.rowsAfter == null) null else r.rowsAfter - r.rowsBefore
    if (r.kind == JobKind.Undo) return rows == -1L && (entry == null || r.targetJobId == entry.over && r.goneRowKey == entry.goneRow)
    fun right(b: ReceiptField): Boolean {
        val box = form.field(b.key) ?: return false
        if (b.key == form.rowKey.box) return namesItsRecord(b, r, form)
        return proves(b, form) && (r.kind == JobKind.Edit || box.fixed == null || b.asked == box.fixed)
    }
    val there = r.fields.map { it.key } + r.hidden
    // A new record tells of every box. A change tells of one at least, or says that it is about a part that this person cannot see.
    val whole = if (r.kind == JobKind.Add) form.fields.all { it.key in there } else r.restricted == true || r.fields.any { it.key != form.rowKey.box }
    if (!whole || there.distinct().size != there.size || rows != null && rows != (if (r.kind == JobKind.Add) 1L else 0L)) return false
    return r.fields.all(::right) && r.hidden.all(form::mayHide) && (entry == null || isOf(r, entry, form))
}

/** What this phone sent needs its whole evidence, unless the box is hidden from this person now. */
private fun isOf(r: ReceiptView, entry: Mine, form: Form): Boolean {
    if (entry.send.isEmpty() || entry.kind == JobKind.Edit && (entry.row == null || r.changedRowKey != entry.row.key)) return false
    // It was looked at before if this box may be hidden. A box that left the form is a part that this person cannot see.
    fun same(key: String, value: String) = key in r.hidden || r.restricted == true && form.field(key) == null || r.fields.any { it.key == key && it.asked == value }
    if (!entry.send.all { (key, value) -> same(key, value) }) return false
    // Any box of a new record that nobody sent was filled by the program, with the key, or by the database: with a fixed value, or with an empty
    // text, because the box was hidden from this person when the entry was taken. What the form hides today says nothing about that time.
    return entry.kind == JobKind.Edit || r.fields.all { it.key in entry.send || form.isPicked(it.key) || it.asked == "" || form.field(it.key)?.fixed != null }
}
