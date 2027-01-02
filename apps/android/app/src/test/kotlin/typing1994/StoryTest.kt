// The shared stories: what this phone says after the same things happened. The page and the iPhone answer the same file.
// See packages/contract/stories/README.md.
package typing1994

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import java.io.File
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import typing1994.contract.Contract
import typing1994.contract.JobState
import typing1994.contract.Vals
import typing1994.logic.*

/** A file with fewer stories than it had is not a file that we agree with. */
private const val STORIES = 171 // 169 that every client reads, and two of the phones in apps/stories.json
private val KEYS = setOf("name", "about", "words", "send", "steps", "say", "counts", "asks", "sends", "lines", "questions", "atOnce", "at", "values", "records", "tryAgain", "form", "leftOut", "notWithout")
private val STEP_KEYS = setOf("do", "hears", "seq", "headRev", "eventNo", "rightsVersion", "jobs", "job", "shop", "words", "text", "hiddenFor", "question", "seconds", "line", "entry")
private val STEPS = setOf("save", "list", "undo", "here", "find_starts", "find_ends", "wait", "breaks", "send", "send_starts", "send_ends", "read", "read_starts", "read_ends", "snapshot", "event", "noise", "shop_ends", "join", "close", "open", "offline", "online", "look", "back", "take", "clear", "type", "try_again", "form")
/** What a story can need that not every client has. This app asks before it leaves a shop, and then the entries of that shop go. */
private val HAS_NOT = setOf("old_shops")
/** The states of this phone in the words of the file. */
private val SAY = mapOf(
    Say.WaitingOnPhone to "waiting_here", Say.Waiting to "in_line", Say.Typing to "typing", Say.Checking to "checking", Say.Saved to "saved", Say.Refreshing to "checking_again",
    Say.Refused to "refused", Say.Dropped to "dropped", Say.Unsure to "unsure", Say.SetAside to "set_aside", Say.Undone to "undone",
)

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = Application::class)
class StoryTest {
    private val context = ApplicationProvider.getApplicationContext<Application>()
    private val words = Words(context)
    private val stories = listOf("stories.json", "../../../apps/stories.json").flatMap { Contract.json.parseToJsonElement(File(checkNotNull(System.getProperty("stories")), it).readText()).jsonArray }.map { it.jsonObject }
    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content
    private fun JsonElement.vals(): Vals = jsonObject.mapValues { it.value.jsonPrimitive.content }

    @Test fun `no story is lost, and none says something that this runner does not know`() {
        assertTrue("${stories.size} stories", stories.size >= STORIES)
        assertEquals(stories.size, stories.distinctBy { it.text("name") }.size)
        for (story in stories) {
            val name = story.text("name")
            assertEquals(name, emptySet<String>(), story.keys - KEYS)
            for (step in story.getValue("steps").jsonArray) { assertEquals(name, emptySet<String>(), step.jsonObject.keys - STEP_KEYS); assertTrue(name, step.jsonObject.text("do") in STEPS) }
            // What is not asked has a reason, and each story asks something.
            if ("say" !in story || "counts" !in story) assertTrue(name, story.text("leftOut").isNotEmpty())
            if ("say" in story) assertTrue(name, story.text("say") in SAY.values + setOf("sent_no_answer", "saved_at", "undone_at"))
            assertTrue(name, listOf("say", "asks", "sends", "lines", "values").any { it in story })
            story["notWithout"]?.jsonObject?.let { assertTrue(name, it.text("has") in HAS_NOT && it.text("why").isNotEmpty()) }
        }
    }

    @Test fun `this phone gives the answer of every story`() {
        val wrong = stories.mapNotNull { story ->
            val phone = StoryPhone(context)
            try { try { Played(phone, story).run(); null } finally { phone.clear() } } catch (e: Throwable) { "${story.text("name")}: ${e.message}" }
        }
        assertEquals("", wrong.joinToString("\n"))
    }

