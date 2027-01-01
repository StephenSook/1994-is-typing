package typing1994.logic

import kotlinx.coroutines.async
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class KeyboardReportsTest {
    private class Road(var left: Int = Int.MAX_VALUE) : KeyRoad {
        val sent = mutableListOf<ByteArray>()
        var number = 1L
        var device = "first"
        var connected = true
        var interrupted = false
        var attempts = 0
        override val connection get() = if (connected) KeyConnection(number, device) else null
        val dropped = mutableListOf<KeyConnection>()
        override fun interrupted() { interrupted = true }
        override fun drop(expected: KeyConnection) { if (connection == expected) { dropped += expected; connected = false } }
        var owner: Any? = null
        override fun hold(by: Any): Boolean { if (owner == null) owner = by; return owner === by }
        override fun leave(by: Any) { if (owner === by) owner = null }
        override fun send(by: Any, expected: KeyConnection, report: ByteArray): Boolean {
            if (owner !== by || connection != expected) return false
            attempts++
            if (left-- <= 0) return false
            sent += report
            return true
        }
    }

    @Test fun `a report is eight bytes, and every key is let go again`() = runTest {
        val road = Road()
        assertEquals(AllTyped, KeyTyper(road, Layout.US).text("aA1"))
        assertEquals(6, road.sent.size)
        assertArrayEquals(byteArrayOf(0, 0, 4, 0, 0, 0, 0, 0), road.sent[0])
        assertArrayEquals(ByteArray(8), road.sent[1])
        assertArrayEquals(byteArrayOf(2, 0, 4, 0, 0, 0, 0, 0), road.sent[2])
        assertArrayEquals(byteArrayOf(0, 0, 0x1E, 0, 0, 0, 0, 0), road.sent[4])
    }

    @Test fun `the layout of the old computer decides the key`() {
        fun one(l: Layout, c: String) = l.strokes(c)?.single()
        assertEquals(Stroke(0x1D), one(Layout.US, "z")); assertEquals(Stroke(0x1C), one(Layout.German, "z"))
        assertEquals(Stroke(0x14), one(Layout.French, "a")); assertEquals(Stroke(0x1E, SHIFT), one(Layout.French, "1"))
        assertEquals(Stroke(0x33), one(Layout.Brazilian, "\u00e7")); assertEquals(Stroke(0x87), one(Layout.Brazilian, "/"))
        assertEquals(Stroke(0x14, ALT_GR), one(Layout.German, "@")); assertEquals(Stroke(0x30, ALT_GR), one(Layout.German, "~"))
        assertEquals(Stroke(0x24, SHIFT), one(Layout.German, "/")); assertEquals(Stroke(0x24, ALT_GR), one(Layout.German, "{"))
        assertEquals(Stroke(0x27, ALT_GR), one(Layout.French, "@")); assertEquals(Stroke(0x64), one(Layout.French, "<"))
        for (l in Layout.entries) assertEquals(Stroke(0x2C), one(l, " "))
    }

    @Test fun `every plain letter and digit has a key on every layout`() {
        for (l in Layout.entries) for (c in ('a'..'z') + ('A'..'Z') + ('0'..'9')) assertEquals("$l $c", 1, l.strokes("$c")?.size)
    }

    @Test fun `an accent is a dead key and then its letter`() {
        assertEquals(listOf(Stroke(0x34), Stroke(0x04)), Layout.Brazilian.strokes("\u00e3"))
        assertEquals(listOf(Stroke(0x34, SHIFT), Stroke(0x08, SHIFT)), Layout.Brazilian.strokes("\u00ca"))
        assertEquals(listOf(Stroke(0x2E), Stroke(0x08)), Layout.German.strokes("\u00e9"))
        assertNull(Layout.US.strokes("\u00e9"))
    }

    @Test fun `the descriptor allows every key that is used`() {
        val most = Layout.entries.flatMap { l -> (' '..'\u00ff').flatMap { l.strokes("$it").orEmpty() } }.maxOf { it.usage }
        assertEquals(0x87, most)
        val at = KEYBOARD_DESCRIPTOR.toList().windowed(2).indexOfLast { it == listOf<Byte>(0x29, 0xE7.toByte()) }
        assertTrue("the last usage maximum is the one of the six keys", at > KEYBOARD_DESCRIPTOR.size - 8)
    }

    @Test fun `a letter without a key stops before the first key`() = runTest {
        val road = Road()
        assertEquals(NoKey("\u0142"), KeyTyper(road, Layout.US).text("ab\u0142"))
        assertTrue(road.sent.isEmpty())
    }

    @Test fun bluetooth_lost_mid_word_stops_and_says_where() = runTest {
        val road = Road(left = 5) // two whole letters, then a key that was pressed and never let go
        assertEquals(Stopped(2), KeyTyper(road, Layout.US).text("maria"))
        assertEquals(5, road.sent.size)
        road.connected = false
        assertEquals(Stopped(0), KeyTyper(road, Layout.US).text("maria"))
    }

    @Test fun `one group at a time`() = runTest {
        val typer = KeyTyper(Road(), Layout.US)
        val first = async { typer.text("maria") }
        testScheduler.runCurrent()
        assertTrue(runCatching { typer.key("Enter") }.isFailure)
        assertEquals(AllTyped, first.await())
        assertEquals(AllTyped, typer.key("Enter"))
        assertEquals(NoKey("F11"), typer.key("F11"))
    }

    @Test fun reconnect_or_device_change_ends_the_group() = runTest {
        for (sameDevice in listOf(true, false)) {
            val road = Road()
            val typing = async { KeyTyper(road, Layout.US).text("ab") }
            testScheduler.runCurrent()
            assertEquals(1, road.sent.size)
            if (sameDevice) {
                road.connected = false
                road.number++
                road.connected = true
            } else {
                road.device = "other"
            }
            assertEquals(Stopped(0), typing.await())
            assertTrue(road.interrupted)
            assertEquals(1, road.sent.size)
        }
    }

    @Test fun cancelling_a_held_key_releases_it_immediately() = runTest {
        val road = Road()
        val typing = async { KeyTyper(road, Layout.US).text("ab") }
        testScheduler.runCurrent()
        assertEquals(1, road.sent.size)
        typing.cancel()
        testScheduler.runCurrent()
        assertTrue(typing.isCancelled)
        assertEquals(2, road.sent.size)
        assertArrayEquals(NOTHING_PRESSED, road.sent.last())
    }

    @Test fun a_failed_release_on_cancellation_requires_another_look() = runTest {
        val road = Road(left = 1)
        val typing = async { KeyTyper(road, Layout.US).key("Enter") }
        testScheduler.runCurrent()
        typing.cancel()
        testScheduler.runCurrent()
        assertTrue(road.interrupted)
        assertEquals(2, road.attempts)
        assertEquals(1, road.sent.size)
    }

    @Test fun a_link_that_refuses_the_release_is_dropped() = runTest {
        for (cancel in listOf(false, true)) {
            val road = Road(left = 1)
            val link = road.connection
            val typing = async { KeyTyper(road, Layout.US).key("Enter") }
            testScheduler.runCurrent()
            if (cancel) typing.cancel() else assertEquals(Stopped(0), typing.await())
            testScheduler.runCurrent()
            assertEquals("the key may still be down, and only the end of the link lets it go", listOf(link), road.dropped)
            assertTrue(road.interrupted)
            assertNull(road.connection)
        }
    }

    @Test fun a_good_release_or_a_new_link_drops_nothing() = runTest {
        for (reconnect in listOf(false, true)) {
            val road = Road()
            val typing = async { KeyTyper(road, Layout.US).key("Enter") }
            testScheduler.runCurrent()
            if (reconnect) road.number++
            assertEquals(if (reconnect) Stopped(0) else AllTyped, typing.await())
            assertTrue(road.dropped.isEmpty())
        }
    }

    @Test fun cancellation_never_releases_on_a_new_link() = runTest {
        val road = Road()
        val typing = async { KeyTyper(road, Layout.US).key("Enter") }
        testScheduler.runCurrent()
        road.number++
        typing.cancel()
        testScheduler.runCurrent()
        assertTrue(road.interrupted)
        assertEquals(1, road.sent.size)
    }

    @Test fun reconnect_after_a_release_stops_before_the_next_letter() = runTest {
        val road = Road()
        val typing = async { KeyTyper(road, Layout.US).text("ab") }
        testScheduler.runCurrent()
        kotlinx.coroutines.delay(16)
        assertEquals(2, road.sent.size)
        road.number++
        assertEquals(Stopped(1), typing.await())
        assertTrue(road.interrupted)
        assertEquals(2, road.sent.size)
    }
}
