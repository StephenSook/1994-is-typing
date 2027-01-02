package typing1994

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import java.io.IOException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import typing1994.contract.*
import typing1994.logic.*

/**
 * The rights of this person go up, also while the app is closed. Every copy of a record goes, in memory and on the disk: of an entry that the
 * shop has without a receipt, of one that waits on this phone, of the draft and of the open form. What the person typed stays.
 * The same case as in apps/ios/Kit/Tests/KitTests/SameTests.swift.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = Application::class)
class RaiseTest {
    private val here = StoryPhone(ApplicationProvider.getApplicationContext<Application>())
    private val phone get() = here.phone
    private val secret = "HIDDEN STREET 9"
    private var seq = 0
    @After fun end() = here.clear()

    private fun json(text: String) = Json.parseToJsonElement(text).jsonObject
    private fun picture(rights: Int, jobs: String = "") =
        here.machine(json("""{"seq":${++seq},"t":"snapshot","headRev":41,"eventNo":${200 + rights * 10 + seq},"rightsVersion":$rights,"power":"on","paused":false,"jobs":[$jobs]}"""), false)
    private fun row(address: String, version: Long) = RecordRow(8, "customer", "23", version, "0".repeat(64), mapOf("name" to "MARIA", "address" to address), "0".repeat(64))
    private fun finds(row: RecordRow?) { here.finds = { if (row == null) throw IOException("no network") else Reply(200, "[" + Contract.json.encodeToString(RecordRow.serializer(), row) + "]") } }
    private fun open(name: String) {
        var found: Found? = null
        here.does { found = phone.find("23")!!.single() }
        phone.open(found!!)
        phone.change("name", name)
    }
    private fun change(name: String): String {
        open(name)
        assertTrue(phone.save(Reader()))
        here.quiet()
        return phone.shown!!
    }

    /** The form stays behind an entry that is opened. What its own reading says does not stand under that entry. */
    @Test fun `the error of a reading does not stand under another entry`() {
        here.open()
        picture(1)
        finds(row(secret, 1))
        val other = change("ANN")
        phone.another()
        open("EVE")
        phone.show(other)
        finds(null)
        picture(2)
        here.quiet()
        assertEquals("the control", WhyNot.Unread(Trouble.Failed) to other, phone.whyNot(here.now) to phone.shown)
        assertNull(phone.trouble)
        phone.another()
        assertEquals("it stands over Save", WhyNot.Unread(Trouble.Failed), phone.whyNot(here.now))
    }

    /** A question never outlives the version of the record that it was asked about. Found in the web page first. The same case as in WhyNotTests.swift. */
    @Test fun `somebody else changes the same box while the phone asks if it may go twice`() {
        here.open()
        picture(1)
        finds(row("1 WAY", 3))
        fun changes(street: String): String { open("MARIA"); phone.change("address", street); assertTrue(phone.save(Reader())); here.quiet(); return phone.shown!! }
        val first = changes("2 WAY")
        picture(1, """{"id":"$first","kind":"edit","state":"refused","stateVersion":2,"reason":"no"}""")
        phone.changeIt(here.now.mine.single { it.id == first })
        assertTrue(phone.save(Reader()))
        here.quiet()
        phone.show(first)
        phone.changeIt(here.now.mine.single { it.id == first })
        assertFalse(phone.save(Reader()))
        assertTrue("the control: the phone asks", phone.doubt)
        val before = here.now.mine.size

        finds(row("9 ROAD", 4).copy(hash = "4".repeat(64)))
        picture(2, """{"id":"$first","kind":"edit","state":"refused","stateVersion":2,"reason":"no"}""")
        here.quiet()
        assertFalse("the control: it was read anew", phone.draft.isBare)
        assertEquals("the question was about the record of before", false to null, phone.doubt to phone.whyNot(here.now))
        assertFalse(phone.saveTwice(Reader()))
        here.quiet()
        assertEquals(before, here.now.mine.size)
        // It asks anew, and what goes after the yes is a change of the version that the person saw. So the shop says conflict.
        assertFalse(phone.save(Reader()))
        assertTrue(phone.saveTwice(Reader()))
        here.quiet()
        val sent = here.now.mine.single { it.id == phone.shown }
        assertEquals("2 WAY" to 3L, sent.send["address"] to sent.row!!.rowVersion)
        picture(2, """{"id":"${sent.id}","kind":"edit","state":"conflict","stateVersion":3}""")
        phone.askMine(here.now.mine.single { it.id == sent.id })
        here.quiet()
        val both = phone.compared(here.now.mine.single { it.id == sent.id }, phone.theirs!!).single { it.field.key == "address" }
        assertEquals("both stand there before anything goes over the new one", "9 ROAD" to "2 WAY", both.theirs to both.mine)
    }

    @Test fun `a record that was read under older rights goes everywhere`() = goes(closed = false)
    @Test fun `a record that was read under older rights goes everywhere after a restart`() = goes(closed = true)
    private fun goes(closed: Boolean) {
        here.open()
        picture(1)
        finds(row(secret, 1))
        val there = change("ANN")
        here.send(json("""{"answer":"job","job":{"id":"$there","kind":"edit","state":"waiting","stateVersion":1,"queuePosition":0}}"""))
        val waits = change("BOB")
        phone.another()
        open("EVE")
        assertTrue(phone.hold())
        assertEquals("the control", List(2) { secret }, here.now.mine.map { it.record?.values?.get("address") })
        assertFalse("nothing of the book is ever on the disk", here.onDisk(secret))
        if (closed) {
            here.close(); here.open(); seq = 0
            assertEquals("only the person's own words come back", mapOf("name" to "EVE"), phone.draft.values)
        }

        finds(null)
        picture(2)
        assertFalse(here.onDisk(secret))
        assertEquals("only which record it was", List(2) { emptyMap<String, String>() }, here.now.mine.map { it.record?.values })
        assertEquals(mapOf("name" to "BOB"), here.now.mine.single { it.id == waits }.send)
        assertEquals(mapOf("name" to "EVE"), phone.draft.values)
        assertEquals(emptyMap<String, String>(), phone.draft.row!!.values)
        assertEquals(Trouble.Failed, phone.trouble)
        assertFalse("without the network nothing goes out", phone.save(Reader()))
        here.quiet()
        assertEquals(Trouble.Failed, phone.trouble)
        assertEquals(2, here.now.mine.size)

        finds(row("NEW STREET", 2))
        assertFalse("the person sees the record first", phone.save(Reader()))
        here.quiet()
        assertEquals(mapOf("name" to "EVE", "address" to "NEW STREET"), phone.draft.values)
        assertNull(phone.trouble)
        assertTrue(phone.save(Reader()))
        here.quiet()
        here.now.mine.single { it.id == phone.shown }.let { assertEquals(mapOf("name" to "EVE") to 1L, it.send to it.row!!.rowVersion) }

        // "Change it" reads the record again too.
        picture(2, """{"id":"$there","kind":"edit","state":"refused","stateVersion":5,"reason":"no"}""")
        phone.another()
        phone.show(there)
        finds(null)
        phone.changeIt(here.now.mine.single { it.id == there })
        here.quiet()
        assertEquals(Trouble.Failed to there, phone.trouble to phone.shown)
        finds(row("NEW STREET", 2))
        phone.changeIt(here.now.mine.single { it.id == there })
        here.quiet()
        assertEquals(mapOf("name" to "ANN", "address" to "NEW STREET"), phone.draft.values)
        assertEquals(1L, phone.draft.row!!.rowVersion)
    }
}
