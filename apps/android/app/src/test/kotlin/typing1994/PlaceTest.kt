package typing1994

import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import typing1994.logic.Link

/** A tap lands where the finger saw the box. So nothing that comes by itself may push the boxes, or the signs above them. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [29, 36], qualifiers = "en-w412dp-h915dp-420dpi")
class PlaceTest {
    @get:Rule(order = 0) val shop = TestShop(start = """{"screen":"held"}""")
    @get:Rule(order = 1) val rule = createAndroidComposeRule<MainActivity>()
    private val now get() = shop.parts.line.news.value

    private fun box(key: String): Rect = rule.onNode(hasTestTag("box-$key")).fetchSemanticsNode().boundsInRoot
    private fun places() = listOf("name", "postcode", "state").associateWith(::box) +
        ("scan" to rule.onNodeWithContentDescriptionOf(rule.activity.getString(R.string.scan)).fetchSemanticsNode().boundsInRoot)

    @Test fun `the boxes and the signs stay where they are when the first picture comes`() {
        rule.until("open") { now.link == Link.Open }
        rule.activity.picture("place", "before-${rule.activity.resources.configuration.locales[0]}-${rule.activity.resources.configuration.screenWidthDp}")
        val before = places()
        assertNull("the control: there is no picture yet", now.screen)
        shop.set("""{"screen":"good"}""")
        rule.until("the picture") { now.screen != null }
        rule.activity.picture("place", "after-${rule.activity.resources.configuration.locales[0]}-${rule.activity.resources.configuration.screenWidthDp}")
        assertEquals(before, places())
    }
    /** There the words of the head need two lines as soon as the picture takes its part. */
    @Test @Config(qualifiers = "pt-rBR-w320dp-h640dp-320dpi") fun `on a narrow phone too`() = `the boxes and the signs stay where they are when the first picture comes`()
    @Test @Config(qualifiers = "ar-w412dp-h915dp-420dpi") fun `from right to left too`() = `the boxes and the signs stay where they are when the first picture comes`()

    /** At the end of a long form the boxes lean on the foot. */
    @Test @Config(qualifiers = "en-w360dp-h640dp-320dpi") fun `the last box stays where it is when the line over Save goes`() {
        rule.until("open") { now.link == Link.Open }
        rule.onNodeWithText(rule.activity.getString(R.string.buttonMore)).performClick()
        rule.onNodeWithText(rule.activity.getString(R.string.settings)).performScrollTo()
        rule.runOnUiThread { shop.parts.line.setOnline(false) }
        rule.until("offline") { now.phone.offline }
        rule.onNodeWithText(rule.activity.getString(R.string.settings)).performScrollTo()
        val line = rule.activity.getString(R.string.offline)
        assertEquals("the control: the line stands there", 1, rule.onAllNodes(androidx.compose.ui.test.hasText(line, substring = true)).fetchSemanticsNodes().size)
        val before = box("birthday")
        assertTrue("the control: it is on the screen", before.height > 0)
        rule.runOnUiThread { shop.parts.line.setOnline(true) }
        rule.until("online") { now.link == Link.Open && !now.phone.offline }
        assertEquals("the control: the line went", 0, rule.onAllNodes(androidx.compose.ui.test.hasText(line, substring = true)).fetchSemanticsNodes().size)
        assertEquals(before, box("birthday"))
    }
}
