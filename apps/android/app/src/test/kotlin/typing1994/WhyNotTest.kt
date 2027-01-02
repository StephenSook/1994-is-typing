package typing1994

import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.annotation.Config
import typing1994.logic.DraftEntry
import typing1994.logic.Found
import typing1994.logic.Link
import typing1994.logic.Say

/**
 * Each reason for which Save takes nothing stands above it, also after an old error of something else. Found in the web page first:
 * why-not.test.tsx. The same cases as apps/ios/Kit/Tests/KitTests/WhyNotTests.swift.
 */
@RunWith(ParameterizedRobolectricTestRunner::class)
@Config(sdk = [36], qualifiers = "en-w412dp-h915dp-420dpi")
class WhyNotTest(private val reason: String, private val after: Boolean) {
    companion object {
        @JvmStatic @ParameterizedRobolectricTestRunner.Parameters(name = "{0}, after an old error: {1}")
        fun all() = listOf("same", "doubt", "offline", "not read", "too large", "reading", "other shop", "over").flatMap { listOf(arrayOf<Any>(it, false), arrayOf<Any>(it, true)) }
    }
    @get:Rule(order = 0) val shop = TestShop()
    @get:Rule(order = 1) val rule = createAndroidComposeRule<MainActivity>()

    private val phone get() = shop.parts.phone
    private val line get() = shop.parts.line
    private fun word(id: Int) = rule.activity.getString(id)
    private fun tap(id: Int) = rule.onNodeWithText(word(id)).performClick()
    private fun count(text: String) = rule.onAllNodesWithTextCount(text)
    private fun write(key: String, text: String) = rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag("box-$key"))).performScrollTo().performTextReplacement(text)
    private fun says(what: Say) = rule.until("$what") { phone.shown?.let { Words(rule.activity).told(line.news.value, it, shop.parts.program).say } == what }
    private fun types() = listOf("name" to "Maria", "postcode" to "13010-000", "state" to "sp").forEach { (key, text) -> write(key, text) }
    /** A record of this shop is open. */
    private fun opens() {
        types(); tap(R.string.buttonSave); says(Say.Saved); tap(R.string.buttonAnother)
        var rows: List<Found>? = null
        rule.runOnUiThread { shop.parts.scope.launchIn { rows = phone.find("maria") } }
        rule.until("the record") { !rows.isNullOrEmpty() }
        rule.runOnUiThread { phone.open(rows!!.first()) }
        rule.waitForIdle()
    }
    /** The right to see goes, so the record has to be read again before anything is saved. The shop answers that as `find` says. */
    private fun bare(find: String) {
        opens(); write("name", "Marta")
        shop.set(find)
        val asked = shop.asked().count { it.endsWith("/find_records") }
        shop.set("""{"sees":"no_screen"}""")
        rule.runOnUiThread { line.again() }
        rule.until("the question") { shop.asked().count { it.endsWith("/find_records") } > asked }
        assertTrue("the control", phone.draft.isBare)
    }

    @Test fun `Save takes nothing and the form says why first`() {
        val words: String = when (reason) {
            "same" -> { opens(); word(R.string.noChange) }
            "doubt" -> {
                shop.set("""{"mode":"refused"}""")
                types(); tap(R.string.buttonSave); says(Say.Refused)
                val first = phone.shown!!
                shop.set("""{"mode":"waiting"}""")
                tap(R.string.buttonChange); tap(R.string.buttonSave); says(Say.Waiting)
                rule.runOnUiThread { phone.show(first); phone.changeIt(line.news.value.mine.first { it.id == first }) }
                word(R.string.twiceAsk)
            }
            "offline" -> { bare("""{"find":"held"}"""); rule.runOnUiThread { line.setOnline(false) }; word(R.string.offline) + ". " + word(R.string.offlineHint) }
            "not read" -> { bare("""{"find":"broken"}"""); rule.until("the no") { phone.whyNot(line.news.value) == WhyNot.Unread(Trouble.Failed) }; word(R.string.didNotWork) }
            "too large" -> { bare("""{"find":"answer_too_large"}"""); rule.until("the no") { phone.whyNot(line.news.value) == WhyNot.Unread(Trouble.TooLarge) }; word(R.string.findLarge) }
            "reading" -> { bare("""{"find":"held"}"""); rule.until("the line") { line.news.value.link == Link.Open }; word(R.string.moment) }
            "other shop" -> {
                types()
                val other = DraftEntry(phone.draft.values, shopId = "0f0e0d0c-0b0a-4900-8807-060504030201")
                rule.runOnUiThread { PhoneModel::class.java.getDeclaredMethod("setDraft", DraftEntry::class.java).apply { isAccessible = true }.invoke(phone, other) }
                word(R.string.wordsElsewhere)
            }
            else -> {
                types()
                shop.set("""{"door":"ended"}""")
                rule.runOnUiThread { line.again() }
                rule.until("the end") { line.news.value.link == Link.Ended }
                word(R.string.droppedHint)
            }
        }
        // An error of something else, from before.
        rule.runOnUiThread { phone.trouble = if (after) Trouble.TooWide else null }
        val sent = shop.jobs().size
        if (reason == "same" || reason == "doubt") tap(R.string.buttonSave)
        rule.waitForIdle()
        assertNull("the control: Save takes nothing", phone.shown)
        assertEquals(sent, shop.jobs().size)
        assertEquals("$reason: why", 1, count(words))
        assertEquals("the error of something else is not lost", if (after) 1 else 0, count(word(R.string.findWide)))
        // The way on stays too.
        when (reason) { "doubt" -> assertEquals(1, count(word(R.string.buttonTwice))); "over" -> assertEquals(1, count(word(R.string.buttonReload))) }
    }
}
