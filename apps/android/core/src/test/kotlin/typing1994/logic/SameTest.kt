package typing1994.logic

import java.time.Instant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/**
 * The rules that the page and both phones share: when an entry may be called saved, and when it went out.
 * The same cases as apps/ios/Kit/Tests/KitTests/SameTests.swift.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class SameTest {
    private val form = CUSTOMER
    private val shop = Contract.GUEST.read(Recorded.value("requests/guest-shop"))
    private val start = Instant.parse(shop.endsAt).toEpochMilli() - 3_600_000
    private val keep = MemoryKeep()
    private val safe = object : Safe {
        override fun seal(plain: String) = plain.reversed()
        override fun open(sealed: String) = sealed.reversed()
        override fun forget() = Unit
    }
    private val wires = mutableListOf<FakeWire>()
    private val asked = mutableListOf<String>()
    private val answers = mutableMapOf<String, suspend (String) -> Reply>()

    private fun TestScope.line(): Line {
        val now = { start + currentTime }
        return Line(
            Addresses("https://db.example.org", "k", "https://gate.example.org"), Session(keep, safe, now, keep::store) { Recorded.add.deviceId }, form, SCCV, backgroundScope,
            { _, url, _, body -> url.substringAfterLast('/').let { asked += it; answers[it]?.invoke(body.orEmpty()) ?: throw OFFLINE } },
            { url, p, ears -> FakeWire(url, p, ears).also { wires += it } }, now, { java.util.UUID.randomUUID().toString() }, disk = StandardTestDispatcher(testScheduler),
        )
    }
    private fun say(job: JobInSnapshot?) = Reply(200, if (job == null) "null" else Contract.json.encodeToString(JobInSnapshot.serializer(), job))
    private fun server() {
        answers["open_guest_shop"] = { Reply(200, Contract.GUEST.write(shop).toString()) }
        answers["door"] = { Reply(200, Contract.DOOR.write(Contract.DOOR.read(Recorded.value("requests/door-answer-aws")).copy(endsAt = shop.endsAt)).toString()) }
        answers["wake"] = { Reply(200, """{"state":"on"}""") }
        answers["read_job"] = { say(null) }
        answers["add_job"] = { body -> Contract.JOB.read(Contract.json.parseToJsonElement(body).jsonObject.getValue("job")).let { say(JobInSnapshot(it.id, it.kind, JobState.Waiting, 1, queuePosition = 0)) } }
    }
    private fun entry(name: String = "ANN", id: String = Recorded.add.id) = Mine(id, JobKind.Add, form.id, form.version, mapOf("name" to name), mapOf("name" to name, "postcode" to "13010000", "state" to "SP", "group" to "N"))
    private fun box(key: String, value: String) = ReceiptField(key, value, value, value)
    private fun saved(entry: Mine = entry(), version: Long = 4) = JobInSnapshot(
        entry.id, JobKind.Add, JobState.Saved, version,
        receipt = ReceiptView(entry.id, Place.Cloud, JobKind.Add, 41, "aws", "CADCLI.DBF", 22, 23, 9000, entry.send.map { (k, v) -> box(k, v) } + box("code", "7"), false),
    )
    private fun JobInSnapshot.with(change: ReceiptView.() -> ReceiptView) = copy(receipt = receipt!!.change())
    private val undone = JobInSnapshot(entry().id, JobKind.Add, JobState.Undone, 5)
    private fun picture(seq: Long, head: Long, vararg jobs: JobInSnapshot) = wires.last().say(Recorded.snapshot.copy(shopId = shop.shopId, seq = seq, headRev = head, eventNo = 100 + seq, jobs = jobs.toList()))
    private fun news(seq: Long, job: JobInSnapshot) = wires.last().say(JobSaid(shop.shopId, Recorded.snapshot.fence, seq, "job", job.id, job.kind, job.state, job.stateVersion, headRev = 41, receipt = job.receipt))
    private fun Line.says(id: String = entry().id) = news.value.said(id).status.say
    private fun TestScope.settle(ms: Long = 1) { advanceTimeBy(ms); runCurrent() }
    private fun TestScope.ends(line: Line) { answers["door"] = { Reply(404, "") }; line.again(); settle(); assertEquals("the control", Link.Ended, line.news.value.link) }
    /** The phone sent its entry, the shop has it, and then the app was closed. */
    private fun TestScope.before() { server(); line().run { post(entry()); settle(); assertTrue(news.value.line.isEmpty()); close() } }

    // ---------- before the first picture ----------

    @Test fun `an answer from before the first picture is asked again when the picture leaves the entry out`() = runTest {
        for (head in listOf(41L, 43L)) {
            keep.clear(); before()
            answers["read_job"] = { say(saved()) }
            val line = line()
            line.look(); settle()
            line.read(entry().id); settle()
            assertEquals("the control: the shop said saved", JobState.Saved, line.news.value.answers[entry().id]?.state)
            assertNotEquals("and there is no picture yet", Say.Saved, line.says())
            val gate = CompletableDeferred<Unit>()
            answers["read_job"] = { gate.await(); say(undone) }
            picture(1, head)
            assertNotEquals(Say.Saved, line.says())
            gate.complete(Unit); settle()
            assertEquals(Say.Undone, line.says())
            line.close()
        }
    }

    @Test fun `an answer that was asked before the first picture and comes after it is asked again`() = runTest {
        before()
        val line = line()
        line.look(); settle()
        val gate = CompletableDeferred<Unit>()
        var reads = 0
        answers["read_job"] = { if (++reads == 1) { gate.await(); say(saved()) } else say(undone) }
        backgroundScope.launch { line.read(entry().id) }; settle()
        // The head of a new book is 0, and that is also what a page without a picture has.
        picture(1, 0)
        gate.complete(Unit); settle()
        assertEquals(Say.Undone, line.says())
        assertEquals(2, reads)
    }

    // ---------- one decision about Saved ----------

    @Test fun `a receipt with a box twice, or with a box that the person left empty, is not saved`() {
        assertEquals("the control", JobState.Saved, saved().believed(entry()).state)
        val wrong = mapOf(
            "the name of another person beside this one" to saved().with { copy(fields = fields + box("name", "BOB")) },
            "the same box twice" to saved().with { copy(fields = fields + box("name", "ANN")) },
            "a box that the machine fills, twice" to saved().with { copy(fields = fields + box("code", "7")) },
            "a city that nobody wrote" to saved().with { copy(fields = fields + box("city", "SANTOS")) },
            "a city that only the file has" to saved().with { copy(hidden = true, fields = fields + ReceiptField("city", found = "SANTOS")) },
            "a box that this form does not have" to saved().with { copy(fields = fields + box("shoe", "42")) },
        )
        for ((why, job) in wrong) assertEquals(why, JobState.Unsure, job.believed(entry()).state)
        assertEquals("a box that stayed empty", JobState.Saved, saved().with { copy(fields = fields + box("city", "") + box("phone", "")) }.believed(entry()).state)
        val edit = entry().copy(kind = JobKind.Edit, send = mapOf("city" to "SANTOS"))
        val said = saved().copy(kind = JobKind.Edit).with { copy(kind = JobKind.Edit, rowsAfter = 22, fields = listOf(box("city", "SANTOS"), box("name", "ANN"))) }
        assertEquals("a change says what the rest of the record holds", JobState.Saved, said.believed(edit).state)
    }

    @Test fun `a receipt of something else is saved nowhere`() = runTest {
        val wrong = mapOf(
            "another entry" to saved().with { copy(jobId = "0f0e0d0c-0b0a-4900-8807-060504030201") },
            "another kind" to saved().with { copy(kind = JobKind.Undo) },
            "another kind of both" to saved().copy(kind = JobKind.Undo).with { copy(kind = JobKind.Undo) },
            "a practice copy" to saved().with { copy(place = Place.Practice) },
            "after the head" to saved().with { copy(rev = 99) },
        )
        for ((why, job) in wrong) {
            keep.clear(); server()
            val line = line()
            line.post(entry()); settle()
            picture(1, 41)
            // The contract lets no event with a receipt from after the head through, and the client no such answer about another entry.
            // So what can come, comes over both ways.
            if (why != "after the head") news(2, job)
            answers["read_job"] = { say(job) }
            try { line.read(entry().id) } catch (_: Exception) { }
            settle()
            // Only one of them speaks about these words. The others say nothing about them, so nobody is sent to look, and the shop is asked again.
            val word = if (why == "another kind of both") JobState.Unsure to Say.Unsure else null to Say.Refreshing
            assertEquals("the form: $why", word.second, line.says())
            assertEquals("the lock screen: $why", word.first, next(LockCard(entry().id, JobState.Waiting, 0), line.news.value)?.state)
            assertNotEquals("the list: $why", JobState.Saved, line.news.value.job(entry().id)?.state)
            assertNotEquals("the lock screen: $why", JobState.Saved, next(LockCard(entry().id, JobState.Waiting, 0), line.news.value)?.state)
            if (why != "after the head") {
                assertNotEquals("the lock screen from a push: $why", JobState.Saved, next(LockCard(entry().id, JobState.Waiting, 0), JobSaid(shop.shopId, 1, 9, "job", job.id, job.kind, job.state, job.stateVersion, headRev = 41, receipt = job.receipt), entry())?.state)
                assertNotEquals("the disk: $why", JobState.Saved, line().news.value.mine.single().last?.state)
                ends(line)
                assertNotEquals("the history: $why", JobState.Saved, line.news.value.said(entry().id).before)
            }
            line.close()
        }
    }

    // ---------- it went out ----------

    /** The answer was lost, the shop does not know the number, and the phone waits before it sends again. */
    private fun TestScope.lost(): Line {
        server()
        answers["add_job"] = { throw OFFLINE }
        val line = line()
        line.post(entry()); settle(1500)
        assertEquals("the control", mapOf(entry().id to Step.Again), line.news.value.line)
        return line
    }

    @Test fun `an entry that went out is never called not typed`() = runTest {
        for (closed in listOf(false, true)) {
            keep.clear()
            var line = lost()
            assertEquals(Stake(unknown = 1), line.news.value.stake)
            if (closed) { line.close(); answers.clear(); line = line(); line.look(); settle() }
            ends(line)
            assertEquals("closed $closed", Say.Unsure, line.says())
            assertEquals("closed $closed", Stake(unknown = 1), line.news.value.stake)
            assertFalse("its words ask first in the next shop", line.news.value.mayBeIn(originOf(entry())).isEmpty())
            line.close()
        }
    }

    @Test fun `an entry that went out makes no room for another one`() = runTest {
        val line = lost()
        val next = entry("ANNA", "0f0e0d0c-0b0a-4900-8807-060504030201").copy(replaces = entry().id)
        line.setOnline(false)
        line.post(next)
        assertEquals(listOf(next.id, entry().id), line.news.value.mine.map { it.id })
    }

    @Test fun `one that went out is not said to wait on this phone`() = runTest {
        server()
        answers["add_job"] = { throw OFFLINE }
        val line = line()
        val second = entry("JOSE", "0f0e0d0c-0b0a-4900-8807-060504030201")
        line.post(entry()); settle()
        line.post(second); settle()
        fun check(why: String) {
            assertEquals(why, 1, line.news.value.waiting)
            assertEquals(why, Say.Unsure, line.says())
            assertTrue(why, line.news.value.said(entry().id).sent)
            assertEquals(why, Status(Say.WaitingOnPhone, line.news.value.phone.offline, 1), line.news.value.said(second.id).status)
        }
        assertEquals("the control", Step.Sent, line.news.value.line[entry().id])
        check("no answer")
        settle(1500)
        assertEquals("the control", Step.Again, line.news.value.line[entry().id])
        check("while it waits to go again")
        line.setOnline(false)
        check("without a network")
    }
}
