// What may say that this person still sees the shop's values: only the newest no of the shop counts, and only a line and a question that began
// after it, in the same session. The same cases as apps/ios/Kit/Tests/KitTests/ConfirmTests.swift.
package typing1994.logic

import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

@OptIn(ExperimentalCoroutinesApi::class)
class ConfirmTest : TwoShops() {
    private val full = Recorded.event("screen-full") as ScreenSaid

    private fun TestScope.phone(at: Servers) = Phone(this, at).also { it.line.look(); runCurrent() }
    /** The shop says no to a search. Then only what begins after that confirms anything. */
    private fun TestScope.refuse(phone: Phone) {
        phone.at.instead["find_records"] = { Reply(403, "{}") }
        phone.does { phone.line.find("ann") }; runCurrent()
    }
    private fun TestScope.picture(phone: Phone, rights: Long, seq: Long = 1) {
        phone.wires.last().say(Recorded.snapshot.copy(shopId = phone.now.shopId!!, seq = seq, headRev = 41, eventNo = 100 + seq, rightsVersion = rights, jobs = emptyList())); runCurrent()
    }
    private fun TestScope.screen(phone: Phone) { phone.wires.last().say(full.copy(shopId = phone.now.shopId!!, seq = 2)); runCurrent() }
    private fun TestScope.nextLine(phone: Phone) { val lines = phone.wires.size; settle(2_000); assertEquals("the next line", lines + 1, phone.wires.size) }
    private fun said(job: JobInSnapshot, rights: Long) = Reply(200, answerOf(job, shopA.shopId).with("rightsVersion", JsonPrimitive(rights)).toString())
    private fun door(sees: String) = Reply(200, Contract.DOOR.write(Contract.DOOR.read(Recorded.value("requests/door-answer-aws")).copy(endsAt = far, sees = sees)).toString())

    @Test fun `a picture with lower rights confirms nothing, and its line is given up`() = runTest {
        val phone = phone(Servers())
        picture(phone, rights = 2)
        assertTrue(phone.now.mayShow)
        refuse(phone)
        assertFalse(phone.now.mayShow)
        nextLine(phone)
        picture(phone, rights = 1)
        assertFalse(phone.now.mayShow)
        assertTrue(phone.wires.last().closed > 0)
        nextLine(phone)
        picture(phone, rights = 2)
        assertTrue(phone.now.mayShow)
        phone.kill()
    }

    @Test fun `an answer from the session before says nothing in the same shop`() = runTest {
        for (status in listOf(200, 403)) {
            val phone = phone(Servers())
            picture(phone, rights = 1)
            val gate = CompletableDeferred<Unit>()
            val id = UUID.randomUUID().toString()
            phone.at.instead["read_job"] = { gate.await(); if (status == 200) phone.at.say(JobInSnapshot(id, JobKind.Add, JobState.Typing, 3)) else Reply(status, "{}") }
            phone.at.instead["join_guest_shop"] = { Reply(200, Contract.GUEST.write(shopA.copy(guestCredential = "c".repeat(shopA.guestCredential.length))).toString()) }
            phone.does { phone.line.question(id) }; runCurrent()
            assertTrue("the control: it is on its way", "read_job" in phone.at.asked)
            phone.line.join(token, sendLoose = false); runCurrent()
            assertFalse("nobody confirmed anything for the person who is here now", phone.now.mayShow)
            // The one who is here now asks too. Its question must not get the number, and so the answer, of the one before.
            val second = CompletableDeferred<Unit>()
            phone.at.instead["read_job"] = { second.await(); throw OFFLINE }
            phone.does { phone.line.question(UUID.randomUUID().toString()) }; runCurrent()
            assertEquals("the control: both are on their way", 2, phone.at.asked.count { it == "read_job" })
            if (status == 403) picture(phone, rights = 1)
            val lines = phone.wires.size
            gate.complete(Unit); runCurrent()
            assertEquals(status == 403, phone.now.mayShow)
            assertNull(phone.now.job(id))
            assertEquals(lines to 0, phone.wires.size to phone.wires.last().closed)
            phone.kill()
        }
    }

