package typing1994.logic

import java.util.UUID
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/**
 * The book of what is known, by itself: docs/plan/CONTRACT.md, "Only an answer to read_job proves". The shared stories play most of its rules with
 * the whole phone. Here are the ones that they cannot say. The same cases as apps/ios/Kit/Tests/KitTests/BookTests.swift.
 */
class BookTest : TwoShops() {
    /** A book with a clock, and the answers of a shop. */
    private class Desk {
        var book = Book("shop", 1)
        var now = 100_000L
        fun picture(vararg jobs: Hint, rights: Long = 1) { book.lineOpens(); book.picture(jobs.toList(), rights, now, now) }
        fun hint(id: String, version: Long, state: JobState, kind: JobKind = JobKind.Add, reason: String? = null, target: String? = null) = book.hint(Hint(id, kind, state, version, reason, target = target), now, now)
        fun ask(id: String) = book.ask(id, now, now)
        fun answer(number: Int, job: JobInSnapshot?, proves: Boolean = true) = book.answer(number, job, proves, now)
        fun asked(id: String, job: JobInSnapshot?, proves: Boolean = true) = answer(ask(id), job, proves)
        fun next(vararg seen: String, must: List<String> = emptyList()) = book.next(seen.toList(), must, now)
        /** The app ends and starts again, with what is on the disk and nothing else. */
        fun restart(id: String) {
            val facts = book.facts(id)?.let { Contract.json.decodeFromString(Facts.serializer(), Contract.json.encodeToString(Facts.serializer(), it)) }
            book = Book("shop", book.rights, book.operations)
            book.remember(id, JobKind.Add, facts, now)
        }
    }
    private fun job(version: Long, state: JobState = JobState.Saved, rights: Long = 1, change: (ReceiptView) -> ReceiptView = { it }) =
        JobInSnapshot("a", JobKind.Add, state, version, receipt = if (state == JobState.Saved) change((Recorded.event("job-saved") as JobSaid).receipt!!) else null).copy(rights = rights)

    // ---------- one version, two contents ----------

    @Test fun `two words under one version stay unclear under newer rights, after a restart and until a higher version`() {
        for (closed in listOf(false, true)) {
            val desk = Desk()
            desk.picture()
            desk.asked("a", job(4))
            assertEquals("the control", Word.Plain(JobState.Saved), desk.book.word("a"))
            desk.hint("a", 4, JobState.Undone)
            assertEquals(Word.CouldNotTell, desk.book.word("a"))
            if (closed) desk.restart("a")
            desk.picture(rights = 2)
            desk.asked("a", job(4, rights = 2))
            assertEquals("the same version cannot settle it by itself", Word.CouldNotTell, desk.book.word("a"))
            desk.asked("a", job(5, rights = 2))
            assertEquals(Word.Plain(JobState.Saved), desk.book.word("a"))
        }
    }
    /** What a refused entry says is compared like a receipt (rule 11). */
    @Test fun `another reason under the same version is another content`() {
        val desk = Desk()
        desk.picture()
        desk.hint("a", 3, JobState.Refused, reason = "NO ROOM")
        desk.hint("a", 3, JobState.Refused)
        desk.hint("a", 3, JobState.Refused, reason = "NO ROOM")
        assertEquals("one that leaves it out says nothing else", Word.Of(JobState.Refused) to "NO ROOM", desk.book.word("a") to desk.book.reason("a"))
        desk.hint("a", 3, JobState.Refused, reason = "WRONG DATE")
        assertEquals(Word.CouldNotTell, desk.book.word("a"))
    }
    /** Somebody who may see fewer boxes gets another receipt and another reason of the same entry. */
    @Test fun `receipts and reasons are compared only under the same rights`() {
        val desk = Desk()
        desk.picture()
        desk.asked("a", job(4))
        desk.picture(rights = 2)
        desk.asked("a", job(4, rights = 2) { it.copy(device = "another") })
        assertEquals("other rights, so it is not compared", Word.Plain(JobState.Saved), desk.book.word("a"))
        desk.asked("a", job(4, rights = 2) { it.copy(device = "another", fields = it.fields.reversed()) })
        assertEquals("another order is the same receipt", Word.Plain(JobState.Saved), desk.book.word("a"))
        desk.asked("a", job(4, rights = 2) { it.copy(device = "a third one") })
        assertEquals("the same rights", Word.CouldNotTell, desk.book.word("a"))
        desk.hint("a", 5, JobState.Refused, reason = "NO ROOM IN STREET")
        desk.picture(rights = 3)
        desk.hint("a", 5, JobState.Refused, reason = "NO ROOM")
        assertEquals(Word.Of(JobState.Refused), desk.book.word("a"))
    }
    /** The state can be read and its receipt cannot. The state counts, and nothing calls it saved. */
    @Test fun `a state counts also beside a receipt that proves nothing`() {
        val desk = Desk()
        desk.picture()
        desk.asked("a", job(4), proves = false)
        assertEquals(Triple(Word.CouldNotTell, 4L, JobState.Saved), desk.book.facts("a").let { Triple(desk.book.word("a"), it?.version, it?.state) })
        desk.restart("a")
        assertEquals(Word.CouldNotTell, desk.book.word("a"))
        desk.picture()
        desk.book.tryAgain("a", desk.now)
        desk.asked("a", job(4))
        assertEquals("it can be read now", Word.Plain(JobState.Saved), desk.book.word("a"))
    }

