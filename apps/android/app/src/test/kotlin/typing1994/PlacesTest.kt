// Nothing that comes by itself moves a button of the answer. Every state of an entry is put on the screen after every other one, and a button that stands in
// both has the same place in both. The same rule as apps/ios/UITests/Places.swift.
package typing1994

import android.app.Application
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.click
import androidx.test.core.app.ApplicationProvider
import java.util.UUID
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import typing1994.contract.*
import typing1994.logic.*

@RunWith(ParameterizedRobolectricTestRunner::class)
@Config(sdk = [36])
class PlacesTest(private val screen: String, private val letters: Float) {
    companion object {
        @JvmStatic @ParameterizedRobolectricTestRunner.Parameters(name = "{0}, letters {1}")
        fun all() = listOf("en-w412dp-h915dp" to 1f, "de-w360dp-h640dp" to 1f, "de-w412dp-h915dp" to 2f, "ta-w360dp-h740dp" to 1.3f, "ar-w412dp-h915dp" to 2f, "en-w915dp-h412dp-land" to 1f, "de-w740dp-h360dp-land" to 1.3f)
            .map { (screen, letters) -> arrayOf<Any>(screen, letters) }
        private const val SHOP = "5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01"
        private const val ID = "1c5b7f2e-3d44-4a0b-8a55-0d6c1f2a9e77"
    }
    @get:Rule(order = 0) val size = object : org.junit.rules.ExternalResource() {
        override fun before() { RuntimeEnvironment.setQualifiers("$screen-420dpi"); RuntimeEnvironment.setFontScale(letters) }
        override fun after() { RuntimeEnvironment.setFontScale(1f) }
    }
    @get:Rule(order = 1) val rule = createAndroidComposeRule<MainActivity>()

    private val form = CUSTOMER
    private val send = fieldsFor(form, typing1994.contract.Role.Guest).associate { it.key to "" } + mapOf("name" to "Maria", "postcode" to "50010000", "state" to "PE")
    private val entry = Mine(ID, JobKind.Add, form.id, form.version, send, send, shopId = SHOP)
    private fun receipt(rows: Long?) = ReceiptView(
        ID, Place.Cloud, JobKind.Add, 42, "phone", "CVBCLIEN.DBF", "7", rowsBefore = rows, rowsAfter = rows?.plus(1), ms = 4000, hidden = emptyList(),
        fields = send.map { (key, value) -> ReceiptField(key, value, value, value) },
    )
    private fun now(facts: Facts?, link: Link = Link.Open, entry: Mine = this.entry, change: (Now) -> Now = { it }, one: (One) -> One = { it }) = change(Now(
        link, shop = true, shopId = SHOP, page = Page(SHOP, rights = 1, needSnapshot = link != Link.Open), rights = 1, mayShow = true, hasLine = link == Link.Open, mine = listOf(entry.copy(facts = facts)),
        entries = mapOf(ID to one(One(0, facts ?: Facts(), JobKind.Add))),
    ))
    private fun of(state: JobState, proven: Long? = null) = Facts(3, state, 1_800_000_000_000, proven = proven)
    private val proven = of(JobState.Saved, 1_800_000_000_000)
    private val left = entry.copy(shopId = "0f0e0d0c-0b0a-4900-8807-060504030201")

    /** Everything that can stand there without a tap of the person, each with the word that it has to show. */
    private val states: Map<String, Pair<Say, Now>> = mapOf(
        "waits on the phone" to (Say.WaitingOnPhone to now(null, Link.Lost, change = { it.copy(beside = setOf(ID), waiting = 1, phone = Phone(waiting = 1)) })),
        "no network" to (Say.Saved to now(proven, Link.Lost, change = { it.copy(phone = Phone(offline = true)) })),
        "third in the line" to (Say.Waiting to now(of(JobState.Waiting), one = { it.copy(position = 3) })),
        "next in the line" to (Say.Waiting to now(of(JobState.Waiting), one = { it.copy(position = 1) })),
        "no answer" to (Say.Waiting to now(of(JobState.Waiting), Link.Lost, one = { it.copy(fails = 5) })),
        "typing" to (Say.Typing to now(of(JobState.Typing))),
        "checking" to (Say.Checking to now(of(JobState.Checking))),
        "saved before" to (Say.Saved to now(proven, Link.Lost, one = { it.copy(receipt = receipt(null)) })),
        "saved before, no answer" to (Say.Saved to now(proven, Link.Lost, one = { it.copy(receipt = receipt(null), fails = 5) })),
        "saved before, no receipt" to (Say.Saved to now(proven, Link.Lost)),
        "saved" to (Say.Saved to now(proven, one = { it.copy(receipt = receipt(null), plain = true) })),
        "saved, with the old rows" to (Say.Saved to now(proven, one = { it.copy(receipt = receipt(1_234_567), plain = true) })),
        "undone" to (Say.Undone to now(of(JobState.Undone, 1_800_000_000_000), one = { it.copy(plain = true) })),
        "refused" to (Say.Refused to now(of(JobState.Refused), one = { it.copy(reason = "CLIENTE JA CADASTRADO") })),
        "conflict" to (Say.Conflict to now(of(JobState.Conflict))),
        "conflict of a change" to (Say.Conflict to now(of(JobState.Conflict), entry = entry.copy(kind = JobKind.Edit, row = EditsRow("7", 3, "h")))),
        "not sure" to (Say.Unsure to now(of(JobState.Unsure))),
        "not sure, noted" to (Say.Unsure to now(of(JobState.Unsure), entry = entry.copy(noted = "missing"))),
        "nobody knows" to (Say.Unsure to now(Facts(3, JobState.Saved, 1_800_000_000_000, doubt = Facts.Doubt.Receipt))),
        "sent, no answer" to (Say.Unsure to now(null)),
        "set aside" to (Say.SetAside to now(of(JobState.SetAside))),
        "not taken" to (Say.Dropped to now(null, change = { it.copy(failed = mapOf(ID to "no")) })),
        "over, not sure" to (Say.Unsure to now(of(JobState.Waiting), Link.Ended, change = { it.copy(shopIsOver = true) })),
        "over, set aside" to (Say.SetAside to now(of(JobState.SetAside), Link.Ended, change = { it.copy(shopIsOver = true) })),
        "over, never sent" to (Say.Dropped to now(null, Link.Ended, change = { it.copy(shopIsOver = true, line = mapOf(ID to Step.New)) })),
        "over, refused" to (Say.Refused to now(of(JobState.Refused), Link.Ended, change = { it.copy(shopIsOver = true) })),
        "left, not sure" to (Say.Unsure to now(of(JobState.Waiting), entry = left)),
        "left, refused" to (Say.Refused to now(of(JobState.Refused), entry = left)),
    )

