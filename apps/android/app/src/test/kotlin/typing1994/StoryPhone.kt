// One phone that plays the shared stories: the real storage, line and form on a clock that the test moves. The database, the door and the
// machine say what the story says. The page has the same in apps/web/test/stories, the iPhone in StoryPhone.swift.
package typing1994

import android.content.Context
import java.io.IOException
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestCoroutineScheduler
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import typing1994.contract.*
import typing1994.logic.*

private val START = java.time.Instant.parse("2027-01-01T00:00:00Z").toEpochMilli()
/** How long a shop lives, in seconds. Longer than every story. */
private const val LIVES = 43_200L

/** A word that the table of the README does not have. */
fun unknown(what: String, word: String): Nothing = throw AssertionError("$what that this runner does not know: $word")

@OptIn(ExperimentalCoroutinesApi::class)
class StoryPhone(private val context: Context) {
    private class Asked(val name: String, val done: CompletableDeferred<JsonObject> = CompletableDeferred())
    private inner class Socket(val ears: Ears) : Wire {
        var open = true
        override fun send(text: String) = open
        override fun close() { open = false }
    }
    private val file = "story-${UUID.randomUUID()}.db"
    private val clock = TestCoroutineScheduler()
    private val over = mutableSetOf<String>()
    private val waits = mutableListOf<Asked>()
    /** Every body that went out, the oldest first. */
    val sent = mutableListOf<Vals>()
    /** What each question about a number hears, until the machine or the shop says something newer. */
    private var standing: JsonObject? = null
    private var answered = 0
    private var fell: Throwable? = null
    private var socket: Socket? = null
    private lateinit var scope: CoroutineScope
    private lateinit var db: Db
    lateinit var line: Line private set
    lateinit var phone: PhoneModel private set
    val now get() = line.news.value

    fun open() {
        val hands = StandardTestDispatcher(clock)
        val time = { START + clock.currentTime }
        scope = CoroutineScope(SupervisorJob() + hands + CoroutineExceptionHandler { _, e -> fell = e })
        db = Db(context, file)
        val keys = object : Safe { override fun seal(plain: String) = plain; override fun open(sealed: String) = sealed; override fun forget() = Unit }
        val newId = { UUID.randomUUID().toString() }
        socket = null
        line = Line(
            Addresses("https://db.example.org", "k", "https://gate.example.org"), Session(db, keys, time, db::store, newId, CUSTOMER), CUSTOMER, SCCV, scope,
            { _, url, _, body -> called(url.substringAfterLast('/'), Contract.json.parseToJsonElement(body ?: "null") as? JsonObject ?: JsonObject(emptyMap())) },
            { _, _, ears -> Socket(ears).also { socket = it } }, time, newId, disk = hands,
        )
        phone = PhoneModel(line, CUSTOMER, SCCV, scope, newId)
        // The network of a phone that was closed without one can be there again when it opens.
        line.setOnline(online)
        line.look()
        // A story begins in a shop of its own.
        if (!now.shop) line.again()
        quiet()
    }
    /** What a search hears. No story searches. */
    var finds: (() -> Reply)? = null
    fun onDisk(words: String) = words in context.getDatabasePath(file).readBytes().toString(Charsets.ISO_8859_1)
    private var online = true
    fun close() { line.close(); scope.cancel(); quiet(); db.close(); waits.clear() }
    fun clear() { close(); context.deleteDatabase(file) }
    fun quiet() { clock.runCurrent(); fell?.let { throw AssertionError("the app fell over: $it", it) } }
    fun does(work: suspend () -> Unit) { scope.launch { work() }; quiet() }

    /** Lets the time go on until something is so. */
    private fun until(what: String, seconds: Int = 150, isSo: () -> Boolean) {
        repeat(seconds) { quiet(); if (isSo()) return; clock.advanceTimeBy(1000) }
        throw AssertionError("This never happened: $what")
    }

