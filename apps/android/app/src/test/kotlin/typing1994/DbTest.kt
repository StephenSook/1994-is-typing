package typing1994

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import typing1994.logic.Added
import typing1994.logic.Failed
import typing1994.logic.Kept

/** The real SQLite file, on the oldest and on a new Android. The rules are the ones that LineTest and OutboxTest ask of a store. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [29, 36], application = Application::class)
class DbTest {
    private val context = ApplicationProvider.getApplicationContext<Application>()
    private var db = Db(context, "t.db")
    private val a get() = db.store("shop-a")
    private val b get() = db.store("shop-b")
    private fun restart() { db.close(); db = Db(context, "t.db") }
    /** Everything that the file system still holds, with journals. */
    private fun onDisk(words: String) = context.getDatabasePath("t.db").parentFile!!.walk().filter(File::isFile).any { String(it.readBytes(), Charsets.ISO_8859_1).contains(words) }

    @Test fun `first in, first out, and still there after a restart`() {
        assertEquals(Added.New, a.add("1", "d1", "one"))
        assertEquals(Added.New, a.add("2", "d2", "two"))
        a.mark(a.first()!!.n, true)
        restart()
        assertEquals(Kept(1, "one", true), a.first())
        a.done(1)
        assertEquals(Kept(2, "two", false), a.first())
        assertEquals(1, a.count())
    }

    @Test fun `a number keeps its words for ever`() {
        a.add("1", "d1", "one")
        a.done(1)
        assertEquals("already sent, so nothing is added", Added.Same, a.add("1", "d1", "one"))
        assertEquals(Added.OtherBody, a.add("1", "d9", "other words"))
        assertNull(a.first())
    }

    @Test fun `a refused entry moves with its words`() {
        a.add("1", "d1", "one")
        a.fail(1, "23514")
        assertEquals(0, a.count())
        assertEquals(listOf(Failed("one", "23514")), a.failed())
    }

    @Test fun `one shop never touches the entries of another`() {
        a.add("1", "d1", "one")
        b.add("2", "d2", "two")
        val n = a.first()!!.n
        b.done(n); b.fail(n, "x"); b.mark(n, true)
        assertEquals(Kept(n, "one", false), a.first())
        assertTrue(b.failed().isEmpty() && a.failed().isEmpty())
        b.forgetOthers()
        assertNull(a.first())
        assertEquals("two", b.first()!!.body)
        b.forget()
        assertEquals(0, b.count())
    }

    @Test fun `after a wipe a late answer writes nothing, and no word is left in the file`() {
        val name = "ZEBULON QUARTERMAIN"
        a.add("1", "d1", name)
        a.add("2", "d2", name)
        a.fail(2, name)
        db.set("held", name)
        assertTrue("the search can find it", onDisk(name))
        db.wipe()
        a.fail(1, "late"); a.mark(1, true); a.done(1)
        assertNull(a.first())
        assertTrue(a.failed().isEmpty())
        assertNull(db.get("held"))
        restart()
        assertFalse(onDisk(name))
    }

    @Test fun `small things are written over and taken away`() {
        assertTrue(db.set("x", "1")); assertTrue(db.set("x", "2"))
        assertEquals("2", db.get("x"))
        db.remove("x")
        assertNull(db.get("x"))
    }
}
