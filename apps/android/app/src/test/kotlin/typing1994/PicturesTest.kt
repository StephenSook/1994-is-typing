package typing1994

import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import typing1994.logic.Link
import typing1994.logic.Say

/** Goes through every state with the real app and the test shop, checks what the app says, and keeps a picture of each. */
@RunWith(ParameterizedRobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36])
class PicturesTest(private val name: String, private val phone: String, private val letters: Float) {
    companion object {
        private const val SMALL = "w360dp-h640dp-port-notnight-xhdpi"
        private const val LARGE = "w412dp-h915dp-port-notnight-420dpi"
        @JvmStatic @ParameterizedRobolectricTestRunner.Parameters(name = "{0}")
        fun phones() = listOf(
            arrayOf<Any>("small", "en-$SMALL", 1f), arrayOf<Any>("large", "en-$LARGE", 1f), arrayOf<Any>("dark", "en-" + LARGE.replace("notnight", "night"), 1f),
            arrayOf<Any>("german", "de-$SMALL", 1f), arrayOf<Any>("hebrew", "iw-ldrtl-$LARGE", 1f), arrayOf<Any>("arabic", "ar-ldrtl-$SMALL", 1f),
            arrayOf<Any>("big", "en-$LARGE", 2f),
        )
    }

    @get:Rule(order = 0) val shop = TestShop { RuntimeEnvironment.setQualifiers(phone); RuntimeEnvironment.setFontScale(letters) }
    @get:Rule(order = 1) val rule = createAndroidComposeRule<MainActivity>()

