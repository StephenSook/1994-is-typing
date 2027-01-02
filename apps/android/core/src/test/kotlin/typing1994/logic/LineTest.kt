package typing1994.logic

import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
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

/** A record as somebody opened it. */
internal val THERE = Contract.ROW.read(Recorded.value("shapes/record-row"))

/** The whole way of an entry, from the tap on Save to the receipt, with servers that only this test has. */
@OptIn(ExperimentalCoroutinesApi::class)
class LineTest {
    private val form = Recorded.form
    private val guest = Contract.GUEST.read(Recorded.value("requests/guest-shop"))
    private val start = Instant.parse(guest.endsAt).toEpochMilli() - 3_600_000
    private val keep = MemoryKeep()
    private val ids = mutableListOf<String>()
    private val safe = object : Safe {
        var has = true
        override fun seal(plain: String) = "sealed:" + plain.reversed()
        override fun open(sealed: String) = sealed.takeIf { has && it.startsWith("sealed:") }?.drop(7)?.reversed()
        override fun forget() { has = false }
    }
    private val lines get() = keep.lines
    private val wires = mutableListOf<FakeWire>()
    private val errors = mutableListOf<Exception>()
    private val asked = mutableListOf<Pair<String, String?>>()
    /** Replies by the end of the address. Without one the server is not there. */
    private val answers = mutableMapOf<String, (String?) -> Reply>()
    private var skip = 0L
    /** The one request that waits until the test lets it go. */
    private var held: String? = null
    private var hold: CompletableDeferred<Unit>? = null
    /** The one request that takes a moment. */
    private var slow: String? = null

