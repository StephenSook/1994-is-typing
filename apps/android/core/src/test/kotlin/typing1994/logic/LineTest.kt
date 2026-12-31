package typing1994.logic

import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/** The whole way of an entry, from the tap on Save to the receipt, with servers that only this test has. */
@OptIn(ExperimentalCoroutinesApi::class)
class LineTest {
    private val form = Recorded.form
    private val guest = Contract.GUEST.read(Recorded.value("requests/guest-shop"))
    private val start = Instant.parse(guest.endsAt).toEpochMilli() - 3_600_000
    private val keep = MemoryKeep()
    private val lines = mutableMapOf<String, MemoryLines>()
    private val wires = mutableListOf<FakeWire>()
    private val errors = mutableListOf<Exception>()
    private val asked = mutableListOf<Pair<String, String?>>()
    /** Replies by the end of the address. Without one the server is not there. */
    private val answers = mutableMapOf<String, (String?) -> Reply>()
    private var skip = 0L
    /** The one request that waits until the test lets it go. */
    private var held: String? = null
    private var hold: CompletableDeferred<Unit>? = null

    private fun TestScope.line(at: Addresses? = Addresses("https://db.example.org", "k", "https://gate.example.org")) = Line(
        at, session(), form, backgroundScope, { _, url, _, body -> url.substringAfterLast('/').let { asked += it to body; if (it == held) hold?.await(); answers[it]?.invoke(body) ?: throw OFFLINE } },
        { url, p, ears -> FakeWire(url, p, ears).also { wires += it } }, { lines.getOrPut(it) { MemoryLines() } }, { start + currentTime + skip }, { UUID.randomUUID().toString() }, disk = StandardTestDispatcher(testScheduler), onError = { errors += it },
    )
    private fun TestScope.session() = Session(keep, { start + currentTime + skip }) { Recorded.add.deviceId }
    private fun entry(id: String = Recorded.add.id) = Mine(id, JobKind.Add, form.id, form.version, mapOf("name" to "Maria"), mapOf("name" to "MARIA"))
    private fun server() {
        answers["open_guest_shop"] = { Reply(200, Recorded.value("requests/guest-shop").toString()) }
        answers["door"] = { Reply(200, Contract.DOOR.write(Contract.DOOR.read(Recorded.value("requests/door-answer-aws")).copy(endsAt = guest.endsAt)).toString()) }
        answers["wake"] = { Reply(200, """{"state":"on"}""") }
        answers["add_job"] = { body ->
            val job = Contract.JOB.read(Contract.json.parseToJsonElement(body!!).jsonObject.getValue("job"))
            Reply(200, Contract.json.encodeToString(JobInSnapshot.serializer(), JobInSnapshot(job.id, job.kind, JobState.Waiting, 1, queuePosition = 0)))
        }
    }
    private fun sentIds() = asked.filter { it.first == "add_job" }.map { Contract.JOB.read(Contract.json.parseToJsonElement(it.second!!).jsonObject.getValue("job")).id }

    @Test fun `without an address the entry stays on the phone and nothing is asked`() = runTest {
        val line = line(null)
        line.look()
        assertTrue(line.post(entry()))
        runCurrent()
        assertEquals(Link.Off, line.news.value.link)
        assertEquals(Say.WaitingOnPhone, line.news.value.said(entry().id).status.say)
        assertTrue(asked.isEmpty())
        assertEquals("it is still there after a restart", listOf(entry()), session().waiting())
        assertTrue(line.sendWaiting())
    }

