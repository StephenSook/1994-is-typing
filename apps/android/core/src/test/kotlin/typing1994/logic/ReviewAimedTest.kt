// Aimed orders of an independent review. Each test says what docs/plan/CONTRACT.md asks for.
package typing1994.logic

import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

@OptIn(ExperimentalCoroutinesApi::class)
class ReviewAimedTest : TwoShops() {
    private fun id() = UUID.randomUUID().toString()

    /** Rule 10: a wait is at most 30 seconds, and with the app away it stands still. */
    private fun back(after: Long, fails: Boolean, tap: Boolean = false) = runTest {
        val at = Servers()
        val phone = Phone(this, at).also { it.line.look(); runCurrent(); it.snapshot() }
        val (first, second) = entry(id(), "Ann") to entry(id(), "Bob")
        at.instead["add_job"] = { throw OFFLINE }
        at.instead["read_job"] = { Reply(503, "{}") }
        phone.line.post(first); runCurrent()
        phone.line.post(second); runCurrent()
        // The person puts the phone away. The work in the background tries again some time later, and the database still has no time.
        phone.looks = false; phone.line.inFront(false); phone.line.look(); runCurrent()
        settle(after)
        if (!fails) { at.instead -= "read_job"; at.instead -= "add_job" }
        phone.does { phone.line.sendWaiting() }; settle(1_000)
        settle(60_000)
        // The shop is well again, and the person comes back.
        at.instead.clear()
        phone.looks = true; phone.line.look(); phone.line.inFront(true); runCurrent()
        phone.snapshot()
        settle(35_000)
        println("REVIEW 35 s after coming back, failed $fails: ${phone.now.said(first.id).let { "${it.status.say} asks=${it.asks} silent=${it.silent}" }}, second ${phone.now.said(second.id).let { "${it.status.say} asks=${it.asks}" }}, link ${phone.now.link}, wait ${phone.now.entries[first.id]?.wait?.let { it.end + it.rested - start - currentTime }} ms, fails ${phone.now.entries[first.id]?.fails}")
        if (tap) { phone.does { phone.line.ask(first.id) }; settle(2_000); println("REVIEW after Try again: ${at.jobs.size} in the shop") }
        var waited = 35
        while (at.jobs.size < 2 && waited < 4 * 3600) { settle(10_000); waited += 10; phone.wires.last().takeIf { it.closed == 0 }?.say(HereSaid(shopA.shopId, 2, 1L + waited / 10, "here")) }
        println("REVIEW back after ${after / 60_000} min, failed in the background $fails: both in the shop after $waited s, in the line ${phone.now.line.size}, silent ${phone.now.said(first.id)}")
        phone.kill()
        assertTrue("the two entries reached the shop $waited s after the person came back", waited <= 120)
    }
    @Test fun `control, back after an hour and nothing failed meanwhile`() = back(3_600_000, false)
    @Test fun `back after an hour, and one question failed in the background`() = back(3_600_000, true)
    @Test fun `the same with a tap on Try again`() = back(3_600_000, true, tap = true)
    /** No work in the background is needed for it: the process that lives on tries by itself. */
    @Test fun `back after ten minutes without an answer, and no work ran`() = runTest {
        val at = Servers()
        val phone = Phone(this, at).also { it.line.look(); runCurrent(); it.snapshot() }
        val one = entry(id(), "Ann")
        at.instead["add_job"] = { throw OFFLINE }
        at.instead["read_job"] = { Reply(503, "{}") }
        phone.line.post(one); runCurrent()
        phone.looks = false; phone.line.inFront(false); phone.line.look()
        settle(600_000)
        at.instead.clear()
        phone.looks = true; phone.line.look(); phone.line.inFront(true); runCurrent()
        phone.snapshot()
        var waited = 0
        while (at.jobs.isEmpty() && waited < 3600) { settle(1_000); waited++; if (waited % 10 == 0) phone.wires.last().takeIf { it.closed == 0 }?.say(HereSaid(shopA.shopId, 2, 1L + waited / 10, "here")) }
        println("REVIEW back after 10 min, no work: in the shop after $waited s")
        phone.kill()
        assertTrue("$waited s", waited <= 120)
    }

