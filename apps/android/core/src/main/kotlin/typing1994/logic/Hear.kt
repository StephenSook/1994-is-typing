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
/** jobs = what it says about the entries. Of one that the contract refuses only the parts that can be read. */
data class Event(val event: LiveEvent, val jobs: List<Hint>, val whole: Boolean) : Heard
/** Nobody can tell what it said, so what is on the screen may be wrong. */
data object Lost : Heard
/** A word about another shop, or from a machine that is over. */
data object NotOurs : Heard

private fun readEvent(value: JsonElement): LiveEvent? = try { Contract.liveEvent(value) } catch (_: NotTheContract) { null }
private fun JsonObject.word(key: String) = (get(key) as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull
private fun JsonObject.version(key: String) = get(key)?.whole?.takeIf { it >= 1 }
internal fun JsonObject.state() = word("state")?.let { said -> JobState.entries.find { JobState.serializer().descriptor.getElementName(it.ordinal) == said } }

/** Its number, and whatever else can be read beside it (rule 17). Null = not even the number. */
private fun hintOf(job: JsonElement): Hint? {
    val id = (job as? JsonObject)?.word("id")?.takeIf(::isUuid) ?: return null
    return Hint(id, JobKind.entries.find { it.name.lowercase() == job.word("kind") }, job.state(), job.version("stateVersion"), job.word("reason"), job.version("queuePosition")?.takeIf { it <= Int.MAX_VALUE }?.toInt(), job.word("targetJobId")?.takeIf(::isUuid))
}

fun hear(text: String, page: Page): Heard {
    val value = try { Contract.fromText(text) } catch (_: SerializationException) { null } ?: return Lost
    readEvent(value)?.let { read ->
        if (read.shopId != page.shopId) return NotOurs
        return Event(read, when (read) { is JobSaid -> listOf(Hint(read.job)); is Snapshot -> read.jobs.map(::Hint); else -> emptyList() }, whole = true)
    }
    val said = value as? JsonObject ?: return Lost
    if (said.word("shopId")?.let { isUuid(it) && it != page.shopId } == true || said.version("fence")?.let { it < page.fence } == true) return NotOurs
    // The same message with nothing of the entries. What is around them has to be right.
    val (found, frame) = when (said.word("t")) {
        "job" -> listOf(said) to JsonObject(said.filterKeys { it in setOf("shopId", "fence", "seq", "t", "headRev") } + mapOf("id" to JsonPrimitive(page.shopId), "kind" to JsonPrimitive("add"), "state" to JsonPrimitive("typing"), "stateVersion" to JsonPrimitive(1)))
        "snapshot" -> (said["jobs"] as? JsonArray ?: return Lost) to JsonObject(said + ("jobs" to JsonArray(emptyList())))
        else -> return Lost
    }
    return Event(readEvent(frame) ?: return Lost, found.map { hintOf(it) ?: return Lost }, whole = false)
}
