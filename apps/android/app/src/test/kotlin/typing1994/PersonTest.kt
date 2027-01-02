// What a person wrote and what was heard, when the right to see goes, when a session ends, and when the app is closed: docs/plan/CONTRACT.md,
// rules 5 and 15. The shared stories have no form and no second person in them, so these stand here. The same cases as
// apps/ios/Kit/Tests/KitTests/PersonTests.swift.
package typing1994

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import java.io.IOException
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestCoroutineScheduler
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import typing1994.contract.*
import typing1994.logic.*

private val START = Instant.parse("2027-01-02T09:00:00Z").toEpochMilli()

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = Application::class)
class PersonTest {
    private val context = ApplicationProvider.getApplicationContext<Application>()
    private val file = "person-${UUID.randomUUID()}.db"
    private val clock = TestCoroutineScheduler()
    private val own = GuestShop("5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01", "only-for-this-test-1994", Instant.ofEpochMilli(START + 90_000_000).toString())
    private var other = own.copy(shopId = "0f0e0d0c-0b0a-4900-8807-060504030201", guestCredential = "another-person-of-this-test-1994")
    private val record = RecordRow(8, "customer", "23", 3, "0".repeat(64), mapOf("name" to "ANN", "city" to "RECIFE", "state" to "SP"), "0".repeat(64))

    private class Socket(val ears: Ears) : Wire {
        var closed = false
        override fun send(text: String) = !closed
        override fun close() { closed = true }
    }
    private var socket: Socket? = null
    private var seq = 0L
    private var rights = 1L
    private var eventNo = 100L
    /** What the shop has, and what it says in the place of that. */
    private val jobs = mutableMapOf<String, JobInSnapshot>()
    private val instead = mutableMapOf<String, () -> Reply>()
    private val sent = mutableListOf<JsonObject>()
    /** The numbers of the undos that went out. */
    private val wishes = mutableListOf<String>()
    private var finds = 0
    /** How often each call came, and how many lines were opened. */
    private val asked = mutableMapOf<String, Int>()
    private var lines = 0
    /** The phone slept for so long: the clock went on and no timer ran. */
    private var slept = 0L
    private var looking = true
    /** An answer to read_job that is long on its way. */
    private var slow: CompletableDeferred<Reply>? = null
    private lateinit var scope: CoroutineScope
    private lateinit var db: Db
    private lateinit var line: Line
    private lateinit var phone: PhoneModel
    private val now get() = line.news.value

    private fun open() {
        val hands = StandardTestDispatcher(clock)
        val time = { START + clock.currentTime + slept }
        scope = CoroutineScope(SupervisorJob() + hands)
        db = Db(context, file)
        val keys = object : Safe { override fun seal(plain: String) = plain; override fun open(sealed: String) = sealed; override fun forget() = Unit }
        val newId = { UUID.randomUUID().toString() }
        seq = 0
        line = Line(
            Addresses("https://db.example.org", "k", "https://gate.example.org"), Session(db, keys, time, db::store, newId, CUSTOMER), CUSTOMER, SCCV, scope,
            { _, url, _, body -> slow?.takeIf { url.endsWith("/read_job") }?.await() ?: called(url.substringAfterLast('/'), Contract.json.parseToJsonElement(body ?: "null") as? JsonObject ?: JsonObject(emptyMap())) },
            { _, _, ears -> Socket(ears).also { socket = it; lines++ } }, time, newId, seen = { looking }, disk = hands,
        )
        phone = PhoneModel(line, CUSTOMER, SCCV, scope, newId)
        line.setOnline(true)
        line.look(); rest()
        if (!now.shop && now.link != Link.Ended) { line.again(); rest() }
    }
    private fun close() { phone.hold(); line.close(); scope.cancel(); rest(); db.close() }
    private fun rest() = clock.runCurrent()
    private fun goOn(seconds: Int) { clock.advanceTimeBy(seconds * 1000L); rest() }
    private fun does(work: suspend () -> Unit) { scope.launch { try { work() } catch (_: IOException) { } catch (_: Refusal) { } catch (_: UnclearAnswer) { } }; rest() }
    private fun onDisk(words: String) = words in context.getDatabasePath(file).readBytes().toString(Charsets.ISO_8859_1)
    @After fun end() { close(); context.deleteDatabase(file) }