    // ---------- no such number ----------

    @Test fun `no such job ends the history of a number`() {
        for (closed in listOf(false, true)) {
            val desk = Desk()
            desk.picture()
            desk.hint("a", 5, JobState.Typing)
            assertEquals(Book.Meaning.Unknown(knew = true), desk.asked("a", null))
            assertEquals("the machine had it in its hands", Word.CouldNotTell, desk.book.word("a"))
            if (closed) desk.restart("a")
            desk.picture()
            desk.hint("a", 1, JobState.Waiting)
            assertEquals("its versions begin again", Word.Of(JobState.Waiting), desk.book.word("a"))
        }
    }
    @Test fun `a late no such job says nothing`() {
        val desk = Desk()
        desk.picture()
        desk.hint("a", 2, JobState.Typing)
        val first = desk.ask("a")
        desk.hint("a", 3, JobState.Checking)
        assertEquals(Book.Meaning.Late to 3L, desk.answer(first, null) to desk.book.facts("a")?.version)
        val second = desk.ask("a")
        desk.now += 25_000
        assertEquals("after its time", Book.Meaning.Late to 3L, desk.answer(second, null) to desk.book.facts("a")?.version)
        assertEquals(Book.Meaning.Unknown(knew = false), desk.asked("b", null))
    }

    // ---------- who is asked about ----------

    private fun hint(id: String, version: Long, state: JobState) = Hint(id, JobKind.Add, state, version)
    private fun saved(id: String, version: Long = 2) = Hint(id, JobKind.Add, JobState.Saved, version)
    @Test fun `three questions run at the same time, and one for each entry`() {
        val desk = Desk()
        desk.picture(saved("a"), saved("b"), saved("c"), saved("d"))
        val asked = mutableListOf<String>()
        for (i in 1..9) { val id = desk.next("a", "b", "c", "d", must = listOf("c")).id ?: break; asked += id; desk.ask(id) }
        assertEquals("one that went out without an answer goes first, and nobody is asked about twice", listOf("c", "a", "b"), asked)
    }
    @Test fun `the wait gets twice as long until half a minute, and an answer ends it`() {
        val desk = Desk()
        desk.picture(saved("a"))
        val waits = (1..8).map { n ->
            assertTrue(desk.book.fails(desk.ask("a"), desk.now))
            val next = desk.next("a")
            assertNull(next.id)
            val wait = next.later!! - desk.now
            desk.now = next.later
            assertEquals(n >= 3, desk.book.isSilent("a"))
            wait
        }
        assertEquals(listOf(500L, 1000, 2000, 4000, 8000, 16000, 30000, 30000), waits)
        assertEquals(Book.Meaning.Good, desk.asked("a", job(2)))
        assertTrue(!desk.book.isSilent("a") && desk.next("a").id == null)
    }
    /** An answer that is late is no answer, so the entry is asked about again. And one of another entry does not disturb it. */
    @Test fun `only what is about this entry makes its answer late`() {
        val desk = Desk()
        desk.picture(saved("a", 4), Hint("b", JobKind.Add, JobState.Typing, 2))
        val first = desk.ask("a")
        desk.hint("b", 3, JobState.Saved)
        assertEquals(Book.Meaning.Good, desk.answer(first, job(4)))
        val second = desk.ask("a")
        desk.hint("u", 2, JobState.Saved, JobKind.Undo, target = "b")
        assertEquals("an undo of another entry", Book.Meaning.Good, desk.answer(second, job(4)))
        val third = desk.ask("a")
        desk.hint("r", 2, JobState.Saved, JobKind.Restore)
        assertEquals("a restore can take any of them back", Book.Meaning.Late to Word.Checking(again = true), desk.answer(third, job(4)) to desk.book.word("a"))
        assertEquals("a", desk.next("a").id)
        desk.asked("a", job(4))
        desk.hint("r", 2, JobState.Saved, JobKind.Restore)
        assertEquals("the same one disturbs only once", Word.Plain(JobState.Saved), desk.book.word("a"))
    }
    @Test fun `while the app is away the waits stand still and nobody is asked`() {
        val desk = Desk()
        desk.picture(saved("a"))
        val number = desk.ask("a")
        desk.book.rests(true, desk.now)
        desk.now += 300_000
        assertNull(desk.next("a").id)
        desk.book.rests(false, desk.now)
        assertFalse("it counts as never asked", desk.book.fails(number, desk.now) || desk.book.isSilent("a"))
        assertEquals("a", desk.next("a").id)
    }

