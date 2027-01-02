package typing1994.logic

import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/** The tests of apps/web/test/phone/live.test.ts, on a clock that the test moves. */
@OptIn(ExperimentalCoroutinesApi::class)
class LiveTest {
    private val add = Recorded.add
    private val snapshot = Recorded.snapshot
    private fun door(name: String) = Contract.DOOR.read(Recorded.value("requests/door-answer-$name"))
    private val aws = door("aws")
    private val end = Instant.parse(aws.endsAt).toEpochMilli()
    private val saved = Recorded.event("job-saved") as JobSaid
    private val part = Recorded.event("screen-part") as ScreenSaid
    private val full = Recorded.event("screen-full") as ScreenSaid

    private inner class Setup(private val scope: TestScope, vararg answers: DoorAnswer) {
        val wires = mutableListOf<FakeWire>()
        val answers = ArrayDeque(answers.toList())
        val doors = mutableListOf<DoorSource>()
        var asked = 0
        var shown = true
        var slept = 0L
        val words = mutableListOf<LineWord>()
        val live = Live(Page(add.shopId), scope.backgroundScope, { asked++; this.answers.removeFirstOrNull() ?: aws }, { url, p, ears -> FakeWire(url, p, ears).also { wires += it } },
            { end - 90_000 + scope.currentTime + slept }, { shown }, onWord = { words += it }, onDoor = { doors += it.source })
        init { live.open(); scope.runCurrent() }
        fun pass(ms: Long) { scope.advanceTimeBy(ms); scope.runCurrent() }
        /** What the line said last about the entry. The state is null when nobody could read it. */
        fun last() = words.filterIsInstance<LineWord.Job>().last { it.job.id == add.id }.job
    }
    private fun FakeWire.asks() = sent.map { Contract.MESSAGE.read(Contract.json.parseToJsonElement(it)).t }

    @Test fun `checks every message and asks for a full screen when a frame is missing`() = runTest {
        val s = Setup(this)
        val wire = s.wires[0]
        assertEquals(aws.url, wire.url)
        assertEquals(listOf("lambda-microvms", "lambda-microvms.authentication." + aws.token, "lambda-microvms.port.8080"), wire.protocols)
        assertFalse(wire.url.contains(aws.token!!))
        wire.say(snapshot)
        // Nobody can read what it says about this entry, so nothing good is said of it any more, and at once.
        wire.ears.message(Contract.json.encodeToString(LiveEvent.serializer(), saved.copy(seq = 2, queuePosition = 3)))
        assertEquals("what can be read of it counts, and its receipt never did", JobState.Saved to 4L, s.last().let { it.state to it.version })
        assertTrue(wire.sent.isEmpty())
        wire.ears.message("null")
        wire.ears.message("{")
        // And nobody can tell what the last two said, so the machine is asked for everything, once.
        assertEquals(3, s.live.badMessages)
        assertEquals(listOf("need_snapshot"), wire.asks())
        wire.say(snapshot.copy(seq = 5, headRev = 8, jobs = snapshot.jobs.map { if (it.id == Recorded.add.id) it.copy(stateVersion = 5) else it }))
        assertEquals(JobState.Waiting, s.words.filterIsInstance<LineWord.Picture>().last().jobs.first { it.id == add.id }.state)
        wire.say(part.copy(seq = 6))
        assertEquals(listOf("need_snapshot", "need_full_screen"), wire.asks())
        wire.say((Recorded.event("box-started") as BoxSaid).copy(seq = 7))
        assertEquals(2, wire.sent.size)
    }

    @Test fun `refuses a queued success if the phone slept past the end of its key`() = runTest {
        val s = Setup(this)
        s.wires[0].say(snapshot)
        s.slept = 90_001
        s.wires[0].say(saved.copy(seq = 2))
        assertTrue(s.live.page.needSnapshot)
        assertTrue("nobody heard the word", s.words.none { it is LineWord.Job })
        assertEquals(1, s.wires[0].closed)
    }

    @Test fun `waits for starting and wait, then hears practice without a socket`() = runTest {
        val s = Setup(this, door("starting"), door("wait"), door("practice"))
        s.pass(1999); assertEquals(1, s.asked)
        s.pass(1); assertEquals(2, s.asked)
        s.pass(15_000); assertEquals(listOf(DoorSource.Starting, DoorSource.Wait, DoorSource.Practice), s.doors)
        s.pass(600_000)
        assertEquals(3, s.asked)
        assertTrue(s.wires.isEmpty())
    }

