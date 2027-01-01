package typing1994.logic

import java.util.UUID
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/**
 * The one book of what was heard: versions, torn marks and rights, through a rise of the rights and through a start after the app was closed.
 * The same cases as apps/ios/Kit/Tests/KitTests/ProofsTests.swift.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ProofsTest : TwoShops() {
    /** One phone with one entry that the shop has, and the pictures that it hears. */
    private inner class Here(private val scope: TestScope) {
        private val servers = Servers()
        val one = entry()
        var phone = Phone(scope, servers); private set
        private var seq = 1L
        init { begin(); phone.line.post(one); scope.settle(); picture(other(JobState.Waiting, 1)) }
        private fun begin() { phone.line.setOnline(true); phone.line.look(); if (!phone.now.shop) phone.line.again(); scope.settle(2_000) }
        val said get() = phone.says(one.id)
        val mark get() = phone.now.mine.first { it.id == one.id }.mark
        val sent get() = servers.given.size
        /** damaged = its receipt does not arrive under its name, so nobody can read this job. */
        fun picture(job: JobInSnapshot, rights: Long = 1, damaged: Boolean = false) {
            seq++
            val said = Contract.EVENT.write(Recorded.snapshot.copy(shopId = phone.now.shopId!!, seq = seq, headRev = 41, eventNo = 200 + seq, rightsVersion = rights, jobs = listOf(job))).toString()
            phone.wires.last().ears.message(if (damaged) said.replace("\"receipt\":{", "\"receit\":{") else said)
            scope.settle(0)
        }
        /** A message that got lost. */
        fun skip() { seq += 1 }
        /** One word about the entry on the line, and no picture. */
        fun says(job: JobInSnapshot, damaged: Boolean = false) {
            seq++
            val word = JobSaid(phone.now.shopId!!, Recorded.snapshot.fence, seq, "job", job.id, job.kind, job.state, job.stateVersion, headRev = 41, reason = job.reason, receipt = job.receipt)
            val said = Contract.EVENT.write(word).toString()
            phone.wires.last().ears.message(if (damaged) said.replace("\"receipt\":{", "\"receit\":{") else said)
            scope.settle(0)
        }
        /** The shop is asked, and it has no such job. */
        fun none() {
            servers.jobs.clear()
            scope.launch { try { phone.line.ask(one.id) } catch (_: NoSuchJob) { } }
            scope.settle(0)
        }
        /** The app ends and starts again, with what is on the disk and nothing else. */
        fun restart(change: (MemoryKeep) -> Unit = {}) {
            change(phone.keep)
            val stop = phone.stop()
            phone.kill()
            phone = Phone(scope, servers, stop)
            seq = 0
            begin()
        }
        fun good(version: Long = 4) = saved(phone.now.mine.first { it.id == one.id }, version)
        fun other(state: JobState, version: Long = 4) = JobInSnapshot(one.id, JobKind.Add, state, version, queuePosition = 0.takeIf { state == JobState.Waiting })
    }

    @Test fun `two words under one version stay unclear also under newer rights`() {
        for (closed in listOf(false, true)) runTest {
            val here = Here(this)
            here.picture(here.good())
            assertEquals("the control", Say.Saved, here.said)
            here.picture(here.other(JobState.Undone))
            assertEquals(Say.Unsure, here.said)
            if (closed) here.restart()
            here.picture(here.good(), 2)
            assertEquals("the rights say nothing about which one was right", Say.Unsure, here.said)
            if (closed) { here.restart(); here.picture(here.good(), 2) }
            assertEquals(Say.Unsure, here.said)
            here.picture(here.good(5), 2)
            assertEquals("only a higher version settles it", Say.Saved, here.said)
        }
    }
    /** Of an entry whose receipt is missing, too large or damaged, the state and its version still count. */
    @Test fun `a state counts also beside a receipt that nobody can read`() {
        for (closed in listOf(false, true)) for (rights in listOf(1L, 2L)) runTest {
            val here = Here(this)
            here.picture(here.good())
            if (closed) here.restart()
            here.picture(here.other(JobState.Undone).copy(receiptTooLarge = true), rights)
            assertEquals("another state under the same version", Say.Unsure, here.said)
            if (closed) here.restart()
            here.picture(here.good(), rights)
            assertEquals("only a higher version settles it", Say.Unsure, here.said)
            here.picture(here.good(5), rights)
            assertEquals(Say.Saved, here.said)
        }
    }
    @Test fun `a receipt may become readable again under the same version`() {
        for (closed in listOf(false, true)) runTest {
            val here = Here(this)
            here.picture(here.good(), damaged = true)
            assertEquals(Say.Unsure to JobState.Saved, here.said to here.mark?.state)
            if (closed) here.restart()
            here.picture(here.good())
            assertEquals(Say.Saved, here.said)
            here.picture(here.other(JobState.Undone).copy(receiptTooLarge = true))
            assertEquals(Say.Unsure, here.said)
        }
    }
    /** After a message that got lost a new picture is asked for. Until it comes, the old picture still lists the entry. */
    @Test fun `a word that nobody can read is kept also before the next picture`() = runTest {
        val here = Here(this)
        here.picture(here.other(JobState.Checking, 3))
        here.skip()
        here.says(here.good(4), damaged = true)
        assertEquals(4L, here.mark?.version)
        here.restart()
        assertEquals("on the disk too", 4L, here.mark?.version)
    }
    /** The shop has no such job, so nothing that was heard under this number counts any more, and the number can begin again. */
    @Test fun `no such job ends the history of a number`() {
        for (closed in listOf(false, true)) runTest {
            val here = Here(this)
            here.picture(here.good(5))
            assertEquals("the control", Say.Saved, here.said)
            here.none()
            assertEquals(Say.Unsure, here.said)
            assertNull(here.mark)
            if (closed) here.restart()
            here.picture(here.good(1))
            assertEquals("closed=$closed", Say.Saved, here.said)
            assertEquals(1L, here.mark?.version)
        }
    }
    @Test fun `a state is compared across rights`() {
        for (closed in listOf(false, true)) runTest {
            val here = Here(this)
            here.picture(here.good())
            if (closed) here.restart()
            here.picture(here.other(JobState.Undone), 2)
            assertEquals(Say.Unsure, here.said)
        }
    }
    /** The same receipt can look different to this person now. */
    @Test fun `a receipt is compared only under the same rights`() {
        val one = entry()
        fun said(rights: Long, change: (ReceiptView) -> ReceiptView = { it }) = saved(one).let { it.copy(rights = rights, receipt = change(it.receipt!!)) }
        val book = Proofs("shop")
        val (a, first) = book.weigh(null, said(1))!!
        assertFalse("another order is the same receipt", a.weigh(first, said(1) { it.copy(fields = it.fields.reversed()) })!!.second.torn)
        val (b, next) = a.raise(2).weigh(first, said(2) { it.copy(fields = it.fields.dropLast(1), hidden = listOf(it.fields.last().key)) })!!
        assertEquals(Triple(false, JobState.Saved, 1), Triple(next.torn, next.state, next.receipt!!.hidden.size))
        assertNull("from before the rights of now", b.weigh(next, said(1)))
        val (c, both) = b.weigh(next, said(2))!!
        assertTrue("under the same rights the two speak against each other", both.torn)
        assertEquals(Proofs.Mark(4, 2, true, JobState.Saved), c.marks[one.id])
    }
    @Test fun `the highest rights hold after a restart`() = runTest {
        val here = Here(this)
        here.picture(here.other(JobState.Waiting, 2), 3)
        here.restart()
        here.picture(here.good(), 2)
        assertNotEquals("a picture from before the newest rights", Say.Saved, here.said)
        here.picture(here.good(), 3)
        assertEquals(Say.Saved, here.said)
    }
    @Test fun `a copy that cannot be read takes no newer state away`() = runTest {
        val here = Here(this)
        here.picture(here.good(6))
        here.picture(here.good(5), damaged = true)
        assertEquals(6L, here.mark?.version)
        here.restart()
        here.picture(here.other(JobState.Undone, 5))
        assertNotEquals("older than what was heard", Say.Undone, here.said)
        here.picture(here.good(7))
        assertEquals(Say.Saved, here.said)
    }
    /** What was true before a wait is asked again after it. */
    @Test fun `after a wait only the entry as it is now counts`() = runTest {
        val here = Here(this)
        here.picture(here.other(JobState.Unsure, 2))
        val before = here.phone.now.mine.single()
        val turn = here.phone.now.turn
        assertEquals("the control", before.id, here.phone.line.still(before, turn)?.id)
        here.picture(here.good())
        assertEquals(Say.Saved, here.said)
        assertNull("it is saved by now", here.phone.line.still(before, turn))
        val now = here.phone.now.mine.single()
        here.picture(here.good(), rights = 2)
        assertTrue(runCatching { here.phone.line.still(now, turn) }.exceptionOrNull() is kotlinx.coroutines.CancellationException)
    }
    /** Two phones can send one draft. The shop answers with the job that came first, and this entry goes on under that number. */
    @Test fun `an entry is followed under the number that came first`() {
        val keep = MemoryKeep()
        val session = Session(keep, safe, { start }, keep::store, { UUID.randomUUID().toString() }, form)
        session.enter(shopA)
        val one = entry().copy(shopId = shopA.shopId)
        session.keep(one)
        session.intoLine(one, shopA.shopId, incomplete = false)
        val first = UUID.randomUUID().toString()
        session.finish(shopA.shopId, keep.store(shopA.shopId).first()!!.n, one.id, JobInSnapshot(first, JobKind.Add, JobState.Waiting, 1, queuePosition = 0), start)
        assertEquals(listOf(Triple(first, JobState.Waiting, one.send)), session.mine().map { Triple(it.id, it.last?.state, it.send) })
        assertEquals(0 to 0, session.waiting().size to keep.store(shopA.shopId).count())
    }
    @Test fun `an entry that nobody can read stays and takes no other with it`() = runTest {
        val here = Here(this)
        here.picture(here.good())
        val damaged = UUID.randomUUID().toString()
        here.restart { keep -> keep.all["mine"] = JsonArray(Json.parseToJsonElement(keep.all.getValue("mine")).jsonArray + Json.parseToJsonElement("""{"id":"$damaged","kind":7}""")).toString() }
        here.picture(here.good())
        assertEquals(2, here.phone.now.mine.size)
        assertEquals(Say.Saved to Say.Unsure, here.said to here.phone.says(damaged))
        assertEquals("it goes nowhere by itself", 1, here.sent)
    }
}