    private inner class Played(val own: StoryPhone, val story: JsonObject) {
        /** The entries of the story, the first one first. */
        private val ids = mutableListOf<String>()
        private val id get() = ids.firstOrNull().orEmpty()
        /** The entry was on the screen when the app was closed. */
        private var shownBefore = false
        /** The shop has another form by now than this app. */
        private var oldForm = false
        private val typed = story.getValue("words").vals()
        private val phone get() = own.phone
        private val entry get() = own.now.mine.first { it.id == id }
        /** The number of the entry in the place of its name. */
        private fun real(value: JsonElement) = Contract.json.parseToJsonElement(ids.withIndex().reversed().fold(value.toString()) { text, (n, id) -> text.replace(if (n == 0) "id:J" else "id:J${n + 1}", id) }).jsonObject
        private fun look() { phone.show(id); own.quiet() }

        fun run() {
            own.open()
            val steps = story.getValue("steps").jsonArray.map { it.jsonObject }
            story["notWithout"]?.jsonObject?.let { return without(steps, it) }
            for ((n, step) in steps.withIndex()) try { play(step) } catch (e: Throwable) { throw AssertionError("step ${n + 1}, ${step.text("do")}: ${e.message}", e) }
            judge()
        }

        /** This phone has no such entry. So the reason in the file is proved as far as the entry is there, and it is printed. */
        private fun without(steps: List<JsonObject>, reason: JsonObject) {
            for (step in steps.takeWhile { it.text("do") != "join" }) play(step)
            assertEquals("it asks first, with the number of what goes", 1, phone.leaving()!!.stake.never)
            play(steps.first { it.text("do") == "join" })
            assertTrue("the entries of the shop before are gone", own.now.joined && own.now.mine.isEmpty())
            println("STORY not on this phone: ${story.text("name")}. ${reason.text("why")}")
        }

        private fun type(values: Vals) { for ((key, value) in values) phone.change(key, value); own.quiet() }
        private fun save() { phone.save(words.reader); own.quiet() }
        private fun take() { if (phone.shown != id) phone.show(id); own.quiet(); phone.changeIt(entry); own.quiet(); assertEquals("its words are in the form", null, phone.shown) }

        private fun play(step: JsonObject) {
            val what = step.text("do")
            if (what in setOf("save", "look", "back", "take")) for (one in ids) own.line.shows(one, false)
            // The stories name no question of a client. This app asks whether it may be typed twice before a forgotten entry goes, and the person wants it.
            if (what.startsWith("send") && phone.mayDouble) { phone.typeTwice(entry); own.quiet() }
            val line = step["line"]?.jsonPrimitive?.int
            plays(what, step, line)
        }
        private fun plays(what: String, step: JsonObject, line: Int?): Unit = when (what) {
            "save" -> {
                step["entry"]?.jsonPrimitive?.int?.let { assertEquals("one entry after the other", ids.size + 1, it); phone.another(); own.quiet() }
                type(typed); save()
                ids += checkNotNull(phone.shown) { "it was not taken, ${phone.ask} ${phone.trouble}" }
                assertEquals("what has to go out", story.getValue("send").vals(), own.now.mine.first { it.id == ids.last() }.send)
            }
            // Every row of the list is on the screen, until the person goes on to another page.
            "list" -> {
                phone.another(); own.quiet()
                assertTrue("all of them are in the list", own.now.mine.map { it.id }.containsAll(ids))
                for (one in ids) own.line.shows(one, true)
                own.quiet()
            }
            "send" -> own.send(real(step.getValue("hears")))
            "send_starts" -> own.sendStarts()
            "send_ends" -> own.sendEnds(real(step.getValue("hears")))
            "read" -> own.read(real(step.getValue("hears")))
            "read_starts" -> own.readStarts()
            "read_ends" -> own.readEnds(real(step.getValue("hears")), step["question"]?.jsonPrimitive?.int ?: 1)
            "snapshot" -> own.machine(mapOf("rightsVersion" to JsonPrimitive(1)) + (real(step) - "do" - "line") + mapOf("t" to JsonPrimitive("snapshot"), "power" to JsonPrimitive("on"), "paused" to JsonPrimitive(false)), other = false, line = line)
            "event" -> {
                val shop = step["shop"]?.jsonPrimitive?.content
                if (shop != null && shop != "other") unknown("A shop", shop)
                own.machine(real(step.getValue("job")) + (step - setOf("do", "job", "shop", "line")) + ("t" to JsonPrimitive("job")), other = shop != null, line = line)
            }
            "here" -> own.machine(mapOf("t" to JsonPrimitive("here"), "seq" to step.getValue("seq")), other = false, line = line)
            "wait" -> own.wait(step.getValue("seconds").jsonPrimitive.int)
            "breaks" -> own.breaks()
            "find_starts" -> own.findStarts()
            "find_ends" -> own.answer("find_records", step.getValue("hears").jsonObject)
            "undo" -> {
                if (phone.shown != id) look()
                assertTrue("there is such a button, ${own.now.said(id).status.say}", phone.mayUndo(entry))
                phone.askUndo(entry); own.quiet()
                own.answer("preview_undo", step.getValue("hears").jsonObject)
            }
            "noise" -> own.noise(step.text("text"))
            "shop_ends" -> own.end()
            "join" -> own.does { check(phone.join("s".repeat(24), false, phone.leaving()!!)) }
            "close" -> { shownBefore = phone.shown == id; phone.hold(); own.close() }
            // The entry that was on the screen is looked at again. Nobody asks about one that nobody sees.
            "open" -> { own.open(); if (shownBefore) look() else Unit }
            "offline" -> own.online(false)
            "online" -> own.online(true)
            // The form stands in the app, and nobody can send it another one. So this phone does not know that the box may be hidden.
            "form" -> { oldForm = true; println("STORY with the form that stands in the app: ${story.text("name")}. It says unsure, and never saved.") }
            "look" -> look()
            "back" -> { phone.another(); own.quiet() }
            "take" -> take()
            "clear" -> type(phone.draft.values.mapValues { "" })
            "type" -> type(step["words"]?.vals() ?: typed)
            // The button of the answer, as AnswerView shows it.
            "try_again" -> { if (own.now.said(id).status.say == Say.SetAside) phone.tryAgain(entry) else { assertTrue("there is such a button", own.now.said(id).asks); phone.ask(entry) } }
            else -> unknown("A step", what)
        }

        private fun judge() {
            own.quiet()
            val now = own.now
            story["say"]?.jsonPrimitive?.content?.let { if (oldForm) "unsure" else it }?.let { right ->
                assertTrue("the entry is in the list", now.mine.any { it.id == id })
                val told = words.told(now, id, SCCV)
                val said = now.said(id)
                val say = when {
                    said.before != null -> if (said.before == JobState.Saved) "saved_at" else "undone_at"
                    told.title == words.t(R.string.checkArrived) -> "sent_no_answer"
                    else -> SAY[told.say] ?: unknown("A state of this phone", told.say.name)
                }
                assertEquals("it says", right, say)
                val (saved, undone) = right.startsWith("saved") to right.startsWith("undone")
                // The list and the lock screen read the same words as the form.
                assertEquals("the list", saved to undone, now.state(id).let { (it == JobState.Saved) to (it == JobState.Undone) })
                assertEquals("the lock screen", saved to undone, next(LockCard(id, JobState.Waiting, 0), now)?.state.let { (it == JobState.Saved) to (it == JobState.Undone) })
            }
            story["counts"]?.jsonObject?.let { c -> assertEquals("it counts", Stake(c.getValue("never").jsonPrimitive.int, c.getValue("unknown").jsonPrimitive.int, c.getValue("refused").jsonPrimitive.int), now.stake) }
            story["sends"]?.let { assertEquals("it went out so often", it.jsonPrimitive.int, own.sent.size) }
            story["at"]?.let { assertEquals("the time of its proof", own.questions.getOrNull(it.jsonPrimitive.int - 1) ?: -1L, now.said(id).at) }
            story["values"]?.let { assertEquals("the shop's values", it.jsonPrimitive.boolean, now.mayShow) }
            story["records"]?.let { assertEquals("the records of the search", it.jsonPrimitive.int, own.records) }
            story["tryAgain"]?.let { assertEquals("the shop does not answer, try again", it.jsonPrimitive.boolean, now.said(id).asks) }
            story["atOnce"]?.let { assertEquals("questions at one time", it.jsonPrimitive.int, own.atOnce) }
            story["questions"]?.let { assertEquals("it asked about a number so often", it.jsonPrimitive.int, own.questions.size) }
            story["lines"]?.let { assertEquals("it opened a live line so often", it.jsonPrimitive.int, own.lines) }
            story["form"]?.let { assertEquals("in the form", it.vals(), phone.draft.values.filterValues(String::isNotEmpty)) }
            for (values in own.sent) assertEquals("what went out", story.getValue("send").vals(), values)
            story["asks"]?.let { asks ->
                if (phone.shown != null || phone.draft.values.values.none(String::isNotEmpty)) take()
                assertEquals("the words are in the form", typed, phone.draft.values.filterValues(String::isNotEmpty))
                save()
                // It asks, or it takes the entry. Anything else is no answer to this question.
                assertEquals("it asks first, or takes it", listOf(asks.jsonPrimitive.boolean, !asks.jsonPrimitive.boolean), listOf(phone.doubt, phone.shown != null))
                if (!phone.doubt) assertNotNull(own.now.mine.find { it.id == phone.shown })
            }
        }
    }
}