    @Test fun `renews before the end and ignores the old socket`() = runTest {
        val s = Setup(this, aws, aws.copy(endsAt = Instant.ofEpochMilli(end + 600_000).toString()))
        s.wires[0].say(snapshot)
        for (n in 2..6) { s.pass(10_000); s.wires[0].say(HereSaid(add.shopId, 2, n.toLong(), "here")) }
        s.pass(10_000)
        assertEquals(2, s.wires.size)
        assertEquals(1, s.wires[0].closed)
        s.wires[0].ears.gone()
        s.wires[0].say(saved.copy(seq = 7))
        assertTrue(s.live.page.needSnapshot)
        s.wires[1].say(snapshot)
        assertFalse(s.live.page.needSnapshot)
        assertTrue("nobody heard the word", s.words.none { it is LineWord.Job })
        s.live.close()
        s.pass(600_000)
        assertEquals(2, s.asked)
    }

    @Test fun `comes back with growing pauses and gets a new snapshot after a cut`() = runTest {
        val s = Setup(this)
        s.wires[0].ears.gone()
        s.pass(500); assertEquals(2, s.wires.size)
        s.wires[1].ears.gone()
        s.pass(500); assertEquals(2, s.wires.size)
        s.pass(500); assertEquals(3, s.wires.size)
        s.wires[2].say(snapshot)
        s.wires[2].say((Recorded.event("power-stopped") as PowerSaid).copy(seq = snapshot.seq + 1))
        assertTrue(s.live.page.needSnapshot)
        assertEquals(1, s.wires[2].closed)
        s.pass(500)
        s.wires[3].say(snapshot)
        assertFalse(s.live.page.needSnapshot)
    }

    @Test fun `asks once for a snapshot after a gap, and starts again when it never comes`() = runTest {
        val s = Setup(this)
        val wire = s.wires[0]
        wire.say(snapshot)
        wire.say(saved.copy(seq = snapshot.seq + 5))
        wire.say(saved.copy(seq = snapshot.seq + 6))
        assertTrue(s.live.page.needSnapshot)
        assertEquals(listOf("need_snapshot"), wire.asks())
        wire.say(snapshot.copy(seq = snapshot.seq + 7))
        assertFalse(s.live.page.needSnapshot)
        s.pass(8000); assertEquals(0, wire.closed)
        wire.say(saved.copy(seq = snapshot.seq + 20))
        s.pass(7999); assertEquals(0, wire.closed)
        s.pass(1); assertEquals(1, wire.closed)
    }

    @Test fun `gives each socket eight seconds for its first snapshot`() = runTest {
        val s = Setup(this)
        s.wires[0].say(snapshot.copy(shopId = UUID.randomUUID().toString()))
        s.pass(7999); assertEquals(0, s.wires[0].closed)
        s.pass(1); assertEquals(1, s.wires[0].closed)
        s.pass(500)
        s.wires[1].say(snapshot)
        s.pass(8000); assertEquals(0, s.wires[1].closed)
    }

    @Test fun `asks once for each missing full screen`() = runTest {
        for (reason in listOf("gap", "reconnect", "early screen")) {
            val s = Setup(this)
            if (reason != "early screen") { s.wires[0].say(snapshot); s.wires[0].say(full) }
            if (reason == "reconnect") { s.wires[0].ears.gone(); s.pass(500) }
            val wire = s.wires.last()
            val seq = if (reason == "gap") 4L else 1L
            wire.say(part.copy(seq = seq))
            assertEquals(reason, listOf("need_snapshot"), wire.asks())
            wire.say(snapshot.copy(seq = seq + 1))
            wire.say(part.copy(seq = seq + 2))
            wire.say(part.copy(seq = seq + 3))
            assertEquals(reason, listOf("need_snapshot", "need_full_screen"), wire.asks())
            wire.say(full.copy(seq = seq + 4))
            wire.say(part.copy(baseFrame = 80, frame = 81, seq = seq + 5))
            assertEquals(reason, listOf("need_snapshot", "need_full_screen", "need_full_screen"), wire.asks())
            s.live.close()
        }
    }

    @Test fun `opens no socket when the door says old computer or old app`() = runTest {
        for (source in listOf("old-pc", "old-app")) Setup(this, door(source)).let { it.pass(60_000); assertTrue(it.wires.isEmpty()); assertEquals(1, it.asked) }
    }