    private fun called(name: String, body: JsonObject): Reply {
        asked.merge(name, 1, Int::plus)
        if (name == "find_records") finds++
        if (name == "add_job") sent += body.getValue("job").jsonObject
        instead[name]?.let { return it() }
        fun said(job: JobInSnapshot?) = Reply(200, if (job == null) "null" else JsonObject(Contract.json.encodeToJsonElement(JobInSnapshot.serializer(), job).jsonObject + mapOf("shopId" to body.getValue("shop_id"), "rightsVersion" to JsonPrimitive(rights))).toString())
        return when (name) {
            "open_guest_shop" -> Reply(200, Contract.json.encodeToString(GuestShop.serializer(), own))
            "join_guest_shop" -> Reply(200, Contract.json.encodeToString(GuestShop.serializer(), other))
            "door" -> Reply(200, """{"source":"aws","url":"wss://machine.example/live","token":"only-for-this-test","port":8080,"endsAt":"${own.endsAt}","sees":"everything"}""")
            "wake" -> Reply(202, """{"state":"starting"}""")
            "add_job" -> sent.last().let { job -> JobInSnapshot(job.getValue("id").jsonPrimitive.content, if ("editsRow" in job) JobKind.Edit else JobKind.Add, JobState.Waiting, 1, queuePosition = 0) }.let { said(jobs.getOrPut(it.id) { it }) }
            "read_job" -> said(jobs[body.getValue("job_id").jsonPrimitive.content])
            "preview_undo" -> Reply(200, Contract.json.encodeToString(UndoPreview.serializer(), UndoPreview(UUID.randomUUID().toString(), body.getValue("target_job_id").jsonPrimitive.content, 41, listOf(RowChange("CVBCLIEN.DBF", 23, "7", mapOf("name" to "MARIA", "code" to "7"), null, null, null)), 0, own.endsAt)))
            "request_undo" -> body.getValue("request_id").jsonPrimitive.content.let { id -> wishes += id; said(JobInSnapshot(id, JobKind.Undo, JobState.Waiting, 1, queuePosition = 0).also { jobs[id] = it }) }
            "find_records" -> Reply(200, "[" + Contract.json.encodeToString(RecordRow.serializer(), record) + "]")
            else -> Reply(200, "null")
        }
    }
    private fun picture(rights: Long = 1, vararg jobs: JobInSnapshot) {
        this.rights = rights
        val to = socket!!.takeIf { !it.closed } ?: throw AssertionError("no line is open")
        to.ears.message(Contract.json.encodeToString(Snapshot.serializer(), Snapshot(now.shopId!!, 7, ++seq, "snapshot", 41, ++eventNo, rights, Power.On, false, jobs.toList())))
        rest()
    }
    private fun save(name: String): String {
        phone.another(); phone.another()
        for ((key, value) in listOf("name" to name, "postcode" to "13010-000", "state" to "SP")) phone.change(key, value)
        assertTrue("${phone.ask} ${phone.trouble}", phone.save(Reader())); rest()
        return phone.shown!!
    }

    // ---------- the record that is being changed ----------

    @Test fun `a record that is being changed loses its values when nobody confirms the right`() = loses { socket!!.ears.gone(); instead["door"] = { throw IOException("no network") }; instead["read_job"] = { throw IOException("no network") }; goOn(31) }
    @Test fun `a record that is being changed loses its values with a no`() = loses { id -> instead["read_job"] = { Reply(403, "{}") }; does { line.ask(id) } }
    @Test fun `a record that is being changed loses its values with a no to a search`() = loses { does { phone.find("x") } }
    /** The right is there again at once, and the record is read once more. The shop says no to that here. */
    @Test fun `a record that is being changed loses its values with other rights`() = loses { picture(rights = 2) }

