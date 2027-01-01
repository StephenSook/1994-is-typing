package typing1994.logic

import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.async
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/** The phone waits for the preview of an undo. The same cases as apps/ios/Kit/Tests/KitTests/UndoTests.swift; those of the form are in UndoFormTest of the app. */
@OptIn(ExperimentalCoroutinesApi::class)
class UndoTest {
    private val guest = Contract.GUEST.read(Recorded.value("requests/guest-shop"))
    private val start = Instant.parse(guest.endsAt).toEpochMilli() - 3_600_000
    private val id = Recorded.add.id
    private val wires = mutableListOf<FakeWire>()
    private val none = Reply(200, "null")
    /** The answer to each question. It gets the number of the question, from 1 on, and the head that was asked with. */
    private var preview: suspend (Int, Long) -> Reply = { _, _ -> none }
    private var wake: suspend () -> Reply = { Reply(200, """{"state":"on"}""") }
    private var door: () -> Reply = { Reply(200, Contract.DOOR.write(Contract.DOOR.read(Recorded.value("requests/door-answer-aws")).copy(endsAt = guest.endsAt)).toString()) }
    /** When something was asked, in seconds after the tap, and with which head. */
    private val questions = mutableListOf<Long>()
    private val heads = mutableListOf<Long>()
    private val rings = mutableListOf<Long>()
    private var under = 0
    private var most = 0
    private var tapped = 0L
    private var counts = false
    /** How long the phone slept, without any timer. */
    private var slept = 0L
    private var inSight = true
    private lateinit var line: Line
    private lateinit var hands: CoroutineScope

    private fun of(head: Long, gone: List<RowChange> = goes(), endsAt: String = guest.endsAt, target: String = id) = UndoPreview(UUID.randomUUID().toString(), target, head, gone, 0, endsAt)
    private fun said(preview: UndoPreview) = Reply(200, Contract.PREVIEW.write(preview).toString())
    private fun ready(head: Long) = said(of(head))
    private val wishes = mutableListOf<String>()
    private fun no(word: String) = Reply(409, """{"code":"PT409","details":"$word"}""")
    private val head get() = line.news.value.page!!.headRev

    private suspend fun TestScope.called(url: String, body: String?): Reply {
        val said = Contract.json.parseToJsonElement(body ?: "null")
        return when (url.substringAfterLast('/')) {
            "open_guest_shop" -> Reply(200, Contract.GUEST.write(guest).toString())
            "door" -> door()
            "end_guest_shop" -> none
            // What the machine told of it.
            "read_job" -> saved.find { it.id == said.jsonObject.getValue("job_id").jsonPrimitive.content }?.let { Reply(200, answerOf(it, guest.shopId).toString()) } ?: throw OFFLINE
            "wake" -> if (!counts) Reply(200, """{"state":"on"}""") else {
                assertFalse("the bell is rung for no job", "jobId" in said.jsonObject && said.jsonObject.getValue("jobId").toString() != "null")
                rings += (currentTime - tapped) / 1000
                wake()
            }
            "preview_undo" -> {
                questions += (currentTime - tapped) / 1000
                heads += said.jsonObject.getValue("expected_head").jsonPrimitive.long
                most = maxOf(most, ++under)
                try { preview(questions.size, heads.last()) } finally { under-- }
            }
            "add_job" -> Reply(200, answerOf(JobInSnapshot(id, JobKind.Add, JobState.Waiting, 1, queuePosition = 0), guest.shopId).toString())
            "request_undo" -> said.jsonObject.getValue("request_id").jsonPrimitive.content.let { wishes += it; Reply(200, answerOf(JobInSnapshot(it, JobKind.Undo, JobState.Waiting, 1, queuePosition = 0), guest.shopId).toString()) }
            else -> throw OFFLINE
        }
    }
    /** A phone in its shop, with the first picture. */
    private fun TestScope.phone() {
        val keep = MemoryKeep()
        val safe = object : Safe { override fun seal(plain: String) = plain; override fun open(sealed: String) = sealed; override fun forget() = Unit }
        hands = CoroutineScope(backgroundScope.coroutineContext + SupervisorJob())
        line = Line(Addresses("https://db.example.org", "k", "https://gate.example.org"), Session(keep, safe, { start + currentTime + slept }, keep::store, { Recorded.add.deviceId }, Recorded.form), Recorded.form, SCCV, backgroundScope,
            { _, url, _, body -> called(url, body) }, { url, p, ears -> FakeWire(url, p, ears).also { wires += it } }, { start + currentTime + slept }, { UUID.randomUUID().toString() }, seen = { inSight }, disk = StandardTestDispatcher(testScheduler))
        line.listOpen(backgroundScope)
        line.look()
        runCurrent()
        wires.last().say(Recorded.snapshot)
        runCurrent()
        assertEquals(Link.Open, line.news.value.link)
        counts = true
    }
    private fun TestScope.tap(): Deferred<UndoPreview?> {
        if (questions.isEmpty()) tapped = currentTime
        return hands.async { line.previewUndo(id) }.also { runCurrent() }
    }
    /** The machine says now and then that it is there, as the real one does. */
    private fun TestScope.pass(seconds: Long) {
        for (i in 1..seconds) {
            advanceTimeBy(1000); runCurrent()
            val page = line.news.value.page
            if (i % 10 == 0L && inSight && line.news.value.link == Link.Open && page?.needSnapshot == false) { wires.last().say(HereSaid(guest.shopId, page.fence, page.seq + 1, "here")); runCurrent() }
        }
    }
    private suspend fun Deferred<UndoPreview?>.why() = try { await(); null } catch (e: Exception) { e }

