package typing1994.logic

import java.time.Instant
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/**
 * An entry that the shop took and that has no settled end when the phone leaves that shop: it stays in the list until the person deletes it, and it
 * goes to no other shop. The same cases as apps/ios/Kit/Tests/KitTests/LeftTests.swift.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class LeftTest {
    private val form = CUSTOMER
    private val first = Contract.GUEST.read(Recorded.value("requests/guest-shop"))
    private val next = first.copy(shopId = "0b5e2b0e-0c55-4a65-9d4c-3a3f6f0d2b11", guestCredential = "b".repeat(first.guestCredential.length))
    private val start = Instant.parse(first.endsAt).toEpochMilli() - 3_600_000
    private var keep = MemoryKeep()
    private val safe = object : Safe {
        override fun seal(plain: String) = plain.reversed()
        override fun open(sealed: String) = sealed.reversed()
        override fun forget() = Unit
    }
    private val token = "t".repeat(24)
    /** What went out, each with its name and its body. */
    private val asked = mutableListOf<Pair<String, String>>()
    private val answers = mutableMapOf<String, suspend (String) -> Reply>()
    /** What the shop of now has. */
    private val has = mutableMapOf<String, JobInSnapshot>()
    private val id = Recorded.add.id

    private fun session() = Session(keep, safe, { start }, keep::store, { Recorded.add.deviceId }, form)
    private fun TestScope.line(): Line {
        val now = { start + currentTime }
        return Line(
            Addresses("https://db.example.org", "k", "https://gate.example.org"), Session(keep, safe, now, keep::store, { Recorded.add.deviceId }, form), form, SCCV, backgroundScope,
            { _, url, _, body -> url.substringAfterLast('/').let { asked += it to body.orEmpty(); answers[it]?.invoke(body.orEmpty()) ?: throw OFFLINE } },
            { url, p, ears -> FakeWire(url, p, ears) }, now, { java.util.UUID.randomUUID().toString() }, disk = StandardTestDispatcher(testScheduler),
        ).also { it.listOpen(backgroundScope) }
    }
    private fun server(shop: GuestShop) {
        has.clear()
        answers["open_guest_shop"] = { Reply(200, Contract.GUEST.write(shop).toString()) }
        answers["join_guest_shop"] = { Reply(200, Contract.GUEST.write(shop).toString()) }
        answers["door"] = { Reply(200, Contract.DOOR.write(Contract.DOOR.read(Recorded.value("requests/door-answer-aws")).copy(endsAt = shop.endsAt)).toString()) }
        answers["wake"] = { Reply(200, """{"state":"on"}""") }
        fun say(job: JobInSnapshot?) = Reply(200, if (job == null) "null" else answerOf(job, shop.shopId).toString())
        answers["read_job"] = { body -> say(has[Contract.json.parseToJsonElement(body).jsonObject.getValue("job_id").jsonPrimitive.content]) }
        answers["add_job"] = { body -> Contract.JOB.read(Contract.json.parseToJsonElement(body).jsonObject.getValue("job")).let { say(has.getOrPut(it.id) { JobInSnapshot(it.id, it.kind, JobState.Waiting, 1, queuePosition = 0) }) } }
    }
    private fun entry(name: String = "ANN") = Mine(id, JobKind.Add, form.id, form.version, mapOf("name" to name), allBoxes("name" to name, "postcode" to "13010000", "state" to "SP"))
    private fun TestScope.settle(ms: Long = 1) { advanceTimeBy(ms); runCurrent() }

    /** The shop took the entry and said this of it. */
    private suspend fun TestScope.taken(state: JobState): Line {
        server(first)
        val line = line()
        line.look(); settle()
        line.post(entry()); settle()
        if (state != JobState.Waiting) {
            has[id] = if (state == JobState.Saved) JobInSnapshot(id, JobKind.Add, state, 4, receipt = receiptFor(entry())) else JobInSnapshot(id, JobKind.Add, state, 4)
            line.read(id); settle()
        }
        assertEquals("the control: the shop said it", state, line.news.value.state(id))
        return line
    }
    private fun TestScope.ends(line: Line) { answers["door"] = { Reply(410, "") }; line.again(); settle(); assertEquals("the control", Link.Ended, line.news.value.link) }
    /** Every road into another shop, and what is there after it. */
    private val roads: Map<String, suspend TestScope.(Line) -> Line> = mapOf(
        "a new shop" to { line -> ends(line); server(next); line.openAnother(line.news.value.stake!!, takesDraft = false); settle(); line },
        "an invitation" to { line -> server(next); line.join(token, sendLoose = true, losing = line.news.value.stake!!); settle(); line },
        "an invitation after the end" to { line -> ends(line); server(next); line.join(token, sendLoose = true, losing = line.news.value.stake!!); settle(); line },
        "the end, a start and a new shop" to { line ->
            ends(line); line.close()
            val after = line()
            after.look(); settle(); ends(after)
            server(next); after.openAnother(after.news.value.stake!!, takesDraft = false); settle()
            after
        },
    )
    private val open = listOf(JobState.Waiting, JobState.Typing, JobState.Checking, JobState.Unsure, JobState.SetAside, JobState.Refused, JobState.Conflict)
    private fun JobState.say() = when (this) { JobState.Refused -> Say.Refused; JobState.Conflict -> Say.Conflict; JobState.SetAside -> Say.SetAside; else -> Say.Unsure }

    @Test fun `an entry that the shop took and never ended stays in the list, and goes to no other shop`() = runTest {
        val wrong = mutableListOf<String>()
        for ((road, goes) in roads) for (state in open) {
            keep.clear(); asked.clear()
            var line = goes(taken(state))
            assertEquals("the control: $road", next.shopId, line.news.value.shopId)
            for (start in 1..3) {
                val where = "$road, $state, start $start"
                val there = line.news.value.mine.find { it.id == id }
                if (there?.shopId != first.shopId) { wrong += "$where: ${there?.let { "of ${it.shopId}" } ?: "gone"}"; break }
                line.news.value.said(id).let { if (it.status.say != state.say() || it.asks || !it.over) wrong += "$where: it says ${it.status.say}, asks ${it.asks}, over ${it.over}" }
                assertEquals(where, Stake(), line.news.value.stake)
                line.close(); line = line(); line.look(); settle(600_000)
            }
            line.close()
            assertEquals("$road, $state: it went out once", 1, asked.count { it.first == "add_job" })
            val later = asked.drop(asked.indexOfLast { it.first == "open_guest_shop" || it.first == "join_guest_shop" } + 1)
            assertTrue("the control: the next shop was asked something", later.isNotEmpty())
            assertFalse("$road, $state: the next shop hears nothing of it", later.any { id in it.second })
        }
        assertEquals(emptyList<String>(), wrong)
    }

    @Test fun `it stays over a second change of shop too`() = runTest {
        val line = roads.getValue("a new shop")(taken(JobState.Waiting))
        ends(line)
        server(first.copy(shopId = "5d0c38a3-3f0f-4a0e-9d2f-0d3d5c7a1f22"))
        line.openAnother(Stake(), takesDraft = false); settle()
        assertEquals(listOf(id), line.news.value.mine.map { it.id })
        line.close()
    }

    @Test fun `one that is surely saved leaves the list with its shop, and so does one that the person found there`() = runTest {
        for ((road, goes) in roads) for ((state, noted) in listOf(JobState.Saved to null, JobState.Unsure to "there", JobState.Unsure to "missing")) {
            keep.clear()
            var line = taken(state)
            noted?.let { line.note(line.news.value.mine.single(), it); settle() }
            line = goes(line)
            assertEquals("$road, $state, $noted", if (noted == "missing") listOf(id) else emptyList(), line.news.value.mine.map { it.id })
            line.close()
        }
    }

    @Test fun `only the person deletes it, and it does not come back`() = runTest {
        for ((road, goes) in roads) {
            keep.clear()
            val line = goes(taken(JobState.Waiting))
            line.throwAway(id); settle()
            assertEquals(road, emptyList<String>(), line.news.value.mine.map { it.id })
            line.close()
            val after = line()
            after.look(); settle()
            assertEquals("$road, after a start", emptyList<String>(), after.news.value.mine.map { it.id })
            assertFalse(road, keep.all.values.any { "ANN" in it })
            after.close()
        }
    }

    @Test fun `it can be deleted as soon as the shop is over, and never while the shop can still say what became of it`() = runTest {
        val line = taken(JobState.Waiting)
        line.throwAway(id); settle()
        assertEquals("the shop still runs", listOf(id), line.news.value.mine.map { it.id })
        ends(line)
        assertEquals(Say.Unsure, line.news.value.said(id).status.say)
        line.throwAway(id); settle()
        assertEquals(emptyList<String>(), line.news.value.mine.map { it.id })
        line.close()
    }

    @Test fun `whoever deletes everything reads that it has no answer`() = runTest {
        val line = taken(JobState.Waiting)
        ends(line)
        assertEquals("it stays when the phone leaves", Stake(), line.news.value.stake)
        assertEquals(Stake(unknown = 1), line.news.value.everything)
        server(next); line.openAnother(Stake(), takesDraft = false); settle()
        assertEquals(Stake(unknown = 1), line.news.value.everything)
        assertTrue(runCatching { line.deleteAccount(Stake()) { } }.exceptionOrNull() is WouldLose)
        line.close()
    }

    @Test fun `whoever deletes everything reads of one that the shop refused too`() = runTest {
        val line = taken(JobState.Refused)
        ends(line)
        assertEquals(Stake(refused = 1), line.news.value.everything)
        line.close()
    }

    @Test fun `the count moves with every word of the shop`() = runTest {
        for ((state, stake) in listOf(JobState.Waiting to Stake(unknown = 1), JobState.Saved to Stake(), JobState.Refused to Stake(refused = 1))) {
            keep = MemoryKeep()
            val line = taken(state)
            assertEquals("$state", stake, line.news.value.everything)
            line.close()
        }
    }

    @Test fun `it stays when another person goes into the same shop, and that one does not ask about it`() = runTest {
        val line = taken(JobState.Waiting)
        server(first.copy(guestCredential = "c".repeat(first.guestCredential.length))); asked.clear()
        line.join(token, sendLoose = true); settle(120_000)
        assertEquals(listOf(id), line.news.value.mine.map { it.id })
        line.news.value.said(id).let { assertEquals(Say.Unsure to true, it.status.say to it.over) }
        assertFalse(asked.any { it.first == "read_job" })
        line.close()
    }

    @Test fun `opening the same shop once more takes nothing out of the list`() = runTest {
        taken(JobState.Waiting).close()
        session().run { enter(first); assertEquals(listOf(id), mine().map { it.id }) }
    }
}
