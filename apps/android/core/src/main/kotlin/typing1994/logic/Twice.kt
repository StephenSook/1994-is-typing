// The same words must not go into the book a second time before the person has read that there may be two.
// The same rule as apps/web/src/app/twice.ts.
package typing1994.logic

import kotlinx.serialization.Serializable
import typing1994.contract.JobKind
import typing1994.contract.JobState

/** Where words come from that a person takes up again. */
@Serializable data class Origin(
    /** The first entry with these words. Every later one carries its number. */
    val kin: String,
    /** Every number under which they may be in a book. */
    val heirs: List<String>,
)

/** The old program or the shop said no, or it was taken back. Nothing of it is in the book. */
internal val JobState.isNotIn get() = this in setOf(JobState.Refused, JobState.Conflict, JobState.Undone, JobState.Dropped)

fun originOf(entry: Mine) = Origin(entry.kin ?: entry.id, entry.heirs ?: listOf(entry.id))

/** All entries with the words of this origin. "Keep mine" puts the same words over another change, under a number of its own. */
internal fun List<Mine>.family(kin: String): List<Mine> {
    val own = filter { (it.kin ?: it.id) == kin }
    return own + filter { e -> e.kind == JobKind.Edit && e.kin == null && e.over != null && own.any { it.id == e.over && it.id != e.id } }
}

/** The numbers under which these words may be in the book, or may still get there. One that fell out of the list counts: nobody can say what became of it. */
fun Now.mayBeIn(origin: Origin): List<String> {
    val all = mine.family(origin.kin)
    val missing = (origin.heirs + all.flatMap { it.heirs.orEmpty() }).filter { id -> mine.none { it.id == id } }
    return (all.filterNot { isOut(it.id) }.map { it.id } + missing).distinct()
}