    @Test fun `not ready and then there`() = runTest {
        phone()
        preview = { n, head -> if (n < 3) none else ready(head) }
        val going = tap()
        assertEquals(listOf(0L) to listOf(0L), questions to rings)
        assertFalse(going.isCompleted)
        pass(4)
        assertEquals(id, going.await()!!.targetJobId)
        pass(60)
        assertEquals("nothing goes on after it", listOf(0L, 2, 4) to listOf(0L), questions to rings)
    }

    @Test fun `one that is there at once rings nobody`() = runTest {
        phone()
        preview = { _, head -> ready(head) }
        assertEquals(head, tap().await()!!.expectedHead)
        assertEquals(listOf(0L) to emptyList<Long>(), questions to rings)
    }

    @Test fun `never ready stops after two minutes, and a new tap asks again`() = runTest {
        phone()
        val going = tap()
        pass(119)
        assertFalse(going.isCompleted)
        pass(1)
        assertTrue(going.why() is UndoSlow)
        pass(60)
        assertEquals((0L until 120 step 2).toList(), questions)
        assertEquals((0L until 120 step 10).toList(), rings)
        preview = { _, head -> ready(head) }
        assertEquals(id, tap().await()!!.targetJobId)
    }

    @Test fun `a question without an answer does not outlive the two minutes`() = runTest {
        phone()
        val gate = CompletableDeferred<Unit>()
        preview = { _, head -> gate.await(); ready(head) }
        val going = tap()
        pass(119)
        assertEquals("never two at once", listOf(0L), questions)
        assertFalse(going.isCompleted)
        pass(1)
        assertTrue(going.why() is UndoSlow)
        gate.complete(Unit)
        pass(10)
        assertEquals("a late answer changes nothing", listOf(0L), questions)
        assertTrue(going.why() is UndoSlow)
    }

    @Test fun `the next question comes two seconds after the answer`() = runTest {
        phone()
        val gate = CompletableDeferred<Unit>()
        preview = { n, _ -> if (n == 1) gate.await(); none }
        tap()
        pass(7)
        assertEquals(listOf(0L) to emptyList<Long>(), questions to rings)
        gate.complete(Unit)
        runCurrent()
        pass(4)
        assertEquals(listOf(0L, 9, 11) to listOf(7L), questions to rings)
        assertEquals(1, most)
    }

