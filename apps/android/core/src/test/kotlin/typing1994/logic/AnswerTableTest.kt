package typing1994.logic

import java.io.File
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/** The shared table of answers: what does the database say about this entry? See packages/contract/stories/README.md. */
class AnswerTableTest {
    private val cases = Contract.json.parseToJsonElement(File(checkNotNull(System.getProperty("stories")), "answers.json").readText()).jsonArray.map { it.jsonObject }
    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content

    @Test fun `every answer says what stands in the table, and no case is lost`() {
        assertTrue("${cases.size} cases", cases.size >= 25)
        for (answer in listOf("job", "null", "unclear")) assertTrue(answer, cases.any { it.text("gives") == answer })
        for (case in cases) {
            assertTrue(case.text("name"), case.keys.minus("id") == setOf("name", "sent", "answer", "gives", "why"))
            val sent = case.getValue("sent").jsonObject
            assertTrue(case.text("name"), setOf("id", "kind", "shopId", "draftId").containsAll(sent.keys))
            val said = try {
                "job " + cloudAnswer(case.getValue("answer"), sent.text("id"), sent.text("shopId"), Contract.json.decodeFromJsonElement<JobKind>(sent.getValue("kind")), sent["draftId"]?.jsonPrimitive?.content).id
            } catch (_: NoSuchJob) { "null" } catch (_: UnclearAnswer) { "unclear" }
            assertEquals("${case.text("name")}: ${case.text("why")}", if (case.text("gives") == "job") "job ${case.text("id")}" else case.text("gives"), said)
        }
    }
}
