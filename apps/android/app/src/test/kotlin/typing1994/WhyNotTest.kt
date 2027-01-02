package typing1994

import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import kotlinx.serialization.json.jsonPrimitive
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
        fun all() = listOf("same", "doubt", "gone", "offline", "not read", "too large", "reading", "other shop", "over").flatMap { listOf(arrayOf<Any>(it, false), arrayOf<Any>(it, true)) }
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

    /** Gives back the sentence that says why Save takes nothing. */
    private fun begins(): String {
        val words = when (reason) {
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
            "gone" -> {
                opens(); write("name", "Marta")
                shop.set("""{"head":true,"rows":"gone"}""")
                rule.until("the delete") { phone.whyNot(line.news.value) == WhyNot.Gone }
                word(R.string.recordGone)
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
        return words
    }

    @Test fun `Save takes nothing and the form says why first`() {
        val words = begins()
        val sent = shop.jobs().size
        if (reason == "same" || reason == "doubt") tap(R.string.buttonSave)
        rule.waitForIdle()
        assertNull("the control: Save takes nothing", phone.shown)
        assertEquals(sent, shop.jobs().size)
        assertEquals("$reason: why", 1, count(words))
        assertEquals("the error of something else is not lost", if (after) 1 else 0, count(word(R.string.findWide)))
        // The way on stays too.
        when (reason) { "doubt" -> assertEquals(1, count(word(R.string.buttonTwice))); "gone" -> assertEquals(1, count(word(R.string.buttonAnother))); "over" -> assertEquals(1, count(word(R.string.buttonReload))) }
    }

    /** What was typed stays when the record goes, and only the person makes a new entry of it. */
    @Test fun `a record that was deleted while it is open`() {
        if (reason != "gone") return
        val words = begins()
        val (typed, sent) = phone.draft.values to shop.jobs().size
        assertEquals("the control", "Marta", typed["name"])
        shop.set("""{"head":true,"rows":"back"}""")
        rule.until("it is back") { phone.whyNot(line.news.value) == null }
        shop.set("""{"head":true,"rows":"gone"}""")
        rule.until("the delete") { phone.whyNot(line.news.value) == WhyNot.Gone }
        rule.runOnUiThread { line.setOnline(false) }
        rule.waitForIdle()
        assertEquals("also without a network", 1, count(words))
        rule.runOnUiThread { line.setOnline(true) }
        tap(R.string.buttonSave)
        rule.waitForIdle()
        assertEquals(typed, phone.draft.values)
        tap(R.string.buttonAnother)
        rule.waitForIdle()
        assertEquals(typed, phone.draft.values)
        assertEquals("nothing goes out by that", sent, shop.jobs().size)
        assertNull(phone.draft.row)
        tap(R.string.buttonSave)
        says(Say.Saved)
        assertEquals("add", shop.jobs().last().getValue("kind").jsonPrimitive.content)
        assertEquals(sent + 1, shop.jobs().size)
    }

    /** What stands there, from above. */
    private fun stands() = rule.onAllNodes(hasText("", substring = true) and !hasClickAction()).fetchSemanticsNodes().sortedBy { it.boundsInRoot.top }.flatMap { it.config[SemanticsProperties.Text] }.map { it.text }

    /** The line can change while a reason stands there. What the line says then never takes its place, and is not lost either. */
    @Test fun `the reason stands first in every state of the line`() {
        val words = begins()
        if (reason == "same" || reason == "doubt") { tap(R.string.buttonSave); rule.waitForIdle() }
        val real = line.news.value
        var now by mutableStateOf(real)
        rule.runOnUiThread { rule.activity.setContent { Paper(Words(rule.activity), shop.parts) { Column { NoteLine(now, shop.parts.form) } } } }
        val offline = word(R.string.offline) + ". " + word(R.string.offlineHint)
        val said = mapOf(
            Link.Off to word(R.string.notConnected), Link.Busy to word(R.string.full), Link.Lost to word(R.string.lostLine), Link.Opening to word(R.string.writeNow),
            Link.Resting to word(R.string.writeNow), Link.Closed to word(R.string.off), Link.OldApp to word(R.string.tooOld), Link.Open to null, Link.Ended to null,
        )
        assertEquals("every state", Link.entries.toSet(), said.keys)
        for (link in Link.entries) for (isOffline in listOf(false, true)) {
            rule.runOnUiThread { now = real.copy(link = link, saysNo = false, phone = real.phone.copy(offline = isOffline)) }
            rule.waitForIdle()
            val state = if (isOffline) offline else said[link]
            val first = when {
                // These words belong to a shop, and that one is over.
                link == Link.Ended -> word(R.string.droppedHint)
                reason == "over" -> continue
                // Nothing failed yet, so the state of the line is the whole reason, or else it takes a moment.
                reason == "reading" || reason == "offline" -> state ?: word(R.string.moment)
                else -> words
            }
            val there = stands()
            assertEquals("$reason, $link, offline: $isOffline: $there", first, there.firstOrNull())
            if (link != Link.Ended && reason in listOf("not read", "too large")) assertEquals("the line under it: $there", state, there.drop(1).firstOrNull { it != word(R.string.findWide) })
            assertEquals("$there", if (after) 1 else 0, there.count { it == word(R.string.findWide) })
        }
    }
}