    /** One late answer is asked again at once. From the second in a row on the question waits like one without an answer (rule 10). */
    @Test fun `after the second late answer in a row the next question waits`() {
        for (none in listOf(false, true)) {
            val desk = Desk()
            desk.picture(hint("a", 2, JobState.Typing))
            var rights = 1L
            fun late() { val n = desk.ask("a"); desk.picture(hint("a", 2, JobState.Typing), rights = ++rights); assertEquals(Book.Meaning.Late, desk.answer(n, if (none) null else job(2, JobState.Typing, rights - 1))) }
            late()
            assertEquals("the first one at once, none $none", "a", desk.next("a").id)
            val waits = (1..8).map { late(); assertNull(desk.next("a").id); (desk.next("a").later!! - desk.now).also { w -> desk.now += w; assertEquals("a", desk.next("a").id) } }
            assertEquals(listOf(500L, 1_000L, 2_000L, 4_000L, 8_000L, 16_000L, 30_000L, 30_000L), waits)
            desk.asked("a", job(3, JobState.Typing, rights))
            late()
            assertEquals("an answer in its time begins again", "a", desk.next("a").id)
            late(); desk.book.tryAgain("a", desk.now)
            assertEquals("the person does not wait", "a", desk.next("a").id)
        }
    }
    /** A question can fail while the app is away. The time away is no reason to wait longer than rule 10 says. */
    @Test fun `after an hour away nobody waits longer than thirty seconds`() {
        val desk = Desk()
        desk.picture(hint("a", 2, JobState.Saved))
        desk.book.rests(true, desk.now)
        desk.now += 3_000_000
        for (n in 1..8) desk.book.fails(desk.ask("a"), desk.now)
        desk.now += 600_000
        desk.book.rests(false, desk.now)
        desk.now += 30_000
        assertEquals("a", desk.next("a").id)
    }

