package typing1994.logic

import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/** The tests of apps/web/test/phone/outbox.test.ts. */
@OptIn(ExperimentalCoroutinesApi::class)
class OutboxTest {
    private val shopId = UUID.randomUUID().toString()
    private val job = Recorded.add.copy(shopId = shopId)
    private val next = job.copy(id = UUID.randomUUID().toString())
    private val answer = Recorded.snapshot.jobs.first { it.id == job.id }
    private val sent = mutableListOf<Job>()
    private val read = mutableListOf<String>()
    private val errors = mutableListOf<Exception>()
    private val changes = mutableListOf<Pair<Int, JobInSnapshot?>>()
    /** What happens with the next sends. After these every one is answered well. */
    private val replies = ArrayDeque<suspend (Job) -> JobInSnapshot>()
    private val reads = ArrayDeque<suspend () -> JobInSnapshot>()
    private val store = MemoryLines()

    private fun TestScope.line(online: Boolean = false, store: LineStore = this@OutboxTest.store) = Outbox(
        Delivery(shopId, { sent += it; replies.removeFirstOrNull()?.invoke(it) ?: answer.copy(id = it.id) }, { id, _ -> read += id; reads.removeFirstOrNull()?.invoke() ?: answer }),
        store, backgroundScope, online, StandardTestDispatcher(testScheduler), { n, a -> changes += n to a }, { errors += it },
    )
    private suspend fun fails(run: suspend () -> Unit) { try { run() } catch (_: IllegalStateException) { return } catch (_: NotTheContract) { return }; throw AssertionError("it was taken") }

    @Test fun reload_keeps_the_line() = runTest {
        val first = line()
        replies += { throw OFFLINE }
        first.enqueue(job)
        assertTrue(sent.isEmpty())
        first.setOnline(true)
        assertEquals(listOf(job), sent)
        assertEquals(1, first.count())
        first.close() // the app was killed here
        val second = line()
        assertEquals(1, second.count())
        reads += { throw NoSuchJob() }
        second.setOnline(true)
        assertEquals("it went out once, so the shop is asked first", listOf(job) to listOf(job.id), sent to read)
        advanceTimeBy(1001); runCurrent()
        assertEquals("same number, same job", listOf(job, job), sent)
        assertEquals(0, second.count())
    }

    /** Its mark on the disk is told to the screen first, and that takes a moment too. */
    @Test fun `nothing goes out when the line stops just before the send`() = runTest {
        for (closed in listOf(false, true)) {
            sent.clear()
            val lines = MemoryLines()
            var stop: (() -> Unit)? = null
            lateinit var box: Outbox
            box = Outbox(
                Delivery(shopId, { sent += it; answer }, { _, _ -> throw OFFLINE }), lines, backgroundScope, false, StandardTestDispatcher(testScheduler),
                { _, _ -> stop?.takeIf { lines.steps()[job.id] == Step.Sent }?.invoke() },
            )
            box.enqueue(job)
            stop = { stop = null; if (closed) box.close() else backgroundScope.launch(kotlinx.coroutines.Dispatchers.Unconfined) { box.setOnline(false) } }
            box.setOnline(true)
            assertEquals("the control: it was stopped", null, stop)
            assertTrue("closed $closed", sent.isEmpty())
            assertEquals("it never went out, and that stands on the disk, closed $closed", Step.New, lines.steps()[job.id])
        }
    }

    @Test fun `one attempt at a time, in order, including concurrent taps`() = runTest {
        val line = line()
        listOf(job, job, next).map { launch { line.enqueue(it) } }.forEach { it.join() }
        assertEquals(2, line.count())
        val finish = CompletableDeferred<Unit>()
        replies += { finish.await(); answer }
        val first = async { line.setOnline(true) }
        runCurrent()
        val again = async { line.setOnline(true) }
        runCurrent()
        assertEquals(listOf(job), sent)
        finish.complete(Unit)
        first.await(); again.await()
        assertEquals(listOf(job, next), sent)
        assertEquals(0, line.count())
    }

    @Test fun `same number with another body stops before and after the answer`() = runTest {
        val line = line()
        val other = job.copy(placeVersion = job.placeVersion + 1)
        line.enqueue(job)
        fails { line.enqueue(other) }
        assertTrue(sent.isEmpty())
        line.setOnline(true)
        val reopened = line(online = true)
        reopened.enqueue(job)
        fails { reopened.enqueue(other) }
        assertEquals(1, sent.size)
    }

    @Test fun `asks about the first job with growing delays and wakes on return`() = runTest {
        replies += { throw OFFLINE }
        repeat(2) { reads += { throw OFFLINE } }
        val line = line()
        line.enqueue(job)
        line.setOnline(true)
        assertEquals(1 to 0, sent.size to read.size)
        advanceTimeBy(1001); runCurrent()
        assertEquals("the answer got lost, so it is asked for", 1 to 1, sent.size to read.size)
        advanceTimeBy(1500); runCurrent()
        assertEquals("the second pause is longer", 1, read.size)
        line.setOnline(false)
        advanceTimeBy(60_000); runCurrent()
        assertEquals("nothing goes out without a network", 1 to 1, sent.size to read.size)
        line.setOnline(true)
        assertEquals(2, read.size)
        advanceTimeBy(4001); runCurrent()
        assertEquals("the shop had it all the time", 1 to 0, sent.size to line.count())
    }

    @Test fun `only a matching answer releases the job, and an unclear one is read before it is sent again`() = runTest {
        replies += { answer.copy(id = UUID.randomUUID().toString()) }
        reads += { throw OFFLINE }
        val line = line()
        line.enqueue(job)
        line.setOnline(true)
        assertEquals(1, line.count())
        assertEquals(listOf(job.id), read)
        line.close()
        val reopened = line()
        reopened.setOnline(true)
        assertEquals("it still only reads after a restart", listOf(job.id, job.id), read)
        assertEquals(1, sent.size)
        assertEquals(0, reopened.count())
    }