    private fun loses(why: (String) -> Unit) {
        open(); picture()
        val id = save("Maria")
        phone.another()
        var found: Found? = null
        does { found = phone.find("ann")!!.single() }
        phone.open(found!!)
        phone.change("city", "Olinda")
        assertEquals("the control", "ANN" to "ANN", phone.draft.values["name"] to phone.draft.row?.values?.get("name"))

        instead["find_records"] = { Reply(403, "{}") }
        why(id)
        assertTrue(phone.draft.isBare)
        assertEquals("only the box that the person wrote in", emptyMap<String, String>() to mapOf("city" to "Olinda"), phone.draft.row!!.values to phone.draft.values)
        assertEquals("its key and the version that they opened", Triple("23", 3L, record.hash), phone.draft.row!!.let { Triple(it.key, it.rowVersion, it.hash) })

        // Save waits for the record of now. Without it nothing goes out, and the words stay.
        val (before, went) = finds to sent.size
        assertFalse(phone.save(Reader())); rest()
        assertEquals(Triple(went, null, mapOf("city" to "Olinda")), Triple(sent.size, phone.shown, phone.draft.values))
        assertTrue("it was asked for, and not without it", finds > before)

        instead.clear()
        // What the shop said no to is over, and the next line brings the right again.
        for (i in 0 until 40) if (socket?.closed != false || now.link != Link.Open && now.link != Link.Opening) goOn(1)
        if (now.link == Link.Lost) { line.again(); rest() }
        seq = 0
        picture(rights = 2)
        assertTrue(now.mayShow && !phone.draft.isBare)
        assertEquals(Triple("ANN", "Olinda", 3L), Triple(phone.draft.values["name"], phone.draft.values["city"], phone.draft.row!!.rowVersion))
        assertEquals("nothing goes out by itself", went, sent.size)
        assertTrue("${phone.ask} ${phone.trouble}", phone.save(Reader())); rest()
        assertEquals(went + 1, sent.size)
        now.mine.single { it.kind == JobKind.Edit }.let { assertEquals(mapOf("city" to "OLINDA") to 3L, it.send to it.row?.rowVersion) }
    }

    // ---------- a search, and a reading, that the shop said no to ----------

    /** The next line, and its picture. */
    private fun nextLine() {
        for (i in 0 until 40) if (socket?.closed != false) goOn(1)
        seq = 0
        val turn = now.turn
        picture()
        assertTrue("the control: the line confirmed the right again, and what was asked then can have taken it once more", now.mayShow || now.turn > turn)
    }

    /** What was found goes with the no. That is no reason to ask for it once more, also when the next line confirms the right. */
    @Test fun `a search that was refused is not asked again by itself`() {
        open(); picture()
        val search = Search(line, scope)
        instead["find_records"] = { Reply(403, "{}") }
        search.look("ann"); rest()
        assertEquals(Triple(false, null, Trouble.Failed), Triple(now.mayShow, search.rows, search.trouble))
        repeat(5) { search.again(); rest(); nextLine(); search.again(); rest() }
        assertEquals(1, finds)
        instead.clear()
        search.look("ann"); rest()
        assertEquals("a tap asks", Triple(2, 1, null), Triple(finds, search.rows?.size, search.trouble))
    }
    /** Somebody else heard the no. What was found went with it, and the person did nothing wrong, so it is asked for once when the right is there again. */
    @Test fun `a search is asked again when something else took the right and gave it back`() {
        open(); picture()
        val search = Search(line, scope)
        search.look("ann"); rest()
        assertEquals(1, search.rows!!.count(now::shows))
        instead["read_job"] = { Reply(403, "{}") }
        does { line.ask(UUID.randomUUID().toString()) }
        search.again(); rest()
        assertEquals("nobody asks while nobody may see it", Triple(false, null, 1), Triple(now.mayShow, search.rows, finds))
        nextLine()
        search.again(); rest(); search.again(); rest()
        assertEquals(2 to 1, finds to search.rows!!.count(now::shows))
    }
    @Test fun `a search that is too wide asks for a longer word`() {
        open(); picture()
        val search = Search(line, scope)
        for ((word, trouble) in listOf("search_too_wide" to Trouble.TooWide, "answer_too_large" to Trouble.TooLarge)) {
            finds = 0
            instead["find_records"] = { Reply(422, """{"details":"$word"}""") }
            search.look("a"); rest(); search.again(); rest()
            assertEquals(Triple(1, trouble, true), Triple(finds, search.trouble, now.mayShow))
        }
    }
    /** The record in the form is read again by itself when the right is back. After its own no only Save reads it once more. */
    @Test fun `a record that the shop refuses to read is not asked for without an end`() {
        open(); picture()
        var found: Found? = null
        does { found = phone.find("ann")!!.single() }
        phone.open(found!!)
        finds = 0
        instead["find_records"] = { Reply(403, "{}") }
        does { phone.find("x") }
        assertTrue(phone.draft.isBare)
        repeat(5) { nextLine() }
        assertEquals("the search of the person, and one reading", 2, finds)
        assertFalse(phone.save(Reader())); rest()
        assertEquals("a tap asks", 3, finds)
    }

