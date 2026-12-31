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
    private val fresh = receive(Page(add.shopId), snapshot, 0)
    private fun job(name: String) = Recorded.event("job-$name") as JobSaid
    private val saved = job("saved")
    private val undone = job("undone")
    private val full = Recorded.event("screen-full") as ScreenSaid
    private val part = Recorded.event("screen-part") as ScreenSaid
    private fun Page.state() = jobs[add.id]?.state

    @Test fun seq_gap_asks_for_snapshot() {
        val gap = receive(fresh, saved, 1)
        assertTrue(gap.needSnapshot)
        assertEquals(JobState.Waiting, gap.state())
        assertFalse(receive(gap, snapshot.copy(seq = saved.seq + 1), 2).needSnapshot)
    }

    @Test fun old_fence_is_ignored() {
        assertSame(fresh, receive(fresh, saved.copy(seq = 2, fence = fresh.fence - 1), 100))
        assertEquals(fresh.fence + 1, receive(fresh, snapshot.copy(fence = fresh.fence + 1, seq = 1), 10).fence)
        assertSame(fresh, receive(fresh, saved.copy(shopId = UUID.randomUUID().toString()), 20))
    }

    @Test fun late_success_after_restore_is_not_shown_as_saved() {
        val one = receive(fresh, saved.copy(seq = 2), 1)
        assertEquals(JobState.Saved, one.state())
        val two = receive(one, undone.copy(seq = 3, headRev = 9), 2)
        assertEquals(JobState.Undone, receive(two, saved.copy(seq = 4, headRev = 9), 3).state())
        val late = receive(reconnect(two), snapshot.copy(headRev = 9, jobs = listOf(saved.job)), 4)
        assertEquals(JobState.Undone, late.state())
        assertEquals(9, late.headRev)
    }

    @Test fun `repeated seq cannot update the job or the clock`() {
        val first = receive(fresh, saved.copy(seq = 2), 10)
        assertSame(first, receive(first, undone.copy(seq = 2), 20))
    }

    @Test fun `asks for a snapshot when a record arrives ahead of a saved job`() {
        val checking = receive(fresh, job("checking").copy(seq = 2), 1)
        val ahead = receive(checking, (Recorded.event("record-upsert") as RecordSaid).copy(seq = 3, rev = saved.headRev + 1), 2)
        val late = receive(ahead, saved.copy(seq = 4), 3)
        assertTrue(late.needSnapshot)
        assertEquals(ahead.headRev, late.headRev)
        assertEquals(JobState.Checking, late.state())
        val current = receive(late, snapshot.copy(seq = 5, headRev = ahead.headRev, jobs = listOf(saved.job)), 4)
        assertFalse(current.needSnapshot)
        assertEquals(JobState.Saved, current.state())
    }

    @Test fun stale_screen_shows_its_age() {
        assertNull(signalAge(Page(add.shopId), 5))
        assertEquals(3000L, signalAge(receive(fresh, full, 150), 3150))
    }

    @Test fun `merges text and colour rows at every size`() {
        for (rows in listOf(25, 43, 50)) {
            val pad = Base64.getEncoder().encodeToString(ByteArray(80 * rows) { 32 })
            val first = receive(fresh, full.copy(rows = rows, cells = pad, colours = pad), 100)
            val second = receive(first, part, 200)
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
        val first = receive(fresh, full, 1)
        val bad = receive(first, part.copy(baseFrame = 8, frame = 9), 2)
        assertTrue(bad.needFullScreen)
        assertSame(first.screen, bad.screen)
        assertFalse(receive(bad, full.copy(seq = 4, frame = 10), 3).needFullScreen)
        assertTrue(receive(first, part.copy(changed = listOf(part.changed!![0].copy(row = 25))), 3).needFullScreen)
    }

    @Test fun `tracks box phases independently, plus keyboard, line and power`() {
        val start = Recorded.event("box-started") as BoxSaid
        val one = receive(receive(receive(fresh, full, 1), part, 2), start, 3)
        val two = receive(one, Recorded.event("box-matched"), 4)
        val three = receive(two, start.copy(jobId = "other", seq = 6), 5)
        assertEquals(BoxPhase.Matched, three.boxes[start.jobId]?.get(start.key))
        assertEquals(BoxPhase.Started, three.boxes["other"]?.get(start.key))
        val four = receive(three, (Recorded.event("keyboard-mine") as KeyboardSaid).copy(seq = 7), 6)
        assertEquals(true, four.keyboard?.mine)
        val five = receive(four, (Recorded.event("line-paused") as LineSaid).copy(seq = 8), 7)
        assertTrue(five.paused)
        assertEquals("closed_for_today", five.lineReason)
        val stopped = receive(five, (Recorded.event("power-stopped") as PowerSaid).copy(seq = 9), 8)
        assertEquals(Power.Stopped, stopped.power)
        assertTrue(stopped.needSnapshot)
    }
}