    private fun TestScope.line(at: Addresses? = Addresses("https://db.example.org", "k", "https://gate.example.org")) = Line(
        at, session(), form, SCCV, backgroundScope, { _, url, _, body -> url.substringAfterLast('/').let { asked.askedOnceMore(it to body); if (it == held) hold?.await(); if (it == slow) delay(50); answers[it]?.invoke(body) ?: throw OFFLINE } },
        { url, p, ears -> FakeWire(url, p, ears).also { wires += it } }, { start + currentTime + skip }, { UUID.randomUUID().toString() }, disk = StandardTestDispatcher(testScheduler), onError = { errors += it },
    ).also { it.listOpen(backgroundScope) }
    private fun TestScope.session() = Session(keep, safe, { start + currentTime + skip }, keep::store, { ids.removeFirstOrNull() ?: Recorded.add.deviceId }, form)
    private fun entry(id: String = Recorded.add.id) = Mine(id, JobKind.Add, form.id, form.version, mapOf("name" to "Maria"), mapOf("name" to "MARIA"))
    private fun server(opens: GuestShop = guest) {
        answers["open_guest_shop"] = { Reply(200, Contract.GUEST.write(opens).toString()) }
        answers["door"] = { Reply(200, Contract.DOOR.write(Contract.DOOR.read(Recorded.value("requests/door-answer-aws")).copy(endsAt = guest.endsAt)).toString()) }
        answers["wake"] = { Reply(200, """{"state":"on"}""") }
        answers["add_job"] = { body ->
            val job = Contract.JOB.read(Contract.json.parseToJsonElement(body!!).jsonObject.getValue("job"))
            Reply(200, answerOf(JobInSnapshot(job.id, job.kind, JobState.Waiting, 1, queuePosition = 0), job.shopId).toString())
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
        val said = entry().copy(send = allBoxes() + Recorded.add.values!!)
        line.post(said)
        assertEquals("kept before anything is asked", listOf(said), session().waiting())
        assertTrue(asked.isEmpty())
        runCurrent()
        assertEquals(listOf(entry().id), sentIds())
        assertTrue(session().waiting().isEmpty())
        assertEquals("the shop has it, and the machine said nothing yet", Say.Waiting, line.news.value.said(entry().id).status.say)
        val wire = wires.single()
        wire.say(Recorded.snapshot)
        assertEquals(Link.Open, line.news.value.link)
        assertEquals(1L, line.news.value.said(entry().id).status.position)
        wire.say((Recorded.event("job-typing") as JobSaid).copy(seq = 2))
        wire.say((Recorded.event("box-started") as BoxSaid).copy(seq = 3))
        assertEquals(entry().id to "name", line.news.value.box)
        wire.say((Recorded.event("job-saved") as JobSaid).copy(seq = 4, receipt = receiptFor(said, rev = 8)))
        assertEquals("only an answer of the shop proves it", Say.Checking, line.news.value.said(entry().id).status.say)
        answers["read_job"] = { Reply(200, answerOf(JobInSnapshot(said.id, said.kind, JobState.Saved, (Recorded.event("job-saved") as JobSaid).stateVersion, receipt = receiptFor(said, rev = 8)), guest.shopId).toString()) }
        line.ask(said.id)
        assertEquals(Say.Saved, line.news.value.said(entry().id).status.say)
        assertEquals(0, line.news.value.unanswered)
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
        assertEquals(0, second.news.value.unanswered)
    }

    @Test fun `one entry is never counted as two on its way into the line`() = runTest {
        server()
        val line = line()
        line.look()
        runCurrent()
        val counts = mutableSetOf<Int>()
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { line.news.collect { counts += it.waiting } }
        line.setOnline(false)
        line.post(entry())
        runCurrent()
        assertEquals(1, line.news.value.waiting)
        line.setOnline(true)
        runCurrent()
        assertEquals(setOf(0, 1), counts)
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
        session().keep(entry())
        assertFalse(line.sendWaiting())
        assertEquals(1, line.news.value.unanswered)
    }

    /** The phone does not know yet that its shop is over. Its door says so, and then nothing wakes the app for it again. */
    @Test fun `a wake for a shop that ended is the last one`() = runTest {
        server()
        session().enter(guest)
        session().keep(entry())
        answers["add_job"] = { throw OFFLINE }
        assertFalse("the control", line().sendWaiting())
        for (name in listOf("door", "add_job", "read_job")) answers[name] = { Reply(401, "{}") }
        val line = line()
        assertTrue(line.sendWaiting())
        assertEquals(Link.Ended, line.news.value.link)
        assertEquals(listOf(entry().id), line.news.value.mine.map { it.id })
        assertEquals(1, line.news.value.unanswered)
        asked.clear()
        assertTrue(line.sendWaiting())
        assertTrue(asked.isEmpty())
    }

    @Test fun `a full phone does not promise to keep it`() = runTest {
        val line = line(null)
        keep.full = true
        assertFalse(line.post(entry()))
    }

    @Test fun `an ended shop says so, takes nothing with it to the next one and never says saved`() = runTest {
        server()
        answers["door"] = { Reply(410, "{}") }
        answers["add_job"] = { Reply(503, "{}") }
        val line = line()
        line.post(entry())
        runCurrent()
        assertEquals(Link.Ended, line.news.value.link)
        assertEquals("the shop was over before it could go out", Stake(never = 1), line.news.value.stake)
        assertEquals(Say.Dropped, line.news.value.said(entry().id).status.say)
        assertTrue(line.news.value.said(entry().id).ended)
        advanceTimeBy(60_000); runCurrent()
        assertEquals("it does not knock for ever", 1, asked.count { it.first == "door" })
        server(shopB)
        asked.clear()
        line.again(); runCurrent()
        assertTrue("nothing goes before the person has seen what", asked.isEmpty())
        assertTrue(runCatching { line.openAnother(Stake(), takesDraft = false) }.exceptionOrNull() is WouldLose)
        assertTrue(asked.isEmpty())
        line.openAnother(Stake(never = 1), takesDraft = false); runCurrent()
        assertEquals(1, asked.count { it.first == "open_guest_shop" })
        assertTrue("an entry of shop A never goes to shop B", sentIds().isEmpty())
        assertNothingOfA()
        assertEquals(0, line.news.value.unanswered)
    }

    /** Shop B, as the server gives it for an invitation or as the next guest shop. */
    private val shopB = guest.copy(shopId = UUID.randomUUID().toString(), guestCredential = "b".repeat(guest.guestCredential.length))
    private fun assertNothingOfA() {
        lines[guest.shopId]?.let { assertEquals(listOf(0, 0), listOf(it.count(), it.failed().size)) }
        assertFalse("${keep.all}", keep.all.values.any { "MARIA" in it || guest.shopId in it })
    }

    @Test fun `a shop that ran out while the app was closed waits for the person when it has unsent entries`() = runTest {
        server()
        answers["add_job"] = { Reply(503, "{}") }
        val first = line()
        first.post(entry()); runCurrent()
        first.close()
        skip = 7_200_000
        server(shopB); asked.clear()
        val second = line()
        assertTrue("the background has nothing to do for the person", second.sendWaiting())
        second.look(); runCurrent()
        assertTrue(asked.isEmpty())
        assertEquals(Link.Ended, second.news.value.link)
        assertEquals(Stake(unknown = 1), second.news.value.stake)
        assertEquals(1, second.news.value.unanswered)
        second.openAnother(Stake(unknown = 1), takesDraft = false); runCurrent()
        assertTrue(sentIds().isEmpty())
        assertNothingOfA()
    }

    @Test fun `entries of shop A never go to a joined shop B`() = runTest {
        server()
        answers["add_job"] = { Reply(503, "{}") }
        val line = line()
        line.post(entry()); runCurrent()
        assertEquals(Stake(unknown = 1), line.news.value.stake)
        assertEquals("it has a shop, so it is no loose one", 0, line.news.value.loose)
        server(); joinB(); asked.clear()
        assertTrue(runCatching { line.join(token, sendLoose = true) }.exceptionOrNull() is WouldLose)
        assertTrue("the invitation works once, so it is not used", asked.none { it.first == "join_guest_shop" })
        line.join(token, sendLoose = true, losing = Stake(unknown = 1)); runCurrent()
        advanceTimeBy(120_000); runCurrent()
        assertTrue(sentIds().isEmpty())
        assertNothingOfA()
        assertEquals(shopB.shopId, session().shop()?.shopId)
        assertEquals(0, line.news.value.unanswered)
    }

    @Test fun `a joined shop is named as one, also after a restart, and one's own is not`() = runTest {
        server(); joinB()
        val line = line()
        line.look(); runCurrent()
        line.news.value.let { assertEquals(guest.shopId.take(4).uppercase() to false, it.shopName to it.joined) }
        line.join(token, sendLoose = false); runCurrent()
        val name = shopB.shopId.take(4).uppercase()
        line.news.value.let { assertEquals(name to true, it.shopName to it.joined) }
        line.close()
        line().news.value.let { assertEquals("before any network", name to true, it.shopName to it.joined) }
    }

    @Test fun `an entry without a shop goes to a joined one only with a yes`() = runTest {
        for (yes in listOf(true, false)) {
            keep.clear(); lines.clear(); answers.clear()
            val line = line()
            line.post(entry()); runCurrent()
            assertEquals(1, line.news.value.loose)
            server(); joinB(); asked.clear()
            line.join(token, sendLoose = yes); runCurrent()
            assertEquals(if (yes) listOf(entry().id) else emptyList<String>(), sentIds())
            if (yes) assertTrue(asked.first { it.first == "add_job" }.second!!.contains(shopB.shopId))
            assertEquals("a held one does not go by itself, so it does not count as waiting", 0, line.news.value.waiting)
            assertEquals(if (yes) emptyList() else listOf(entry().id), session().waiting().map { it.id })
            assertEquals(if (yes) 0 else 1, line.news.value.held)
            if (!yes) assertEquals(Say.WaitingOnPhone, line.news.value.said(entry().id).status.say)
            line.close()
        }
    }

    @Test fun `delete during a slow join leaves no key, no shop and no entry`() = runTest {
        for (before in listOf(true, false)) {
            keep.clear(); lines.clear(); answers.clear(); asked.clear()
            if (before) server()
            val line = line()
            line.post(entry()); runCurrent()
            server(); joinB()
            for (end in listOf("end_guest_shop", "end_guest_session")) answers[end] = { Reply(200, "null") }
            hold = CompletableDeferred(); held = "join_guest_shop"
            val join = launch { quietly { line.join(token, sendLoose = true) } }
            runCurrent()
            line.deleteAccount { }
            hold!!.complete(Unit); join.join(); runCurrent()
            advanceTimeBy(120_000); runCurrent()
            assertTrue("$before ${keep.all}", keep.all.isEmpty())
            assertTrue(lines.values.all { it.count() == 0 } && shopB.shopId !in lines)
            line.news.value.let { assertTrue(!it.shop && it.mine.isEmpty() && it.unanswered == 0 && it.link == Link.Resting) }
            assertTrue("the key that nobody needs is given back", asked.any { it.first == "end_guest_session" && shopB.guestCredential in it.second!! })
            line.close(); held = null; hold = null
        }
    }

    @Test fun `a join that answers while the delete is still asked for brings nothing back`() = runTest {
        server(); joinB()
        answers["end_guest_shop"] = { hold!!.complete(Unit); Reply(200, "null") }
        answers["end_guest_session"] = { Reply(200, "null") }
        val line = line()
        line.look(); runCurrent()
        hold = CompletableDeferred(); held = "join_guest_shop"; slow = "end_guest_shop"
        val join = launch { quietly { line.join(token, sendLoose = true) } }
        runCurrent()
        val delete = launch { line.deleteAccount { } }
        runCurrent()
        hold!!.complete(Unit); runCurrent()
        assertTrue("not even for a moment", shopB.shopId !in keep.all.toString() && shopB.shopId !in lines)
        delete.join(); join.join(); runCurrent()
        assertTrue(keep.all.isEmpty())
    }

    @Test fun `an entry marked for another shop stays where it is`() = runTest {
        server()
        session().keep(entry().copy(shopId = shopB.shopId))
        val line = line()
        line.look(); runCurrent()
        assertFalse(line.sendWaiting())
        assertTrue(sentIds().isEmpty())
    }

    @Test fun `two joins at once end with one shop`() = runTest {
        server(); joinB()
        val shopC = shopB.copy(shopId = UUID.randomUUID().toString())
        val line = line()
        hold = CompletableDeferred(); held = "join_guest_shop"
        val one = launch { quietly { line.join(token, sendLoose = true) } }
        runCurrent()
        val two = launch { quietly { line.join("c".repeat(24), sendLoose = true) } }
        runCurrent()
        answers["join_guest_shop"] = { body -> Reply(200, Contract.GUEST.write(if ("ccc" in body!!) shopC else shopB).toString()) }
        hold!!.complete(Unit); one.join(); two.join(); runCurrent()
        assertEquals("the last one asked for", shopC.shopId, session().shop()?.shopId)
        assertEquals(1, wires.size)
        line.post(entry()); runCurrent()
        assertTrue(asked.last { it.first == "add_job" }.second!!.contains(shopC.shopId))
        assertEquals(setOf(shopC.shopId), lines.keys)
    }

    @Test fun `the key of the shop is never in the file, and without the safe the person is asked first`() = runTest {
        server()
        answers["add_job"] = { Reply(503, "{}") }
        val line = line()
        line.post(entry()); runCurrent()
        assertFalse(keep.all.toString().contains(guest.guestCredential))
        assertEquals(guest, session().shop())
        line.close(); safe.has = false; asked.clear()
        val next = line()
        next.look(); runCurrent()
        assertEquals("unsent entries are not lost in silence", Link.Ended to Stake(unknown = 1), next.news.value.let { it.link to it.stake })
        assertTrue(asked.isEmpty())
    }

    @Test fun `an entry right after the deletion has a new number of the phone, without a restart`() = runTest {
        server(); ids += listOf(UUID.randomUUID().toString(), UUID.randomUUID().toString())
        val (old, new) = ids.toList()
        answers["end_guest_shop"] = { Reply(200, "true") }
        val line = line()
        line.post(entry()); runCurrent()
        line.deleteAccount { }
        safe.has = true; lines.clear()
        line.post(entry(UUID.randomUUID().toString())); runCurrent()
        val sent = asked.filter { it.first == "add_job" }.map { Contract.JOB.read(Contract.json.parseToJsonElement(it.second!!).jsonObject.getValue("job")).deviceId }
        assertEquals(listOf(old, new), sent)
    }

    @Test fun `a join that is refused keeps the shop of before`() = runTest {
        server()
        val line = line()
        line.look(); runCurrent()
        answers["join_guest_shop"] = { Reply(410, "{}") }
        assertTrue(runCatching { line.join(token, sendLoose = true) }.isFailure)
        line.post(entry()); runCurrent()
        assertTrue(asked.last { it.first == "add_job" }.second!!.contains(guest.shopId))
        assertEquals(Link.Opening, line.news.value.link)
        assertFalse(line.news.value.joined)
        assertFalse(session().joined())
    }

    private val token = "t".repeat(24)
    /** A join that another one overtook ends with an exception that nobody waits for. */
    private suspend fun quietly(run: suspend () -> Unit) { try { run() } catch (_: Exception) { } }
    private fun joinB() { answers["join_guest_shop"] = { Reply(200, Contract.GUEST.write(shopB).toString()) } }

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
        answers["end_guest_shop"] = { Reply(503, "{}") }
        assertTrue(runCatching { line.deleteAccount { } }.isFailure)
        assertTrue(keep.all.isNotEmpty())
        answers["end_guest_shop"] = { Reply(200, "null") }
        line.deleteAccount { }
        assertTrue(keep.all.isEmpty())
        assertNull(line.news.value.job(entry().id))
        assertTrue(line.news.value.mine.isEmpty())
    }