    @Test fun `a line whose door was asked before the no is not opened`() = runTest {
        val at = Servers()
        val gate = CompletableDeferred<Unit>()
        at.instead["door"] = { gate.await(); door("everything") }
        val phone = phone(at)
        assertTrue("the control: the door is asked", "door" in at.asked && phone.wires.isEmpty())
        refuse(phone)
        at.instead -= "door"
        gate.complete(Unit); runCurrent()
        assertTrue(phone.wires.isEmpty() && !phone.now.mayShow)
        nextLine(phone)
        picture(phone, rights = 1)
        assertTrue(phone.now.mayShow)
        phone.kill()
    }

    /** A line that still runs can bring the screen again after the right to see it was over. */
    @Test fun `the old screen is there only while the right is confirmed`() = runTest {
        val phone = phone(Servers())
        picture(phone, rights = 1)
        screen(phone)
        val old = phone.now.screen
        assertNotNull(old)
        refuse(phone)
        assertNull(phone.now.screen)
        // The page itself may hold one by now. Nobody gets it as long as the right is not there.
        assertNull(phone.now.copy(page = phone.now.page!!.copy(screen = old)).screen)
        assertNotNull("the control", phone.now.copy(page = phone.now.page!!.copy(screen = old), mayShow = true).screen)
        phone.kill()
    }

    /** The last screen of a dead line is not what stands on the old computer now. */
    @Test fun `the old screen goes with its line`() = runTest {
        val phone = phone(Servers())
        picture(phone, rights = 1)
        screen(phone)
        assertTrue("the control", phone.now.screen != null && phone.now.hasLine)
        phone.wires.last().ears.gone(); runCurrent()
        assertEquals(Triple(true, null, false), Triple(phone.now.mayShow, phone.now.screen, phone.now.hasLine))
        nextLine(phone)
        picture(phone, rights = 1)
        assertNull("the next line brings it whole", phone.now.screen)
        assertTrue(phone.wires.last().sent.any { "need_full_screen" in it })
        screen(phone)
        assertNotNull(phone.now.screen)
        phone.kill()
    }

    /** The door says that this person sees something else now. No picture said so yet, and the next one can come before its screen. */
    @Test fun `what the door changes takes the old screen away for good`() = runTest {
        for ((first, then) in listOf("everything" to "no_screen", "no_screen" to "everything")) {
            val at = Servers()
            var sees = first
            at.instead["door"] = { door(sees) }
            val phone = phone(at)
            picture(phone, rights = 1)
            screen(phone)
            assertEquals("the control, $first", first == "everything", phone.now.screen != null)
            sees = then
            phone.wires.last().ears.gone(); runCurrent()
            nextLine(phone)
            picture(phone, rights = 1, seq = 2)
            assertTrue(phone.now.mayShow)
            assertNull("the picture confirms the right of now, and the screen is from before it", phone.now.screen)
            assertNull(phone.now.copy(sees = true).screen)
            phone.kill()
        }
    }

    /** The first number that anybody names can come from an answer. A picture that is older than that is as old as every other one. */
    @Test fun `the first number of the rights holds for the line too`() = runTest {
        for (call in listOf("add_job", "read_job")) {
            val at = Servers()
            val one = entry()
            at.instead[call] = { said(JobInSnapshot(one.id, JobKind.Add, JobState.Waiting, 1, queuePosition = 0), rights = 5) }
            if (call == "add_job") at.instead["read_job"] = { throw OFFLINE }
            val phone = phone(at)
            if (call == "read_job") phone.line.question(one.id) else phone.line.post(one)
            runCurrent()
            assertEquals(5L to 5L, phone.now.rights to phone.now.page?.rights)
            val line = phone.wires.last()
            assertEquals("it did not say anything yet, so nothing of it is old", 0, line.closed)
            settle(7_000)
            picture(phone, rights = 4)
            assertTrue(phone.now.page!!.needSnapshot && line.closed > 0)
            if (call == "add_job") assertFalse(phone.now.mayShow)
            phone.kill()
        }
    }

    /** The shop's own words about an entry are for the rights under which they were said. */
    @Test fun `a reason that was said under lower rights is neither shown nor compared`() = runTest {
        val at = Servers()
        val one = entry()
        var reason = "the line of an old screen"
        fun refused(rights: Long) = said(JobInSnapshot(one.id, JobKind.Add, JobState.Refused, 3, reason = reason), rights)
        at.instead["add_job"] = { refused(1) }
        val gate = CompletableDeferred<Unit>()
        at.instead["read_job"] = { gate.await(); refused(2) }
        val phone = phone(at)
        picture(phone, rights = 2)
        phone.line.post(one); runCurrent()
        assertEquals("the state counts, and the words do not", JobState.Refused to null, phone.now.state(one.id) to phone.now.reason(one.id))
        reason = "another line of the new one"
        gate.complete(Unit); runCurrent()
        assertEquals("two different words under two different rights are no two contents", JobState.Refused to reason, phone.now.state(one.id) to phone.now.reason(one.id))
        phone.kill()
    }