    private val parts get() = shop.parts
    private val now get() = parts.line.news.value
    private fun word(id: Int, vararg with: Any) = rule.activity.getString(id, *with)
    private fun keep(state: String) { rule.waitForIdle(); rule.activity.picture(name, state) }
    private fun write(key: String, text: String) = rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag("box-$key"))).performScrollTo().performTextReplacement(text)
    private fun needed() { write("name", "Sample, Maria"); write("postcode", "13010000"); write("state", "SP") }
    private fun fill() { needed(); tap(R.string.buttonMore); write("address", "12 Rua do Exemplo"); write("city", "Campinas"); write("phone", "00195550101") }
    private fun tap(id: Int) = rule.onNodeWithText(word(id)).let { n -> runCatching { n.performScrollTo() }.let { n.performClick() } }
    private fun says(what: Say) = rule.until("$what in $name") { parts.phone.shown?.let { rule.activity.let { a -> Words(a).told(now, parts.phone.shown!!, parts.program).say } } == what }
    private fun go(mode: String, more: String = "") { shop.set("""{"mode":"$mode","speed":0.002$more}""") }
    private fun again() { rule.runOnUiThread { parts.phone.another() }; rule.waitForIdle() }

    @Test fun everyState() {
        rule.until("open") { now.link == Link.Open && now.screen != null }
        keep("01-empty")
        tap(R.string.buttonSave); keep("02-needed")
        needed()
        write("name", "Sample, Mari\u0142a")
        keep("02-letter")
        write("postcode", "01310-100"); keep("03-zero")
        fill()
        keep("03-filled")

        go("waiting"); tap(R.string.buttonSave); says(Say.Waiting); keep("04-waiting")
        go("typing", ""","stop_at":"city","stop_after":4"""); says(Say.Typing)
        rule.until("four letters") { now.typed == "CAMP" }; keep("05-typing")
        go("checking"); says(Say.Checking); keep("06-checking")
        go("saved", ""","hide":"city""""); says(Say.Saved); keep("07-saved")
        tap(R.string.receipt); keep("08-checks")
        rule.onNodeWithText(Words(rule.activity).t(R.string.hidden, 1)).performScrollTo(); keep("08-hidden")   // the digits of this phone, which are not the same in each Java
        tap(R.string.receipt)
        tap(R.string.buttonUndo); rule.until("the moment") { rule.onAllNodesWithTextCount(word(R.string.moment)) == 1 }; keep("09-moment"); rule.until("preview") { rule.onAllNodesWithTextCount(word(R.string.undoAsk)) == 1 }; keep("09-undo")
        tap(R.string.buttonKeep)
        tap(R.string.buttonAnother)

        for ((state, say) in listOf("refused" to Say.Refused, "unsure" to Say.Unsure, "set_aside" to Say.SetAside, "dropped" to Say.Dropped)) {
            go(state); fill(); tap(R.string.buttonSave); says(say); keep("10-$state"); again()
        }
        // The words of a refused entry, taken up a second time.
        go("refused"); fill(); tap(R.string.buttonSave); says(Say.Refused)
        val refused = parts.phone.shown!!
        go("saved"); tap(R.string.buttonChange); tap(R.string.buttonSave); says(Say.Saved)
        rule.runOnUiThread { parts.phone.show(refused) }; says(Say.Refused)
        tap(R.string.buttonChange); tap(R.string.buttonSave); tap(R.string.buttonSave); keep("10-twice")
        assertEquals(listOf(null, true), listOf(parts.phone.shown, parts.phone.doubt))
        tap(R.string.buttonTwice); says(Say.Saved); again()
        go("power", ""","stop_at":"address","stop_after":3"""); fill(); tap(R.string.buttonSave); says(Say.PowerCut); keep("11-power")
        go("saved"); says(Say.Saved); again()

        // A record that somebody else changed.
        rule.runOnUiThread { parts.scope.launchIn { parts.phone.find("SAMPLE")!!.first().let(parts.phone::open) } }
        rule.until("a record") { parts.phone.draft.row != null }
        go("conflict"); write("city", "Santos"); keep("12-edit"); tap(R.string.buttonSave); says(Say.Conflict); keep("13-conflict")
        tap(R.string.buttonMine); rule.until("both") { parts.phone.theirs != null }; keep("13-both"); again()

        // No network at all.
        go("saved"); shop.set("""{"net":"down"}"""); rule.runOnUiThread { parts.line.setOnline(false) }
        keep("14-offline")
        fill(); tap(R.string.buttonSave); says(Say.WaitingOnPhone); keep("15-waiting-on-phone")
        shop.set("""{"net":"good"}"""); rule.runOnUiThread { parts.line.setOnline(true) }; says(Say.Saved); again()
        // The phone thinks that there is a network, and no answer comes.
        shop.set("""{"net":"down"}"""); fill(); tap(R.string.buttonSave); says(Say.Unsure); keep("15-checking")
        shop.set("""{"net":"good"}"""); says(Say.Saved); again()

        tap(R.string.buttonMore); keep("16-more")
        for ((label, picture) in listOf(R.string.buttonPaste to "17-paste", R.string.find to "18-find", R.string.lastJobs to "19-history", R.string.settings to "20-settings")) {
            tap(label)
            if (label == R.string.settings) { keep(picture); tap(R.string.deleteAll); keep("21-delete"); tap(R.string.buttonKeep); tap(R.string.language); keep("22-language"); back(); tap(R.string.licences); rule.onNodeWithText("io.github.zxing-cpp", substring = true).assertExists(); keep("22-licences"); back() } else keep(picture)
            if (label == R.string.find) for ((no, says) in listOf("search_too_wide" to R.string.findWide, "answer_too_large" to R.string.findLarge)) {
                shop.set("""{"find":"$no"}""")
                rule.onNode(hasSetTextAction()).let { it.performTextReplacement("a"); it.performImeAction() }
                rule.until(no) { rule.onAllNodesWithText(word(says)).fetchSemanticsNodes().isNotEmpty() }
                keep("18-find-$no")
                shop.set("""{"find":"good"}""")
            }
            back()
        }
        rule.onNodeWithContentDescriptionOf(word(R.string.windowProgram)).performClick(); keep("23-glass"); back()

        for ((door, link) in listOf("starting" to Link.Opening, "practice" to Link.Busy, "off" to Link.Closed, "old_app" to Link.OldApp, "refused" to Link.Lost, "ended" to Link.Ended)) {
            shop.set("""{"door":"$door"}""")
            rule.runOnUiThread { parts.line.again() }
            rule.until(door) { now.link == link }
            keep("24-door-$door")
            shop.set("""{"door":"aws"}"""); rule.runOnUiThread { parts.line.again() }; rule.until("open") { now.link == Link.Open }
        }
    }

    private fun back() { rule.runOnUiThread { rule.activity.onBackPressedDispatcher.onBackPressed() }; rule.waitForIdle() }
}
