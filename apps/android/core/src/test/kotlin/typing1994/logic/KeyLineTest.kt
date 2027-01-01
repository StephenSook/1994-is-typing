package typing1994.logic

import java.util.Random
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The line to the old computer, over a made-up Android. No real Bluetooth is in this test. */
class KeyLineTest {
    /** Remembers every call, and can refuse or throw. */
    private class Phone : Hid {
        val calls = mutableListOf<String>()
        val down = mutableMapOf<Any, Boolean>()
        val gone = mutableSetOf<String>()
        var refuses = setOf<String>()
        var after: (String) -> Unit = {}

        private fun call(name: String, device: Any? = null): Boolean {
            calls += if (device == null) name else "$name $device"
            after(name)
            if (name in gone || "all" in gone) throw SecurityException("no permission")
            return name !in refuses
        }

        override fun connect(device: Any) = call("connect", device)
        override fun disconnect(device: Any) = call("disconnect", device).also { if (it) down[device] = false }
        override fun send(device: Any, report: ByteArray): Boolean {
            val key = report.any { it != 0.toByte() }
            val went = call(if (key) "key" else "up", device)
            if (went) down[device] = key
            return went
        }
        override fun unregister() = call("unregister").also { if (it) down.keys.forEach { d -> down[d] = false } }
        override fun close() { call("close") }
    }

    private val phone = Phone()
    private val line = KeyLine()
    private val typer = KeyTyper(line, Layout.US)

    private fun connect(to: Any = "A") {
        line.ready(phone)
        assertTrue(line.choose(to))
        line.connected(to, phone)
        assertEquals(LineState.Connected, line.state)
    }

    /** A second computer with an old pairing is faster than the chosen one. */
    @Test fun another_computer_that_connects_first_is_turned_away() = runTest {
        line.ready(phone)
        line.choose("A")
        line.connected("B", phone)
        assertNull(line.connection)
        assertEquals(Stopped(0), typer.text("maria"))
        assertEquals(listOf("connect A", "disconnect B"), phone.calls)
        line.connected("A", phone)
        assertEquals(AllTyped, typer.text("a"))
        assertEquals(listOf("key A", "up A"), phone.calls.drop(2))
    }

    @Test fun the_choice_is_written_down_before_the_system_answers() {
        line.ready(phone)
        phone.after = { if (it == "connect") line.connected("A", phone) }
        assertTrue(line.choose("A"))
        assertEquals("A", line.connection?.device)
        assertEquals(listOf("connect A"), phone.calls)
    }

    @Test fun nobody_gets_in_before_a_computer_was_chosen() {
        line.ready(phone)
        line.connected("A", phone)
        assertNull(line.connection)
        assertEquals(listOf("disconnect A"), phone.calls)
    }

    @Test fun another_computer_during_a_key_lets_the_old_one_go() = runTest {
        connect()
        val typing = async { typer.text("ab") }
        testScheduler.runCurrent()
        assertEquals(true, phone.down["A"])
        line.connected("B", phone)
        assertEquals(Stopped(0), typing.await())
        assertEquals(listOf("connect A", "key A", "disconnect B", "up A", "disconnect A"), phone.calls)
        assertEquals(LineState.Lost, line.state)
        // The chosen one may come back, and still nothing goes out until a person looked.
        line.connected("A", phone)
        assertEquals(Stopped(0), typer.text("b"))
        line.lookedAgain(checkNotNull(line.pendingLook))
        assertEquals(AllTyped, typer.text("b"))
    }

    /** The system says "connected" again in the middle of a key, without an end before it. */
    @Test fun the_same_computer_twice_lets_the_key_go() = runTest {
        connect()
        val typing = async { typer.text("ab") }
        testScheduler.runCurrent()
        line.connected("A", phone)
        assertEquals(Stopped(0), typing.await())
        assertEquals(listOf("connect A", "key A", "up A", "disconnect A"), phone.calls)
        assertEquals(LineState.Lost, line.state)
    }

    @Test fun a_second_typer_cannot_get_between_the_keys() = runTest {
        connect()
        val other = KeyTyper(line, Layout.US)
        val first = async { typer.text("ab") }
        testScheduler.runCurrent()
        assertTrue(runCatching { other.text("xy") }.isFailure)
        assertEquals(AllTyped, first.await())
        // Also between two groups of the same job.
        assertTrue(runCatching { other.key("Enter") }.isFailure)
        assertEquals(AllTyped, typer.key("Enter"))
        assertEquals(6, phone.calls.count { it == "key A" || it == "up A" })
        typer.close()
        assertEquals(AllTyped, other.key("Enter"))
        assertEquals("the other one broke nothing", LineState.Connected, line.state)
    }