    // ---------- the phone comes back ----------

    private fun isPlain(id: String) = now.said(id).let { it.status.say == Say.Saved && it.before == null }
    private fun provenEntry(): String {
        open(); picture()
        val id = save("Maria")
        jobs[id] = saved(id)
        picture(1, jobs.getValue(id)); goOn(2)
        assertTrue("the control: ${now.said(id)}", isPlain(id))
        return id
    }
    /** A question from before the network went can have its answer after it came back. The shop can have taken the entry back in between. */
    @Test fun `plain Saved goes with the network and only a new question brings it back`() {
        val id = provenEntry()
        val old = Contract.json.encodeToString(JobInSnapshot.serializer(), jobs.getValue(id)).dropLast(1) + ""","shopId":"${now.shopId}","rightsVersion":$rights}"""
        slow = CompletableDeferred()
        does { line.ask(id) }
        line.setOnline(false); rest()
        assertEquals("with its time", Say.Saved to JobState.Saved, now.said(id).let { it.status.say to it.before })
        val late = slow!!
        slow = null
        instead["read_job"] = { throw IOException("no network") }
        line.setOnline(true); rest()
        late.complete(Reply(200, old)); rest()
        assertFalse("an answer from before the network went", isPlain(id))
        instead.clear()
        for (i in 0 until 5) { if (socket?.closed == true) nextLine(); goOn(1) }
        assertTrue("the way is open: a new question brings it back", isPlain(id))
    }
    /** The timers sleep with the phone, and the clock goes on. */
    @Test fun `eight minutes in a pocket leave nothing old on the screen`() = pocket(buffered = false)
    @Test fun `a message that waited on the old line brings nothing back`() = pocket(buffered = true)
    private fun pocket(buffered: Boolean) {
        val id = provenEntry()
        looking = false; line.look(); rest()
        val (old, before) = socket!! to lines
        slept = 480_000
        instead["read_job"] = { throw IOException("no network") }
        if (buffered) {
            old.ears.message("""{"shopId":"${now.shopId}","fence":7,"seq":${++seq},"t":"here"}""")
            assertFalse("before anybody looks", isPlain(id))
        }
        looking = true; line.look()
        // Nothing ran since, so this is what the first picture shows.
        assertEquals(Triple(false, false, true), Triple(now.mayShow, isPlain(id), old.closed))
        rest()
        if (buffered) goOn(2)
        assertEquals("the next line is there, and it said nothing yet", Triple(false, false, before + 1), Triple(now.mayShow, isPlain(id), lines))
    }
    private fun bare() {
        open(); picture()
        var found: Found? = null
        does { found = phone.find("ann")!!.single() }
        phone.open(found!!)
    }
    @Test fun `a no to the record of a change makes no loop`() {
        bare()
        finds = 0; asked.clear(); lines = 0
        instead["find_records"] = { Reply(403, "{}") }
        does { phone.find("x") }
        assertTrue(phone.draft.isBare && !now.mayShow)
        // Every new line has its picture at once, for thirty seconds.
        var pictured = 0
        repeat(30) { goOn(1); if (lines > pictured) { pictured = lines; seq = 0; picture() } }
        assertEquals("the search of the person, and one reading", 2, finds)
        assertTrue("${asked["door"]} doors and $lines lines", asked.getValue("door") <= 3 && lines in 1..3)
        assertTrue("the control: the right is there again", now.mayShow && phone.draft.isBare)
    }
    @Test fun `a record that nobody had time to read is asked for again with a growing wait`() {
        bare()
        line.setOnline(false); goOn(40)
        assertTrue(phone.draft.isBare)
        instead["find_records"] = { Reply(503, "") }
        finds = 0
        line.setOnline(true); rest()
        nextLine()
        assertEquals(1 to true, finds to phone.draft.isBare)
        fun second() { socket!!.ears.message("""{"shopId":"${now.shopId}","fence":7,"seq":${++seq},"t":"here"}"""); goOn(1) }
        val times = (1..20).filter { val before = finds; second(); finds > before }
        assertTrue("asked at the seconds $times", times.size in 3..5)
        assertTrue("the wait grows: $times", times.takeLast(2).let { it[1] - it[0] } >= 4)
        instead.clear()
        for (i in 0 until 40) if (phone.draft.isBare) second()
        assertFalse("it is not stuck", phone.draft.isBare)
    }
    @Test fun `a no to the wake ends the shop only when the session is over`() {
        for (status in listOf(401, 410, 403, 503)) {
            instead["wake"] = { Reply(status, "{}") }
            open(); if (socket?.closed == false) picture()
            if (status in listOf(403, 503)) assertTrue("$status", now.link == Link.Open && now.mayShow)
            else assertEquals("$status", Triple(Link.Ended, false, status == 410), Triple(now.link, now.mayShow, now.shopIsOver))
            close(); context.deleteDatabase(file); socket = null
        }
        instead.clear(); open()
    }
    @Test fun `after a no nobody reads that the connection is lost`() {
        open(); picture()
        val words = Words(context)
        instead["door"] = { Reply(403, "{}") }
        line.again(); rest()
        assertEquals(Link.Lost to context.getString(R.string.noDetails), now.link to words.hidden(now, stood = true))
        assertNull("nothing stood there", words.hidden(now, stood = false))
        assertNull("its words stand there still", save("Ana").let { words.told(now.copy(entries = emptyMap(), line = mapOf(it to Step.New), phone = now.phone.copy(waiting = 1)), it, SCCV).also { told -> assertEquals(Say.WaitingOnPhone, told.say) }.more })
        instead["door"] = { throw IOException("no network") }
        line.again(); rest()
        assertEquals(Link.Lost to context.getString(R.string.lostLine), now.link to words.hidden(now, stood = false))
    }
    @Test fun `what was found and taken away is told and an empty search is not`() {
        for (found in listOf(true, false)) {
            open(); picture()
            if (!found) instead["find_records"] = { Reply(200, "[]") }
            val search = Search(line, scope)
            search.look("ann"); rest()
            instead["door"] = { Reply(403, "{}") }
            line.again(); rest(); search.again(); rest()
            assertEquals(Triple(false, null, found), Triple(now.mayShow, search.rows, search.stood))
            instead.clear(); close(); context.deleteDatabase(file)
        }
        open()
    }
    @Test fun `a copy that was put back says Restored`() {
        val id = provenEntry()
        val restored = now.copy(mine = now.mine.map { it.copy(kind = JobKind.Restore) })
        assertEquals(context.getString(R.string.saved) to context.getString(R.string.restore), Words(context).told(now, id, SCCV).title to Words(context).told(restored, id, SCCV).title)
    }

