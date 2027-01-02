package typing1994

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.CompletableDeferred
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
import typing1994.logic.Mine
import typing1994.logic.Reader
import typing1994.contract.JobState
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
    /** The shop is left. These entries of it are not surely in the book or surely out of it again, so they stay in the list, and no other one does. */
    private fun stays(vararg ids: String) { for (id in ids) day.left[id] = day.wishes.getValue(id); day.wishes.clear() }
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
        val found = Found(row(), now.shopId!!, now.turn, now.rights)
        phone.open(found)
        assertEquals("the control", row(), phone.draft.row)
        phone.another()
        join()
        phone.open(found)
        assertNull(phone.draft.row)
        assertEquals(Trouble.Elsewhere, phone.trouble)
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

    @Test fun `a date in the form and in an entry stays the same day when the language changes`() {
        phone.readAs(Reader("mdy"))
        write(); phone.change("birthday", "03/04/1990")
        phone.readAs(Reader("dmy"))
        assertEquals("04/03/1990", phone.draft.values["birthday"])
        assertTrue(phone.hold())
        day.stop(); day.start(); day.snapshot(day.here!!.shot)
        phone.readAs(Reader("ymd"))
        assertEquals("1990/03/04", phone.draft.values["birthday"])
        day.saving = Wish("ANN", now.shopId, JobKind.Add)
        assertTrue(phone.save(Reader("ymd")))
        val id = phone.shown!!
        day.wishes[id] = day.saving!!
        day.rest()
        settle(id, ModelShop.End.Refused)
        phone.readAs(Reader("dmy"))
        assertEquals("04/03/1990", phone.words(entry(id))["birthday"])
        phone.changeIt(entry(id))
        assertEquals("04/03/1990", phone.draft.values["birthday"])
    }

    private var reads = 0
    /** The shop does not know the number any more, and its answers come only when the test lets them go. */
    private fun setAside(): Pair<Mine, List<CompletableDeferred<Unit>>> {
        val id = save()
        settle(id, ModelShop.End.SetAside)
        day.here!!.work.clear()
        val gates = List(2) { CompletableDeferred<Unit>() }
        day.slow = { name -> if (name == "read_job") gates.getOrNull(reads++)?.await() }
        // Its words may go once more: the shop itself says that it has no such number.
        day.warned["ANN"] = 1
        day.saving = day.wishes.getValue(id)
        return entry(id) to gates
    }

    @Test fun `two taps on try again are one question and one more send`() {
        val (entry, gates) = setAside()
        phone.tryAgain(entry); phone.tryAgain(entry); day.rest()
        assertEquals("the first tap has taken the place before the shop is asked", 1, reads)
        gates.forEach { it.complete(Unit) }; day.rest()
        assertEquals("nothing goes before the yes", true to null, phone.mayDouble to day.here!!.work[entry.id])
        phone.typeTwice(entry); phone.typeTwice(entry); day.rest()
        assertEquals("the same number (rule 18)", listOf(entry.id), now.mine.map { it.id })
        assertTrue("it is in the shop again", entry.id in day.here!!.work)
    }
    @Test fun `a second tap from before makes no new entry when the old one is opened again`() {
        val (entry, gates) = setAside()
        phone.tryAgain(entry); phone.tryAgain(entry); day.rest()
        gates[0].complete(Unit); day.rest()
        phone.typeTwice(entry); day.rest()
        day.slow = {}
        phone.show(entry.id); day.rest()
        gates[1].complete(Unit); day.rest()
        assertEquals(listOf(entry.id) to false, now.mine.map { it.id } to phone.mayDouble)
        assertTrue("it is in the shop again", entry.id in day.here!!.work)
    }

    /** What the machine says about a job, as the shop has it too. */
    private fun settle(id: String, end: ModelShop.End) {
        do { val said = day.here!!.step(end); said.forEach(day::news) } while (said.none { it.id == id && it.state != JobState.Typing && it.state != JobState.Checking })
        day.rest()
    }
    private fun entry(id: String) = now.mine.first { it.id == id }
    private fun askedAgain() {
        val before = now.mine.size
        day.saving = Wish("ANN", now.shopId, JobKind.Add)
        repeat(2) {
            assertFalse(phone.save(Reader())); day.rest()
            assertTrue("a second tap on Save is no yes", phone.doubt && phone.shown == null)
            assertEquals(before, now.mine.size)
        }
    }

    @Test fun `refused words that are taken up a second time ask first`() {
        val first = save()
        settle(first, ModelShop.End.Refused)
        phone.show(first); day.rest()
        phone.changeIt(entry(first))
        day.saving = Wish("ANN", now.shopId, JobKind.Add)
        assertTrue("the control: once is no question", phone.save(Reader()))
        val second = phone.shown!!
        day.wishes[second] = day.saving!!
        day.rest()
        assertEquals("the old entry knows the new number", listOf(second), entry(first).heirs)
        settle(second, ModelShop.End.Saved)
        // The refused one still stands in the list, and its words are in the book by now.
        phone.show(first); day.rest()
        phone.changeIt(entry(first))
        askedAgain()
        phone.change("name", "ANNA"); phone.change("name", "ANN")
        assertFalse("the question was about the words that stood there", phone.doubt)
        // It holds after the app was closed too.
        assertTrue(phone.hold())
        day.stop(); day.start(); day.rest()
        askedAgain()
        day.warned["ANN"] = 1
        assertTrue(phone.saveTwice(Reader()))
        day.wishes[phone.shown!!] = day.saving!!
        day.rest()
        assertEquals(3, now.mine.size)
    }

    @Test fun `words that went out under two numbers ask about both, also in the next shop`() {
        val first = save()
        settle(first, ModelShop.End.Unsure)
        phone.tryAgain(entry(first)); day.rest()
        assertTrue(phone.mayDouble)
        day.warned["ANN"] = 1
        day.saving = day.wishes.getValue(first)
        phone.typeTwice(entry(first))
        val second = phone.shown!!
        day.wishes[second] = day.saving!!
        day.rest()
        settle(second, ModelShop.End.Refused)
        phone.show(second); day.rest()
        phone.changeIt(entry(second))
        askedAgain()
        day.here!!.end(); day.cut(); day.time(1)
        assertFalse(phone.save(Reader())); day.rest()
        val goes = phone.wouldLose!!
        stays(first, second)
        phone.lose(goes, taking = true); day.rest()
        assertEquals("ANN", phone.draft.values["name"])
        askedAgain()
    }

    @Test fun `words of an unknown entry go into the next shop only with a question`() {
        val first = save()
        // While the shop is open it is asked, and the words stay where they are.
        phone.changeIt(entry(first)); day.rest()
        assertEquals(first, phone.shown)
        day.here!!.end(); day.cut(); day.time(1)
        phone.changeIt(entry(first)); day.rest()
        assertEquals(listOf(null, "ANN"), listOf(phone.shown, phone.draft.values["name"]))
        askedAgain()
        phone.openShop(); day.rest()
        // The shop had taken this entry and never ended it, so it stays in the list, and nobody has to be asked.
        assertEquals(null, phone.wouldLose)
        stays(first)
        assertEquals("ANN", phone.draft.values["name"])
        askedAgain()
    }

    @Test fun `a full phone says that it cannot keep the draft, and goes on showing it`() {
        write()
        day.setFull(true)
        assertFalse(phone.hold())
        assertEquals(Trouble.Full, phone.trouble)
        assertEquals("ANN", phone.draft.values["name"])
    }

    @Test fun `a full phone is said before the person types`() {
        assertNull("the control", phone.trouble)
        day.setFull(true); day.stop(); day.start()
        assertEquals(Trouble.Full, phone.trouble)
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

    @Test fun `words that a full phone could not clear do not go into the next shop behind an empty form`() {
        write()
        assertTrue(phone.hold())
        day.setFull(true)
        phone.another()
        assertTrue(phone.draft.isEmpty)
        assertEquals("the control: the disk still has them", "ANN", day.session.held()?.draft?.values?.get("name"))
        day.setFull(false)
        day.here!!.end(); day.cut(); day.time(1)
        assertEquals(Link.Ended, now.link)
        phone.openShop(); day.time(1)
        assertEquals(Link.Open, now.link)
        assertNull(day.session.held()?.draft?.values?.get("name"))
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
