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
import typing1994.contract.*
import typing1994.logic.*

private const val ONE = "11111111-2222-4333-8444-555555555555"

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
        a.mark(a.first()!!.n, Step.Ask)
        restart()
        assertEquals(Kept(1, "one", Step.Ask), a.first())
        a.done(1)
        assertEquals(Kept(2, "two", Step.New), a.first())
        assertEquals(1, a.count())
    }

    @Test fun `a phone that cannot write still shows what it kept`() {
        a.add("1", "d1", "one"); db.set("mine", "two")
        db.close()
        val file = context.getDatabasePath("t.db")
        assertTrue(file.setWritable(false) && file.parentFile!!.setWritable(false))
        try {
            db = Db(context, "t.db")
            assertEquals("one", a.first()!!.body)
            assertEquals("two", db.get("mine"))
            assertFalse("the control: nothing new is kept", db.set("mine", "three"))
            assertEquals("two", db.get("mine"))
        } finally { file.parentFile!!.setWritable(true); file.setWritable(true) }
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
        assertEquals(listOf(Failed("1", "one", "23514")), a.failed())
    }

    @Test fun `one shop never touches the entries of another`() {
        a.add("1", "d1", "one")
        b.add("2", "d2", "two")
        val n = a.first()!!.n
        b.done(n); b.fail(n, "x"); b.mark(n, Step.Ask)
        assertEquals(Kept(n, "one", Step.New), a.first())
        assertTrue(b.failed().isEmpty() && a.failed().isEmpty())
        b.forget()
        assertEquals(0, b.count())
        assertEquals("one", a.first()!!.body)
    }

    @Test fun `after a wipe a late answer writes nothing, and no word is left in the file`() {
        val name = "ZEBULON QUARTERMAIN"
        a.add("1", "d1", name)
        a.add("2", "d2", name)
        a.fail(2, name)
        db.set("held", name)
        assertTrue("the search can find it", onDisk(name))
        db.clear()
        a.fail(1, "late"); a.mark(1, Step.Ask); a.done(1)
        assertNull(a.first())
        assertTrue(a.failed().isEmpty())
        assertNull(db.get("held"))
        restart()
        assertFalse(onDisk(name))
    }

    @Test fun `several small things are written in one step, or none of them`() {
        assertEquals(true, db.write(mapOf("a" to "1", "b" to "2")))
        db.writableDatabase.execSQL("CREATE TRIGGER full BEFORE INSERT ON kept WHEN NEW.name = 'z' BEGIN SELECT RAISE(ABORT, 'full'); END")
        assertEquals(false, db.write(mapOf("a" to null, "b" to "3", "z" to "4")))
        assertEquals(listOf("1", "2", null), listOf("a", "b", "z").map(db::get))
        assertEquals(true, db.write(mapOf("a" to null, "b" to "3")))
        assertEquals(listOf(null, "3"), listOf("a", "b").map(db::get))
    }

    @Test fun `what went out once is known after a restart`() {
        val line = db.store("A")
        line.add("one", "d", "one"); line.add("two", "d", "two")
        line.mark(line.first()!!.n, Step.Sent)
        assertEquals(mapOf("one" to Step.Sent, "two" to Step.New), db.store("A").steps())
        assertEquals(emptyMap<String, Step>(), db.store("B").steps())
    }

    @Test fun `a refusal that is not final yet is kept beside the entry`() {
        a.add("1", "d1", "one")
        a.doubt(1, "23505")
        restart()
        assertEquals(Step.Ask to "23505", a.first()!!.step to a.refusal(1))
        assertTrue(a.failed().isEmpty())
        a.fail(1, a.refusal(1)!!)
        assertEquals(listOf(Failed("1", "one", "23505")), a.failed())
        a.refuse("2", "two", "incomplete")
        a.forget("1")
        assertEquals(listOf("2"), a.failed().map { it.id })
        assertEquals("its number stays used", Added.Same, a.add("1", "d1", "one"))
    }

    @Test fun `a step is written whole or not at all, also with a line in it`() {
        a.add("1", "d1", "one")
        db.set("x", "1")
        assertTrue(runCatching { db.step { a.done(1); db.set("x", "2"); throw NoRoom() } }.exceptionOrNull() is NoRoom)
        assertEquals("one" to "1", a.first()?.body to db.get("x"))
        db.step { a.done(1); db.set("x", "2") }
        assertEquals(null to "2", a.first()?.body to db.get("x"))
    }

    /** Nobody has an app with the older files. So they go whole, by their own names, and nothing else goes with them. */
    @Test fun `a file of another version goes whole before anything is read`() {
        db.set("x", "1")
        val older = listOf("line.db", "line.db-journal", "line.db-wal", "line.db-shm", "line.db.shows", "line-2.db", "line-2.db-journal", "line-2.db.shows").map(context::getDatabasePath)
        val others = listOf("line.db.txt", "another.db").map(context::getDatabasePath)
        for (file in older + others) file.writeText("OLD WORDS")
        Db.forgetOlder(context)
        assertEquals(emptyList<File>(), older.filter { it.exists() })
        assertEquals(others, others.filter { it.exists() })
        for (file in others) file.delete()
        assertFalse(onDisk("OLD WORDS"))
        assertEquals("1", db.get("x"))
    }

    /** The disk fails at any write of a step, and the steps after it go on. Nothing that came out of a book is ever written, so nothing of it can stay. */
    @Test fun `no way to the disk takes anything of a book along`() {
        val key = object : Safe { override fun seal(plain: String) = plain; override fun open(sealed: String) = sealed; override fun forget() = Unit }
        val record = RecordRow(8, "customer", "23", 1, "0".repeat(64), mapOf("address" to "HIDDEN STREET"), "0".repeat(64))
        var failed = 0
        for (way in listOf("keep", "remember", "hold", "facts")) for (n in 0 until 12) {
            db.close(); context.deleteDatabase("t.db")
            db = Db(context, "t.db")
            fun session() = Session(db, key, { 1_000L }, db::store, { ONE }, CUSTOMER)
            session().enter(GuestShop("5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01", "only-for-this-test", java.time.Instant.ofEpochMilli(90_000_000).toString()))
            val entry = Mine(ONE, JobKind.Edit, CUSTOMER.id, CUSTOMER.version, mapOf("name" to "ANN"), mapOf("name" to "ANN"), shopId = session().last()!!.shopId, record = record)
            fun step() = when (way) {
                "keep" -> session().keep(entry)
                "remember" -> session().remember(entry)
                "hold" -> check(session().hold(Held(DraftEntry(mapOf("name" to "ANN", "address" to "HIDDEN STREET"), record, shopId = entry.shopId)))) { "no room" }
                else -> { session().remember(entry); session().keep(ONE, Facts(3, JobState.Refused, 1_000L)) }
            }
            var left = n
            db.fails = { left-- == 0 }
            if (runCatching(::step).isFailure) failed++
            db.fails = { false }
            val again = runCatching(::step).isSuccess
            restart()
            assertTrue("the next step goes on, $way $n", again)
            if (way == "hold") assertEquals("the person's own words, $n", mapOf("name" to "ANN"), session().held()?.draft?.values)
            else assertEquals("the person's own words, $way $n", listOf(mapOf("name" to "ANN")), session().mine().map { it.values })
            assertFalse("$way $n", onDisk("HIDDEN"))
        }
        assertTrue("the control: $failed", failed >= 4)
    }

    @Test fun `small things are written over and taken away`() {
        assertTrue(db.set("x", "1")); assertTrue(db.set("x", "2"))
        assertEquals("2", db.get("x"))
        db.remove("x")
        assertNull(db.get("x"))
    }
}