    @Test fun `keep mine goes over the row as it stands now`() = runTest {
        server()
        answers["find_records"] = { Reply(200, "[${Contract.ROW.write(THERE.copy(rowVersion = 9, hash = "0".repeat(64)))}]") }
        answers["keep_mine"] = { body ->
            val id = Contract.json.parseToJsonElement(body!!).jsonObject.getValue("request_id").let { Contract.json.decodeFromJsonElement(kotlinx.serialization.serializer<String>(), it) }
            Reply(200, answerOf(JobInSnapshot(id, JobKind.Edit, JobState.Waiting, 1, 0), guest.shopId).toString())
        }
        val line = line()
        line.look(); runCurrent(); wires.last().say(Recorded.snapshot.copy(shopId = guest.shopId, jobs = emptyList()))
        val old = entry().copy(kind = JobKind.Edit, row = THERE.let { EditsRow(it.key, it.rowVersion, it.hash) }, record = THERE, shopId = guest.shopId)
        line.post(old); runCurrent()
        val id = line.keep(old)
        val now = line.news.value.mine.first()
        assertEquals(id, now.id)
        assertEquals(9L, now.row?.rowVersion)
        assertTrue(runCatching { line.keep(old.copy(id = UUID.randomUUID().toString(), row = EditsRow("99", 1, "0".repeat(64)))) }.isFailure)
    }

