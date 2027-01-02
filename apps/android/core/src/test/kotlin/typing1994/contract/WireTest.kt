// The one way from text to a value, and the limits of a message: docs/plan/CONTRACT.md, "Units and starting points". odd.json cannot hold these
// cases. The same ones are in packages/contract/test/wire.test.ts, in rust/tests/recorded.rs and in WireTests.swift.
package typing1994.contract

import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Test
import typing1994.logic.Event
import typing1994.logic.Lost
import typing1994.logic.Page
import typing1994.logic.hear

class WireTest {
    private fun taken(text: String) = try { Contract.fromText(text); true } catch (_: SerializationException) { false }

    @Test fun `a number is written with digits only`() {
        for (at in listOf("8.0", "8e0", "8E0", "1e-333", "22.0000000000000001", "2147483647.00000001", "-0", "-0.0", "1e400")) assertEquals(at, false, taken("""{"step":"start","at":$at,"tries":0}"""))
        for (at in listOf("0", "8", "10", "-7", "2147483647")) assertEquals(at, true, taken("""{"step":"start","at":$at,"tries":0}"""))
    }
    @Test fun `the same signs in a text are letters`() {
        assertEquals(true, taken("""{"a":"8.0","b-0":"say \"1e5\", -0 \\","c":["1.5",-7,{"d":"\\\" 2.5 \""}]}"""))
    }
    @Test fun `a picture has at most 61 open entries and 50 settled ones`() {
        val picture = Recorded.value("events/snapshot") as JsonObject
        for ((open, settled, good) in listOf(Triple(61, 0, true), Triple(62, 0, false), Triple(0, 50, true), Triple(0, 51, false), Triple(61, 50, true))) {
            val jobs = List(open) { one("0c6a", it, "waiting", ""","queuePosition":$it""") } + List(settled) { one("1c6a", it, "refused", "") }
            val said = JsonObject(picture + ("jobs" to Contract.fromText(jobs.joinToString(",", "[", "]"))))
            assertEquals("$open open and $settled settled", good, problems("LiveEvent", said).isEmpty())
        }
    }
    private fun one(start: String, i: Int, state: String, more: String) =
        """{"id":"${start}1d8e-3f57-4c9b-8a61-${"$i".padStart(12, '0')}","kind":"add","state":"$state","stateVersion":1$more}"""

    @Test fun `a message has at most 1,048,576 bytes, counted in UTF-8`() {
        fun text(letter: String, bytes: Int) = "\"" + letter.repeat((bytes - 2) / letter.encodeToByteArray().size) + "\""
        assertEquals(listOf(true, false, true, false), listOf(text("x", 1_048_576), text("x", 1_048_577), text("\u00e9", 1_048_576), text("\u00e9", 1_048_578)).map(::taken))
    }
    @Test fun `one odd number makes the whole picture a lost one`() {
        val picture = Recorded.value("events/snapshot").toString()
        val page = Page((Contract.liveEvent(Recorded.value("events/snapshot")) as Snapshot).shopId)
        assertEquals(true, hear(picture, page) is Event)
        assertEquals(Lost, hear(picture.replaceFirst(Regex("\"stateVersion\":([0-9]+)"), "\"stateVersion\":$1.0"), page))
    }
}
