package typing1994.logic

import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/** The tests of apps/web/test/phone/backend.test.ts, against a transport that writes down every request. */
@OptIn(ExperimentalCoroutinesApi::class)
class BackendTest {
    private class Asked(val method: String, val url: String, val headers: Map<String, String>, val body: JsonElement?)
    private val asked = mutableListOf<Asked>()
    private val replies = ArrayDeque<suspend () -> Reply>()
    private val add = Recorded.add
    private val session = Contract.DOOR_ASK.read(Recorded.value("requests/door"))
    private val guest = Contract.GUEST.read(Recorded.value("requests/guest-shop"))
    private val job = Recorded.snapshot.jobs.first { it.id == add.id }
    private fun json(j: JobInSnapshot, shop: String = session.shopId) = answerOf(j, shop).toString()
    private val wake = Recorded.value("requests/wake-answer").toString()
    private val row = Recorded.value("shapes/record-row")

    private fun TestScope.api(who: DoorRequest? = session) = Backend(Addresses("https://db.example.org", "publishable", "https://gate.example.org"), { method, url, headers, body ->
        asked += Asked(method, url, headers, body?.let(Contract.json::parseToJsonElement))
        replies.removeFirstOrNull()?.invoke() ?: Reply(200, if (url.endsWith("/wake")) wake else json(job))
    }, backgroundScope, who)
    private fun reply(status: Int, body: Any) { replies += { Reply(status, body.toString()) } }
    private fun calls(end: String) = asked.filter { it.url.endsWith(end) }
    private suspend inline fun <reified E : Throwable> fails(run: () -> Unit): E { try { run() } catch (e: Throwable) { if (e is E) return e; throw e }; throw AssertionError("it was taken") }

    @Test fun `opens a guest shop once and uses its credential for later calls`() = runTest {
        val api = api(null)
        reply(200, Recorded.value("requests/guest-shop"))
        assertEquals(guest, api.openGuestShop())
        assertEquals("https://db.example.org/rest/rpc/open_guest_shop", asked[0].url)
        assertEquals("{}", asked[0].body.toString())
        assertEquals("publishable", asked[0].headers["apikey"])
        assertEquals(job.copy(rights = 1), api.addJob(add.copy(shopId = guest.shopId)))
        val body = asked[1].body!!.jsonObject
        assertEquals(setOf("shop_id", "job", "guest_credential"), body.keys)
        assertEquals(JsonPrimitive(guest.shopId), body["shop_id"])
        assertEquals(JsonPrimitive(guest.guestCredential), body["guest_credential"])
        assertFalse("a credential is never in an address", asked.any { guest.guestCredential in it.url })
    }

    @Test fun `refuses a practice or cross-shop request before contact`() = runTest {
        val api = api()
        fails<NotTheContract> { api.addJob(add.copy(place = Place.Practice)) }
        fails<IllegalStateException> { api.addJob(add.copy(shopId = UUID.randomUUID().toString())) }
        assertTrue(asked.isEmpty())
    }

    @Test fun `reads only checked jobs and rows and reports a sleeping database`() = runTest {
        val api = api()
        assertEquals(job.copy(rights = 1), api.readJob(job.id))
        reply(200, JsonArray(listOf(row)))
        assertEquals(listOf(Contract.ROW.read(row)), api.findRecords("customer", "Maria"))
        reply(200, JsonArray(listOf(row.with("hash", JsonPrimitive("?")))))
        fails<NotTheContract> { api.findRecords("customer", "") }
        reply(200, JsonArray(listOf(row)))
        fails<IllegalStateException> { api.findRecords("another", "") }
        reply(200, json(job.copy(state = JobState.Saved)))
        fails<UnclearAnswer> { api.readJob(job.id) }
        reply(200, "null")
        fails<NoSuchJob> { api.readJob(job.id) }
        reply(200, "{")
        fails<UnclearAnswer> { api.addJob(add) }
        reply(503, """{"code":"DB_UNAVAILABLE","message":"private words"}""")
        val e = fails<Refusal> { api.addJob(add) }
        assertEquals("DB_UNAVAILABLE" to 503, e.code to e.status)
        assertFalse(e.message!!.contains("private"))
    }

    @Test fun `a refusal of an undo keeps its word and no other`() = runTest {
        val api = api()
        suspend fun refused(status: Int, body: String): Refusal { reply(status, body); return fails<Refusal> { api.previewUndo(job.id, 1) } }
        for (word in Refusal.Word.entries) assertEquals(word, refused(409, """{"code":"PT409","details":"${word.text}","message":"private"}""").also { assertFalse(it.message!!.contains("private")) }.word)
        val final = setOf("only_an_add", "not_saved", "changed_later", "cannot_rebuild", "index", "preview_too_large")
        assertEquals(final to setOf("book_moved", "no_preview"), Refusal.Word.entries.partition { it.isFinal }.let { (a, b) -> a.map { it.text }.toSet() to b.map { it.text }.toSet() })
        assertNull(refused(409, """{"code":"PT409","details":"something private"}""").word)
        assertNull(refused(409, """{"code":"PT409","details":{"a":1}}""").word)
        assertNull("only a 409 says it", refused(500, """{"code":"X","details":"not_saved"}""").word)
    }

