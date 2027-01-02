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
import kotlinx.coroutines.yield
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertThrows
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

    /** What the shop has. The machine tells the same, so whoever asks hears it again. */
    private val has = mutableMapOf<String, JobInSnapshot>()
    private var time: TestScope? = null

    private fun TestScope.line(): Line {
        val now = { start + currentTime }
        return Line(
            Addresses("https://db.example.org", "k", "https://gate.example.org"), Session(keep, safe, now, keep::store, { Recorded.add.deviceId }, form), form, SCCV, backgroundScope,
            { _, url, _, body -> url.substringAfterLast('/').let { asked.askedOnceMore(it); answers[it]?.invoke(body.orEmpty()) ?: throw OFFLINE } },
            { url, p, ears -> FakeWire(url, p, ears).also { wires += it } }, now, { java.util.UUID.randomUUID().toString() }, disk = StandardTestDispatcher(testScheduler),
        ).also { time = this; it.listOpen(backgroundScope) }
    }
    private fun say(job: JobInSnapshot?) = Reply(200, if (job == null) "null" else answerOf(job, shop.shopId).toString())
    private fun server() {
        answers["open_guest_shop"] = { Reply(200, Contract.GUEST.write(shop).toString()) }
        answers["door"] = { Reply(200, Contract.DOOR.write(Contract.DOOR.read(Recorded.value("requests/door-answer-aws")).copy(endsAt = shop.endsAt)).toString()) }
        answers["wake"] = { Reply(200, """{"state":"on"}""") }
        answers["read_job"] = { body -> say(has[Contract.json.parseToJsonElement(body).jsonObject.getValue("job_id").jsonPrimitive.content]) }
        answers["add_job"] = { body -> Contract.JOB.read(Contract.json.parseToJsonElement(body).jsonObject.getValue("job")).let { say(has.getOrPut(it.id) { JobInSnapshot(it.id, it.kind, JobState.Waiting, 1, queuePosition = 0) }) } }
    }
    private fun entry(name: String = "ANN", id: String = Recorded.add.id) = Mine(id, JobKind.Add, form.id, form.version, mapOf("name" to name), allBoxes("name" to name, "postcode" to "13010000", "state" to "SP"))
    private fun saved(entry: Mine = entry(), version: Long = 4) = JobInSnapshot(entry.id, JobKind.Add, JobState.Saved, version, receipt = receiptFor(entry))
    private fun JobInSnapshot.with(change: ReceiptView.() -> ReceiptView) = copy(receipt = receipt!!.change())
    private val undone = JobInSnapshot(entry().id, JobKind.Add, JobState.Undone, 5)
    private fun picture(seq: Long, head: Long, vararg jobs: JobInSnapshot) {
        for (job in jobs) if ((has[job.id]?.stateVersion ?: 0) <= job.stateVersion) has[job.id] = job
        wires.last().say(Recorded.snapshot.copy(shopId = shop.shopId, seq = seq, headRev = head, eventNo = 100 + seq, jobs = jobs.toList()))
        time?.runCurrent()
    }
    private fun said(seq: Long, job: JobInSnapshot) = JobSaid(shop.shopId, Recorded.snapshot.fence, seq, "job", job.id, job.kind, job.state, job.stateVersion, headRev = 41, receipt = job.receipt)
    private fun news(seq: Long, job: JobInSnapshot) = wires.last().say(said(seq, job))
    /** A message with an entry that the contract refuses. */
    private fun refused(seq: Long, job: JobInSnapshot) {
        val text = Contract.json.encodeToString(JobSaid.serializer(), said(seq, job))
        assertThrows(NotTheContract::class.java) { Contract.liveEvent(Contract.json.parseToJsonElement(text)) }
        wires.last().ears.message(text)
    }
    private fun Line.says(id: String = entry().id) = news.value.said(id).status.say
    private fun TestScope.settle(ms: Long = 1) { advanceTimeBy(ms); runCurrent() }
    private fun TestScope.ends(line: Line) { answers["door"] = { Reply(410, "") }; line.again(); settle(); assertEquals("the control", Link.Ended, line.news.value.link) }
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
            assertEquals("the control: the shop said saved, and there is no picture yet, so it has its time", JobState.Saved, line.news.value.said(entry().id).before)
            val gate = CompletableDeferred<Unit>()
            answers["read_job"] = { gate.await(); say(undone) }
            picture(1, head)
            line.news.value.said(entry().id).let { assertTrue(it.status.say != Say.Saved || it.before != null) }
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
        assertTrue("the control", saved().proves(entry()))
        val wrong = mapOf(
            "the name of another person beside this one" to saved().with { copy(fields = fields + box("name", "BOB")) },
            "the same box twice" to saved().with { copy(fields = fields + box("name", "ANN")) },
            "the key of the record, twice" to saved().with { copy(fields = fields + ReceiptField("code", shown = "7", found = "7")) },
            "a city that nobody wrote" to saved().with { copy(fields = fields.filter { it.key != "city" } + box("city", "SANTOS")) },
            "a city that only the file has" to saved().with { copy(fields = fields.filter { it.key != "city" } + ReceiptField("city", found = "SANTOS")) },
            "a box that this form does not have" to saved().with { copy(fields = fields + box("shoe", "42")) },
            "nothing about a city that was sent empty" to saved().with { copy(fields = fields.filter { it.key != "city" }) },
        )
        for ((why, job) in wrong) assertFalse(why, job.proves(entry()))
        val edit = entry().copy(kind = JobKind.Edit, send = mapOf("city" to "SANTOS"), row = EditsRow("7", 1, "a".repeat(64)))
        val said = saved().copy(kind = JobKind.Edit).with { copy(kind = JobKind.Edit, rowsAfter = 22, fields = listOf(box("city", "SANTOS"))) }
        assertFalse("another record", said.with { copy(changedRowKey = "8") }.proves(edit))
        assertTrue("the control", said.proves(edit))
        assertFalse("a box that nobody sent", said.with { copy(fields = fields + box("name", "ANN")) }.proves(edit))
    }

    @Test fun `a receipt of something else is saved nowhere`() = runTest {
        val wrong = mapOf(
            "another entry" to saved().with { copy(jobId = "0f0e0d0c-0b0a-4900-8807-060504030201") },
            "another kind" to saved().with { copy(kind = JobKind.Undo) },
            "another kind of both" to saved().copy(kind = JobKind.Undo).with { copy(kind = JobKind.Undo) },
            "a practice copy" to saved().with { copy(place = Place.Practice) },
        )
        for ((why, job) in wrong) {
            keep.clear(); server()
            val line = line()
            line.post(entry()); settle()
            picture(1, 41)
            // The contract lets no event with the receipt of another entry through, and the client no such answer.
            // So what can come, comes over both ways.
            when (why) { "another entry", "another kind", "another kind of both" -> refused(2, job); else -> news(2, job) }
            answers["read_job"] = { say(job) }
            try { line.read(entry().id) } catch (_: Exception) { }
            settle()
            // The shop was asked, and its receipt does not prove this entry. So nobody can tell. A job of another kind than the one that was asked
            // about is no answer, and it is asked again.
            val word = if (why == "another kind of both") JobState.Checking to Say.Checking else JobState.Unsure to Say.Unsure
            assertEquals("the form: $why", word.second, line.says())
            assertEquals("the lock screen: $why", word.first, next(LockCard(entry().id, JobState.Waiting, 0), line.news.value)?.state)
            assertNotEquals("the list: $why", JobState.Saved, line.news.value.job(entry().id)?.state)
            assertNotEquals("the lock screen: $why", JobState.Saved, next(LockCard(entry().id, JobState.Waiting, 0), line.news.value)?.state)
            assertNotEquals("the lock screen from a push: $why", JobState.Saved, next(LockCard(entry().id, JobState.Waiting, 0), JobSaid(shop.shopId, 1, 9, "job", job.id, job.kind, job.state, job.stateVersion, headRev = 41, receipt = job.receipt))?.state)
            assertNotEquals("the disk: $why", JobState.Saved, line().news.value.mine.single().last?.state)
            ends(line)
            assertNotEquals("the history: $why", JobState.Saved, line.news.value.said(entry().id).before)
            line.close()
        }
    }

    // ---------- it went out ----------

    /** The answer was lost, the shop does not know the number, and the phone waits before it sends again. */
    private fun TestScope.lost(): Line {
        server()
        answers["add_job"] = { throw OFFLINE }
        val line = line()
        line.post(entry()); settle(600)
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
        settle(600)
        assertEquals("the control", Step.Again, line.news.value.line[entry().id])
        check("while it waits to go again")
        line.setOnline(false)
        check("without a network")
    }

    // ---------- what an older word may not bring back ----------

    /** An undo names itself and not the entry that it took back, and a record names no entry at all. */
    @Test fun `a change that is heard in a gap makes every older picture too old`() = runTest {
        for (record in listOf(false, true)) {
            keep.clear(); server()
            val line = line()
            line.post(entry()); settle()
            picture(1, 41, saved())
            assertEquals("the control", Say.Saved, line.says())
            answers["read_job"] = { throw OFFLINE }
            // Message 2 got lost.
            val fence = Recorded.snapshot.fence
            if (record) wires.last().say(RecordSaid(shop.shopId, fence, 3, "record", "delete", 43, form.id, "7", 2))
            else {
                val undo = saved(entry(id = "0f0e0d0c-0b0a-4900-8807-060504030201")).copy(kind = JobKind.Undo).with { copy(kind = JobKind.Undo, rev = 43, changedRowKey = null, targetJobId = entry().id, goneRowKey = "7", laterJobsSame = true, rowsBefore = 23, rowsAfter = 22, fields = emptyList()) }
                wires.last().say(JobSaid(shop.shopId, fence, 3, "job", undo.id, JobKind.Undo, JobState.Saved, 4, headRev = 43, receipt = undo.receipt))
            }
            assertNotEquals("nothing is said before the next picture", Say.Saved, line.says())
            assertEquals("the control: it was heard", 3L, line.news.value.page?.seq)
            picture(4, 41, saved())
            assertNotEquals("this picture is from before the change", Say.Saved, line.says())
            assertEquals(43L to true, line.news.value.page?.let { it.headRev to it.needSnapshot })
            answers["read_job"] = { say(undone) }
            picture(5, 43); line.ask(entry().id); settle()
            assertEquals(Say.Undone, line.says())
            line.close()
        }
    }

    @Test fun `a saved that comes with an older book leaves its version`() {
        var now = Both(Page(shop.shopId), Book(shop.shopId)).receive(Recorded.snapshot.copy(shopId = shop.shopId, seq = 1, headRev = 50, eventNo = 1, jobs = emptyList()))
        now = now.receive(JobSaid(shop.shopId, now.page.fence, 2, "job", entry().id, JobKind.Add, JobState.Saved, 4, headRev = 41))
        assertEquals(50L to 4L, now.page.headRev to now.book.facts(entry().id)?.version)
        now = now.receive(Recorded.snapshot.copy(shopId = shop.shopId, seq = 3, headRev = 50, eventNo = 2, jobs = listOf(JobInSnapshot(entry().id, JobKind.Add, JobState.Typing, 3))))
        assertEquals(4L to Word.Checking(again = false), now.book.facts(entry().id)?.version to now.book.word(entry().id))
    }

    @Test fun `what the shop said last is not forgotten when an older word comes in another book`() = runTest {
        server()
        val line = line()
        line.post(entry()); settle()
        picture(1, 41)
        answers["read_job"] = { say(undone) }
        line.read(entry().id); settle()
        assertEquals("the control", Say.Undone, line.says())
        var old = 0
        answers["read_job"] = { if (++old % 2 == 0) throw OFFLINE else say(saved()) }
        for (seq in 2L..3L) {
            picture(seq, 43, saved())
            assertNotEquals(Say.Saved, line.says())
            // An answer that is just as old says nothing either.
            try { line.read(entry().id) } catch (_: Exception) { /* no answer that counts */ }
            settle()
            assertNotEquals(Say.Saved, line.says())
        }
    }

    @Test fun `an old answer about an entry on its way ends with the next picture`() = runTest {
        server()
        val line = line()
        line.post(entry()); settle()
        picture(1, 41)
        answers["read_job"] = { say(JobInSnapshot(entry().id, JobKind.Add, JobState.Checking, 3)) }
        line.read(entry().id); settle()
        assertEquals("the control", Say.Checking, line.says())
        answers["read_job"] = { say(saved()) }
        picture(2, 41)
        assertNotEquals(Say.Checking, line.says())
        settle()
        assertEquals(Say.Saved, line.says())
    }

    /**
     * The rights of this person go up, and the new picture does not list the entry. What was read under the old rights is not shown until
     * the shop answers again. Both ways are tried: the phone was told by the database, or by the picture before.
     */
    @Test fun `what was read under older rights is not shown when the new picture leaves the entry out`() {
        for (listed in listOf(false, true)) runTest {
            server()
            val line = line()
            line.post(entry()); settle()
            fun picture(seq: Long, rights: Long, vararg jobs: JobInSnapshot) =
                wires.last().say(Recorded.snapshot.copy(shopId = shop.shopId, seq = seq, headRev = 41, eventNo = 100 + seq, rightsVersion = rights, jobs = jobs.toList()))
            answers["read_job"] = { say(saved()) }
            if (listed) picture(1, 1, saved()) else picture(1, 1)
            line.read(entry().id); settle()
            assertEquals("the control", Say.Saved, line.says())
            assertTrue("the control", line.news.value.job(entry().id)!!.receipt!!.fields.isNotEmpty())
            val gate = CompletableDeferred<Unit>()
            var reads = 0
            // This form hides no box from a guest, so the receipt of the new rights is another one only by the name of its machine.
            val newer = saved().with { copy(device = "under the new rights") }
            answers["read_job"] = { reads += 1; gate.await(); Reply(200, JsonObject(answerOf(newer, shop.shopId).jsonObject + ("rightsVersion" to JsonPrimitive(2))).toString()) }
            picture(2, 2); settle()
            assertEquals(1, reads)
            assertEquals(null, line.news.value.receipt(entry().id))
            assertEquals(null, line.news.value.job(entry().id))
            assertNotEquals(Say.Saved, line.says())
            gate.complete(Unit); settle()
            assertEquals("under the new rights", line.news.value.receipt(entry().id)?.device)
            assertEquals(1, reads)
            line.close()
            keep.all.clear(); keep.lines.clear(); wires.clear(); asked.clear()
        }
    }

    /**
     * What was read under older rights does not stay on this phone either, also when the app was closed while they went up. The state and its
     * time stay, and the next answer of the same version counts.
     */
    @Test fun `no receipt reaches the disk, and the same version counts under new rights`() {
        for (closed in listOf(false, true)) runTest {
            keep.all.clear(); keep.lines.clear(); wires.clear()
            server()
            var line = line()
            line.post(entry()); settle()
            fun picture(seq: Long, rights: Long, vararg jobs: JobInSnapshot) =
                wires.last().say(Recorded.snapshot.copy(shopId = shop.shopId, seq = seq, headRev = 41, eventNo = 100 + seq, rightsVersion = rights, jobs = jobs.toList()))
            has[entry().id] = saved()
            val file = saved().receipt!!.file!!
            fun onDisk() = keep.all.values.any { file in it }
            picture(1, 1, saved()); settle()
            assertTrue("the control", entry().id in keep.all.getValue("mine") && line.says() == Say.Saved)
            assertFalse("no receipt is ever in the file of the phone", onDisk())
            if (closed) { line.close(); line = line(); line.look(); settle() }
            answers["read_job"] = { throw OFFLINE }
            picture(if (closed) 1 else 2, 2); settle()
            assertFalse(onDisk())
            assertEquals(Triple(JobState.Saved, 4L, null), line.news.value.mine.single().facts.let { Triple(it?.state, it?.version, line.news.value.receipt(entry().id)) })
            // After a start it is said with its time, which was true then.
            line.news.value.said(entry().id).let { assertTrue(it.status.say != Say.Saved || closed && it.before != null) }
            answers["read_job"] = { Reply(200, JsonObject(answerOf(saved(), shop.shopId).jsonObject + ("rightsVersion" to JsonPrimitive(2))).toString()) }
            line.ask(entry().id)
            picture(if (closed) 2 else 3, 2, saved()); settle()
            assertEquals(Say.Saved, line.says())
            assertEquals(4L to null, line.news.value.mine.single().facts.let { it?.version to it?.doubt })
            assertFalse(onDisk())
            line.close()
        }
    }

    /** There is no room on the phone while the rights go up. What the book gave goes from memory at once, and it never was on the disk. Only the number is owed. */
    @Test fun `a full phone writes the new rights at the next picture that finds room`() = runTest {
        server()
        val line = line()
        val secret = "HIDDEN STREET 9"
        line.look(); settle()
        fun picture(seq: Long, rights: Long) {
            wires.last().say(Recorded.snapshot.copy(shopId = shop.shopId, seq = seq, headRev = 41, eventNo = 100 + seq, rightsVersion = rights, jobs = emptyList())); settle()
        }
        fun written() = Session(keep, safe, { start }, keep::store, { Recorded.add.deviceId }, form).rights(shop.shopId)
        picture(1, 1)
        line.post(entry().copy(record = RecordRow(8, "customer", "23", 1, "0".repeat(64), mapOf("address" to secret), "0".repeat(64)))); settle()
        fun record() = line.news.value.mine.single { it.id == entry().id }.record
        assertEquals("the control: only ever in memory", secret to false, record()?.values?.get("address") to keep.all.values.any { secret in it })
        answers["read_job"] = { throw OFFLINE }
        var asked = 0
        line.onLetGo = { asked++ }
        keep.full = true
        picture(2, 2)
        assertEquals(emptyMap<String, String>(), record()?.values)
        assertEquals("the control: it is owed", 1L, written())
        keep.full = false
        picture(3, 2)
        assertEquals(2L to emptyMap<String, String>(), written() to record()?.values)
        assertEquals("the open form is asked once", 1, asked)
        line.close()
    }

    /** The shop has the entry, and then it says that it has no such number. */
    private fun TestScope.forgotten(): Line {
        server()
        val line = line()
        line.look(); settle()
        line.post(entry()); settle()
        has.clear()
        line.tryAgainQuietly(this); settle()
        assertTrue("the control", line.news.value.isForgotten(entry().id))
        return line
    }

    @Test fun `a picture that was asked for before the shop forgot an entry says nothing about the one that went again`() = runTest {
        val line = forgotten()
        line.sendAgain(entry().id); settle()
        assertEquals("the control: it went again", Say.Waiting, line.says())
        val old = JobInSnapshot(entry().id, JobKind.Add, JobState.Refused, 2, reason = "why")
        fun shows(seq: Long) { wires.last().say(Recorded.snapshot.copy(shopId = shop.shopId, seq = seq, headRev = 41, eventNo = 100, jobs = listOf(old))); settle() }
        shows(1)
        assertEquals("it was asked for before that", Say.Waiting, line.says())
        line.again(); settle()
        shows(1)
        assertEquals("the control: one that was asked for since counts", Say.Refused, line.says())
        line.close()
    }

    @Test fun `an old answer in the moment of the send stops it`() = runTest {
        var orders = 0
        for (yields in 0 until 60) {
            keep.clear(); has.clear(); asked.clear()
            val line = forgotten()
            val (gate, known) = CompletableDeferred<Unit>() to mutableListOf<Boolean>()
            // An answer from before: the shop had the entry when this question went out.
            val read = answers.getValue("read_job")
            val had = JobInSnapshot(entry().id, JobKind.Add, JobState.Waiting, 1, queuePosition = 0)
            answers["read_job"] = { gate.await(); say(had) }
            line.tryAgainQuietly(this)
            settle(26_000)
            answers["read_job"] = read
            settle(60_000)
            val add = answers.getValue("add_job")
            answers["add_job"] = { body -> known += line.news.value.isForgotten(entry().id); add(body) }
            assertTrue("the control", line.news.value.isForgotten(entry().id))
            backgroundScope.launch { try { line.sendAgain(entry().id) } catch (_: Exception) { } }
            repeat(yields) { yield() }
            gate.complete(Unit)
            settle()
            if (known.isNotEmpty()) orders++
            assertFalse("$yields: it went out although the phone knew that it has to ask", true in known)
            line.close()
        }
        assertTrue("the control: $orders", orders > 0)
    }
    private fun Line.tryAgainQuietly(scope: TestScope) { scope.backgroundScope.launch { try { ask(entry().id) } catch (_: Exception) { } } }

    @Test fun `an entry that an earlier run sent asks first when the shop has no such number`() = runTest {
        server()
        answers["add_job"] = { throw OFFLINE }
        answers["read_job"] = { throw OFFLINE }
        line().run { look(); settle(); post(entry()); settle(); close() }
        assertEquals("the control: it went out", 1, asked.count { it == "add_job" })
        server()
        val line = line()
        line.look(); settle(600_000)
        assertEquals("nobody said yes", 1, asked.count { it == "add_job" })
        assertTrue(line.news.value.isForgotten(entry().id))
        assertEquals("whoever deletes everything reads that it got no answer", Stake(unknown = 1), line.news.value.stake)
        line.sendAgain(entry().id); settle()
        assertEquals("the control: with a yes it goes", 2, asked.count { it == "add_job" })
        line.close()
    }

    // ---------- while everything is deleted ----------

    /** The network comes back, or the work in the background starts, while the server is still asked to end the shop. */
    @Test fun `nothing goes out while everything is deleted`() = runTest {
        for (background in listOf(false, true)) {
            keep.clear(); server()
            var adds = 0
            val taken = answers.getValue("add_job")
            answers["add_job"] = { adds++; taken(it) }
            val line = line()
            settle()
            line.setOnline(false)
            line.post(entry()); settle()
            assertEquals("the control", 0, adds)
            val end = CompletableDeferred<Unit>()
            answers["end_guest_shop"] = { end.await(); throw OFFLINE }
            val delete = backgroundScope.launch { try { line.deleteAccount(line.news.value.stake) { } } catch (_: java.io.IOException) { /* no network */ } }
            settle()
            line.setOnline(true)
            if (background) backgroundScope.launch { line.sendWaiting() }
            settle()
            assertEquals("background $background", 0, adds)
            end.complete(Unit); delete.join(); settle()
            assertEquals("it could not be deleted, so it goes on, background $background", 1, adds)
            line.close()
        }
    }

    // ---------- asking until there is an answer ----------

    @Test fun `a question that got no answer is asked again`() = runTest {
        server()
        val line = line()
        line.post(entry()); settle()
        picture(1, 41); settle()
        var times = 0
        answers["read_job"] = { times++; throw OFFLINE }
        // The picture leaves the entry out, so the app asks by itself. The wait gets twice as long each time.
        picture(2, 42)
        for ((n, wait) in listOf(500L, 1000, 2000).withIndex()) {
            assertEquals(n + 1, times)
            assertEquals("after three it says so", n == 2, line.news.value.said(entry().id).silent)
            if (n == 2) answers["read_job"] = { times++; say(saved()) }
            settle(wait - 10)
            assertEquals("not before its time", n + 1, times)
            settle(10)
        }
        assertEquals(Triple(4, Say.Saved, false), line.news.value.said(entry().id).let { Triple(times, it.status.say, it.silent) })
    }

    @Test fun `a kept change that went out before stays after a clear no`() = runTest {
        server()
        answers["find_records"] = { Reply(200, "[${Recorded.value("shapes/record-row")}]") }
        answers["keep_mine"] = { throw OFFLINE }
        val line = line()
        line.post(entry()); settle(); picture(1, 41)
        val change = entry().copy(kind = JobKind.Edit, row = THERE.let { EditsRow(it.key, it.rowVersion, it.hash) }, record = THERE, shopId = shop.shopId)
        assertTrue(runCatching { line.keep(change) }.isFailure)
        val kept = line.news.value.mine.first { it.kind == JobKind.Edit }
        // The shop does not know the number yet, and says no to the second try. The first one can still be on its way.
        answers["keep_mine"] = { Reply(400, """{"code":"22000"}""") }
        assertTrue(runCatching { line.keep(change) }.isFailure)
        assertEquals(kept.send, line.news.value.mine.find { it.id == kept.id }?.send)
        assertEquals(Say.Unsure, line.says(kept.id))
        // A change that never went out before goes away after a clear no.
        assertTrue(runCatching { line.keep(change.copy(id = "0f0e0d0c-0b0a-4900-8807-060504030201")) }.isFailure)
        assertEquals(listOf(kept.id), line.news.value.mine.filter { it.kind == JobKind.Edit }.map { it.id })
    }
}
