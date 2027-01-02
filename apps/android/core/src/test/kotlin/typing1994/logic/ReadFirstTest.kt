package typing1994.logic

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The second in which a question is read before it can be answered. Times are in milliseconds here. */
class ReadFirstTest {
    private class Screen {
        val first = ReadFirst()
        var now = 100_000L
        fun draw() = first.drawn(now * 1_000_000)
        /** Draws for so long, one picture each 10 ms, and says after how long it was ripe. */
        fun draws(time: Long): Long? {
            val start = now
            while (now - start < time) { now += 10; draw(); if (first.ripe) return now - start }
            return null
        }
    }

    @Test fun `a question stands for a second first`() {
        val screen = Screen()
        screen.draw()
        assertNull(screen.draws(1_000))
        assertEquals(10L, screen.draws(1_000))
    }
    /** The app stands still from the moment the question comes, so the first picture of it is late. */
    @Test fun `time without a picture does not count`() {
        for (still in listOf(200L, 1_500L, 600_000L)) for (before in listOf(0L, 500L, 900L)) {
            val screen = Screen()
            screen.draw()
            assertNull(screen.draws(before))
            screen.now += still; screen.draw()
            assertFalse("$still $before, a touch from that time waits for the app and arrives now", screen.first.ripe)
            assertNull("$still $before, the rest of the second is still to come", screen.draws(950 - before))
            assertNotNull("$still $before", screen.draws(20))
        }
    }
    /** The gap itself may fill the second. The touch that waited in it still answers nothing. */
    @Test fun `a gap that fills the second is not enough`() {
        val screen = Screen()
        screen.draw()
        assertNull(screen.draws(960))
        screen.now += 200; screen.draw()
        assertFalse(screen.first.ripe)
        assertEquals(10L, screen.draws(100))
    }
    @Test fun `a slow phone comes to an end too`() {
        val screen = Screen()
        repeat(30) { screen.now += 300; screen.draw() }
        assertTrue(screen.first.ripe)
    }
}
