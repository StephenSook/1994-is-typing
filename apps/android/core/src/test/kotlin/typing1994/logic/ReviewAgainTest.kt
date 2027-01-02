// Aimed orders of the second independent review: an entry that the shop forgot and that goes again (rules 14, 15 and 18).
package typing1994.logic

import java.util.UUID
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

@OptIn(ExperimentalCoroutinesApi::class)
class ReviewAgainTest : TwoShops() {
    private fun id() = UUID.randomUUID().toString()

    /** A question about a forgotten entry is on its way, the person sends the entry again, and then the shop answers that question with a no. */
    private fun no(status: Int, again: Boolean) = runTest {
        val at = Servers()
        val phone = Phone(this, at).also { it.line.look(); runCurrent(); it.snapshot() }
        val one = entry(id(), "Ann")
        phone.line.post(one); settle(100)
        phone.line.shows(one.id)
        at.jobs.clear()
        phone.snapshot(2, jobs = emptyList()); settle(500)
        assertTrue("the control: forgotten", phone.now.isForgotten(one.id))
        assertTrue("the control: the values stand there", phone.now.mayShow)
        at.instead["read_job"] = { delay(3_000); Reply(status, "{\"message\":\"no\"}") }
        // Line.ask is used directly here. The screens of the app do not ask about a forgotten entry.
        phone.does { phone.line.ask(one.id) }; runCurrent()
        val asked = at.asked.count { it == "read_job" }
        at.instead["read_job"] = { delay(20_000); Reply(503, "{}") }
        if (again) { phone.does { phone.line.sendAgain(one.id) }; runCurrent() }
        settle(3_100)
        println("REVIEW $status, sent again $again: questions $asked, may show ${phone.now.mayShow}, link ${phone.now.link}")
        val shown = phone.now.mayShow
        phone.kill()
        assertFalse("values stand there after a $status", shown)
    }
    @Test fun `control, a 403 to a question about a forgotten entry`() = no(403, false)
    @Test fun `a 403 to a question from before the entry went again`() = no(403, true)
    @Test fun `control, a 410 to a question about a forgotten entry`() = no(410, false)
    @Test fun `a 410 to a question from before the entry went again`() = no(410, true)

    /** Two taps at the same moment, and then an add_job whose answer gets lost: the number goes out a third time only after a question. */
    @Test fun `two taps send a forgotten entry once`() = runTest {
        val at = Servers()
        val phone = Phone(this, at).also { it.line.look(); runCurrent(); it.snapshot() }
        val one = entry(id(), "Ann")
        phone.line.post(one); settle(100)
        phone.line.shows(one.id)
        at.jobs.clear()
        phone.snapshot(2, jobs = emptyList()); settle(500)
        assertTrue(phone.now.isForgotten(one.id))
        val before = at.asked.count { it == "add_job" }
        phone.does { phone.line.sendAgain(one.id) }
        phone.does { try { phone.line.sendAgain(one.id) } catch (_: IllegalStateException) { } }
        settle(3_000)
        assertEquals(1, at.asked.count { it == "add_job" } - before)
        assertEquals(listOf(one.id), at.jobs.keys.toList())
        assertEquals(1, phone.now.mine.size)
        phone.kill()
    }

    /**
     * The first entry on a phone without a shop, and the shop cannot be opened yet. The person searches, puts the phone away, and the search
     * opens the shop while nobody looks. With `away` false it is the control.
     */
    private fun searched(away: Boolean) = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        at.instead["open_guest_shop"] = { throw OFFLINE }
        phone.line.look(); runCurrent()
        val one = entry(id(), "Ann")
        phone.line.post(one); runCurrent()
        assertEquals("the control: it waits beside the line", setOf(one.id), phone.now.beside)
        // The screens of the app start no search while nobody looks. Here one goes out then, as it can in Line itself.
        if (away) { phone.looks = false; phone.line.inFront(false); phone.line.look(); settle(40_000) }
        // The next try takes its time and then works.
        at.instead["open_guest_shop"] = { delay(20_000); at.instead -= "open_guest_shop"; Reply(200, Contract.GUEST.write(shopA).toString()) }
        phone.does { phone.line.find("ann") }; runCurrent()
        settle(40_000)
        if (away) { phone.looks = true; phone.line.look(); phone.line.inFront(true); runCurrent() }
        phone.wires.lastOrNull()?.takeIf { it.closed == 0 }?.let { phone.snapshot() }
        for (i in 1..60) { settle(10_000); phone.wires.last().takeIf { it.closed == 0 }?.say(HereSaid(shopA.shopId, 2, 1L + i, "here")) }
        println("REVIEW searched, away $away: ten minutes later the shop has ${at.jobs.size}, the entry says ${phone.says(one.id)}, link ${phone.now.link}, lines ${phone.wires.size}, asked ${at.asked.distinct()}")
        val there = at.jobs.size
        phone.kill()
        assertEquals("the entry reached the shop", 1, there)
    }
    @Test fun `control, a search opens the shop and the person stays`() = searched(false)
    @Test fun `a search opens the shop while nobody looks`() = searched(true)
}