    @Test fun `joining takes the other shop and its line`() = runTest {
        server(); joinB()
        val line = line()
        line.join(token, sendLoose = true); runCurrent()
        assertTrue(line.news.value.shop)
        assertEquals("""{"invitation":"$token"}""", asked.first().second)
        assertTrue(asked.none { it.first == "open_guest_shop" })
    }

    /** The rule of the coordinator: a late answer never writes back what was deleted meanwhile. */
    @Test fun `delete while a send is on its way leaves nothing, whatever comes back`() = runTest {
        val late: Map<String, () -> Reply> = mapOf(
            "refused" to { Reply(400, "{}") }, "lost" to { throw OFFLINE }, "unclear" to { Reply(200, "{") },
            "answered" to { Reply(200, answerOf(Recorded.snapshot.jobs.first { it.id == Recorded.add.id }, guest.shopId).toString()) },
        )
        for ((name, reply) in late) for (checking in listOf(false, true)) {
            keep.clear(); lines.clear(); asked.clear()
            server()
            answers["end_guest_shop"] = { Reply(200, "null") }
            answers["read_job"] = { reply() }
            hold = CompletableDeferred()
            held = if (checking) "read_job" else "add_job"
            answers["add_job"] = { if (checking) Reply(200, "{") else reply() }
            val line = line()
            line.post(entry()); runCurrent()
            assertEquals("$name: it is on its way", held, asked.last { it.first == held }.first)
            val store = lines.values.single()
            assertEquals(1, store.count())
            line.deleteAccount { }
            hold!!.complete(Unit); runCurrent()
            advanceTimeBy(120_000); runCurrent()
            assertEquals("$name $checking", listOf(0, 0), listOf(store.count(), store.failed().size))
            assertTrue("$name $checking ${keep.all}", keep.all.isEmpty())
            line.news.value.let { assertTrue(it.entries.isEmpty() && it.failed.isEmpty() && it.mine.isEmpty() && it.unanswered == 0 && it.page == null) }
            hold = null; held = null
        }
    }

