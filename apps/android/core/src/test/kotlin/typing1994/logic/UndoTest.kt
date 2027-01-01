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
    private lateinit var line: Line
    private lateinit var hands: CoroutineScope

    private fun ready(head: Long) = Reply(200, Contract.PREVIEW.write(UndoPreview(UUID.randomUUID().toString(), id, head, emptyList(), 0, guest.endsAt)).toString())
    private fun no(word: String) = Reply(409, """{"code":"PT409","details":"$word"}""")
    private val head get() = line.news.value.page!!.headRev

    private suspend fun TestScope.called(url: String, body: String?): Reply {
        val said = Contract.json.parseToJsonElement(body ?: "null")
        return when (url.substringAfterLast('/')) {
            "open_guest_shop" -> Reply(200, Contract.GUEST.write(guest).toString())
            "door" -> door()
            "end_guest_session" -> none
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
            else -> throw OFFLINE
        }
    }
    /** A phone in its shop, with the first picture. */
    private fun TestScope.phone() {
        val keep = MemoryKeep()
        val safe = object : Safe { override fun seal(plain: String) = plain; override fun open(sealed: String) = sealed; override fun forget() = Unit }
        hands = CoroutineScope(backgroundScope.coroutineContext + SupervisorJob())
        line = Line(Addresses("https://db.example.org", "k", "https://gate.example.org"), Session(keep, safe, { start + currentTime }, keep::store) { Recorded.add.deviceId }, Recorded.form, SCCV, backgroundScope,
            { _, url, _, body -> called(url, body) }, { url, p, ears -> FakeWire(url, p, ears).also { wires += it } }, { start + currentTime }, { UUID.randomUUID().toString() }, disk = StandardTestDispatcher(testScheduler))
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
    private fun TestScope.pass(seconds: Long) { advanceTimeBy(seconds * 1000); runCurrent() }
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
        for (word in listOf("only_an_add", "not_saved", "changed_later", "cannot_rebuild")) {
            questions.clear()
            preview = { n, _ -> if (n == 1) none else no(word) }
            val going = tap()
            pass(2)
            assertTrue(word, going.why() is UndoCannot)
            pass(60)
            assertEquals(word, listOf(0L, 2), questions)
        }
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
        door = { Reply(404, "") }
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

    @Test fun `away from the screen it asks nothing, and then goes on`() = runTest {
        phone()
        val going = tap()
        pass(3)
        line.inFront(false)
        pass(500)
        assertEquals("the two minutes stand still", listOf(0L, 2) to listOf(0L), questions to rings)
        assertFalse(going.isCompleted)
        line.inFront(true)
        runCurrent()
        assertEquals(listOf(0L, 2, 503) to listOf(0L, 503), questions to rings)
        pass(116)
        assertFalse(going.isCompleted)
        pass(1)
        assertTrue(going.why() is UndoSlow)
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
}
