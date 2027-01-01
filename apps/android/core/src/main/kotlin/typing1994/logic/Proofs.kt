// The one book of what this phone heard about the entries of one shop. Every answer goes through it before anything of it is shown or kept:
// a picture, a word of the machine and an answer of the database. The same names as in apps/ios/Kit/Sources/Kit/Phone/Proofs.swift.
package typing1994.logic

import kotlinx.serialization.Serializable
import typing1994.contract.*

data class Proofs(
    val shopId: String,
    /** The highest number of this person's rights that was ever named. Nothing that was said under a lower one counts. 0 = nobody named one yet. */
    val rights: Long = 0,
    val marks: Map<String, Mark> = emptyMap(),
) {
    /** What is known of the last word about one entry. It is kept as one piece, in memory and on the disk. No box of the book is in it. */
    @Serializable data class Mark(
        /** The highest version that was ever named. Nothing below it counts. */
        val version: Long,
        /** The rights of this person when it was said. 0 = nobody knows. */
        val rights: Long = 0,
        /** Two different things were said under that version. Nobody can tell until a higher one comes, also under other rights. */
        val torn: Boolean = false,
        /** What the shop called it. Null = nobody could read it. */
        val state: JobState? = null,
    )

    fun version(id: String): Long = marks[id]?.version ?: 0

    /** Higher rights. Every mark stays, because no version moves with them. Only the receipts that were read before may not be compared any more. */
    fun raise(to: Long) = copy(rights = maxOf(rights, to))
    fun ended(id: String) = copy(marks = marks - id)
    fun note(job: JobInSnapshot): Proofs = weigh(null, job)?.first ?: this
    /** What counts of `old` and `next`, with the book after it. Null = `next` is from before something that was heard already. */
    fun weigh(old: JobInSnapshot?, next: JobInSnapshot): Pair<Proofs, JobInSnapshot>? {
        val said = if (next.rights == 0L) next.copy(rights = rights) else next
        if (said.rights < rights) return null
        val mark = weigh(marks[said.id], said) ?: return null
        val newest = latest(old, said)
        val job = if (newest.torn || mark.torn && !newest.unread) neither(newest) else newest
        return copy(marks = marks + (said.id to if (job.torn) mark.copy(torn = true) else mark)) to job
    }

    companion object {
        /** A late word can take Saved away, but it can never give it. Does this one know of something that `known` does not hold? Nothing of it is kept. */
        fun speaksAgainst(known: Mark, late: JobInSnapshot): Boolean =
            late.stateVersion > known.version || late.stateVersion == known.version && known.state.let { it != null && late.claim != null && late.claim != it }
        /** The mark after one more word. A state belongs to its version whatever the rights are, so two different ones under one version tear it. */
        fun weigh(old: Mark?, next: JobInSnapshot): Mark? {
            val said = next.claim
            if (old == null || old.version < next.stateVersion) return Mark(next.stateVersion, next.rights, next.torn, said)
            if (!next.dark && (old.version > next.stateVersion || next.rights != 0L && next.rights < old.rights)) return null
            val differs = said != null && old.state != null && old.state != said
            return Mark(old.version, maxOf(old.rights, next.rights), old.torn || next.torn || differs, old.state ?: said)
        }
    }
}
