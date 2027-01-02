package typing1994.contract

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.logic.Times

/** How many of the odd cases are about a schema that this app reads. */
private const val ODD = 300

class ContractTest {
    private val good = listOf("events", "requests", "shapes").flatMap(Recorded::folder)
    private val bad = Recorded.folder("bad")

    @Test fun `there are as many examples as there were on the day this was written`() {
        assertTrue("good ${good.size}", good.size >= 130)
        assertTrue("bad ${bad.size}", bad.size >= 100)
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
        // On the line a saved job is a hint, so it needs no receipt.
        for (key in event.keys - "receipt") assertNotEquals(key, emptyList<Issue>(), problems("LiveEvent", JsonObject(event - key)))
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

    /** The list of the iPhone app (RulesTests), and one rule more: a number is written with digits only (CONTRACT.md, "Units and starting points"). */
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

    /** The list of the iPhone app (RulesTests), and one rule more: a number is written with digits only (CONTRACT.md, "Units and starting points"). */
    @Test fun `a number is taken only when every side can count to it`() {
        val typing = Recorded.value("events/box-started")
        fun takes(number: String) = problems("LiveEvent", typing.with("seq", Json.parseToJsonElement(number))).isEmpty()
        for (number in listOf("1", "2147483647")) assertTrue(number, takes(number))
        for (number in listOf("-1", "4.0", "4e2", "08", "4.5", "2147483648", "9007199254740991", "9223372036854775807", "9223372036854775808", "1e30", "1e999999999")) assertTrue(number, !takes(number))
    }

    /** The same list runs in TypeScript, Rust and Swift. */
    @Test fun `every odd case gets the answer that stands in the file`() {
        val cases = Json.parseToJsonElement(java.io.File(System.getProperty("recorded"), "odd.json").readText()).jsonObject.getValue("cases").jsonArray.map { it.jsonObject }
        var ran = 0
        val wrong = cases.filter { it.getValue("schema").jsonPrimitive.content in SCHEMAS }.filter { case ->
            ran++
            var value = Recorded.value(case.getValue("from").jsonPrimitive.content.removeSuffix(".json"))
            for (path in case["drop"]?.jsonArray.orEmpty()) value = change(value, path.jsonPrimitive.content.split("."), null)
            for ((path, next) in case["set"]?.jsonObject.orEmpty()) value = change(value, path.split("."), written(next))
            problems(case.getValue("schema").jsonPrimitive.content, value).isEmpty() != case.getValue("good").jsonPrimitive.boolean
        }
        assertEquals("", wrong.joinToString("\n") { it.getValue("name").jsonPrimitive.content })
        assertTrue("${cases.size} cases, and $ran here", cases.size >= 505 && ran >= ODD)
    }

    /** The times that all clients share. A new one in the file has to come into this app too. */
    @Test fun `the times are those of the file`() {
        val file = Json.parseToJsonElement(File(System.getProperty("recorded")).resolveSibling("clocks.json").readText()).jsonObject
        assertEquals(file.mapValues { (it.value.jsonPrimitive.double * 1000).toLong() }, mapOf(
            "hereEvery" to Times.HERE_EVERY, "lostAfter" to Times.LOST_AFTER, "askTheRightAfter" to Times.ASK_THE_RIGHT_AFTER, "hideValuesAfter" to Times.HIDE_VALUES_AFTER,
            "questionLimit" to Times.QUESTION_LIMIT, "pictureLimit" to Times.PICTURE_LIMIT, "askOpenEntriesEvery" to Times.ASK_OPEN_ENTRIES_EVERY,
            "firstWait" to Times.FIRST_WAIT, "longestWait" to Times.LONGEST_WAIT,
        ))
        assertEquals(listOf<Long>(500, 1000, 2000, 4000, 8000, 16_000, 30_000, 30_000, 30_000), (1..9).map(Times::waitAfter))
    }

    private fun change(at: JsonElement, path: List<String>, next: JsonElement?): JsonElement {
        val key = path.first()
        fun inner(old: JsonElement?) = if (path.size == 1) next else change(checkNotNull(old) { path }, path.drop(1), next)
        return if (at is JsonArray) JsonArray(at.toMutableList().apply { set(key.toInt(), checkNotNull(inner(get(key.toInt())))) })
            else JsonObject(at.jsonObject.toMutableMap().apply { val made = inner(get(key)); if (made == null) remove(key) else put(key, made) })
    }
    private fun written(next: JsonElement): JsonElement = when {
        next is JsonObject && next.keys == setOf("repeat", "times") -> next.getValue("times").jsonPrimitive.int.let { times ->
            val one = next.getValue("repeat")
            if (one is JsonPrimitive) JsonPrimitive(one.content.repeat(times)) else JsonArray(List(times) { one })
        }
        next is JsonObject -> JsonObject(next.mapValues { written(it.value) })
        next is JsonArray -> JsonArray(next.map(::written))
        else -> next
    }

    private fun withOneMore(e: JsonElement): List<JsonElement> = when (e) {
        is JsonObject -> listOf(JsonObject(e + ("nobodyKnowsThis" to JsonPrimitive(1)))) +
            e.flatMap { (k, v) -> withOneMore(v).map { JsonObject(e + (k to it)) } }
        is JsonArray -> e.flatMapIndexed { i, v -> withOneMore(v).map { JsonArray(e.toMutableList().apply { set(i, it) }) } }
        else -> emptyList()
    }
}
