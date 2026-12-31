package typing1994.contract

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ContractTest {
    private val good = listOf("events", "requests", "shapes").flatMap(Recorded::folder)
    private val bad = Recorded.folder("bad")

    @Test fun `there are as many examples as there were on the day this was written`() {
        assertTrue("good ${good.size}", good.size >= 92)
        assertTrue("bad ${bad.size}", bad.size >= 33)
    }

    @Test fun `every shape has an example`() = assertEquals(SCHEMAS.keys, good.map { it.schema }.toSet())

    @Test fun `every good example is accepted`() = good.forEach { e -> assertEquals(e.file.name, emptyList<Issue>(), problems(e.schema, e.value)) }

    @Test fun `every bad example is refused`() = bad.forEach { e -> assertNotEquals(e.file.name, emptyList<Issue>(), problems(e.schema, e.value)) }

    /** The field is put into every object of every example. A record of values takes any name, so it gets a number instead of text. */
    @Test fun `an unknown key is refused wherever it stands`() {
        var tried = 0
        for (e in good) for (changed in withOneMore(e.value)) {
            tried++
            assertNotEquals("${e.file.name}: $changed", emptyList<Issue>(), problems(e.schema, changed))
        }
        assertTrue("tried $tried", tried >= 209)
    }

    @Test fun `a missing key is refused unless the contract says it may be missing`() {
        val event = Recorded.value("events/job-saved").jsonObject
        for (key in event.keys) assertNotEquals(key, emptyList<Issue>(), problems("LiveEvent", JsonObject(event - key)))
    }

    /** What the app reads into its own types goes out again exactly as it came. */
    @Test fun `what the app reads it writes back the same`() {
        var read = 0
        for (e in good) {
            val type = TYPES[e.schema] ?: continue
            read++
            assertEquals(e.file.name, e.value, type.roundTrip(e.value))
        }
        assertTrue("read $read", read >= 60)
    }

    @Test fun `text is no number and a fraction is no count`() {
        val event = Recorded.value("events/box-started")
        assertNotEquals(emptyList<Issue>(), problems("LiveEvent", event.with("seq", JsonPrimitive("4"))))
        assertNotEquals(emptyList<Issue>(), problems("LiveEvent", event.with("seq", JsonPrimitive(4.5))))
        assertNotEquals(emptyList<Issue>(), problems("LiveEvent", event.with("seq", JsonNull)))
        assertEquals(emptyList<Issue>(), problems("LiveEvent", event.with("seq", JsonPrimitive(4))))
    }

    @Test fun `a letter that json cannot hold is not a message`() = assertEquals(null, Contract.liveEventOrNull("{\"t\":"))

    private fun withOneMore(e: JsonElement): List<JsonElement> = when (e) {
        is JsonObject -> listOf(JsonObject(e + ("nobodyKnowsThis" to JsonPrimitive(1)))) +
            e.flatMap { (k, v) -> withOneMore(v).map { JsonObject(e + (k to it)) } }
        is JsonArray -> e.flatMapIndexed { i, v -> withOneMore(v).map { JsonArray(e.toMutableList().apply { set(i, it) }) } }
        else -> emptyList()
    }
}
