package typing1994

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.BatteryManager
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import typing1994.logic.Say

/** What stands under an entry: how full the phone is while it waits, and what is behind Saved. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [29, 36], qualifiers = "en-w412dp-h915dp-420dpi")
class AnswerTest {
    @get:Rule(order = 0) val shop = TestShop()
    @get:Rule(order = 1) val rule = createAndroidComposeRule<MainActivity>()

    private val parts get() = shop.parts
    private fun word(id: Int, vararg with: Any) = rule.activity.getString(id, *with)
    private fun save() {
        for ((key, text) in listOf("name" to "Maria", "postcode" to "13010-000", "state" to "sp")) rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag("box-$key"))).performScrollTo().performTextReplacement(text)
        rule.onNodeWithText(word(R.string.buttonSave)).performClick()
    }
    private fun says(what: Say) = rule.until("$what") { parts.phone.shown?.let { Words(rule.activity).told(parts.line.news.value, it, parts.program).say } == what }

    /** The phone tells every app about its battery, and keeps the last word for whoever asks later. */
    @Suppress("DEPRECATION") // Only the system sends this one. A test has no other way.
    private fun battery(level: Int, plugged: Boolean = false) {
        ApplicationProvider.getApplicationContext<Context>().sendStickyBroadcast(
            Intent(Intent.ACTION_BATTERY_CHANGED).putExtra(BatteryManager.EXTRA_LEVEL, level).putExtra(BatteryManager.EXTRA_SCALE, 100).putExtra(BatteryManager.EXTRA_PLUGGED, if (plugged) BatteryManager.BATTERY_PLUGGED_USB else 0),
        )
        shadowOf(rule.activity.mainLooper).idle()
        rule.waitForIdle()
    }
    private fun shown(level: Int) = rule.onAllNodesWithTextCount(word(R.string.battery, level))
    private fun listeners(): List<BroadcastReceiver> = shadowOf(ApplicationProvider.getApplicationContext<TypingApp>()).registeredReceivers.filter { it.intentFilter.hasAction(Intent.ACTION_BATTERY_CHANGED) }.map { it.broadcastReceiver }

    @Test fun `the battery line follows the battery while an entry waits`() {
        battery(16)
        shop.set("""{"net":"down"}""")
        rule.runOnUiThread { parts.line.setOnline(false) }
        val before = listeners()
        save()
        says(Say.WaitingOnPhone)
        assertEquals("16 is not low", 0, shown(16))
        battery(15)
        assertEquals("it became low while the answer was open", 1, shown(15))
        battery(9)
        assertEquals("an old number", 0, shown(15))
        assertEquals(1, shown(9))
        battery(9, plugged = true)
        assertEquals("it is charging now", 0, shown(9))
        battery(9)
        assertEquals(1, shown(9))
        rule.runOnUiThread { parts.phone.another() }
        rule.waitForIdle()
        assertEquals("nobody listens when the answer is gone", before, listeners())
    }

    /** The phone writes down that it goes before it goes. Without an answer nobody knows that it went, so nothing says "Sent". */
    @Test fun `without an answer it is being checked, and in an ended shop nobody checks any more`() {
        shop.set("""{"net":"down"}""")
        save()
        says(Say.Unsure)
        assertEquals(1, rule.onAllNodesWithTextCount(word(R.string.checkArrived)))
        val now = parts.line.news.value
        fun told(now: typing1994.logic.Now) = Words(rule.activity).told(now, parts.phone.shown!!, parts.program)
        assertEquals(word(R.string.checkArrived), told(now).title)
        val over = told(now.copy(link = typing1994.logic.Link.Ended, line = emptyMap()))
        assertEquals(word(R.string.unsure) to word(R.string.droppedHint), over.title to over.more)
    }

    /** The old screen does not show it, so nobody can say that it was right there. The file still can. */
    @Test fun `a box that the old screen hides says so, without a tick`() {
        shop.set("""{"hide":"name"}""")
        save()
        says(Say.Saved)
        rule.onNodeWithText(word(R.string.receipt)).assertIsDisplayed().performClick()
        val hidden = rule.onNodeWithText(Words(rule.activity).t(R.string.hidden, 1)).performScrollTo().fetchSemanticsNode()
        assertNull("no tick and no cross beside it", hidden.config.getOrNull(SemanticsProperties.ContentDescription))
        val boxes = rule.onAllNodesWithTextCount(word(R.string.found))
        assertEquals("every box that went out, the empty ones too", 9, boxes)
        assertEquals("the others were on the screen", boxes - 1, rule.onAllNodesWithTextCount(word(R.string.shown)))
    }

    @Test fun `the receipt leads to the page about the checks`() {
        save()
        says(Say.Saved)
        assertEquals(0, rule.onAllNodesWithTextCount("How do you know?"))
        rule.onNodeWithText(word(R.string.receipt)).assertIsDisplayed().performClick()
        rule.onNodeWithText("How do you know?").performScrollTo().assertHeightIsAtLeast(44.dp).performClick()
        rule.waitForIdle()
        val asked = shadowOf(rule.activity).nextStartedActivity
        assertNotNull("nothing was opened", asked)
        assertEquals(Intent.ACTION_VIEW, asked.action)
        assertEquals("https://1994.example/proof/", asked.dataString)
    }
}

/** A build without the address of the page has nowhere to lead to. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], qualifiers = "en-w412dp-h915dp-420dpi")
class NoSiteTest {
    @get:Rule(order = 0) val shop = TestShop(site = "")
    @get:Rule(order = 1) val rule = createAndroidComposeRule<MainActivity>()

    @Test fun `without a page the receipt has no link`() {
        assertNull(shop.parts.site)
        for ((key, text) in listOf("name" to "Maria", "postcode" to "13010-000", "state" to "sp")) rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag("box-$key"))).performScrollTo().performTextReplacement(text)
        rule.onNodeWithText(rule.activity.getString(R.string.buttonSave)).performClick()
        rule.until("saved") { shop.parts.phone.shown?.let { Words(rule.activity).told(shop.parts.line.news.value, it, shop.parts.program).say } == Say.Saved }
        rule.onNodeWithText(rule.activity.getString(R.string.receipt)).assertIsDisplayed().performClick()
        rule.waitForIdle()
        assertEquals("the receipt is open", 1, rule.onAllNodesWithTextCount(rule.activity.getString(R.string.checkRows)))
        assertEquals(0, rule.onAllNodesWithTextCount("How do you know?"))
    }
}