    // ---------- a no to a search, and a no to the preview of an undo ----------

    private fun said(status: Int, word: String? = null) = Reply(status, if (word == null) "{}" else "{\"details\":\"$word\"}")

    /** These two words are about what was typed. The person may see the book as before. */
    @Test fun `a search that is too wide hides nothing`() = runTest {
        for (word in Refusal.TooMuch.entries) {
            val phone = phone(Servers())
            picture(phone, rights = 1)
            val (turn, lines) = phone.now.turn to phone.wires.size
            phone.at.instead["find_records"] = { said(422, word.text) }
            var heard: Exception? = null
            phone.does { try { phone.line.find("a") } catch (e: Refusal) { heard = e } }; runCurrent()
            assertEquals(word, (heard as Refusal).tooMuch)
            assertTrue(phone.now.mayShow)
            assertEquals(listOf(turn, lines, 0), listOf(phone.now.turn, phone.wires.size, phone.wires.last().closed))
            // Any other word is a no as every other one.
            phone.at.instead["find_records"] = { said(422, "a_word_of_tomorrow") }
            phone.does { phone.line.find("a") }; runCurrent()
            assertTrue(!phone.now.mayShow && phone.wires.last().closed > 0)
            phone.kill()
        }
    }

    /** A 401 and a 410 end the shop, whatever was asked. A 403 to this wish is only its answer. */
    @Test fun `a no to the preview of an undo`() = runTest {
        for (status in listOf(401, 410, 403, 429)) {
            val phone = phone(Servers())
            picture(phone, rights = 1)
            val one = entry()
            phone.line.post(one); runCurrent()
            phone.at.instead["preview_undo"] = { said(status) }
            var end: Any? = "still waiting"
            phone.does { end = try { phone.line.previewUndo(one.id) } catch (e: Refusal) { e.status } }; runCurrent()
            val over = status == 401 || status == 410
            assertEquals("$status", over, phone.now.link == Link.Ended)
            assertEquals("$status", !over, phone.now.mayShow)
            assertEquals(when (status) { 403 -> 403; 429 -> "still waiting"; else -> null }, end)
            if (status == 429) { settle(2_000); assertEquals("nobody had time, so it is asked again", 2, phone.at.asked.count { it == "preview_undo" }) }
            assertTrue("the entry of the person stays", phone.now.mine.any { it.id == one.id })
            phone.kill()
        }
    }

    @Test fun `a late 401 to a preview of the session before ends nothing`() = runTest {
        val phone = phone(Servers())
        picture(phone, rights = 1)
        val gate = CompletableDeferred<Unit>()
        phone.at.instead["preview_undo"] = { gate.await(); said(401) }
        phone.at.instead["join_guest_shop"] = { Reply(200, Contract.GUEST.write(shopA.copy(guestCredential = "c".repeat(shopA.guestCredential.length))).toString()) }
        phone.does { phone.line.previewUndo(UUID.randomUUID().toString()) }; runCurrent()
        assertTrue("the control: it is on its way", "preview_undo" in phone.at.asked)
        phone.line.join(token, sendLoose = false); runCurrent()
        picture(phone, rights = 1)
        gate.complete(Unit); runCurrent()
        assertEquals(Link.Open to true, phone.now.link to phone.now.mayShow)
        phone.kill()
    }

    // ---------- an entry that the shop forgot (rule 18) ----------

    /** Time goes by on a line that is open and says nothing but that it is there. */
    private fun TestScope.quiet(phone: Phone, seconds: Int, from: Long): Long {
        var seq = from
        repeat(seconds) { second ->
            settle(1_000)
            if (second % 10 == 9) phone.wires.last().say(HereSaid(phone.now.shopId!!, Recorded.snapshot.fence, ++seq, "here"))
        }
        runCurrent()
        return seq
    }
    private fun Phone.reads() = at.asked.count { it == "read_job" }