    /** Rules 13 and 16: a first picture that is older than 8 seconds is not taken, also when the timers slept. */
    @Test fun `the first picture of a line from before a sleep`() = runTest {
        val at = Servers()
        var slept = 0L
        val wires = mutableListOf<FakeWire>()
        val line = Line(Addresses("https://db.example.org", "k", "https://gate.example.org"), Session(MemoryKeep(), safe, { start + currentTime + slept }, { MemoryLines() }, { Recorded.add.deviceId }, form), form, SCCV, backgroundScope,
            { _, url, _, body -> at.answer(url.substringAfterLast('/'), body ?: "null") }, { url, p, ears -> FakeWire(url, p, ears).also { wires += it } }, { start + currentTime + slept }, ::id, seen = { true },
            disk = StandardTestDispatcher(testScheduler), steady = { currentTime + slept })
        line.look(); runCurrent()
        assertEquals(1, wires.size)
        slept += 600_000 // The phone sleeps for ten minutes, and no timer runs. The picture lay in the socket.
        wires[0].say(Recorded.snapshot.copy(shopId = shopA.shopId, seq = 1, jobs = emptyList())); runCurrent()
        assertFalse("a picture of ten minutes ago confirms the right to see", line.news.value.mayShow)
    }

    /** An entry that the shop still works on stays in the list of the person. */
    @Test fun `thirteen entries in a shop that has no time`() = runTest {
        val at = Servers()
        val phone = Phone(this, at).also { it.line.look(); runCurrent(); it.snapshot() }
        val all = (1..13).map { entry(id(), "Person $it") }
        for (one in all) { phone.line.post(one); settle(100) }
        assertEquals(13, at.jobs.size)
        // The program refuses the first one. Who hears of it?
        phone.snapshot(2, jobs = listOf(JobInSnapshot(all[0].id, JobKind.Add, JobState.Refused, 4, reason = "no")))
        println("REVIEW thirteen: in the list ${phone.now.mine.size}, the first says ${phone.says(all[0].id)}, failed ${phone.now.failed}, unanswered ${phone.now.unanswered}, on the disk ${phone.keep.all.values.any { "Person 1\"" in it || "PERSON 1\"" in it }}")
        assertEquals(emptyList<String>(), all.filter { a -> phone.now.mine.none { it.id == a.id } }.map { it.send["name"] })
        phone.kill()
    }

    /** How often a late answer is asked again, when the shop's answers stay behind what the line said. */
    @Test fun `answers that stay behind`() = runTest {
        val at = Servers()
        val phone = Phone(this, at).also { it.line.look(); runCurrent(); it.snapshot() }
        val one = entry(id(), "Ann")
        phone.line.post(one); settle(100)
        phone.snapshot(2, jobs = listOf(saved(one)))
        var n = 0
        at.instead["read_job"] = { kotlinx.coroutines.delay(100); n++; at.say(JobInSnapshot(one.id, JobKind.Add, JobState.Typing, 2)) }
        phone.snapshot(3, jobs = listOf(saved(one)))
        settle(10_000)
        println("REVIEW questions in 10 s about one entry whose answers stay behind: $n")
        phone.kill()
        assertTrue("$n questions in 10 s", n < 15)
    }

    /** Rule 15: a no counts also when it is late, and a 410 ends the session wherever it comes. */
    private fun lateDoor(status: Int) = runTest {
        val at = Servers()
        val phone = Phone(this, at).also { it.line.look(); runCurrent(); it.snapshot() }
        val one = entry(id(), "Ann")
        phone.line.post(one); settle(100)
        val gate = CompletableDeferred<Unit>()
        val good = at.answer("door", "{}")
        var asked = 0
        at.instead["door"] = { if (asked++ == 0) { gate.await(); Reply(status, "{}") } else good }
        phone.wires.last().ears.gone(); settle(1_000) // The next line: its door is slow.
        assertEquals(1, asked)
        // Other rights come with an answer, so that door is given up and another one is asked.
        at.instead["read_job"] = { Reply(200, answerOf(at.jobs.getValue(one.id), shopA.shopId).with("rightsVersion", JsonPrimitive(2)).toString()) }
        phone.does { phone.line.question(one.id) }; settle(1_500)
        phone.wires.last().say(Recorded.snapshot.copy(shopId = shopA.shopId, seq = 1, rightsVersion = 2, jobs = emptyList())); runCurrent()
        assertTrue("the control: the second door brought a line", asked > 1 && phone.now.mayShow)
        at.instead["read_job"] = { throw OFFLINE } // Nobody confirms it again after the no.
        gate.complete(Unit); runCurrent()
        println("REVIEW late door $status: may show ${phone.now.mayShow}, link ${phone.now.link}")
        val (shows, link) = phone.now.mayShow to phone.now.link
        phone.kill()
        assertFalse("the values stand there after the no", shows)
        if (status == 410) assertEquals(Link.Ended, link)
    }
    @Test fun `a slow no of the door after other rights`() = lateDoor(403)
    @Test fun `a slow 410 of the door after other rights`() = lateDoor(410)

    /** The work in the background starts the app, and the person opens it while the process still lives. Then there has to be a line. */
    private fun opensAfterWork(first: Boolean) = runTest {
        val at = Servers()
        val before = Phone(this, at).also { it.line.look(); runCurrent(); it.snapshot() }
        at.instead["add_job"] = { throw OFFLINE }
        val one = entry(id(), "Ann")
        before.line.post(one); runCurrent()
        val stop = before.stop(); before.kill()
        at.instead.clear()
        val phone = Phone(this, at, stop)
        phone.looks = false
        // TypingApp says at every start of the process whether there is a network, before any work runs.
        phone.line.setOnline(true)
        if (first) { phone.does { phone.line.sendWaiting() }; settle(5_000) }
        phone.looks = true; phone.line.look(); phone.line.inFront(true); runCurrent()
        settle(600_000)
        println("REVIEW opened after work $first: lines ${phone.wires.size}, link ${phone.now.link}, doors ${at.asked.count { it == "door" }}")
        val (lines, link) = phone.wires.size to phone.now.link
        phone.line.setOnline(false); settle(1_000); phone.line.setOnline(true); settle(5_000)
        println("REVIEW after the network went and came: lines ${phone.wires.size}, link ${phone.now.link}")
        phone.line.again(); settle(1_000)
        println("REVIEW after again(): lines ${phone.wires.size}, link ${phone.now.link}")
        phone.kill()
        assertTrue("no line in ten minutes, link $link", lines > 0)
    }
    @Test fun `control, the person opens the app and no work ran`() = opensAfterWork(false)
    @Test fun `the person opens the app after the work in the background`() = opensAfterWork(true)

    /** The first call of a new phone is lost, and a search opens the shop before the next try. */
    @Test fun `a search opens the shop`() = opensTheShop(false)
    @Test fun `the work in the background opens the shop`() = opensTheShop(true)
    private fun opensTheShop(work: Boolean) = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        if (work) phone.line.post(entry(id(), "Ann"))
        val good = at.answer("open_guest_shop", "{}")
        var n = 0
        at.instead["open_guest_shop"] = { if (n++ == 0) { kotlinx.coroutines.delay(1_000); throw OFFLINE } else { kotlinx.coroutines.delay(200); good } }
        phone.line.look(); settle(500)
        phone.does { if (work) phone.line.sendWaiting() else phone.line.find("ann") }
        settle(600_000)
        println("REVIEW opened the shop, work $work: lines ${phone.wires.size}, link ${phone.now.link}, asked ${at.asked}")
        val lines = phone.wires.size
        phone.kill()
        assertTrue("no line in ten minutes", lines > 0)
    }

    /** What LiveUpdate writes onto the lock screen: Words.told gives a time only when before is set. A process that Android freezes writes it once. */
    @Test fun `what the last notice of an entry is made from`() = runTest {
        val at = Servers()
        val phone = Phone(this, at).also { it.line.look(); runCurrent(); it.snapshot() }
        val one = entry(id(), "Ann")
        phone.line.post(one); settle(100)
        phone.line.noticed = one.id // The app is hidden, and seen() is true because of the notice.
        phone.snapshot(2, jobs = listOf(saved(one))); settle(100)
        val said = phone.now.said(one.id)
        println("REVIEW the notice is made from ${said.status.say}, before ${said.before}, at ${said.at}, line ${said.status.line}")
        phone.kill()
        assertEquals(Say.Saved, said.status.say)
        assertTrue("no time for the notice", said.at != null)
    }
}
