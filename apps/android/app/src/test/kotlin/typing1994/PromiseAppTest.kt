package typing1994

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import typing1994.contract.JobKind
import typing1994.contract.RecordRow
import typing1994.logic.Found
import typing1994.logic.Link
import typing1994.logic.Reader
import typing1994.logic.Stake

/** What the open form owes the person, on the real file. The rest of the seven promises is in PromiseTest of core. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = Application::class)
class PromiseAppTest {
    private val day = Day(ApplicationProvider.getApplicationContext<Application>(), 1)
    @Before fun start() { day.start(); day.snapshot(day.here!!.shot) }
    @After fun end() { day.check(); assertNull(day.broken); day.clear() }
    private val phone get() = day.phone
    private val now get() = day.news

    private fun row() = RecordRow(1, "customer", "23", 1, "0".repeat(64), mapOf("name" to "ANN"), "0".repeat(64))
    private fun write(name: String = "ANN") { for ((k, v) in listOf("name" to name, "postcode" to "13010-000", "state" to "SP")) phone.change(k, v) }
    private fun save(name: String = "ANN"): String {
        write(name)
        day.saving = Wish(name, now.shopId, JobKind.Add)
        assertTrue(phone.save(Reader()))
        val id = phone.shown!!
        day.wishes[id] = day.saving!!
        day.rest()
        return id
    }
    private fun join() = day.does { assertTrue(phone.join("t".repeat(24), false, phone.leaving()!!)) }!!.getOrThrow()

    @Test fun `a draft of one shop does not come up in another, and a join takes it off the disk`() {
        write()
        assertTrue(phone.hold())
        join()
        assertTrue(phone.draft.isEmpty)
        assertNull(day.session.held())
        day.stop(); day.start()
        assertTrue(phone.draft.isEmpty)
    }

    @Test fun `a record that was found in one shop does not open in another`() {
        val found = Found(row(), now.shopId!!)
        phone.open(found)
        assertEquals("the control", row(), phone.draft.row)
        phone.another()
        join()
        phone.open(found)
        assertNull(phone.draft.row)
        assertEquals(Trouble.Failed, phone.trouble)
    }

    @Test fun `the same words under a new number only after the shop was asked and the person saw the warning`() {
        val id = save()
        repeat(2) { day.here!!.step(ModelShop.End.Unsure).forEach(day::news) }
        val entry = now.mine.single()
        phone.tryAgain(entry); day.rest()
        assertEquals("nothing went out without a yes", 1, now.mine.size)
        assertTrue(phone.mayDouble)
        day.warned["ANN"] = 1
        day.saving = day.wishes.getValue(id)
        phone.typeTwice(entry)
        day.wishes[phone.shown!!] = day.wishes.getValue(id)
        day.rest()
        assertEquals(2, now.mine.size)
        assertFalse(phone.mayDouble)
    }

    @Test fun `a full phone says that it cannot keep the draft, and goes on showing it`() {
        write()
        day.setFull(true)
        assertFalse(phone.hold())
        assertEquals(Trouble.Full, phone.trouble)
        assertEquals("ANN", phone.draft.values["name"])
    }

    @Test fun `after the end of a shop the person says what becomes of the words in the form`() {
        for (taking in listOf(true, false)) {
            write()
            day.here!!.end(); day.cut(); day.time(1)
            assertEquals(Link.Ended, now.link)
            assertFalse(phone.save(Reader())); day.rest()
            assertEquals(Leaving(Stake(), Writing.Words), phone.wouldLose)
            assertTrue(now.mine.isEmpty())
            phone.lose(phone.wouldLose!!, taking); day.rest()
            assertEquals(if (taking) "ANN" else null, phone.draft.values["name"])
            if (taking) assertEquals(now.shopId, phone.draft.shopId)
            phone.another()
        }
    }

    @Test fun `a look at an entry does not throw away what is half written`() {
        val id = save()
        phone.another()
        write("Half"); phone.show(id); phone.another()
        assertEquals(null to "Half", phone.shown to phone.draft.values["name"])
        phone.another()
        assertTrue("a second tap, in the form itself, empties it", phone.draft.isEmpty)
    }

    @Test fun `words written while a join is asked for are not lost in silence`() {
        val seen = phone.leaving()!!
        val before = day.shops.size
        write()
        assertEquals(false, day.does { phone.join("t".repeat(24), false, seen) }!!.getOrThrow())
        assertEquals("ANN", phone.draft.values["name"])
        assertEquals("the invitation was not used", before, day.shops.size)
    }
}