    @Test fun `says every 10 seconds that somebody looks, and 25 silent seconds are a lost machine`() = runTest {
        val long = aws.copy(endsAt = Instant.ofEpochMilli(end + 600_000).toString())
        val s = Setup(this, long, long)
        val wire = s.wires[0]
        wire.say(snapshot)
        for (n in 1..3) {
            s.pass(10_000)
            assertEquals(n, wire.asks().count { it == "here" })
            wire.say(HereSaid(add.shopId, snapshot.fence, snapshot.seq + n, "here"))
        }
        s.pass(24_999); assertEquals(0, wire.closed)
        s.pass(1); assertEquals(1, wire.closed)
        s.pass(500); assertEquals(2, s.wires.size)
    }

    @Test fun `a hidden app says nothing, does not wake the machine, and comes back when somebody looks`() = runTest {
        val s = Setup(this, aws.copy(endsAt = Instant.ofEpochMilli(end + 600_000).toString()))
        s.wires[0].say(snapshot)
        s.shown = false
        s.pass(20_000)
        assertTrue(s.wires[0].sent.isEmpty())
        s.wires[0].ears.gone()
        s.pass(60_000)
        assertEquals(1, s.asked)
        assertTrue(s.words.any { it is LineWord.Picture })
        s.shown = true
        s.live.looked()
        s.pass(0)
        assertEquals(2, s.wires.size)
    }

    @Test fun `a short look away keeps the socket`() = runTest {
        val s = Setup(this)
        s.wires[0].say(snapshot)
        s.shown = false; s.live.looked(); s.shown = true; s.live.looked()
        assertEquals(listOf("here"), s.wires[0].asks())
        assertEquals(1, s.wires.size)
    }

    /** The same case as in live.test.ts. */
    @Test fun `after a longer look away nothing old is shown as the present`() = runTest {
        val s = Setup(this)
        s.wires[0].say(snapshot)
        fun away(ms: Long) { s.shown = false; s.live.looked(); s.slept += ms; s.live.looked(); s.shown = true; s.live.looked() }
        away(5_000)
        assertEquals("five seconds are a short look", listOf("here"), s.wires[0].asks())
        assertFalse(s.live.page.needSnapshot)
        away(6_000)
        assertEquals(listOf("here", "here", "need_snapshot"), s.wires[0].asks())
        assertEquals(1, s.wires.size)
        assertTrue(s.live.page.needSnapshot)
        s.wires[0].say(snapshot.copy(seq = 2))
        assertFalse(s.live.page.needSnapshot)
        away(0)
        assertEquals("the next short one counts for itself", 4, s.wires[0].sent.size)
    }

    @Test fun `a machine that does not answer after the sleep is lost`() = runTest {
        val s = Setup(this)
        s.wires[0].say(snapshot)
        s.shown = false; s.live.looked(); s.slept = 30_000; s.shown = true; s.live.looked()
        s.pass(5_000)
        assertEquals(1, s.wires[0].closed)
        assertTrue(s.live.page.needSnapshot)
    }

    /** What lay in the socket while the phone slept can be as old as the sleep (rule 16). */
    @Test fun `a picture that the line owed for longer than eight seconds does not count`() = runTest {
        for (first in listOf(true, false)) {
            val s = Setup(this)
            if (!first) { s.wires[0].say(snapshot); s.wires[0].ears.message("{") }
            s.slept = 7_999
            s.wires[0].say(snapshot.copy(seq = if (first) 1 else 2))
            assertFalse("the control, first $first", s.live.page.needSnapshot)
            val t = Setup(this)
            if (!first) { t.wires[0].say(snapshot); t.wires[0].ears.message("{") }
            val pictures = t.words.count { it is LineWord.Picture }
            t.slept = 8_000
            t.wires[0].say(snapshot.copy(seq = if (first) 1 else 2))
            assertEquals("first $first", pictures, t.words.count { it is LineWord.Picture })
            assertTrue(t.live.page.needSnapshot && t.wires[0].closed == 1)
        }
    }

    /** The question of the door has its answer, so nobody may think that it is still under way. */
    @Test fun `a door that is over already ends the knocking`() = runTest {
        val over = aws.copy(endsAt = Instant.ofEpochMilli(end - 90_001).toString())
        val s = Setup(this, over)
        assertTrue(s.wires.isEmpty())
        assertEquals(LineWord.Ends, s.words.last())
    }
    @Test fun `a door with an address that nobody can use ends the knocking too`() = runTest {
        val words = mutableListOf<LineWord>()
        val live = Live(Page(add.shopId), backgroundScope, { aws }, { _, _, _ -> throw IllegalArgumentException("no address") }, { end - 90_000 + currentTime }, { true }, onWord = { words += it })
        live.open(); runCurrent()
        assertEquals(listOf(LineWord.Knocks, LineWord.Ends), words.takeLast(2))
        live.close()
    }
}