    /** One moment for the whole life of a shop, as the real one has. */
    private fun ends() = java.time.Instant.ofEpochMilli(began).plusSeconds(LIVES)
    private var began = START
    private fun text(body: JsonObject, key: String) = body.getValue(key).jsonPrimitive.content
    private suspend fun called(name: String, body: JsonObject): Reply {
        return when (name) {
            "open_guest_shop", "join_guest_shop" -> UUID.randomUUID().toString().let { Reply(200, """{"shopId":"$it","guestCredential":"$it","endsAt":"${ends()}"}""") }
            "door" -> if (text(body, "shopId") in over) Reply(410, "") else Reply(200, """{"source":"aws","url":"wss://machine.example/live","token":"only-for-this-test","port":8080,"endsAt":"${ends()}","sees":"everything"}""")
            "wake" -> Reply(202, """{"state":"starting"}""")
            "add_job" -> { sent += body.getValue("job").jsonObject.getValue("values").jsonObject.mapValues { it.value.jsonPrimitive.content }; reply(wait(name), body) }
            "read_job" -> reply(standing?.also { answered++ } ?: wait(name), body)
            "find_records" -> (finds ?: unknown("A call", name))()
            else -> unknown("A call", name)
        }
    }
    private suspend fun wait(name: String) = Asked(name).also { waits += it }.done.await()
    private fun reply(hears: JsonObject, body: JsonObject): Reply = when (val answer = text(hears, "answer")) {
        "none" -> throw IOException("the line broke")
        "unclear" -> Reply(200, "{}")
        "refused" -> Reply(hears.getValue("status").jsonPrimitive.int, """{"code":"${text(hears, "code")}"}""")
        "null" -> Reply(200, "null")
        "job" -> Reply(200, JsonObject(mapOf("shopId" to body.getValue("shop_id"), "rightsVersion" to JsonPrimitive(1)) + hears.getValue("job").jsonObject).toString())
        else -> unknown("An answer", answer)
    }

    fun send(hears: JsonObject) { sendStarts(); sendEnds(hears) }
    /** The entry goes out, and its answer is still on its way. */
    fun sendStarts() {
        until("the phone sends") { waits.any { it.name == "add_job" } }
        standing = null
    }
    fun sendEnds(hears: JsonObject) {
        val one = waits.first { it.name == "add_job" }
        waits -= one
        one.done.complete(hears)
        quiet()
    }
    /** False when the phone did not ask, because the machine had told it this very answer already. */
    fun read(hears: JsonObject): Boolean {
        val before = answered
        val known = hears["job"]?.let { Contract.json.decodeFromJsonElement<JobInSnapshot>(JsonObject(it.jsonObject - "shopId" - "draftId" - "rightsVersion")) }?.takeIf { now.page?.needSnapshot == false && now.page?.jobs?.get(it.id)?.copy(rights = 0) == it } != null
        standing = hears
        open = 0
        fun asks(): Boolean {
            for (one in waits.filter { it.name == "read_job" }) { waits -= one; answered++; one.done.complete(hears) }
            return answered > before
        }
        try { until("the phone asks about the number", if (known) 5 else 150, ::asks) } catch (e: AssertionError) { if (known) return false; throw e }
        quiet()
        return true
    }
    /** How many questions of the story have no answer yet. */
    private var open = 0
    /** The question goes out, and nothing comes back yet. When one of the story is on its way already, one more goes out beside it, as when the person opens the entry. */
    fun readStarts(id: String) {
        standing = null
        fun away() = waits.count { it.name == "read_job" }
        open++
        if (open > 1) does { try { line.read(id) } catch (_: UnclearAnswer) { } }
        until("the phone asks about the number") { away() >= open }
    }
    /** The answer to the oldest question on its way, or to the one after it, and to that one alone. */
    fun readEnds(hears: JsonObject, question: Int) {
        val one = waits.filter { it.name == "read_job" }[question - 1]
        waits -= one
        open--
        one.done.complete(hears)
        quiet()
    }
    fun machine(event: Map<String, kotlinx.serialization.json.JsonElement>, other: Boolean) {
        val shop = if (other) UUID.randomUUID().toString() else now.shopId!!
        // A machine that is behind takes nothing away from what the shop answers.
        val said = (event["jobs"] as? kotlinx.serialization.json.JsonArray).orEmpty() + listOfNotNull(event["job"] ?: event.takeIf { "stateVersion" in it }?.let(::JsonObject))
        noise(JsonObject(event + mapOf("shopId" to JsonPrimitive(shop), "fence" to JsonPrimitive(2))).toString(), stays = version(standing?.get("job")) > (said.maxOfOrNull(::version) ?: Int.MAX_VALUE))
    }
    private fun version(job: kotlinx.serialization.json.JsonElement?) = (job as? JsonObject)?.get("stateVersion")?.jsonPrimitive?.int ?: 0
    /** Whatever the machine sends. The contract can refuse it, and the phone gets it all the same. */
    fun noise(text: String, stays: Boolean = false) {
        if (!stays) standing = null
        until("the live line is open") { socket?.open == true }
        socket!!.ears.message(text)
        quiet()
    }
    fun end() {
        over += now.shopId!!
        until("the live line is open") { socket?.open == true }
        socket!!.let { it.open = false; it.ears.gone() }
        until("the phone knows that the shop is over") { now.link == Link.Ended }
        // Its time is up too, for a phone that is opened again and has only its own clock. The next shop begins here.
        clock.advanceTimeBy(ends().toEpochMilli() - START - clock.currentTime + 1)
        began = START + clock.currentTime
        quiet()
    }
    /** What Android says about the network. The entries wait for it. The door can still answer, and that is how a story ends a shop here. */
    fun online(on: Boolean) { online = on; line.setOnline(on); quiet() }
}
