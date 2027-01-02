package typing1994.logic

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Until when the shop's values may stand there: docs/plan/CONTRACT.md, rules 13 to 15. The same cases as in apps/ios/Kit/Tests/KitTests/RightTests.swift. */
class RightTest {
    @Test fun `it lasts thirty seconds from the question`() {
        assertFalse("nobody has said it yet", Right().holds(0))
        val right = Right().confirm(1, 100_000)
        assertTrue(right.holds(129_999))
        assertEquals(20_000L, right.left(110_000))
        assertFalse(right.holds(130_000))
        val later = right.confirm(2, 120_000).confirm(3, 105_000)
        assertTrue("an answer that was asked for earlier takes nothing away", later.holds(149_999))
        assertFalse(later.holds(150_000))
    }
    @Test fun `after a no only a later question counts`() {
        val no = Right().confirm(1, 100_000).refuse(3)
        assertFalse(no.holds(100_000))
        assertFalse("both went out before the no", no.confirm(2, 101_000).confirm(3, 101_000).holds(101_000))
        assertTrue(no.confirm(4, 101_000).holds(101_000))
    }
    @Test fun `after the end nothing counts`() = assertFalse(Right().confirm(1, 100_000).end().confirm(9, 101_000).holds(101_000))
}
