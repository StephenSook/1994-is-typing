package typing1994

import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import typing1994.logic.Found
import typing1994.logic.Link
import typing1994.logic.Say

/** The form when the right to see the book goes, and when two people changed one record. The rules under it are in LetGoTest of the core. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [29, 36], qualifiers = "en-w412dp-h915dp-420dpi")
class LetGoFormTest {
    @get:Rule(order = 0) val shop = TestShop()
    @get:Rule(order = 1) val rule = createAndroidComposeRule<MainActivity>()

    private val phone get() = shop.parts.phone
    private val line get() = shop.parts.line
    private fun word(id: Int, vararg with: Any) = rule.activity.getString(id, *with)
    private fun count(id: Int) = rule.onAllNodesWithTextCount(word(id))
    private fun tap(id: Int) = rule.onNodeWithText(word(id)).performClick()
    private fun boxes(key: String) = rule.onAllNodes(hasTestTag("box-$key")).fetchSemanticsNodes().size
    private fun write(key: String, text: String) = rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag("box-$key"))).performScrollTo().performTextReplacement(text)
    private fun says(what: Say) = rule.until("$what") { phone.shown?.let { Words(rule.activity).told(line.news.value, it, shop.parts.program).say } == what }
    private fun saved() {
        for ((key, text) in listOf("name" to "Maria", "postcode" to "13010-000", "state" to "sp")) write(key, text)
        tap(R.string.buttonSave)
        says(Say.Saved)
    }
    private fun found(): Found {
        var rows: List<Found>? = null
        rule.runOnUiThread { shop.parts.scope.launchIn { rows = phone.find("maria") } }
        rule.until("the record") { !rows.isNullOrEmpty() }
        return rows!!.first()
    }
    private fun isOver() {
        shop.set("""{"door":"ended"}""")
        rule.runOnUiThread { line.again() }
        rule.until("the end") { line.news.value.link == Link.Ended }
        rule.waitForIdle()
    }

    @Test fun `the boxes of the book leave the form, and the person's own stay`() {
        saved(); tap(R.string.buttonAnother)
        val row = found()
        rule.runOnUiThread { phone.open(row) }
        rule.waitForIdle()
        write("name", "Marta")
        assertTrue("the control", phone.draft.values.size > 1 && boxes("postcode") == 1)
        isOver()
        assertEquals(mapOf("name" to "Marta"), phone.draft.values)
        assertTrue(phone.draft.isBare)
        assertEquals("only the box that the person wrote in", 1 to 0, boxes("name") to boxes("postcode"))
        rule.runOnUiThread { phone.another(); phone.open(row) }
        assertNull("a row from before opens nothing", phone.draft.row)
    }

    /** Android keeps the state of a screen outside of the app, and nobody can take it back from there when the right goes. */
    @Test fun `Android gets no box of the book to keep`() {
        saved(); tap(R.string.buttonAnother)
        val row = found()
        rule.runOnUiThread { phone.open(row) }
        rule.waitForIdle()
        fun words(of: Any?): String = when (of) {
            is android.os.Bundle -> { @Suppress("DEPRECATION") of.keySet().joinToString { "$it=${words(of.get(it))}" } }
            is Map<*, *> -> of.entries.joinToString { "${words(it.key)}=${words(it.value)}" }
            is Iterable<*> -> of.joinToString { words(it) }
            is Array<*> -> of.joinToString { words(it) }
            is androidx.compose.runtime.State<*> -> words(of.value)
            else -> "$of"
        }
        assertEquals("the control: the box is there", 1, boxes("name"))
        val kept = android.os.Bundle()
        rule.runOnUiThread { androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().callActivityOnSaveInstanceState(rule.activity, kept) }
        assertTrue("the control: Compose keeps something", "SaveableStateRegistry" in words(kept))
        assertFalse(words(kept), row.row.values.values.filter { it.length > 2 }.any { it in words(kept) })
    }

    /** A screen can hold an entry for a moment longer than this person may see it. */
    @Test fun `an entry from a moment before does not bring the record back`() {
        saved(); tap(R.string.buttonAnother)
        val row = found()
        rule.runOnUiThread { phone.open(row) }
        rule.waitForIdle()
        shop.set("""{"mode":"refused"}""")
        write("name", "Marta")
        tap(R.string.buttonSave)
        says(Say.Refused)
        val before = line.news.value.mine.first { it.id == phone.shown }
        assertTrue("the control", before.record!!.values.isNotEmpty())
        shop.set("""{"sees":"no_screen"}""")
        rule.runOnUiThread { line.again() }
        rule.until("less to see") { !line.news.value.sees }
        says(Say.Refused)
        val asked = shop.asked().count { it.endsWith("/find_records") }
        // On a slow computer the answer can be there before changeIt returns. So the shop waits, and what stands there now is from this phone.
        shop.set("""{"find":"held"}""")
        rule.runOnUiThread { phone.changeIt(before) }
        rule.until("the question") { shop.asked().count { it.endsWith("/find_records") } == asked + 1 }
        assertTrue("nothing of it comes from this phone", phone.draft.isEmpty)
        shop.set("""{"find":"good"}""")
        // The shop is asked for the record, and it decides what this person may see of it now.
        rule.until("it was read again") { phone.draft.row != null }
        assertEquals(asked + 1, shop.asked().count { it.endsWith("/find_records") })
        assertEquals("Marta", phone.draft.values["name"])
    }

    @Test fun `a preview goes with the shop, and Saved stays with its time`() {
        saved()
        tap(R.string.buttonUndo)
        rule.until("the question") { count(R.string.undoAsk) == 1 }
        isOver()
        assertNull(phone.preview)
        assertEquals(listOf(0, 1, 0), listOf(count(R.string.undoAsk), count(R.string.saved), count(R.string.buttonUndo)))
        assertEquals("the line has its own words", 1, rule.onAllNodes(hasTestTag("line"), useUnmergedTree = true).fetchSemanticsNodes().size)
    }

    @Test fun `a preview goes when the rights of this person change`() {
        saved()
        tap(R.string.buttonUndo)
        rule.until("the question") { count(R.string.undoAsk) == 1 }
        val turn = line.news.value.turn
        shop.set("""{"rights":2}""")
        rule.runOnUiThread { line.again() }
        rule.until("newer rights") { line.news.value.turn > turn }
        rule.waitForIdle()
        assertNull("it was read under the older ones", phone.preview)
        assertEquals(0, count(R.string.undoAsk))
    }

    @Test fun `keep mine first shows both, and sends with the second tap`() {
        saved(); tap(R.string.buttonAnother)
        val row = found()
        rule.runOnUiThread { phone.open(row) }
        rule.waitForIdle()
        shop.set("""{"mode":"conflict"}""")
        write("name", "Maria Lima")
        tap(R.string.buttonSave)
        says(Say.Conflict)
        shop.set("""{"mode":"saved"}""")
        val jobs = shop.jobs().size
        tap(R.string.buttonMine)
        rule.until("both") { rule.onAllNodes(hasTestTag("both-city")).fetchSemanticsNodes().isNotEmpty() }
        assertEquals("the first tap sends nothing", jobs, shop.jobs().size)
        val seen = phone.theirs!!
        assertEquals(listOf("name" to "Maria Lima", "city" to null), phone.compared(line.news.value.mine.first { it.id == phone.shown }, seen).map { it.field.key to it.mine }.sortedBy { it.first == "city" })
        assertEquals("SOMEWHERE ELSE", seen.values["city"])
        rule.onNodeWithText(word(R.string.buttonMine)).assertHeightIsAtLeast(44.dp)
        val mine = line.news.value.mine.first { it.id == phone.shown }
        fun keeps() = shop.asked().count { it.endsWith("/keep_mine") }
        rule.runOnUiThread { phone.keepMine(mine, seen.copy(hash = "0".repeat(64))) }
        rule.waitForIdle()
        assertEquals("that is not the one on the screen", 0, keeps())
        tap(R.string.buttonMine)
        says(Say.Saved)
        rule.runOnUiThread { phone.show(mine.id); phone.keepMine(mine, seen) }
        rule.waitForIdle()
        assertEquals("nothing stands on the screen to compare", 1, keeps())
        rule.runOnUiThread { phone.show(line.news.value.mine.first { it.over == mine.id }.id) }
        assertEquals(seen.rowVersion, line.news.value.mine.first { it.id == phone.shown }.record?.rowVersion)
    }

    @Test fun `a receipt shows only the boxes that this person is asked for`() {
        saved()
        val receipt = line.news.value.receipt(phone.shown!!)!!
        assertTrue("the control", receipt.fields.any { box -> phone.fields.none { it.key == box.key } })
        assertEquals(emptyList<String>(), phone.seen(receipt).fields.map { it.key } - phone.fields.map { it.key }.toSet())
        tap(R.string.receipt)
        // The checks count them all, and only the person's boxes have a card.
        val (all, mine) = receipt.fields.size to phone.seen(receipt).fields.size
        rule.onNodeWithText(word(R.string.checkFile, all, all)).assertExists()
        rule.onNodeWithText(word(R.string.boxesMatch, mine, mine)).assertExists()
    }
}
