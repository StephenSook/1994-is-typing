package typing1994

import android.os.Looper
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import java.time.Duration
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import typing1994.logic.Say

/** What a person sees while the phone waits for the preview of an undo. The rules of the waiting itself are in UndoTest of the core. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [29, 36], qualifiers = "en-w412dp-h915dp-420dpi")
class UndoFormTest {
    @get:Rule(order = 0) val shop = TestShop()
    @get:Rule(order = 1) val rule = createAndroidComposeRule<MainActivity>()

    private val phone get() = shop.parts.phone
    private fun word(id: Int) = rule.activity.getString(id)
    private fun count(id: Int) = rule.onAllNodesWithTextCount(word(id))
    private fun tap(id: Int) = rule.onNodeWithText(word(id)).performClick()
    private fun write(key: String, text: String) = rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag("box-$key"))).performScrollTo().performTextReplacement(text)
    private fun says(what: Say) = rule.until("$what") { phone.shown?.let { Words(rule.activity).told(shop.parts.line.news.value, it, shop.parts.program).say } == what }
    private fun saved(undo: String) {
        shop.set("""{"undo":"$undo"}""")
        for ((key, text) in listOf("name" to "Maria", "postcode" to "13010-000", "state" to "sp")) write(key, text)
        tap(R.string.buttonSave)
        says(Say.Saved)
    }
    private fun questions() = shop.asked().count { it.endsWith("/preview_undo") }

    @Test fun `it says that it takes a moment, and then what would go`() {
        saved("soon")
        tap(R.string.buttonUndo)
        rule.until("the moment") { count(R.string.moment) == 1 }
        rule.onNodeWithText(word(R.string.moment)).assert(SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, LiveRegionMode.Polite))
        rule.onNodeWithText(word(R.string.buttonKeep)).assertHeightIsAtLeast(44.dp)
        assertEquals("one tap is enough", 0, count(R.string.buttonUndo))
        rule.until("the question") { count(R.string.undoAsk) == 1 }
        assertEquals(0, count(R.string.moment))
        assertTrue("null first, as the real one", questions() >= 2)
    }

    @Test fun `keep it, also while it waits`() {
        saved("never")
        tap(R.string.buttonUndo)
        rule.until("the moment") { count(R.string.moment) == 1 }
        tap(R.string.buttonKeep)
        rule.waitForIdle()
        assertEquals(0, count(R.string.moment))
        assertEquals("it can be asked again", 1, count(R.string.buttonUndo))
        assertFalse(phone.preparing)
        assertNull(phone.trouble)
        assertEquals("nothing was taken back", "saved", shop.jobs().single().getValue("state").toString().trim('"'))
    }

    @Test fun `kept and tapped again at once, the new waiting goes on`() {
        saved("never")
        val entry = shop.parts.line.news.value.mine.single()
        rule.runOnUiThread { phone.askUndo(entry) }
        rule.until("one question") { questions() == 1 }
        rule.runOnUiThread { phone.keepIt(); phone.askUndo(entry) }
        rule.waitForIdle()
        assertTrue("the end of the first one does not touch the second", phone.preparing)
        shop.set("""{"undo":"soon"}""")
        rule.until("the question") { count(R.string.undoAsk) == 1 }
    }

    @Test fun `leaving the entry stops it`() {
        saved("never")
        val id = phone.shown!!
        tap(R.string.buttonUndo)
        rule.until("the moment") { count(R.string.moment) == 1 }
        rule.runOnUiThread { phone.another() }
        rule.waitForIdle()
        assertFalse(phone.preparing)
        rule.runOnUiThread { phone.show(id) }
        rule.waitForIdle()
        assertEquals(0, count(R.string.moment))
        assertEquals(1, count(R.string.buttonUndo))
    }

    @Test fun `out of sight it asks nothing, and then it goes on`() {
        saved("never")
        tap(R.string.buttonUndo)
        rule.until("one question") { questions() == 1 }
        rule.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        val before = questions()
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(300))
        assertEquals(before, questions())
        shop.set("""{"undo":"soon"}""")
        rule.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
        rule.until("the question") { count(R.string.undoAsk) == 1 }
    }

    @Test fun `a refusal is said, and the entry stays`() {
        saved("changed_later")
        tap(R.string.buttonUndo)
        rule.until("the refusal") { phone.trouble == Trouble.UndoCannot }
        rule.waitForIdle()
        assertEquals(1, count(R.string.undoCannot))
        assertEquals(0, count(R.string.moment))
        assertEquals(1, count(R.string.buttonUndo))
    }

    @Test fun `a change cannot be taken back`() {
        saved("soon")
        tap(R.string.buttonAnother)
        var found: List<typing1994.logic.Found>? = null
        rule.runOnUiThread { shop.parts.scope.launchIn { found = phone.find("maria") } }
        rule.until("the record") { !found.isNullOrEmpty() }
        rule.runOnUiThread { phone.open(found!!.first()) }
        rule.waitForIdle()
        write("name", "Marta")
        tap(R.string.buttonSave)
        says(Say.Saved)
        assertEquals(0, count(R.string.buttonUndo))
        assertEquals(1, count(R.string.buttonAnother))
        rule.runOnUiThread { phone.askUndo(shop.parts.line.news.value.mine.first { it.id == phone.shown }) }
        rule.waitForIdle()
        assertFalse(phone.preparing)
        assertEquals(0, questions())
    }
}