    // ---------- the same person, and another one ----------

    private fun halfTyped() {
        open(); picture()
        phone.change("name", "Maria Half")
        assertTrue(phone.hold() && onDisk("Maria Half"))
        instead["door"] = { Reply(401, "") }
        line.again(); rest()
        assertEquals(Link.Ended, now.link)
        instead.clear()
    }

    /** A 401 says that the session is over. Nobody else is here, so nothing of the person goes: not in memory and not on the disk. */
    @Test fun `what was half typed waits for the same person`() {
        halfTyped()
        assertEquals("Maria Half", phone.draft.values["name"])
        // The same key opens the same shop again.
        close(); open()
        assertEquals("Maria Half", phone.draft.values["name"])
        assertEquals(own.shopId, now.shopId)
        assertTrue(now.link != Link.Ended)
    }
    @Test fun `what was half typed goes when another person signs in`() = goes()
    @Test fun `what was half typed goes when another person signs in to the same shop`() { other = other.copy(shopId = own.shopId); goes() }
    private fun goes() {
        halfTyped()
        val seen = phone.leaving()!!
        assertEquals("the person sees first what goes", Writing.Words, seen.writing)
        does { phone.join("abcd-1234", sendLoose = false, agreed = seen) }
        assertEquals(other.shopId to Writing.Nothing, now.shopId to phone.writing)
        assertTrue(phone.draft.isEmpty)
        assertFalse(onDisk("Maria Half"))
        close(); open()
        assertTrue(phone.draft.isEmpty)
    }

