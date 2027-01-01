package typing1994.logic

import java.io.File
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/** A file with fewer cases than it had is not a file that we agree with. */
private const val CASES = 116

/** The shared table of receipts: may this device say Saved? See packages/contract/stories/README.md. */
class ReceiptTableTest {
    private val cases = Contract.json.parseToJsonElement(File(checkNotNull(System.getProperty("stories")), "receipts.json").readText()).jsonArray.map { it.jsonObject }
    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content

    @Test fun `no case is lost, and none says something that this runner does not know`() {
        assertTrue("${cases.size} cases", cases.size >= CASES)
        assertEquals(cases.size, cases.distinctBy { it.text("name") }.size)
        for (case in cases) {
            assertEquals(case.text("name"), setOf("name", "sent", "job", "headRev", "saved", "why"), case.keys)
            assertTrue(case.text("name"), setOf("kind", "values", "row", "undo").containsAll(case.getValue("sent").jsonObject.keys))
        }
        for (saved in listOf(true, false)) assertTrue(cases.count { it.getValue("saved").jsonPrimitive.boolean == saved } > 15)
    }

    @Test fun `the form, the list, the lock screen and what is kept say the same about every receipt`() {
        val wrong = cases.flatMap { case ->
            val job = Contract.json.decodeFromJsonElement<JobInSnapshot>(case.getValue("job"))
            // The contract refuses the receipt of another job or kind, so no message brings it here. The rule does not take it for evidence either.
            val foreign = job.receipt?.let { it.jobId != job.id || it.kind != job.kind } ?: false
            assertEquals(case.text("name"), foreign, Contract.jobAnswer(case.getValue("job").with("shopId", JsonPrimitive(Recorded.add.shopId))) == null)
            val sent = case.getValue("sent").jsonObject
            val values = sent.getValue("values").jsonObject.mapValues { it.value.jsonPrimitive.content }
            val entry = Mine(job.id, Contract.json.decodeFromJsonElement(sent.getValue("kind")), CUSTOMER.id, CUSTOMER.version, values, values, sent["row"]?.let { Contract.json.decodeFromJsonElement<EditsRow>(it) }, shopId = "s",
                over = sent["undo"]?.jsonObject?.text("targetJobId"), goneRow = sent["undo"]?.jsonObject?.text("goneRowKey"))
            val now = Now(Link.Open, page = Page("s", headRev = case.getValue("headRev").jsonPrimitive.long, jobs = mapOf(job.id to job), power = Power.On, needSnapshot = false), mine = listOf(entry))
            val saved = case.getValue("saved").jsonPrimitive.boolean
            // What is kept is shown with its time, so there a book that this phone has not seen yet is no reason.
            val kept = saved || job.state == JobState.Saved && job.receipt!!.rev > now.page!!.headRev
            listOf(
                "the form" to (now.said(job.id).status.say == Say.Saved == saved),
                "the list" to (now.job(job.id)?.state == JobState.Saved == saved),
                "the lock screen" to (next(LockCard(job.id, JobState.Waiting, 0), now)?.state == JobState.Saved == saved),
                "what is kept" to (entry.heard(job, 1).last?.state == JobState.Saved == kept),
            ).filter { !it.second }.map { "${case.text("name")}: ${it.first} is not $saved. ${case.text("why")}" }
        }
        assertEquals("", wrong.joinToString("\n"))
    }
}
