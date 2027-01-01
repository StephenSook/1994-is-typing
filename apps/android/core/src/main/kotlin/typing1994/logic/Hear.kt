// Reads one message of the live line, entry by entry. A bad part is never thrown away in silence, because what stands on the screen could
// then stay wrong: docs/plan/CONTRACT.md, "Reading the live line". The same steps as apps/web/src/phone/hear.ts.
package typing1994.logic

import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import typing1994.contract.*

sealed interface Heard
/** An entry in it that nobody can read is there as a mark that nobody can tell: `unread`. */
data class Event(val event: LiveEvent, val whole: Boolean) : Heard
/** Nobody can tell what it said, so what is on the screen may be wrong. */
data object Lost : Heard
/** A word about another shop, or from a machine that is over. */
data object NotOurs : Heard

private fun readEvent(value: JsonElement): LiveEvent? = try { Contract.liveEvent(value) } catch (_: NotTheContract) { null }
private fun JsonObject.word(key: String) = (get(key) as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull
private fun JsonObject.version(key: String) = get(key)?.whole?.takeIf { it >= 1 }
/** The server says that the receipt did not fit, so nobody can tell. It counts like an entry that nobody could read. */
private fun JobInSnapshot.noRoom() = receiptTooLarge == true

/**
 * What is left of an entry that nobody can read: its number, and that nobody can tell. The state and its version are kept whenever both can be read,
 * also when the receipt beside them is missing, too large or damaged. Without them it never goes back behind a version that was known.
 */
private fun noWord(job: JsonObject, page: Page): JobInSnapshot? {
    val id = job.word("id")?.takeIf(::isUuid) ?: return null
    val old = page.jobs[id]
    val kind = old?.kind ?: JobKind.entries.find { it.name.lowercase() == job.word("kind") } ?: JobKind.Add
    val version = job.version("stateVersion")
    val named = version?.let { job.state() }
    return JobInSnapshot(id, kind, JobState.Unsure, if (named != null) version else maxOf(1, old?.stateVersion ?: 0, page.omitted[id] ?: 0, page.proofs.version(id), version ?: 0), unread = true, named = named)
}
internal fun JsonObject.state() = word("state")?.let { said -> JobState.entries.find { JobState.serializer().descriptor.getElementName(it.ordinal) == said } }
/** One picture named an entry twice, and not both can be read. The higher version stays, and two different states under one version tear it. */
private fun both(mark: JobInSnapshot, other: JobInSnapshot) = when {
    mark.stateVersion < other.stateVersion -> mark.copy(stateVersion = other.stateVersion, named = other.claim, torn = other.torn)
    mark.stateVersion > other.stateVersion || other.claim == null && !other.torn -> mark
    mark.claim == null && !mark.torn -> mark.copy(named = other.claim, torn = other.torn)
    else -> mark.copy(torn = mark.torn || other.torn || mark.claim != other.claim)
}

fun hear(text: String, page: Page): Heard {
    val value = try { Contract.fromText(text) } catch (_: SerializationException) { null }
    if (value == null) return Lost
    val read = readEvent(value)
    val noRoom = read is JobSaid && read.job.noRoom() || read is Snapshot && read.jobs.any { it.noRoom() }
    if (read != null && (!noRoom || read.shopId != page.shopId)) return if (read.shopId == page.shopId) Event(read, whole = true) else NotOurs
    val said = value as? JsonObject ?: return Lost
    if (said.word("shopId")?.let { isUuid(it) && it != page.shopId } == true || said.version("fence")?.let { it < page.fence } == true) return NotOurs
    if (said.word("t") == "job") {
        val mark = noWord(said, page) ?: return Lost
        // The same message with nothing of the entry but the mark. What is around it has to be right.
        val frame = JsonObject(said.filterKeys { it in setOf("shopId", "fence", "seq", "t", "headRev") } + mapOf(
            "id" to JsonPrimitive(mark.id), "kind" to JsonPrimitive("add"), "state" to JsonPrimitive("unsure"), "stateVersion" to JsonPrimitive(mark.stateVersion),
        ))
        val job = readEvent(frame) as? JobSaid ?: return Lost
        return Event(job.copy(kind = mark.kind, unread = true, named = mark.named), whole = noRoom)
    }
    val jobs = said["jobs"] as? JsonArray
    if (said.word("t") != "snapshot" || jobs == null) return Lost
    val frame = readEvent(JsonObject(said + ("jobs" to JsonArray(emptyList())))) as? Snapshot ?: return Lost
    val marks = linkedMapOf<String, JobInSnapshot>()
    val good = mutableListOf<JobInSnapshot>()
    for (one in jobs) {
        val alone = readEvent(JsonObject(said + ("jobs" to JsonArray(listOf(one))))) as? Snapshot
        if (alone != null && alone.jobs.none { it.noRoom() }) { good += alone.jobs; continue }
        val mark = (one as? JsonObject)?.let { noWord(it, page) } ?: return Lost
        marks[mark.id] = marks[mark.id]?.let { both(it, mark) } ?: mark
    }
    // A damaged copy takes away what stands beside it, but never the highest version that was named.
    for (job in good) marks[job.id]?.let { marks[job.id] = both(it, job) }
    return Event(frame.copy(jobs = good.filter { it.id !in marks } + marks.values), whole = noRoom)
}