    // ---------- an entry that the shop had and then forgot (rule 18) ----------

    private fun went() = sent.map { it.getValue("id").jsonPrimitive.content }
    /** The shop has it, and then it does not know the number any more. */
    private fun forgotten(state: JobState = JobState.Waiting): String {
        open(); picture()
        val id = save("Maria")
        line.shows(id)
        if (state != JobState.Waiting) picture(1, JobInSnapshot(id, JobKind.Add, state, 2).also { jobs[id] = it })
        assertEquals("the control", state, now.state(id))
        jobs -= id
        picture()
        assertEquals(Triple(true, Say.Unsure, true), now.said(id).let { Triple(now.isForgotten(id), it.status.say, it.asks) })
        return id
    }
    private fun tap(id: String) { phone.ask(now.mine.single { it.id == id }); rest() }
    /** The app asks whether it may be typed twice, and the person says yes. */
    private fun twice(id: String) {
        assertEquals("nothing goes before the yes", true to listOf(id), phone.mayDouble to went())
        phone.typeTwice(now.mine.single { it.id == id }); rest()
    }

    @Test fun `a forgotten entry goes once more under its number`() {
        val id = forgotten()
        tap(id)
        twice(id)
        assertEquals(listOf(id, id), went())
        assertEquals("its versions begin again", Triple(JobState.Waiting, 1L, null), Triple(now.state(id), now.entries[id]?.facts?.version, phone.trouble))
        assertEquals(listOf(id) to id, now.mine.map { it.id } to phone.shown)
        val done = saved(id).also { jobs[id] = it }
        picture(1, done)
        assertEquals(Say.Saved, now.said(id).status.say)
        assertEquals(2, sent.size)
    }
    /** The person says it without a network, and the app is closed before there is one. */
    @Test fun `it goes after the next start too`() {
        val id = forgotten()
        line.setOnline(false); rest()
        tap(id)
        twice(id)
        assertEquals(Triple(listOf(id), null, false), Triple(went(), phone.trouble, now.isForgotten(id)))
        close(); open()
        assertEquals(listOf(id, id) to JobState.Waiting, went() to jobs[id]?.state)
    }
    /** The machine can have typed it, also when this phone only heard that it waits. So the person hears that before the words go once more. */
    private fun asksFirst(heard: JobState) {
        val id = forgotten(heard)
        tap(id)
        twice(id)
        assertEquals("the same number, and no second entry", Triple(false, listOf(id, id), listOf(id)), Triple(phone.mayDouble, went(), now.mine.map { it.id }))
    }
    @Test fun `a forgotten entry that only waited asks the person first`() = asksFirst(JobState.Waiting)
    @Test fun `a forgotten entry that was typed asks the person first`() = asksFirst(JobState.Typing)
    /** An undo goes once more too, with its number. But the person sees first what would go from the book of now. */
    @Test fun `a forgotten undo goes once more after a new look`() {
        open(); picture()
        val id = save("Maria")
        line.shows(id)
        picture(1, saved(id).also { jobs[id] = it })
        phone.askUndo(now.mine.single()); rest()
        phone.undo(phone.preview!!); rest()
        val wish = phone.shown!!
        assertEquals("the control", Triple(listOf(wish), JobState.Waiting, true), Triple(wishes.toList(), now.state(wish), wish != id))
        line.shows(wish)
        jobs -= wish
        picture(1, jobs.getValue(id))
        assertTrue(now.isForgotten(wish))
        tap(wish)
        val preview = phone.preview!!
        assertEquals("nothing goes before the yes", id to listOf(wish), preview.targetJobId to wishes.toList())
        phone.undo(preview); rest()
        assertEquals(Triple(listOf(wish, wish), wish, JobState.Waiting), Triple(wishes.toList(), phone.shown, now.state(wish)))
        assertEquals(1 to null, now.mine.count { it.kind == JobKind.Undo } to phone.trouble)
    }