    @Test fun `an answer about another shop says nothing about the entry`() = runTest {
        val api = api()
        repeat(2) { reply(200, json(job, UUID.randomUUID().toString())) }
        fails<UnclearAnswer> { api.addJob(add) }
        fails<UnclearAnswer> { api.readJob(job.id) }
        reply(200, Contract.json.encodeToJsonElement(JobInSnapshot.serializer(), job))
        fails<UnclearAnswer> { api.readJob(job.id) }
    }

    @Test fun `maps each new request to its named function with the same id`() = runTest {
        val api = api()
        val preview = Contract.PREVIEW.read(Recorded.value("shapes/undo-preview"))
        repeat(2) { reply(200, Recorded.value("shapes/undo-preview")) }
        assertEquals(preview, api.previewUndo(preview.targetJobId, preview.expectedHead))
        fails<IllegalStateException> { api.previewUndo(UUID.randomUUID().toString(), preview.expectedHead) }
        // Not ready yet is no error, and it is one question.
        val before = calls("/preview_undo").size
        reply(200, "null")
        assertNull(api.previewUndo(preview.targetJobId, 4))
        assertEquals(before + 1, calls("/preview_undo").size)
        reply(200, json(job.copy(kind = JobKind.Undo)))
        api.requestUndo(job.id, preview.previewId)
        assertEquals(setOf("shop_id", "request_id", "preview_id", "guest_credential"), calls("/request_undo")[0].body!!.jsonObject.keys)
        reply(200, json(job.copy(kind = JobKind.Edit)))
        api.keepMine(job.id, add.deviceId, 3, "0".repeat(64))
        assertEquals(setOf("shop_id", "request_id", "job_id", "row_version", "seen_hash", "guest_credential"), calls("/keep_mine")[0].body!!.jsonObject.keys)
    }

    @Test fun `checks each door answer with its own status`() = runTest {
        val api = api()
        for ((source, status) in listOf("aws" to 200, "old-pc" to 200, "starting" to 202, "database" to 202, "wait" to 202, "old-app" to 426, "practice" to 503)) {
            val value = Recorded.value("requests/door-answer-$source")
            reply(status, value)
            assertEquals(Contract.DOOR.read(value), api.door())
            reply(403, value)
            assertEquals(403, fails<Refusal> { api.door() }.status)
            reply(if (status == 200) 202 else 200, value)
            fails<IllegalStateException> { api.door() }
        }
        assertEquals(Contract.DOOR_ASK.write(session), calls("/door")[0].body)
    }

    @Test fun `practice is only for guests`() = runTest {
        val api = api(session.copy(guestCredential = null))
        reply(503, Recorded.value("requests/door-answer-practice"))
        fails<IllegalStateException> { api.door() }
    }

    @Test fun `wakes once for each accepted job`() = runTest {
        val api = api()
        listOf(async { api.addJob(add) }, async { api.addJob(add) }).forEach { it.await() }
        api.wake(add.id)
        assertEquals(1, calls("/wake").size)
        api.wake()
        assertEquals(2, calls("/wake").size)
    }

    @Test fun `a missed wake is tried again without adding the job twice`() = runTest {
        val api = api()
        reply(200, json(job))
        replies += { throw OFFLINE }
        assertEquals(job.copy(rights = 1), api.addJob(add))
        runCurrent()
        assertEquals(1, calls("/wake").size)
        advanceTimeBy(1001); runCurrent()
        assertEquals(2, calls("/wake").size)
        assertEquals(1, calls("/add_job").size)
        advanceTimeBy(600_000); runCurrent()
        assertEquals(2, calls("/wake").size)
    }

    @Test fun `a refused wake stops, and a stopped one stays silent`() = runTest {
        val api = api()
        reply(400, "{}")
        fails<Refusal> { api.wake(add.id) }
        advanceTimeBy(60_000); runCurrent()
        assertEquals(1, calls("/wake").size)
        reply(503, "{}")
        fails<Refusal> { api.wake(add.id) }
        api.stopWakes()
        advanceTimeBy(60_000); runCurrent()
        assertEquals(2, calls("/wake").size)
    }

    @Test fun `a late guest reply cannot replace the shop opened last`() = runTest {
        val api = api()
        val finish = CompletableDeferred<Unit>()
        replies += { finish.await(); Reply(200, Recorded.value("requests/guest-shop").with("shopId", JsonPrimitive(UUID.randomUUID().toString())).toString()) }
        val late = async { runCatching { api.openGuestShop() } }
        runCurrent()
        reply(200, Recorded.value("requests/guest-shop"))
        assertEquals(guest, api.openGuestShop())
        finish.complete(Unit)
        assertNotNull(late.await().exceptionOrNull())
        assertEquals(job.copy(rights = 1), api.addJob(add.copy(shopId = guest.shopId)))
    }
}