    /** The first question is given up, the next one hears that there is no such job, and then the answer to the first one comes. It is from before, so it says nothing but that the shop had the entry (rule 18). */
    @Test fun `a very late answer about a forgotten entry gives no state`() = runTest {
        for (old in listOf(JobState.Waiting, JobState.Typing, JobState.Saved)) {
            val phone = phone(Servers())
            phone.snapshot()
            val one = entry(UUID.randomUUID().toString())
            phone.line.post(one); settle(100)
            val before = phone.reads()
            val gate = CompletableDeferred<Unit>()
            var first = true
            phone.at.jobs -= one.id
            phone.at.instead["read_job"] = { if (first) { first = false; gate.await(); phone.at.say(JobInSnapshot(one.id, JobKind.Add, old, if (old == JobState.Waiting) 1 else 2)) } else phone.at.say(null) }
            phone.snapshot(2)
            val seq = quiet(phone, 27, 2)
            assertEquals("the control: one hangs, and the next one heard null", before + 2, phone.reads())
            assertEquals(true, phone.now.entries.facts(one.id)?.gone)
            gate.complete(Unit)
            quiet(phone, 60, seq)
            assertEquals("it is a reason for exactly one question", before + 3, phone.reads())
            assertEquals(Say.Unsure to true, phone.says(one.id) to phone.now.entries.facts(one.id)?.gone)
            assertEquals("the control: the same line all the time", 1, phone.wires.size)
            phone.kill()
        }
    }

    /**
     * The shop lost the entry before this phone ever heard of it, so the phone sends it again by itself (rule 18). Then an old answer comes: to the
     * first question or to the first send. Only its rights count.
     */
    @Test fun `an answer from before no such number says nothing`() = runTest {
        for (call in listOf("read_job", "add_job")) for (old in listOf(JobState.Checking, JobState.Saved)) {
            val phone = phone(Servers())
            phone.snapshot()
            val one = entry(UUID.randomUUID().toString())
            val gate = CompletableDeferred<Unit>()
            for (name in listOf("read_job", "add_job")) phone.at.instead[name] = {
                phone.at.instead -= name
                if (name == call) gate.await() else awaitCancellation()
                said(if (old == JobState.Saved) saved(one).copy(stateVersion = 3) else JobInSnapshot(one.id, JobKind.Add, old, 3), rights = 2)
            }
            phone.line.post(one)
            quiet(phone, 60, 1)
            assertEquals("$call $old, the control: it went again by itself", 2, phone.at.given.size)
            assertEquals("$call $old, the control", Say.Waiting to 1L, phone.says(one.id) to phone.now.entries.facts(one.id)?.version)
            gate.complete(Unit); settle(100)
            assertEquals("$call $old", 1L, phone.now.entries.facts(one.id)?.version)
            assertEquals("$call $old, its rights count", 2L, phone.now.rights)
            phone.kill()
        }
    }

    /**
     * The same, but what the phone sends by itself never arrives. The old answer says nothing about the state, and still the shop once had the
     * entry, so it can be in the book. From then on the person is asked before it goes again (rule 18).
     */
    @Test fun `after an answer from before no such number the person is asked`() = runTest {
        for (call in listOf("read_job", "add_job")) for (old in listOf(JobState.Waiting, JobState.Saved, JobState.Undone)) {
            val phone = phone(Servers())
            phone.snapshot()
            val one = entry(UUID.randomUUID().toString())
            val gate = CompletableDeferred<Unit>()
            val old3 = if (old == JobState.Saved) saved(one).copy(stateVersion = 3) else JobInSnapshot(one.id, JobKind.Add, old, 3)
            var sends = 0
            phone.at.instead["read_job"] = { phone.at.instead -= "read_job"; if (call == "read_job") gate.await() else awaitCancellation(); said(old3, rights = 2) }
            phone.at.instead["add_job"] = { if (++sends > 1) throw OFFLINE; if (call == "add_job") gate.await() else awaitCancellation(); said(old3, rights = 2) }
            phone.line.post(one)
            val seq = quiet(phone, 60, 1)
            assertTrue("$call $old, the control: it goes again by itself", sends > 1)
            assertEquals("$call $old, the control: nobody heard of it", 0L, phone.now.entries.facts(one.id)?.version ?: 0)
            assertFalse("$call $old, the control", phone.now.isForgotten(one.id))
            gate.complete(Unit); settle(100)
            val before = sends
            assertTrue("$call $old, the shop once had it", phone.now.isForgotten(one.id))
            assertEquals("$call $old, no state and no proof", Triple(0L, null, null), phone.now.entries.facts(one.id).let { Triple(it?.version, it?.state, it?.proven) })
            assertEquals("$call $old, its rights count", 2L, phone.now.rights)
            phone.snapshot(seq + 1)
            quiet(phone, 300, seq + 1)
            assertEquals("$call $old, it never goes by itself", before to Say.Unsure, sends to phone.says(one.id))
            phone.at.instead -= "add_job"
            phone.does { phone.line.sendAgain(one.id) }; settle(1_000)
            assertEquals("$call $old, the person said yes", 1L, phone.now.entries.facts(one.id)?.version)
            phone.kill()
        }
    }