    /**
     * The third question in a row breaks, so the next one waits two seconds. Before the rest, during it, or after the return and before anybody
     * told the book: nobody waits longer than that after the person came back.
     */
    @Test fun `a wait is as long as it is`() {
        for (order in listOf("before", "while away", "after")) {
            val desk = Desk()
            fun breaks() = repeat(3) { desk.book.fails(desk.ask("a"), desk.now) }
            desk.picture(hint("a", 2, JobState.Saved))
            // A rest from before counts for nothing.
            desk.book.rests(true, desk.now); desk.now += 800_000; desk.book.rests(false, desk.now)
            if (order == "before") { breaks(); desk.now += 1_000 }
            desk.book.rests(true, desk.now)
            desk.now += 500_000
            if (order == "while away") {
                breaks()
                assertEquals("the work in the background waits in real time", null to "a", desk.book.next(emptyList(), listOf("a"), desk.now + 1_999).id to desk.book.next(emptyList(), listOf("a"), desk.now + 2_000).id)
            }
            desk.now += 1_900_000
            if (order == "after") breaks()
            desk.book.rests(false, desk.now)
            // One second of it was over before the phone was put away.
            val left = if (order == "before") 1_000L else 2_000L
            desk.now += left - 1
            assertNull("$order: the wait stands still, and it does not go away", desk.next("a").id)
            desk.now += 1
            assertEquals(order, "a", desk.next("a").id)
        }
    }
    /** Nobody said why, and then somebody does. No reason is not a content, so this fills it and is no second one. */
    @Test fun `a reason that comes later fills the place`() {
        val desk = Desk()
        fun said(reason: String?) = desk.hint("a", 3, JobState.Refused, reason = reason)
        desk.picture()
        said(null); said("other"); said(null)
        assertEquals(Word.Of(JobState.Refused) to "other", desk.book.word("a") to desk.book.reason("a"))
        said("full")
        assertEquals(Word.CouldNotTell, desk.book.word("a"))
    }
    /** The person says that a forgotten entry goes once more. A "no such number" to a question from before that comes too late to count. */
    @Test fun `no such number to a question from before the person said yes is late`() {
        val desk = Desk()
        desk.picture(hint("a", 7, JobState.Waiting))
        desk.asked("a", null)
        assertEquals(true, desk.book.facts("a")?.gone)
        val old = desk.ask("a")
        desk.book.forgets("a")
        desk.hint("a", 1, JobState.Waiting)
        assertEquals(Book.Meaning.Late, desk.answer(old, null))
        assertEquals(Word.Of(JobState.Waiting) to 1L, desk.book.word("a") to desk.book.facts("a")?.version)
    }
    /** Only "no such number" draws the line (rule 18). What was asked after it and before the yes can be true, so it counts as a late word. */
    @Test fun `a true answer from between no such number and the yes is not lost`() {
        val desk = Desk()
        desk.picture(hint("a", 7, JobState.Waiting))
        desk.asked("a", null)
        val (one, two) = desk.ask("a") to desk.ask("a")
        desk.book.forgets("a")
        assertEquals(Book.Meaning.Nothing, desk.answer(one, null))
        assertEquals("nobody waits for the old question", "a", desk.book.next(emptyList(), listOf("a"), desk.now).id)
        desk.answer(two, job(4))
        assertEquals(JobState.Saved to 4L, desk.book.facts("a")?.state to desk.book.facts("a")?.version)
        assertNull("it proves nothing", desk.book.facts("a")?.proven)
        assertEquals("a", desk.next("a").id)
    }
    /** The first send was slow, and the shop took it after it had said "no such number". So the old answer is a reason for one question. */
    @Test fun `after an old answer the shop is asked once how it stands`() {
        for (there in listOf(true, false)) {
            val desk = Desk()
            desk.picture()
            desk.asked("a", null)
            desk.book.had("a", desk.now, desk.now)
            assertEquals(true to Word.CouldNotTell, desk.book.facts("a")?.gone to desk.book.word("a"))
            assertEquals("a", desk.next("a").id)
            desk.asked("a", if (there) job(1, JobState.Waiting) else null)
            assertEquals(if (there) Word.Of(JobState.Waiting) else Word.CouldNotTell, desk.book.word("a"))
            assertNull("one question", desk.next("a").id)
            desk.book.had("a", desk.now, desk.now)
            assertEquals("the shop has it again, so nothing changes", !there, desk.book.facts("a")?.gone)
            assertEquals("one more for the next old answer", if (there) null else "a", desk.next("a").id)
            if (!there) desk.asked("a", null)
            assertNull(desk.next("a").id)
        }
    }
    /** The question after an old answer gets no answer itself. Then it waits like every other one. */
    @Test fun `the question after an old answer waits when nobody answers it`() {
        val desk = Desk()
        desk.picture()
        desk.asked("a", null)
        desk.book.had("a", desk.now, desk.now)
        for (wait in listOf(500L, 1_000L, 2_000L)) {
            desk.book.fails(desk.ask("a"), desk.now)
            desk.now += wait - 1
            assertNull("$wait, no loop", desk.next("a").id)
            desk.now += 1
            assertEquals("$wait", "a", desk.next("a").id)
        }
    }
    /** The person says yes while that question is out. Its answer is an old one for the new send: a null counts for nothing, and a job proves nothing. */
    @Test fun `the answer to that question after the yes is an old one`() {
        for (there in listOf(true, false)) {
            val desk = Desk()
            desk.picture()
            desk.asked("a", null)
            desk.book.had("a", desk.now, desk.now)
            val asked = desk.ask("a")
            desk.book.forgets("a")
            desk.hint("a", 1, JobState.Waiting)
            assertEquals(Book.Meaning.Late, desk.answer(asked, if (there) job(4) else null))
            if (there) assertEquals(Word.Checking(again = false) to null, desk.book.word("a") to desk.book.facts("a")?.proven)
            else assertEquals(Word.Of(JobState.Waiting) to false, desk.book.word("a") to desk.book.facts("a")?.gone)
            assertEquals("so the shop is asked again", "a", desk.next("a").id)
        }
    }
    /** A message that was on its way on the line before "no such number". The line cannot tell, so it is a word, and the shop is asked again. */
    @Test fun `an old message on the line never says Saved`() {
        val desk = Desk()
        desk.picture(hint("a", 7, JobState.Waiting))
        desk.asked("a", null)
        desk.hint("a", 8, JobState.Saved)
        assertEquals(Word.Checking(again = false), desk.book.word("a"))
        assertEquals("a", desk.next("a").id)
        desk.asked("a", null)
        assertEquals(true, desk.book.facts("a")?.gone)
    }

    // ---------- the disk ----------

    /** Two phones can send one draft. The shop answers with the job that came first, and this entry goes on under that number. */
    @Test fun `an entry is followed under the number that came first`() {
        val keep = MemoryKeep()
        val session = Session(keep, safe, { start }, keep::store, { UUID.randomUUID().toString() }, form)
        session.enter(shopA)
        val one = entry().copy(shopId = shopA.shopId)
        session.keep(one)
        session.intoLine(one, shopA.shopId, incomplete = false)
        val first = UUID.randomUUID().toString()
        session.finish(shopA.shopId, keep.store(shopA.shopId).first()!!.n, one.id, first)
        assertEquals(listOf(first to one.send), session.mine().map { it.id to it.send })
        assertEquals(0 to 0, session.waiting().size to keep.store(shopA.shopId).count())
    }
}