    private val parts = Parts(ApplicationProvider.getApplicationContext<Application>(), null, "places-${UUID.randomUUID()}.db", PlainSafe)
    private object PlainSafe : Safe { override fun seal(plain: String) = plain; override fun open(sealed: String) = sealed; override fun forget() = Unit }
    private var at by mutableStateOf(states.getValue("waits on the phone").second)
    private fun opens() {
        rule.runOnUiThread { parts.phone.show(ID); rule.activity.setContent { Paper(Words(rule.activity), parts) { FormScreen(at) { } } } }
        rule.waitForIdle()
    }
    private fun goes(name: String) {
        val (say, now) = states.getValue(name)
        at = now
        rule.waitForIdle()
        assertEquals("the control: $name", say, now.said(ID).status.say)
    }
    /** Every button that the person can see, with its words and its place. */
    private fun buttons(): Map<String, Rect> {
        val root = rule.onNode(androidx.compose.ui.test.isRoot()).fetchSemanticsNode().boundsInRoot
        return rule.onAllNodes(hasAnyAncestor(hasTestTag("answer")) and SemanticsMatcher("a button") { it.config.getOrNull(SemanticsProperties.Role) == Role.Button }).fetchSemanticsNodes()
            .filter { it.boundsInRoot.let { b -> b.width > 0 && b.height > 0 && b.bottom <= root.bottom + 1 } }
            .associate { node -> node.config.getOrNull(SemanticsProperties.Text).orEmpty().joinToString(" ") { it.text } to node.boundsInRoot }
    }

    @Test fun `a button that stands before and after a change that comes by itself does not move`() {
        opens()
        val places = mutableMapOf<String, Map<String, Rect>>()
        // Every state after every other one, and back.
        for (round in 1..2) for (name in if (round == 1) states.keys else states.keys.reversed()) {
            goes(name)
            val now = buttons()
            places[name]?.let { assertEquals("$name again, after another one", it, now) }
            places[name] = now
        }
        val moved = mutableListOf<String>()
        for ((a, before) in places) for ((b, after) in places) if (a < b) for ((label, place) in before) after[label]?.let { if (it != place) moved += "\"$label\" from \"$a\" to \"$b\": $place, $it" }
        println("PLACES $screen $letters\n" + places.map { (name, all) -> "  $name: " + all.map { (label, r) -> "$label ${r.left.toInt()} ${r.top.toInt()} ${r.right.toInt()} ${r.bottom.toInt()}" } }.joinToString("\n"))
        assertTrue("the control: there are buttons", places.values.count { it.isNotEmpty() } > 20)
        assertEquals("${moved.size} moved", emptyList<String>(), moved.take(20))
    }

    /** A finger is on a button, and the buttons change. What it was on is not there any more, so it does nothing. */
    @Test fun `a touch that began before the buttons changed answers nothing`() {
        opens()
        val words = Words(rule.activity)
        goes("over, not sure")
        val shown = parts.phone.shown
        for ((from, button, to) in listOf(Triple("third in the line", R.string.buttonAnother, "refused"), Triple("refused", R.string.buttonChange, "third in the line"), Triple("not sure, noted", R.string.buttonAnother, "left, not sure"))) {
            goes(from)
            val node = rule.onNodeWithText(words.t(button))
            val place = node.fetchSemanticsNode().boundsInRoot.center
            rule.onNode(androidx.compose.ui.test.isRoot()).performTouchInput { down(place) }
            goes(to)
            rule.onNode(androidx.compose.ui.test.isRoot()).performTouchInput { up() }
            rule.waitForIdle()
            assertEquals("$from, $to", shown, parts.phone.shown)
        }
        goes("third in the line")
        rule.onNodeWithText(words.t(R.string.buttonAnother)).performTouchInput { click() }
        rule.waitForIdle()
        assertEquals("the control: a touch of now counts", null, parts.phone.shown)
    }
}