    /** Two old answers, and the person says yes after the first one. The second one says too that the shop had it, so the person is asked again. */
    @Test fun `an old answer from before the yes asks the person again`() = runTest {
        for (first in listOf("read_job", "add_job")) {
            val phone = phone(Servers())
            phone.snapshot()
            val one = entry(UUID.randomUUID().toString())
            val gates = listOf("read_job", "add_job").associateWith { CompletableDeferred<Unit>() }
            var sends = 0
            val old = { said(JobInSnapshot(one.id, JobKind.Add, JobState.Typing, 2), rights = 1) }
            phone.at.instead["read_job"] = { phone.at.instead -= "read_job"; gates.getValue("read_job").await(); old() }
            phone.at.instead["add_job"] = { if (++sends > 1) throw OFFLINE; gates.getValue("add_job").await(); old() }
            phone.line.post(one)
            val seq = quiet(phone, 60, 1)
            gates.getValue(first).complete(Unit); settle(100)
            assertTrue("$first, the control", phone.now.isForgotten(one.id))
            phone.does { phone.line.sendAgain(one.id) }; settle(100)
            assertFalse("$first, the control: the person said yes", phone.now.isForgotten(one.id))
            val before = sends
            gates.values.forEach { it.complete(Unit) }; settle(100)
            assertTrue("$first, the person is asked again", phone.now.isForgotten(one.id))
            quiet(phone, 120, seq)
            assertEquals("$first, and it does not go by itself", before to Say.Unsure, sends to phone.says(one.id))
            phone.kill()
        }
    }

    /**
     * The send after the yes is still on its way when an old answer comes. Nobody can tell until that send is answered, and then the true state
     * stands there, also when the shop said "no such number" once more in between.
     */
    @Test fun `an old answer while the send after the yes is on its way`() = runTest {
        for (between in listOf(true, false)) {
            val phone = phone(Servers())
            phone.snapshot()
            val one = entry(UUID.randomUUID().toString())
            val (oldRead, oldSend, yes, slow) = List(4) { CompletableDeferred<Unit>() }
            var (sends, there) = 0 to false
            val old = { said(JobInSnapshot(one.id, JobKind.Add, JobState.Saved, 4), rights = 1) }
            val now = JobInSnapshot(one.id, JobKind.Add, JobState.Waiting, 1, queuePosition = 0)
            phone.at.instead["read_job"] = { phone.at.instead -= "read_job"; oldRead.await(); old() }
            phone.at.instead["add_job"] = { if (++sends > 1) throw OFFLINE; oldSend.await(); old() }
            phone.line.post(one)
            val seq = quiet(phone, 60, 1)
            oldRead.complete(Unit); settle(1_000)
            assertTrue("$between, the control", phone.now.isForgotten(one.id))
            phone.at.instead["add_job"] = { sends++; yes.await(); said(now, rights = 1) }
            phone.at.instead["read_job"] = { if (!between && !there) slow.await(); if (there) said(now, rights = 1) else Reply(200, "null") }
            phone.does { phone.line.sendAgain(one.id) }; settle(100)
            oldSend.complete(Unit); settle(100)
            val before = sends
            assertEquals("$between, nobody can tell", true to Say.Unsure, phone.now.isForgotten(one.id) to phone.says(one.id))
            there = true
            yes.complete(Unit); slow.complete(Unit)
            quiet(phone, 20, seq)
            assertEquals("$between, the true state", false to Say.Waiting, phone.now.isForgotten(one.id) to phone.says(one.id))
            assertEquals("$between, it went out no more", before, sends)
            phone.kill()
        }
    }