    // ---------- the work in the background ----------

    /** The system woke the app to send, and the person is back before that began. What the phone says about its signal counts for them. */
    @Test fun `who is back hears that there is no network`() {
        for (back in listOf(false, true)) {
            open(); picture()
            looking = back
            line.look(); rest()
            line.setOnline(false); rest()
            does { line.sendWaiting() }
            val before = sent.size
            save("Maria $back")
            assertEquals("back: $back", if (back) 0 else 1, sent.size - before)
            looking = true
            close(); context.deleteDatabase(file); jobs.clear()
        }
        open()
    }

    // ---------- undos and restores over a restart ----------

    /** Every picture says again which undos and restores are saved. Each of them disturbs only once, and the app may have been closed since. */
    @Test fun `an undo or a restore that was heard before the restart takes nothing away`() {
        for (kind in listOf(JobKind.Undo, JobKind.Restore)) for (newer in listOf(false, true)) {
            jobs.clear(); instead.clear()
            open(); picture()
            val id = save("Maria $kind $newer")
            val good = saved(id)
            jobs[id] = good
            val old = JobInSnapshot(UUID.randomUUID().toString(), kind, JobState.Saved, 3, receiptTooLarge = true, targetJobId = id.takeIf { kind == JobKind.Undo })
            picture(1, old, good)
            assertEquals("the control, $kind", Say.Saved to null, now.said(id).let { it.status.say to it.before })
            close()

            instead["read_job"] = { throw IOException("no network") }
            open()
            assertEquals("what was proven stays proven, with its time", Say.Saved to JobState.Saved, now.said(id).let { it.status.say to it.before })
            picture(1, if (newer) old.copy(stateVersion = 4) else old, good)
            val word = now.said(id)
            if (newer) assertEquals("the control: one that nobody heard of disturbs", Say.Refreshing to null, word.status.say to word.before)
            else assertEquals("$kind", Say.Saved to JobState.Saved, word.status.say to word.before)
            close(); context.deleteDatabase(file)
        }
        open()
        assertNull(phone.shown)
    }
    private fun saved(id: String): JobInSnapshot {
        val words = now.mine.single { it.id == id }.send
        val fields = words.map { (box, value) -> ReceiptField(box, value, value, value) } + listOf(ReceiptField("code", shown = "7", found = "7"), ReceiptField("group", "N", "N", "N"))
        return JobInSnapshot(id, JobKind.Add, JobState.Saved, 4, receipt = ReceiptView(id, Place.Cloud, JobKind.Add, 1, "DEVICE", "CVBCLIEN.DBF", changedRowKey = "7", rowsBefore = 22, rowsAfter = 23, ms = 1, fields = fields, hidden = emptyList()))
    }
}