    @Test fun `delete while the first shop is being opened keeps no key of it`() = runTest {
        server()
        hold = CompletableDeferred(); held = "open_guest_shop"
        val line = line()
        line.post(entry()); runCurrent()
        line.deleteAccount { }
        hold!!.complete(Unit); runCurrent()
        assertTrue("${keep.all}", keep.all.isEmpty())
        assertTrue(lines.isEmpty())
    }

    @Test fun `an entry without a box that the old program needs never reaches the line`() = runTest {
        server()
        val line = line()
        val bare = entry().copy(values = emptyMap(), send = mapOf("phone" to "4045550100"))
        assertTrue(runCatching { line.post(bare) }.exceptionOrNull() is IllegalArgumentException)
        runCurrent()
        assertTrue("nothing kept, nothing asked", session().waiting().isEmpty() && session().mine().isEmpty() && asked.isEmpty())
        // One that an older app had kept. It is not typed, the person sees that, and the whole one behind it goes.
        val whole = entry(UUID.randomUUID().toString())
        session().keep(bare)
        session().keep(whole)
        val next = line()
        assertTrue(next.sendWaiting())
        runCurrent()
        assertEquals(listOf(whole.id), sentIds())
        assertTrue(session().waiting().isEmpty())
        assertEquals(0, next.news.value.unanswered)
        assertEquals(Say.Dropped, next.news.value.said(bare.id).status.say)
        assertEquals("its words are still here", bare.send, next.news.value.mine.first { it.id == bare.id }.send)
    }
}
