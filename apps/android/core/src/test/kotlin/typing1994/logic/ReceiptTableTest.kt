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
private const val CASES = 174

/** The shared table of receipts: may this device say Saved? See packages/contract/stories/README.md. */
class ReceiptTableTest {
    private val cases = Contract.json.parseToJsonElement(File(checkNotNull(System.getProperty("stories")), "receipts.json").readText()).jsonArray.map { it.jsonObject }
    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content

    @Test fun `no case is lost, and none says something that this runner does not know`() {
        assertTrue("${cases.size} cases", cases.size >= CASES)
        assertEquals(cases.size, cases.distinctBy { it.text("name") }.size)
        for (case in cases) {
            assertEquals(case.text("name"), setOf("name", "sent", "job", "headRev", "saved", "why"), case.keys - setOf("hiddenFor", "formWithout", "contract"))
            assertTrue(case.text("name"), setOf("kind", "values", "row", "undo", "restore").containsAll((case["sent"] as? JsonObject)?.keys.orEmpty()))
        }
        for (saved in listOf(true, false)) assertTrue(cases.count { it.getValue("saved").jsonPrimitive.boolean == saved } > 15)
    }

    @Test fun `the whole receipt of each of the five programs is Saved, and without any one of its boxes it is not`() {
        val stories = File(checkNotNull(System.getProperty("stories")))
        val programs = Contract.json.parseToJsonElement(File(stories, "programs.json").readText()).jsonArray.map { it.jsonObject }
        assertEquals(5, programs.distinctBy { it.text("program") }.size)
        for (one in programs) {
            val form = Contract.json.decodeFromString(Form.serializer(), File(stories, "../../../programs/${one.text("program")}/form.json").readText())
            val job = Contract.json.decodeFromJsonElement<JobInSnapshot>(one.getValue("job"))
            val sent = one.getValue("sent").jsonObject.mapValues { it.value.jsonPrimitive.content }
            val entry = Mine(job.id, JobKind.Add, form.id, form.version, sent, sent)
            fun saved(left: String?) = job.receipt!!.let { r -> job.copy(receipt = r.copy(fields = r.fields.filter { it.key != left })) }.proof(entry, form = form) == Proof.Good
            assertEquals(form.fields.size, job.receipt!!.fields.size)
            assertTrue(one.text("program"), saved(null))
            assertEquals(one.text("program"), emptyList<String>(), form.fields.map { it.key }.filter(::saved))
        }
    }

    @Test fun `the form, the list, the lock screen and what is kept say the same about every receipt`() {
        val wrong = cases.flatMap { case ->
            val job = Contract.json.decodeFromJsonElement<JobInSnapshot>(case.getValue("job"))
            // What the contract refuses comes here in no message. The rule does not take it for evidence either.
            assertEquals(case.text("name"), case["contract"]?.jsonPrimitive?.content == "refuses", Contract.jobAnswer(case.getValue("job").with("shopId", JsonPrimitive(Recorded.add.shopId)).with("rightsVersion", JsonPrimitive(1))) == null)
            val saved = case.getValue("saved").jsonPrimitive.boolean
            val head = case.getValue("headRev").jsonPrimitive.long
            fun List<Pair<String, Boolean>>.wrong() = filter { !it.second }.map { "${case.text("name")}: ${it.first} is not $saved. ${case.text("why")}" }
            // Null = nothing was sent from here: this phone shows the entry of another device.
            val sent = case["sent"] as? JsonObject
            val values = sent?.getValue("values")?.jsonObject?.mapValues { it.value.jsonPrimitive.content }.orEmpty()
            val entry = if (sent == null) null else Mine(job.id, Contract.json.decodeFromJsonElement(sent.getValue("kind")), CUSTOMER.id, CUSTOMER.version, values, values, sent["row"]?.let { Contract.json.decodeFromJsonElement<EditsRow>(it) }, shopId = "s",
                over = sent["undo"]?.jsonObject?.text("targetJobId") ?: sent["restore"]?.jsonPrimitive?.content, goneRow = sent["undo"]?.jsonObject?.text("goneRowKey"))
            // The app has its form built in, and that one hides nothing. So another form is asked where the rule is.
            val hides = case["hiddenFor"]?.jsonObject
            val without = case["formWithout"]?.jsonArray?.map { it.jsonPrimitive.content }
            if (hides != null || without != null) {
                val form = CUSTOMER.copy(fields = CUSTOMER.fields.filter { it.key !in without.orEmpty() }.map { f -> f.copy(hiddenFor = hides?.get(f.key)?.let { Contract.json.decodeFromJsonElement<List<Role>>(it) } ?: f.hiddenFor) })
                return@flatMap listOf("the rule" to (job.state == JobState.Saved && job.proof(entry, form = form) == Proof.Good == saved)).wrong()
            }
            // The shop was asked and answers this.
            val book = Book("s", 1).apply { lineOpens(); picture(emptyList(), 1, 1, 1); answer(ask(job.id, 1, 1), job.copy(rights = 1), job.proves(entry), 1) }
            val now = Now(Link.Open, shopId = "s", page = Page("s", headRev = head, power = Power.On, needSnapshot = false), entries = book.all, mayShow = true, mine = listOfNotNull(entry?.copy(facts = book.facts(job.id))))
            if (entry == null) return@flatMap listOf("the list" to (now.job(job.id)?.state == JobState.Saved == saved)).wrong()
            listOf(
                "the form" to (now.said(job.id).status.say == Say.Saved == saved),
                "the list" to (now.job(job.id)?.state == JobState.Saved == saved),
                "the lock screen" to (next(LockCard(job.id, JobState.Waiting, 0), now)?.state == JobState.Saved == saved),
                "what is kept" to (now.mine.single().last?.state == JobState.Saved == saved),
            ).wrong()
        }
        assertEquals("", wrong.joinToString("\n"))
    }
}
