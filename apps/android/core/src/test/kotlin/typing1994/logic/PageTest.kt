package typing1994.logic

import java.util.Base64
import java.util.UUID
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/** The tests of apps/web/test/phone/store.test.ts: an old state never replaces a newer one. */
class PageTest {
    private val add = Recorded.add
    private val snapshot = Recorded.snapshot
    private val fresh = receive(Page(add.shopId), snapshot)
    private fun job(name: String) = Recorded.event("job-$name") as JobSaid
    private val saved = job("saved")
    private val undone = job("undone")
    private val full = Recorded.event("screen-full") as ScreenSaid
    private val part = Recorded.event("screen-part") as ScreenSaid
    private val begun get() = Both().receive(snapshot)

    @Test fun seq_gap_asks_for_snapshot() {
        val first = begun
        assertEquals(Word.Of(JobState.Waiting), first.word)
        val gap = first.receive(saved)
        assertTrue(gap.page.needSnapshot)
        assertEquals("its version and its state count all the same, and nothing is proven by it", Word.Checking(again = false), gap.word)
        assertFalse(gap.receive(snapshot.copy(seq = saved.seq + 1)).page.needSnapshot)
    }

    @Test fun old_fence_is_ignored() {
        assertSame(fresh, receive(fresh, saved.copy(seq = 2, fence = fresh.fence - 1)))
        assertEquals(fresh.fence + 1, receive(fresh, snapshot.copy(fence = fresh.fence + 1, seq = 1)).fence)
        assertSame(fresh, receive(fresh, saved.copy(shopId = UUID.randomUUID().toString())))
    }

    @Test fun late_success_after_restore_is_not_shown_as_saved() {
        val one = begun.receive(saved.copy(seq = 2)).answer(saved.job)
        assertEquals(Word.Plain(JobState.Saved), one.word)
        val two = one.receive(undone.copy(seq = 3, headRev = 9))
        assertEquals(Word.Checking(again = true), two.receive(saved.copy(seq = 4, headRev = 9)).word)
        val late = two.reconnected().receive(snapshot.copy(headRev = 9, jobs = listOf(saved.job)))
        assertEquals(Word.Checking(again = true) to 9L, late.word to late.page.headRev)
        assertEquals(Word.Checking(again = true), late.answer(saved.job).word)
        assertEquals(Word.Plain(JobState.Undone), late.answer(undone.job).word)
    }

    /** Every pair of states, in both orders: the higher version always stays. */
    @Test fun `an older version never wins`() {
        for (a in JobState.entries) for (b in JobState.entries) {
            val (low, high) = Hint(add.id, JobKind.Add, a, 4) to Hint(add.id, JobKind.Add, b, 5)
            for (order in listOf(listOf(low, high), listOf(high, low))) {
                val book = Book(add.shopId)
                for (hint in order) book.hint(hint, 1, 1)
                assertEquals(5L to b, book.facts(add.id).let { it?.version to it?.state })
            }
        }
    }

    @Test fun `repeated seq cannot update the job or the clock`() {
        val first = receive(fresh, saved.copy(seq = 2))
        assertSame(first, receive(first, undone.copy(seq = 2)))
    }

    @Test fun `asks for a snapshot when a record arrives ahead of a saved job`() {
        val checking = begun.receive(job("checking").copy(seq = 2))
        val ahead = checking.receive((Recorded.event("record-upsert") as RecordSaid).copy(seq = 3, rev = saved.headRev + 1))
        val head = ahead.page.headRev
        val late = ahead.receive(saved.copy(seq = 4))
        assertEquals("the book of now is the later one, and nobody believes the word alone", head to Word.Checking(again = false), late.page.headRev to late.word)
        val current = late.receive(snapshot.copy(seq = 5, headRev = head, jobs = listOf(saved.job)))
        assertFalse(current.page.needSnapshot)
        assertEquals(Word.Checking(again = false), current.word)
        assertEquals(Word.Plain(JobState.Saved), current.answer(saved.job).word)
    }

    @Test fun `merges text and colour rows at every size`() {
        for (rows in listOf(25, 43, 50)) {
            val pad = Base64.getEncoder().encodeToString(ByteArray(80 * rows) { 32 })
            val first = receive(fresh, full.copy(rows = rows, cells = pad, colours = pad))
            val second = receive(first, part)
            val row = part.changed!![0]
            for ((new, old, want) in listOf(Triple(second.screen!!.cells, first.screen!!.cells, row.cells), Triple(second.screen.colours, first.screen.colours, row.colours))) {
                assertEquals(rows * 80, new.size)
                assertArrayEquals(Base64.getDecoder().decode(want), new.copyOfRange(80 * row.row, 80 * row.row + 80))
                assertEquals(32, new[80 * row.row - 1].toInt())
                assertEquals(32, old[80 * row.row + 2].toInt())
            }
            assertEquals(part.cursor, listOf(second.screen.cursorRow, second.screen.cursorCol))
            assertEquals(part.frame, second.screen.frame)
        }
    }

    @Test fun missed_change_asks_for_full_screen() {
        val first = receive(fresh, full)
        val bad = receive(first, part.copy(baseFrame = 8, frame = 9))
        assertTrue(bad.needFullScreen)
        assertSame(first.screen, bad.screen)
        assertFalse(receive(bad, full.copy(seq = 4, frame = 10)).needFullScreen)
        assertTrue(receive(first, part.copy(changed = listOf(part.changed!![0].copy(row = 25)))).needFullScreen)
    }

    @Test fun `tracks box phases independently, plus keyboard, line and power`() {
        val start = Recorded.event("box-started") as BoxSaid
        val one = receive(receive(receive(fresh, full), part), start)
        val two = receive(one, Recorded.event("box-matched"))
        val three = receive(two, start.copy(jobId = "other", seq = 6))
        assertEquals(BoxPhase.Matched, three.boxes[start.jobId]?.get(start.key))
        assertEquals(BoxPhase.Started, three.boxes["other"]?.get(start.key))
        val four = receive(three, (Recorded.event("keyboard-mine") as KeyboardSaid).copy(seq = 7))
        assertEquals(true, four.keyboard?.mine)
        val five = receive(four, (Recorded.event("line-paused") as LineSaid).copy(seq = 8))
        assertTrue(five.paused)
        assertEquals("closed_for_today", five.lineReason)
        val stopped = receive(five, (Recorded.event("power-stopped") as PowerSaid).copy(seq = 9))
        assertEquals(Power.Stopped, stopped.power)
        assertTrue(stopped.needSnapshot)
    }
}