    @Test fun `from Save to the receipt`() = runTest {
        server()
        val line = line()
        line.post(entry())
        assertEquals("kept before anything is asked", listOf(entry()), session().waiting())
        assertTrue(asked.isEmpty())
        runCurrent()
        assertEquals(listOf(entry().id), sentIds())
        assertTrue(session().waiting().isEmpty())
        assertEquals("the machine said nothing yet", Say.Refreshing, line.news.value.said(entry().id).status.say)
        val wire = wires.single()
        wire.say(Recorded.snapshot)
        assertEquals(Link.Open, line.news.value.link)
        assertEquals(1, line.news.value.said(entry().id).status.position)
        wire.say((Recorded.event("job-typing") as JobSaid).copy(seq = 2))
        wire.say((Recorded.event("box-started") as BoxSaid).copy(seq = 3))
        assertEquals(entry().id to "name", line.news.value.box)
        wire.say((Recorded.event("job-saved") as JobSaid).copy(seq = 4))
        assertEquals(Say.Saved, line.news.value.said(entry().id).status.say)
        assertEquals(0, line.news.value.waiting)
    }

    @Test fun `written without a network, sent once when it comes, with the same number after a restart`() = runTest {
        val first = line()
        first.setOnline(false)
        first.post(entry())
        runCurrent()
        assertEquals(Say.WaitingOnPhone, first.news.value.said(entry().id).status.say)
        first.close() // killed
        server()
        val second = line()
        assertEquals(1, second.news.value.waiting)
        second.look()
        runCurrent()
        assertEquals(listOf(entry().id), sentIds())
        assertEquals(0, second.news.value.waiting)
    }

    @Test fun `the work in the background sends what waits without a socket`() = runTest {
        val first = line()
        first.post(entry())
        runCurrent()
        first.close()
        server()
        assertTrue(line().sendWaiting())
        assertEquals(listOf(entry().id), sentIds())
        assertTrue(wires.isEmpty())
    }

    @Test fun `the work in the background says that something is left`() = runTest {
        server()
        answers["add_job"] = { Reply(503, "{}") }
        val line = line()
        session().wait(entry())
        assertFalse(line.sendWaiting())
        assertEquals(1, line.news.value.waiting)
    }

    @Test fun `a full phone does not promise to keep it`() = runTest {
        val line = line(null)
        keep.full = true
        assertFalse(line.post(entry()))
    }

    @Test fun `an ended shop says so and never says saved`() = runTest {
        server()
        answers["door"] = { Reply(410, "{}") }
        val line = line()
        line.post(entry())
        runCurrent()
        assertEquals(Link.Ended, line.news.value.link)
        assertEquals(Say.Dropped, line.news.value.said(entry().id).status.say)
        assertTrue(line.news.value.said(entry().id).ended)
        advanceTimeBy(60_000); runCurrent()
        val doors = asked.count { it.first == "door" }
        assertEquals("it does not knock for ever", 1, doors)
        server()
        line.again(); runCurrent()
        assertEquals(2, asked.count { it.first == "open_guest_shop" })
    }

    @Test fun `no free computer is said and asked again later`() = runTest {
        server()
        answers["door"] = { Reply(503, Recorded.value("requests/door-answer-practice").toString()) }
        val line = line()
        line.look(); runCurrent()
        assertEquals(Link.Busy, line.news.value.link)
        assertEquals("never that a practice copy runs here", Place.Cloud, line.news.value.phone.mode)
        advanceTimeBy(20_001); runCurrent()
        assertEquals(2, asked.count { it.first == "door" })
    }

    @Test fun `a lost server is asked again with growing pauses`() = runTest {
        val line = line()
        line.look(); runCurrent()
        assertEquals(Link.Lost, line.news.value.link)
        advanceTimeBy(1001); runCurrent()
        assertEquals(2, asked.size)
        server()
        advanceTimeBy(2001); runCurrent()
        assertEquals(1, wires.size)
    }

    @Test fun `delete ends the shop at the server first, and keeps everything when the server says no`() = runTest {
        server()
        val line = line()
        line.post(entry()); runCurrent()
        answers["end_guest_session"] = { Reply(503, "{}") }
        assertTrue(runCatching { line.deleteAccount(keep::clear) }.isFailure)
        assertTrue(keep.all.isNotEmpty())
        answers["end_guest_session"] = { Reply(200, "null") }
        line.deleteAccount(keep::clear)
        assertTrue(keep.all.isEmpty())
        assertNull(line.news.value.job(entry().id))
        assertTrue(line.news.value.mine.isEmpty())
    }