    @Test fun `a ring that fails or says wait is rung again`() = runTest {
        phone()
        val said = mutableListOf(Reply(503, ""), Reply(200, """{"state":"wait"}"""), Reply(200, """{"state":"off"}"""), Reply(200, """{"state":"starting"}"""))
        wake = { said.removeFirstOrNull() ?: throw OFFLINE }
        preview = { _, head -> if (rings.size > 5) ready(head) else none }
        val going = tap()
        pass(52)
        assertEquals(id, going.await()!!.targetJobId)
        assertEquals(listOf(0L, 10, 20, 30, 40, 50), rings)
    }

    @Test fun `a ring that never answers holds nothing up`() = runTest {
        phone()
        wake = { CompletableDeferred<Reply>().await() }
        tap()
        pass(10)
        assertEquals(listOf(0L, 2, 4, 6, 8, 10) to listOf(0L, 10), questions to rings)
    }

    @Test fun `the book moves, and the next question has the new head`() = runTest {
        phone()
        val first = head
        preview = { _, head -> if (head == first) no("book_moved") else ready(head) }
        val going = tap()
        assertFalse(going.isCompleted)
        wires.last().say((Recorded.event("job-typing") as JobSaid).copy(seq = 2, headRev = first + 1))
        assertEquals(first + 1, head)
        pass(2)
        assertEquals(first + 1, going.await()!!.expectedHead)
        assertEquals(listOf(first, first + 1), heads)
        assertTrue(rings.isEmpty())
    }

    @Test fun `a lost call and a broken server are not the end`() = runTest {
        phone()
        preview = { n, head -> when (n) { 1 -> throw OFFLINE; 2 -> Reply(503, ""); else -> ready(head) } }
        val going = tap()
        pass(4)
        assertEquals(id, going.await()!!.targetJobId)
        assertEquals(listOf(0L, 2, 4), questions)
    }

    @Test fun `each refusal ends it at once`() = runTest {
        phone()
        for (word in listOf("only_an_add", "not_saved", "changed_later", "cannot_rebuild", "index", "preview_too_large")) {
            questions.clear()
            preview = { n, _ -> if (n == 1) none else no(word) }
            val going = tap()
            pass(2)
            assertTrue(word, going.why() is UndoCannot)
            pass(60)
            assertEquals(word, listOf(0L, 2), questions)
        }
    }

    @Test fun `being made and no longer there are asked about again`() = runTest {
        phone()
        preview = { n, head -> when (n) { 1 -> Reply(200, """{"state":"pending"}"""); 2 -> no("no_preview"); else -> ready(head) } }
        val going = tap()
        pass(4)
        assertEquals(id, going.await()!!.targetJobId)
        assertEquals(listOf(0L, 2, 4), questions)
    }

    @Test fun `another error is the same as before`() = runTest {
        phone()
        preview = { _, _ -> no("a_word_from_later") }
        assertEquals(409, (tap().why() as Refusal).status)
        assertEquals(listOf(0L), questions)
    }

    @Test fun `stopped, it ends at once, and a late preview is thrown away`() = runTest {
        phone()
        val gate = CompletableDeferred<Unit>()
        preview = { _, head -> gate.await(); ready(head) }
        val going = tap()
        line.stopUndo()
        runCurrent()
        assertNull(going.await())
        // The next tap begins anew, and the end of the first one does not touch it.
        preview = { n, head -> if (n < 3) none else ready(head) }
        val next = tap()
        gate.complete(Unit)
        runCurrent()
        assertFalse(next.isCompleted)
        assertEquals(listOf(0L, 0), questions)
        pass(2)
        assertEquals(id, next.await()!!.targetJobId)
    }

    @Test fun `the end of the shop stops it, and so does another shop`() = runTest {
        phone()
        val going = tap()
        door = { Reply(410, "") }
        line.again()
        runCurrent()
        assertEquals(Link.Ended, line.news.value.link)
        assertNull(going.await())
        pass(60)
        assertEquals(listOf(0L), questions)
        assertTrue(tap().why() is IllegalStateException)
    }

