package typing1994.logic

import java.io.File
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/** How many cases are about an answer. */
private const val ANSWERED = 9

/** The shared table of previews: what does an answer of preview_undo say? See packages/contract/stories/README.md. */
class PreviewTableTest {
    private val cases = Contract.json.parseToJsonElement(File(checkNotNull(System.getProperty("stories")), "previews.json").readText()).jsonArray.map { it.jsonObject }
    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content

    @Test fun `every answer says what stands in the table, and no case is lost`() = runTest {
        // The cases with "refused" are about the words that a person reads after a no. This test is about the answer itself.
        val answered = cases.filter { "answer" in it }
        assertTrue("${cases.size} cases, ${answered.size} with an answer", cases.size >= 20 && answered.size >= ANSWERED)
        assertEquals(setOf("making", "preview", "unclear"), answered.map { it.text("gives") }.toSet())
        for (case in answered) {
            val shop = Recorded.add.shopId
            val asked = case.getValue("asked").jsonObject
            val client = Backend(Addresses("https://db.invalid", "publishable", "https://gate.invalid"), { _, _, _, _ -> Reply(200, case.getValue("answer").toString()) }, backgroundScope, DoorRequest(1, shop, shop))
            val said = try {
                if (client.previewUndo(asked.text("target_job_id"), asked.getValue("expected_head").jsonPrimitive.long) == null) "making" else "preview"
            } catch (_: UnclearAnswer) { "unclear" } catch (_: NotTheContract) { "unclear" } catch (_: IllegalStateException) { "unclear" }
            assertEquals("${case.text("name")}: ${case.text("why")}", case.text("gives"), said)
        }
    }
}