    /** An old answer is a reason for exactly one question. And when the shop loses the entry again after the yes, the person is asked again. */
    @Test fun `an old answer asks the shop once and a second loss asks the person again`() = runTest {
        val phone = phone(Servers())
        phone.snapshot()
        val one = entry(UUID.randomUUID().toString())
        val first = CompletableDeferred<Unit>()
        val second = CompletableDeferred<Unit>()
        var hold: CompletableDeferred<Unit>? = first
        var sends = 0
        phone.at.instead["add_job"] = {
            sends++
            val gate = hold ?: throw OFFLINE
            hold = null
            gate.await()
            said(JobInSnapshot(one.id, JobKind.Add, JobState.Saved, 4), rights = 1)
        }
        fun questions() = phone.at.asked.count { it == "read_job" }
        phone.line.post(one)
        var seq = quiet(phone, 60, 1)
        var before = questions()
        first.complete(Unit)
        seq = quiet(phone, 120, seq)
        assertEquals("one question", before + 1, questions())
        assertTrue("and its null leaves it with the person", phone.now.isForgotten(one.id))

        hold = second
        phone.does { phone.line.sendAgain(one.id) }; settle(100)
        assertNull("the control: it went out", hold)
        before = sends
        seq = quiet(phone, 60, seq)
        assertTrue("the control: no such number after the yes, so it goes by itself", sends > before && !phone.now.isForgotten(one.id))
        before = questions()
        val went = sends
        second.complete(Unit)
        quiet(phone, 120, seq)
        assertEquals("and nothing goes by itself", went to Say.Unsure, sends to phone.says(one.id))
        assertTrue("the shop had it after the yes too, so the person is asked again", phone.now.isForgotten(one.id))
        assertEquals("one question", before + 1, questions())
        phone.kill()
    }

    /** On a quiet open line nobody asks the database (rule 13), also not about an entry that the shop does not have. */
    @Test fun `nobody asks about a forgotten entry on a quiet line`() = runTest {
        val phone = phone(Servers())
        phone.snapshot()
        val one = entry(UUID.randomUUID().toString())
        phone.line.post(one); settle(100)
        phone.at.jobs -= one.id
        phone.snapshot(2); settle(100)
        assertEquals(true, phone.now.entries.facts(one.id)?.gone)
        val before = phone.reads()
        quiet(phone, 300, 2)
        assertEquals("the control: the same line all the time", 1, phone.wires.size)
        assertTrue("the control: it was asked about once", before > 0)
        assertEquals(before, phone.reads())
        phone.kill()
    }

    /**
     * A picture that does not name it is a reason for one question, until one answer in time came (rule 9). The shop can have it after all. The
     * question never sends the entry again.
     */
    @Test fun `each picture without a forgotten entry is a reason for one question`() = runTest {
        val phone = phone(Servers())
        phone.snapshot()
        val one = entry(UUID.randomUUID().toString())
        phone.line.post(one); settle(100)
        phone.at.jobs -= one.id
        phone.snapshot(2); settle(100)
        val before = phone.reads()
        phone.snapshot(3)
        var seq = quiet(phone, 1, 3)
        assertEquals("one question after the picture", before + 1, phone.reads())
        seq = quiet(phone, 60, seq)
        assertEquals("none after the next words of the line", before + 1, phone.reads())
        assertEquals(true, phone.now.entries.facts(one.id)?.gone)
        // Nobody sees it, so nobody asks. The reason stays until somebody looks.
        phone.line.shows(one.id, false)
        phone.snapshot(++seq)
        seq = quiet(phone, 20, seq)
        assertEquals("it is not drawn", before + 1, phone.reads())
        phone.at.jobs[one.id] = saved(one)
        phone.line.shows(one.id, true)
        seq = quiet(phone, 1, seq)
        assertEquals("one more after the next picture", before + 2, phone.reads())
        assertEquals(Say.Saved, phone.says(one.id))
        assertNotNull("with its proof", phone.now.receipt(one.id))
        quiet(phone, 60, seq)
        assertEquals(before + 2 to 1, phone.reads() to phone.wires.size)
        assertEquals("it was sent once, by the person", 1, phone.at.given.size)
        phone.kill()
    }