    @Test fun `delete everything stops it`() = runTest {
        phone()
        val going = tap()
        line.deleteAccount {}
        runCurrent()
        assertNull(going.await())
        pass(60)
        assertEquals(listOf(0L), questions)
    }

    /**
     * Two minutes are two minutes on the clock: Q5 in PLAN.md and docs/plan/CONTRACT.md name a time and no pause. Until now this test
     * expected that the time stands still while the app is hidden.
     */
    @Test fun `away from the screen it asks nothing, and the two minutes go on`() = runTest {
        phone()
        val going = tap()
        pass(3)
        line.inFront(false)
        pass(57)
        assertEquals(listOf(0L, 2) to listOf(0L), questions to rings)
        line.inFront(true)
        pass(59)
        assertEquals(listOf(0L, 2) + (60L until 120 step 2), questions)
        assertFalse(going.isCompleted)
        pass(1)
        assertTrue(going.why() is UndoSlow)
    }

    @Test fun `two minutes end also while the app is hidden`() = runTest {
        phone()
        val going = tap()
        line.inFront(false)
        pass(120)
        assertTrue(going.isCompleted && going.why() is UndoSlow)
        assertEquals(listOf(0L) to listOf(0L), questions to rings)
    }

    /** The phone slept, and no timer ran. */
    @Test fun `whoever comes back too late is told so, and nobody is asked`() = runTest {
        phone()
        val going = tap()
        line.inFront(false)
        slept = 121_000
        line.inFront(true)
        runCurrent()
        assertTrue(going.isCompleted && going.why() is UndoSlow)
        assertEquals(listOf(0L) to listOf(0L), questions to rings)
    }

    @Test fun `an answer to a hidden phone rings nobody and shows nothing`() = runTest {
        phone()
        for (there in listOf(true, false)) {
            questions.clear(); rings.clear()
            val gate = CompletableDeferred<Unit>()
            preview = { n, head -> if (n == 1) gate.await(); if (there || n > 1) ready(head) else none }
            val going = tap()
            line.inFront(false)
            gate.complete(Unit)
            runCurrent()
            assertFalse(going.isCompleted)
            assertTrue("a hidden phone rings nobody", rings.isEmpty())
            line.inFront(true)
            runCurrent()
            assertEquals(id, going.await()!!.targetJobId)
            assertEquals(2, questions.size)
        }
    }

    @Test fun `an answer after the two minutes is too late`() = runTest {
        phone()
        val gate = CompletableDeferred<Unit>()
        preview = { _, head -> gate.await(); ready(head) }
        val going = tap()
        slept = 120_000
        gate.complete(Unit)
        runCurrent()
        assertTrue(going.isCompleted && going.why() is UndoSlow)
        assertTrue(rings.isEmpty())
    }

    @Test fun `every lost call is only not yet, until the two minutes end`() = runTest {
        phone()
        preview = { n, _ -> if (n % 2 == 1) throw OFFLINE else Reply(500 + n % 5, "") }
        val going = tap()
        pass(119)
        assertFalse(going.isCompleted)
        assertEquals(60, questions.size)
        pass(1)
        assertTrue(going.why() is UndoSlow)
    }

    /** The app slept, and the socket still looks well. */
    @Test fun `after a sleep the waiting goes on only with the new picture`() = runTest {
        phone()
        val going = tap()
        inSight = false; line.inFront(false); line.look()
        pass(20)
        inSight = true; line.look(); line.inFront(true)
        pass(4)
        assertEquals("the head that it knows may be old", listOf(0L) to listOf(0L), questions to rings)
        assertTrue(wires.last().sent.any { "need_snapshot" in it })
        preview = { _, head -> ready(head) }
        val first = head
        wires.last().say(Recorded.snapshot.copy(seq = 2, headRev = first + 1, eventNo = Recorded.snapshot.eventNo + 1))
        pass(2)
        assertEquals(first + 1, going.await()!!.expectedHead)
        assertEquals(listOf(first, first + 1), heads)
    }