    @Test fun `keep mine goes over the row as it stands now`() = runTest {
        server()
        val row = Recorded.value("shapes/record-row")
        answers["find_records"] = { Reply(200, "[$row]") }
        answers["keep_mine"] = { body ->
            val id = Contract.json.parseToJsonElement(body!!).jsonObject.getValue("request_id").let { Contract.json.decodeFromJsonElement(kotlinx.serialization.serializer<String>(), it) }
            Reply(200, Contract.json.encodeToString(JobInSnapshot.serializer(), JobInSnapshot(id, JobKind.Edit, JobState.Waiting, 1, 0)))
        }
        val line = line()
        line.look(); runCurrent()
        val old = entry().copy(kind = JobKind.Edit, row = EditsRow("23", 9, "0".repeat(64)))
        val id = line.keepMine(old)
        val now = line.news.value.mine.first()
        assertEquals(id, now.id)
        assertEquals(1L, now.row?.rowVersion)
        assertTrue(runCatching { line.keepMine(old.copy(row = EditsRow("99", 1, "0".repeat(64)))) }.isFailure)
    }

    @Test fun `joining takes the other shop and its line`() = runTest {
        server()
        answers["join_guest_shop"] = { Reply(200, Recorded.value("requests/guest-shop").toString()) }
        val line = line()
        line.join("t".repeat(24)); runCurrent()
        assertTrue(line.news.value.shop)
        assertEquals("""{"invitation":"${"t".repeat(24)}"}""", asked.first().second)
        assertTrue(asked.none { it.first == "open_guest_shop" })
    }

    /** The rule of the coordinator: a late answer never writes back what was deleted meanwhile. */
    @Test fun `delete while a send is on its way leaves nothing, whatever comes back`() = runTest {
        val late: Map<String, () -> Reply> = mapOf(
            "refused" to { Reply(400, "{}") }, "lost" to { throw OFFLINE }, "unclear" to { Reply(200, "{") },
            "answered" to { Reply(200, Contract.json.encodeToString(JobInSnapshot.serializer(), Recorded.snapshot.jobs.first { it.id == Recorded.add.id })) },
        )
        for ((name, reply) in late) for (checking in listOf(false, true)) {
            keep.clear(); lines.clear(); asked.clear()
            server()
            answers["end_guest_session"] = { Reply(200, "null") }
            answers["read_job"] = { reply() }
            hold = CompletableDeferred()
            held = if (checking) "read_job" else "add_job"
            answers["add_job"] = { if (checking) Reply(200, "{") else reply() }
            val line = line()
            line.post(entry()); runCurrent()
            assertEquals("$name: it is on its way", held, asked.last { it.first == held }.first)
            val store = lines.values.single()
            assertEquals(1, store.count())
            line.deleteAccount { keep.clear(); store.wipe() }
            hold!!.complete(Unit); runCurrent()
            advanceTimeBy(120_000); runCurrent()
            assertEquals("$name $checking", listOf(0, 0), listOf(store.count(), store.failed().size))
            assertTrue("$name $checking ${keep.all}", keep.all.isEmpty())
            line.news.value.let { assertTrue(it.answers.isEmpty() && it.failed.isEmpty() && it.mine.isEmpty() && it.waiting == 0 && it.page == null) }
            hold = null; held = null
        }
    }

    @Test fun `delete while the first shop is being opened keeps no key of it`() = runTest {
        server()
        hold = CompletableDeferred(); held = "open_guest_shop"
        val line = line()
        line.post(entry()); runCurrent()
        line.deleteAccount(keep::clear)
        hold!!.complete(Unit); runCurrent()
        assertTrue("${keep.all}", keep.all.isEmpty())
        assertTrue(lines.isEmpty())
    }
}
