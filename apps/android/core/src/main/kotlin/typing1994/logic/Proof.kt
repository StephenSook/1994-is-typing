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
fun JobInSnapshot.believed(entry: Mine?): JobInSnapshot = if (state == JobState.Saved && proof(entry) != Proof.Good) copy(state = JobState.Unsure) else this

/** Do its boxes agree with themselves, and with the entry that this phone sent? Boxes that the machine filled by itself may stand there too. */
internal fun agrees(r: ReceiptView, entry: Mine?): Boolean {
    if (r.kind != JobKind.Add && r.kind != JobKind.Edit) return true
    val form = if (entry == null) CUSTOMER else formOf(entry)
    if (r.rowsBefore != null && r.rowsAfter != null && r.rowsAfter != r.rowsBefore + if (r.kind == JobKind.Add) 1 else 0) return false
    // A box that stands there twice says two things, and nobody can tell which one is in the file.
    if (r.fields.distinctBy { it.key }.size != r.fields.size) return false
    // For this role some boxes can be taken out. What is left must not speak against itself, and a box that was sent is never one of them.
    if (!r.hidden && r.fields.isEmpty() || !r.fields.all { if (r.hidden) !contradicts(it, form) else proves(it, form) }) return false
    if (entry == null) return true
    if (entry.send.isEmpty() || !entry.send.all { (key, value) -> r.fields.any { it.key == key && it.asked == value && proves(it, form) } }) return false
    // In a new record a box that the person saw and left empty stays empty.
    return entry.kind != JobKind.Add || r.fields.none { it.key !in entry.send && !isEmpty(it, form) && isThePersons(it, form) }
}

private fun isEmpty(b: ReceiptField, form: Form?) = listOfNotNull(b.asked, b.shown, b.found).all { agrees("", it, form.field(b.key)) }
/** A box that the form does not show to this role is filled by the machine. One that the form does not have at all is not. */
private fun isThePersons(b: ReceiptField, form: Form?) = form.field(b.key)?.let { Role.Guest !in it.hiddenFor } ?: true
