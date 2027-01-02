package typing1994

import android.os.Looper
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.click
import androidx.compose.ui.test.doubleClick
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.Duration

/** Nobody can read a question in a moment. So a tap that comes at once, two fast ones, and a finger that stays down answer nothing. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [29, 36], qualifiers = "en-w412dp-h915dp-420dpi")
class ReadFirstFormTest {
    @get:Rule(order = 0) val shop = TestShop()
    @get:Rule(order = 1) val rule = createAndroidComposeRule<MainActivity>()
    private val now get() = shop.parts.line.news.value
    private fun word(id: Int) = rule.activity.getString(id)
    private fun tap(id: Int) { rule.onNodeWithText(word(id)).performClick() }

    /** Draws one picture after the other until this stands there. So the question is new, however long its words took to come. */
    private fun comes(id: Int) {
        val end = System.nanoTime() + 20_000_000_000
        while (rule.onAllNodesWithTextCount(word(id)) == 0) {
            assertTrue("no ${word(id)}", System.nanoTime() < end)
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(20))
            rule.mainClock.advanceTimeByFrame()
            Thread.sleep(5)
        }
    }
    /** Each early touch on this button, from the first picture on. Then the person has read, and taps. */
    private fun early(button: SemanticsNodeInteraction, nothing: () -> Unit) {
        val clock = rule.mainClock
        clock.advanceTimeBy(150)
        button.performTouchInput { click() }
        clock.advanceTimeBy(100)
        button.performTouchInput { doubleClick() }
        clock.advanceTimeBy(100)
        nothing()
        button.performTouchInput { down(center) }
        clock.advanceTimeBy(2_000)
        button.assertIsEnabled()
        button.performTouchInput { up() }
        clock.advanceTimeBy(100)
        nothing()
        button.performTouchInput { click() }
        clock.autoAdvance = true
    }

    @Test fun `an early tap deletes nothing`() {
        rule.until("a shop") { now.shopId != null }
        tap(R.string.buttonMore)
        rule.onNodeWithText(word(R.string.settings)).performScrollTo().performClick()
        rule.waitForIdle()
        rule.mainClock.autoAdvance = false
        rule.onNodeWithText(word(R.string.deleteAll)).performClick()
        comes(R.string.deleteAsk)
        val shopId = now.shopId
        early(rule.onNodeWithText(word(R.string.buttonDelete))) { assertEquals("nobody has read it", shopId, now.shopId) }
        rule.until("the shop is gone") { now.shopId == null }
    }

    @Test fun `an early tap takes nothing back`() {
        shop.set("""{"undo":"soon"}""")
        for ((key, text) in listOf("name" to "Maria", "postcode" to "13010-000", "state" to "sp")) rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag("box-$key"))).performScrollTo().performTextInput(text)
        tap(R.string.buttonSave)
        rule.until("saved") { rule.onAllNodesWithTextCount(word(R.string.buttonUndo)) == 1 }
        tap(R.string.buttonUndo)
        rule.until("the moment") { rule.onAllNodesWithTextCount(word(R.string.moment)) == 1 }
        rule.mainClock.autoAdvance = false
        comes(R.string.undoAsk)
        early(rule.onNodeWithText(word(R.string.buttonUndo))) { assertEquals("nobody has read it", 1, shop.jobs().size) }
        rule.until("two jobs") { shop.jobs().size == 2 }
        assertTrue(shop.asked().count { it.endsWith("/request_undo") } == 1)
    }
}