    /** An entry that the shop forgot. slow = its first add_job arrives, and the answer waits for this. */
    private fun TestScope.forgotten(slow: CompletableDeferred<Unit>? = null): Pair<Phone, Mine> {
        val at = Servers()
        if (slow != null) at.instead["add_job"] = {
            at.instead -= "add_job"
            val id = at.given.last().second.id
            at.jobs[id] = JobInSnapshot(id, JobKind.Add, JobState.Waiting, 1, queuePosition = 0)
            slow.await()
            at.say(JobInSnapshot(id, JobKind.Add, JobState.Typing, 2))
        }
        val phone = phone(at)
        phone.snapshot()
        val one = entry(UUID.randomUUID().toString())
        phone.line.post(one)
        val seq = quiet(phone, 30, 1)
        assertEquals("the control: the shop had it", true, phone.now.entries.facts(one.id)?.let { it.version == 1L && !it.gone })
        phone.at.jobs -= one.id
        phone.snapshot(seq + 1); settle(100)
        assertTrue(phone.now.isForgotten(one.id))
        return phone to one
    }

    /** The question went out after the shop forgot the entry and before it went again. So its job is a true word, only a late one (rule 18). And the rights that it names are of the person. */
    @Test fun `higher rights count also from a question that nobody waits for`() = runTest {
        val (phone, one) = forgotten()
        val gate = CompletableDeferred<Unit>()
        phone.at.instead["read_job"] = { gate.await(); said(JobInSnapshot(one.id, JobKind.Add, JobState.Typing, 9), rights = 2) }
        phone.does { phone.line.ask(one.id) }; runCurrent()
        phone.at.instead["read_job"] = { throw OFFLINE }
        phone.does { phone.line.sendAgain(one.id) }; runCurrent()
        assertTrue("the control", phone.now.mayShow)
        val lines = phone.wires.size
        gate.complete(Unit); runCurrent()
        assertEquals("the values go, and the line of the old rights too", false to 1, phone.now.mayShow to phone.wires[lines - 1].closed)
        assertEquals("its job counts as a word", 9L, phone.now.entries.facts(one.id)?.version)
        phone.kill()
    }

    /** The first answer to add_job comes after the shop forgot the number and the person sent it again. It is about the life before (rule 18). */
    @Test fun `a send from before the shop forgot the number says nothing about the new one`() = runTest {
        val gate = CompletableDeferred<Unit>()
        val (phone, one) = forgotten(slow = gate)
        phone.does { phone.line.sendAgain(one.id) }; settle(100)
        assertEquals("the control: it went twice, and begins again", 2 to 1L, phone.at.given.size to phone.now.entries.facts(one.id)?.version)
        gate.complete(Unit); settle(100)
        assertEquals(Say.Waiting to 1L, phone.says(one.id) to phone.now.entries.facts(one.id)?.version)
        phone.kill()
    }

    /** The line of the old shop is closed on the way into the new one, and that is a word too. Nobody asks the old shop then, and its rights do not count here. */
    @Test fun `nobody asks the old shop on the way into the next one`() = runTest {
        val at = Servers()
        val before = phone(at)
        before.snapshot()
        val one = entry(UUID.randomUUID().toString())
        before.line.post(one); settle(100)
        val phone = Phone(this, at, before.stop())
        before.kill()
        at.instead["read_job"] = { said(at.jobs.getValue(at.text(it, "job_id")), rights = 4) }
        phone.line.look(); runCurrent()
        phone.line.shows(one.id); runCurrent()
        val asked = phone.reads()
        phone.line.join(token, sendLoose = false); runCurrent()
        assertEquals("the control", shopB.shopId, phone.now.shopId)
        assertEquals("a question about the old shop", asked, phone.reads())
        phone.snapshot()
        assertTrue("the rights of the old shop do not count here", phone.now.mayShow)
        phone.kill()
    }

    /** The shop refuses the entry, and at the same moment the door says no as well. The refusal on the disk has to reach the list. */
    @Test fun `a refusal and a no of the door at the same moment`() = runTest {
        for (late in 0L..60) {
            val at = Servers()
            val phone = phone(at)
            phone.snapshot()
            at.instead["door"] = { delay(100); Reply(403, "{}") }
            at.instead["add_job"] = { delay(70 + late); Reply(403, "{}") }
            phone.wires.last().ears.gone()
            settle(1_000)
            val one = entry(UUID.randomUUID().toString())
            phone.line.post(one)
            settle(40_000)
            assertEquals("$late, the control: both said no", listOf(1, false), listOf(at.given.size, phone.now.mayShow))
            assertEquals("$late", Say.Dropped, phone.says(one.id))
            phone.kill()
        }
    }
}
