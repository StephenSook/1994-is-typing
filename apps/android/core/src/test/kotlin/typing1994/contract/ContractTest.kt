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

    /** The same list stands in the iPhone app (RulesTests). */
    @Test fun `a time is taken only when the app can read it`() {
        val shop = Recorded.value("requests/guest-shop")
        fun takes(time: String) = problems("GuestShop", shop.with("endsAt", JsonPrimitive(time))).isEmpty()
        for (time in listOf("2027-01-08T20:15:00Z", "2027-01-08T20:15:00.5Z", "2027-01-08T20:15:00.123Z", "2027-01-08T20:15:00.123456Z", "2028-02-29T23:59:59.123456789Z")) {
            assertTrue(time, takes(time))
            java.time.Instant.parse(time)
        }
        for (time in listOf("2027-01-08T20:15Z", "2027-01-08T20:15:00.0123456789Z", "2027-02-29T20:15:00Z", "2027-13-08T20:15:00Z", "2027-01-08T24:00:00Z", "2027-01-08T20:60:00Z", "2027-01-08T20:15:60Z",
            "2027-01-08T20:15:00", "2027-01-08T20:15:00+00:00", "2027-01-08t20:15:00z", "2027-01-08 20:15:00Z", " 2027-01-08T20:15:00Z", "2027-1-8T20:15:00Z", "+12027-01-08T20:15:00Z", "2027-01-08T20:15:00.Z", "2027-01-08T20:15:00,5Z", ""))
            assertTrue(time, !takes(time))
    }

    /** The same list stands in the iPhone app (RulesTests). */
    @Test fun `a number is taken only when every side can count to it`() {
        val typing = Recorded.value("events/box-started")
        fun takes(number: String) = problems("LiveEvent", typing.with("seq", Json.parseToJsonElement(number))).isEmpty()
        for (number in listOf("1", "4.0", "4e2", "9007199254740991")) assertTrue(number, takes(number))
        for (number in listOf("-1", "4.5", "9007199254740992", "9223372036854775807", "9223372036854775808", "1e30", "1e999999999")) assertTrue(number, !takes(number))
    }

    @Test fun `a letter that json cannot hold is not a message`() = assertEquals(null, Contract.liveEventOrNull("{\"t\":"))

    private fun withOneMore(e: JsonElement): List<JsonElement> = when (e) {
        is JsonObject -> listOf(JsonObject(e + ("nobodyKnowsThis" to JsonPrimitive(1)))) +
            e.flatMap { (k, v) -> withOneMore(v).map { JsonObject(e + (k to it)) } }
        is JsonArray -> e.flatMapIndexed { i, v -> withOneMore(v).map { JsonArray(e.toMutableList().apply { set(i, it) }) } }
        else -> emptyList()
    }
}