    /** Each call in turn throws, and then all of them. Every step of the cleanup is still tried. */
    @Test fun a_lost_permission_still_tries_every_step() {
        for (what in listOf("up", "disconnect", "unregister", "close", "all")) {
            val phone = Phone()
            val line = KeyLine()
            line.ready(phone); line.choose("A"); line.connected("A", phone)
            phone.gone += what
            line.stop()
            assertEquals(what, listOf("up A", "disconnect A", "unregister", "close"), phone.calls.drop(1))
            assertEquals(LineState.Off, line.state)
        }
    }

    @Test fun a_permission_lost_during_a_key_takes_everything_down() = runTest {
        connect()
        val typing = async { typer.text("ab") }
        testScheduler.runCurrent()
        phone.gone += "all"
        assertEquals(Stopped(0), typing.await())
        for (step in listOf("up A", "disconnect A", "unregister", "close")) assertTrue(step, step in phone.calls)
        assertEquals(LineState.Lost, line.state)
        assertFalse(line.running)
    }

    /** After a new start the person still has to look first. */
    @Test fun a_break_is_remembered_over_a_stop() = runTest {
        connect()
        line.stop()
        for (again in 1..2) {
            val next = Phone()
            line.ready(next)
            assertEquals(LineState.Lost, line.state)
            line.choose("A"); line.connected("A", next)
            assertNull(line.connection)
            assertTrue(next.calls.none { it.startsWith("key") })
            line.stop()
        }
    }

    @Test fun an_old_service_has_nothing_to_say() {
        connect()
        line.stop()
        val next = Phone()
        line.ready(next)
        line.choose("A")
        line.connected("A", phone)
        line.disconnected("A", phone)
        line.gone(phone)
        assertTrue(line.running)
        assertNull(line.pendingLook)
    }

    /**
     * Computers that come and go, calls that refuse or throw, a second typer, a person who stops it. Whatever happens: a key goes only
     * to the chosen computer, only to a line that nobody has to look at, and none stays down.
     */
    @Test fun nothing_goes_wrong_at_random() = runTest {
        val bad = sortedMapOf<String, Int>()
        var whole = 0
        for (seed in 1L..RUNS) {
            val found = sortedSetOf<String>()
            if (run(seed, found)) whole++
            for (what in found) bad.merge(what, 1, Int::plus)
        }
        println("$RUNS runs, $whole typed everything, broken rules: $bad")
        assertEquals("$bad", 0, bad.size)
        assertTrue("$whole", whole > RUNS / 10 && whole < RUNS / 2)
    }

    private suspend fun TestScope.run(seed: Long, bad: MutableSet<String>): Boolean {
        val next = Random(seed)
        val phone = Phone()
        val line = KeyLine()
        line.ready(phone)
        line.choose("A")
        line.connected("A", phone)
        val typers = List(2) { KeyTyper(line, Layout.US, pause = 5) }
        phone.after = { if (it == "key" && line.state != LineState.Connected) bad += "a key while somebody has to look" }
        val results = mutableListOf<Typed?>()
        val jobs = typers.mapIndexed { i, typer ->
            launch {
                delay(next.nextInt(40).toLong() * i)
                repeat(3) { results += runCatching { typer.text("ab") }.getOrNull() }
            }
        }
        val trouble = if (next.nextInt(4) == 0) 0 else 1 + next.nextInt(3)
        repeat(trouble) {
            delay(next.nextInt(30).toLong())
            val what = next.nextInt(8)
            val which = next.nextInt(6)
            val fine = runCatching {
                when (what) {
                    0 -> line.connected(listOf("B", "C")[which % 2], phone)
                    1 -> { phone.down["A"] = false; line.disconnected("A", phone) }
                    2 -> line.connected("A", phone)
                    3 -> phone.gone += listOf("key", "up", "disconnect", "unregister", "close", "all")[which]
                    4 -> phone.refuses = setOf(listOf("key", "up", "disconnect", "unregister")[which % 4])
                    5 -> jobs[which % 2].cancel()
                    6 -> line.pendingLook?.let(line::lookedAgain)
                    else -> line.stop()
                }
            }
            if (fine.isFailure) bad += "a lost permission crashed the app"
        }
        jobs.forEach { it.join() }
        if (phone.calls.any { it.startsWith("key") && it != "key A" }) bad += "a key to another computer"
        // Two typers never mix: each key is let go, or given up with the link, before the next one.
        val keys = phone.calls.filter { it == "key A" || it == "up A" || it == "disconnect A" }
        if (keys.zipWithNext().any { (a, b) -> a == "key A" && b == "key A" }) bad += "a key on top of another one"
        if (phone.down.any { it.value }) {
            // Android refused to let it go. That may only be when everything that can end the link was tried.
            val (held) = phone.down.entries.first { it.value }
            val rest = phone.calls.drop(phone.calls.lastIndexOf("key $held"))
            val steps = listOf("up $held", "disconnect $held", "unregister", "close")
            if (line.running || !rest.containsAll(steps)) bad += "a key left down"
        }
        typers.forEach { it.close() }
        return results.count { it == AllTyped } >= 3 && line.state == LineState.Connected
    }

    private companion object { const val RUNS = 4_000L }
}