    @Test fun `rejects practice jobs, jobs of a real old computer and jobs for another shop`() = runTest {
        val line = line(online = true)
        fails { line.enqueue(job.copy(place = Place.Practice)) }
        fails { line.enqueue(job.copy(place = Place.OldPc)) }
        fails { line.enqueue(job.copy(shopId = UUID.randomUUID().toString())) }
        assertEquals(0, line.count())
        assertTrue(sent.isEmpty())
    }

    @Test fun `the open app and the work in the background do not both send`() = runTest {
        val one = line()
        val two = line()
        one.enqueue(job)
        listOf(launch { one.setOnline(true) }, launch { two.setOnline(true) }).forEach { it.join() }
        assertEquals(1, sent.size)
        assertEquals(0, two.count())
    }

    @Test fun `keeps a refused job and sends the rest in order`() = runTest {
        for ((refusal, reason) in listOf(Refusal("WRITE_CONFLICT", null) to "WRITE_CONFLICT", Refusal("23505", 409) to "23505", Refusal(null, 400) to "400")) {
            sent.clear(); errors.clear()
            val store = MemoryLines()
            val line = line(store = store)
            replies += { throw refusal }
            line.enqueue(job); line.enqueue(next)
            line.setOnline(true)
            assertEquals(listOf(job, next), sent)
            assertEquals(1, errors.size)
            assertTrue(read.isEmpty())
            assertEquals(listOf(reason), line.failed().map { it.reason })
            line.enqueue(job)
            assertEquals("a refused job is not sent again by itself", 2, sent.size)
        }
    }

    @Test fun `retries a temporary failure before later jobs`() = runTest {
        for (e in listOf(Refusal(null, 429), Refusal(null, 503), Refusal("DB_UNAVAILABLE", null), Refusal("40001", 409), OFFLINE)) {
            sent.clear()
            val line = line(store = MemoryLines())
            replies += { throw e }
            reads += { throw NoSuchJob() }
            line.enqueue(job); line.enqueue(next)
            line.setOnline(true)
            assertEquals(listOf(job), sent)
            assertEquals(2, line.count())
            advanceTimeBy(1001); runCurrent()
            assertEquals("the shop is asked before anything goes again", listOf(job), sent)
            advanceTimeBy(2001); runCurrent()
            assertEquals(listOf(job, job, next), sent)
            assertTrue(line.failed().isEmpty())
        }
    }

    @Test fun `asks again if even the read returns another job, and sends nothing after it meanwhile`() = runTest {
        replies += { answer.copy(kind = JobKind.Undo) }
        reads += { answer.copy(id = next.id) }
        val line = line()
        line.enqueue(job); line.enqueue(next)
        line.setOnline(true)
        assertEquals(1, read.size)
        assertEquals(listOf(job), sent)
        assertTrue("nobody knows, so it is no failure", line.failed().isEmpty())
        assertEquals(mapOf(job.id to Step.Ask, next.id to Step.New), store.steps())
        advanceTimeBy(1001); runCurrent()
        assertEquals(listOf(job.id, job.id), read)
        assertEquals(listOf(job, next), sent)
        assertEquals(0, line.count())
    }

    @Test fun `keeps damaged and wrong-shop entries out of the send path`() = runTest {
        val other = Contract.JOB.write(job.copy(shopId = UUID.randomUUID().toString())).toString()
        listOf("null", "{", other).forEach(store::raw)
        val line = line()
        line.enqueue(job)
        line.setOnline(true)
        assertEquals(listOf(job), sent)
        assertEquals(listOf("Invalid job", "Invalid job", "Wrong shop"), line.failed().map { it.reason })
        assertEquals(0, line.count())
    }

    @Test fun `sends again when the database never got the job`() = runTest {
        replies += { throw UnclearAnswer("?") }
        reads += { throw NoSuchJob() }
        val line = line()
        line.enqueue(job)
        line.setOnline(true)
        assertEquals(1, line.count())
        assertTrue(line.failed().isEmpty())
        advanceTimeBy(1001); runCurrent()
        assertEquals(listOf(job, job), sent)
        assertEquals(0, line.count())
    }

    @Test fun `keeps the line when the sign-in ran out, whatever code comes with it`() = runTest {
        replies += { throw Refusal("invalid_credential", 401) }
        val line = line()
        line.enqueue(job)
        line.setOnline(true)
        assertEquals(1, line.count())
        assertTrue(line.failed().isEmpty())
    }

    @Test fun `tells what is left after every answer`() = runTest {
        val line = line(online = true)
        line.enqueue(job)
        assertEquals("in the line, on its way, answered", listOf(1 to null, 1 to null, 0 to answer), changes)
        assertTrue(currentTime == 0L)
    }

    @Test fun `an answer with a receipt from somewhere else is no answer`() {
        val saved = Recorded.snapshot.jobs.first { it.state == JobState.Saved }
        val json = { j: JobInSnapshot -> Contract.json.encodeToJsonElement(JobInSnapshot.serializer(), j) }
        assertEquals(saved, cloudAnswer(json(saved), saved.id, saved.kind))
        for (bad in listOf(saved.copy(receipt = saved.receipt!!.copy(place = Place.Practice)), saved.copy(receipt = saved.receipt.copy(jobId = job.id)), saved.copy(receipt = null), saved.copy(stateVersion = 0)))
            assertThrows(UnclearAnswer::class.java) { cloudAnswer(json(bad), saved.id, saved.kind) }
    }
}