    @Test fun `away and back during a question asks no second one`() = runTest {
        phone()
        val gate = CompletableDeferred<Unit>()
        preview = { _, head -> gate.await(); ready(head) }
        val going = tap()
        line.inFront(false)
        line.inFront(true)
        pass(5)
        assertEquals(listOf(0L) to 1, questions to most)
        gate.complete(Unit)
        runCurrent()
        assertEquals(id, going.await()!!.targetJobId)
    }

    @Test fun `two taps are one waiting`() = runTest {
        phone()
        preview = { n, head -> if (n < 3) none else ready(head) }
        val one = tap()
        val other = tap()
        pass(4)
        assertEquals(one.await(), other.await())
        assertEquals(listOf(0L, 2, 4), questions)
        assertEquals(1, most)
    }

    // ---------- the yes ----------

    private var saved = emptyList<JobInSnapshot>()
    /** With an entry of this phone in the shop, so that there is something to take back. */
    private fun TestScope.posted() {
        phone()
        counts = false
        val entry = Mine(id, JobKind.Add, Recorded.form.id, Recorded.form.version, mapOf("name" to "Maria"), allBoxes("name" to "MARIA"))
        line.post(entry)
        pass(1)
        saved = listOf(JobInSnapshot(id, JobKind.Add, JobState.Saved, 9, receipt = receiptFor(entry, head)))
        wires.last().say(Recorded.snapshot.copy(seq = 2, eventNo = Recorded.snapshot.eventNo + 1, jobs = saved))
        pass(1)
        counts = true
    }
    private suspend fun no(preview: UndoPreview) { assertTrue(try { line.undo(preview); null } catch (e: Exception) { e } is OldPreview) }

    @Test fun `a yes goes out only while the preview stands`() = runTest {
        posted()
        val good = of(head)
        no(good.copy(expectedHead = head - 1))
        no(good.copy(endsAt = Instant.ofEpochMilli(start + currentTime).toString()))
        no(good.copy(targetJobId = UUID.randomUUID().toString()))
        for (nothing in listOf(emptyList(), goes(emptyMap()), goes(mapOf("name" to "")), goes(key = "8"))) no(good.copy(gone = nothing))
        // A new picture is on its way.
        inSight = false; line.look(); slept += 10_000; inSight = true; line.look()
        no(good)
        wires.last().say(Recorded.snapshot.copy(seq = 3, eventNo = Recorded.snapshot.eventNo + 2, jobs = saved)); runCurrent()
        assertEquals(emptyList<String>(), wishes)
        val wish = line.undo(good)
        assertEquals(listOf(wish), wishes)
    }

    /** The contract refuses an empty list. A record without a word is never a question to say yes to. */
    @Test fun `without a row to see there is no question`() = runTest {
        phone()
        preview = { _, head -> said(of(head, emptyList())) }
        assertTrue(tap().why() is NotTheContract)
        questions.clear()
        for (nothing in listOf(goes(emptyMap()), goes(mapOf("name" to "")))) {
            preview = { _, head -> said(of(head, nothing)) }
            val going = tap()
            pass(119)
            assertFalse(going.isCompleted)
            pass(1)
            assertTrue(going.why() is UndoSlow)
        }
    }

    @Test fun `a preview for a book that moved on its way, or whose time is over, is not shown`() = runTest {
        phone()
        val first = head
        preview = { n, head ->
            if (n == 1) wires.last().say((Recorded.event("job-typing") as JobSaid).copy(seq = 2, headRev = first + 1))
            if (n == 2) said(of(head, endsAt = Instant.ofEpochMilli(start + currentTime).toString())) else ready(head)
        }
        val going = tap()
        pass(2)
        assertFalse(going.isCompleted)
        pass(2)
        assertEquals(first + 1, going.await()!!.expectedHead)
        assertTrue(rings.isEmpty())
    }
}
