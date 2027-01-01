// Rights that go up, a start after the app was closed, late and old answers, a disk that fails in the middle of a step, a new try, an undo and
// two shops, in any order. The same walk as apps/ios/Kit/Tests/KitTests/RightsTests.swift, on the real storage.
//
//   RUNS=3000 SEED=1 ./gradlew :app:testDebugUnitTest --tests '*RightsTest'          more of them
//   RUNS=1 SEED=77 TALK=1 ./gradlew :app:testDebugUnitTest --tests '*RightsTest'     one of them, with every step
package typing1994

import android.app.Application
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import java.io.IOException
import java.time.Instant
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
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import typing1994.contract.*
import typing1994.logic.*

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = Application::class)
class RightsTest {
    @Test fun `in any order nothing of older rights is shown and saved needs the newest proof`() {
        val env = System.getenv()
        val runs = env["RUNS"]?.toInt() ?: 300
        val first = env["SEED"]?.toLong() ?: 1
        val bad = sortedMapOf<String, MutableList<Long>>()
        val seen = sortedMapOf<String, Int>()
        for (seed in first until first + runs) {
            if (env["TALK"] != null) println("SEED $seed")
            val walk = RightsWalk(ApplicationProvider.getApplicationContext<Application>(), seed, env["TALK"] != null)
            walk.run()?.let { bad.getOrPut(it) { mutableListOf() } += seed }
            for ((what, n) in walk.seen) seen[what] = (seen[what] ?: 0) + n
            walk.clear()
        }
        val sum = "RIGHTS runs $runs seen $seen"
        println(sum)
        assertTrue(sum + bad.map { (what, seeds) -> "\n$what: ${seeds.size} runs, seeds ${seeds.take(12)}" }.joinToString(""), bad.isEmpty())
        if (runs < 300) return
        for (what in listOf("saved", "torn", "rights", "rights after torn", "restart", "old picture", "late answer", "old answer", "other shop", "again", "undo asked", "undo sent", "record kept", "lost send", "failed write", "asked before a picture", "sent before a newer word", "damaged", "another state beside a damaged receipt", "unreadable"))
            assertTrue("never happened: $what", (seen[what] ?: 0) > 0)
        // About one walk in a hundred has it. The stories have it each time.
        if (runs >= 3000) assertTrue("never happened: asked before an answer", (seen["asked before an answer"] ?: 0) > 0 && (seen["late against saved"] ?: 0) > 0)
    }
}

private val START = Instant.parse("2027-01-02T09:00:00Z").toEpochMilli()

@OptIn(ExperimentalCoroutinesApi::class)
private class RightsWalk(private val context: Context, seed: Long, private val talk: Boolean) {
    /** The shop as it is, and not what the phone knows of it. */
    private class Shop {
        var rights = 1L
        var head = 41L
        var eventNo = 200L
        val jobs = sortedMapOf<String, JobInSnapshot>()
        /** What each entry asked for: its words, and the key of the record that it changes. */
        val asks = mutableMapOf<String, Pair<Vals, String?>>()
        val over = mutableMapOf<String, String>()
    }
    /** What the phone heard of one entry: the highest version, every state that was named under it, and if a receipt came with it that can be read. */
    private class Heard(val version: Long, val states: MutableSet<JobState> = mutableSetOf(), var proof: Boolean = false)
    private class Socket(val ears: Ears, val fuse: Fuse) : Wire {
        var closed = false
        var seq = 0L
        override fun send(text: String) = !closed && !fuse.dead
        override fun close() { closed = true }
    }
    /** The answer to a question, with the jobs in it that the phone hears about. */
    private class Answer(val text: String, val said: Pair<JobInSnapshot, Long>? = null, val status: Int = 200)

    val seen = mutableMapOf<String, Int>()
    private val dice = Dice(seed)
    /** The disk has dice of its own, so the other steps of a walk stay as they were. */
    private val mishaps = Dice(seed xor 0x1994)
    private val spoils = Dice(seed xor 0x2027)
    private var steps = 0
    private var broken: String? = null
    private var counter = 0
    private val file = "rights-$seed-${UUID.randomUUID()}.db"
    private val clock = TestCoroutineScheduler()
    private val now get() = START + clock.currentTime
    private val shops = listOf("5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01", "0f0e0d0c-0b0a-4900-8807-060504030201").associateWith { Shop() }
    private var fuse = Fuse()
    private lateinit var scope: CoroutineScope
    private lateinit var db: Db
    private lateinit var line: Line
    private lateinit var phone: PhoneModel
    private var socket: Socket? = null
    private var held = mutableListOf<CompletableDeferred<Unit>>()
    private var holds = false
    /** The disk fails at this write, counted from now. */
    private var stumble: Int? = null
    /** Since then nothing came that was written down whole, so after its death the phone can know less than it heard. */
    private var shaky = false

    /** What reached the phone in this shop, and how far its pictures went since the start. */
    private val heard = mutableMapOf<String, Heard>()
    private var rights = 0L
    private var last = 0L to 0L
    /** How many pictures counted. An answer to a question from before the newest one proves nothing. */
    private var shown = 0
    private val pictures = mutableListOf<Pair<String, Snapshot>>()
    private val answers = mutableMapOf<String, MutableList<Pair<JobInSnapshot, Long>>>()
    private val previews = mutableMapOf<String, String>()
    private val here get() = line.news.value.shopId
    /** The shop that the numbers above are about. An answer to a join can come later than the step that asked for it. */
    private var about: String? = null
    private fun moved() { if (here != about) { about = here; heard.clear(); rights = 0; last = 0L to 0L } }
    private val mine get() = line.news.value.mine

    fun clear() { fuse.blow(); scope.cancel(); clock.runCurrent(); db.close(); context.deleteDatabase(file) }
    private fun saw(what: String) { seen[what] = (seen[what] ?: 0) + 1 }
    private fun say(text: String) { if (talk) println("  $steps $text") }
    private fun fail(what: String) { if (broken == null) { broken = what; say("BROKEN $what") } }
    private fun <T> one(of: Collection<T>): T? = dice.one(of.toList())
    private fun number() = UUID.nameUUIDFromBytes("${dice.roll(1 shl 30)} ${dice.roll(1 shl 30)}".encodeToByteArray()).toString()

    // ---------- the phone ----------

    private fun start() {
        val fuse = Fuse()
        this.fuse = fuse
        socket = null
        last = 0L to 0L
        val hands = StandardTestDispatcher(clock)
        scope = CoroutineScope(SupervisorJob() + hands + CoroutineExceptionHandler { _, e -> if (!fuse.dead) fail("the app fell over: $e") })
        db = Db(context, file)
        db.dead = { fuse.dead }
        db.fails = { !fuse.dead && stumble?.let { left -> stumble = if (left > 0) left - 1 else null; left == 0 }.also { if (it == true) { saw("failed write"); shaky = true; say("the disk fails") } } == true }
        val keys = object : Safe { override fun seal(plain: String) = plain; override fun open(sealed: String) = sealed; override fun forget() = Unit }
        line = Line(
            Addresses("https://db.example.org", "k", "https://gate.example.org"), Session(db, keys, { now }, db::store, ::number, CUSTOMER), CUSTOMER, SCCV, scope,
            { _, url, _, body -> called(url.substringAfterLast('/'), Contract.json.parseToJsonElement(body ?: "null") as? JsonObject ?: JsonObject(emptyMap()), fuse) },
            { _, _, ears -> Socket(ears, fuse).also { if (!fuse.dead) socket = it } }, { now }, ::number, disk = hands,
        )
        phone = PhoneModel(line, CUSTOMER, SCCV, scope, ::number)
        line.setOnline(true)
        line.look()
        rest()
    }
    private fun rest() = clock.runCurrent()
    /** Something that can wait for an answer which comes only later. */
    private fun does(work: suspend () -> Unit) { scope.launch { try { work() } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { } }; rest() }

    // ---------- the shop ----------

    /** How many answers the phone took in about each entry. Like a picture, each of them makes an answer that is still on its way worthless. */
    private val told = mutableMapOf<String, Int>()
    /** Entries that said Saved when a late answer knew a higher version. Saved is over until an answer in time. */
    private val shaken = mutableSetOf<String>()
    private suspend fun called(name: String, ask: JsonObject, fuse: Fuse): Reply {
        if (fuse.dead) throw IOException("dead")
        // The shop that the question names. The phone can be in another one by the time that it gets here.
        val at = ((ask["shop_id"] ?: (ask["job"] as? JsonObject)?.get("shopId")) as? JsonPrimitive)?.contentOrNull ?: here
        val answer = answer(name, ask, at)
        val id = answer.said?.first?.id
        val (before, under) = (shown to told[id]) to rights
        if (holds && dice.chance(50)) {
            saw("late answer")
            CompletableDeferred<Unit>().also { held += it }.await()
            if (fuse.dead) throw IOException("dead")
        }
        if (before != shown to told[id]) {
            saw(if (name != "read_job") "sent before a newer word" else if (before.first != shown) "asked before a picture" else "asked before an answer")
            // It proves nothing and raises nothing, whatever it says. So here it says something that the shop never had.
            answer.said?.let { (job, its) ->
                if (at == here && !fuse.dead && its >= rights && line.news.value.said(job.id).status.say == Say.Saved) { saw("late against saved"); shaken += job.id }
                return Reply(answer.status, answer.text.replace("\"stateVersion\":${job.stateVersion}", "\"stateVersion\":${job.stateVersion + 2}"))
            }
        }
        else answer.said?.let { (job, its) -> if (at == here && !fuse.dead) { if (its >= rights && under == rights) { told.merge(job.id, 1, Int::plus); shaken -= job.id }; hear(listOf(job), its) } }
        return Reply(answer.status, answer.text)
    }
    private fun answer(name: String, ask: JsonObject, at: String?): Answer {
        fun text(key: String) = (ask[key] as? JsonPrimitive)?.contentOrNull.orEmpty()
        fun of(whole: Pair<JobInSnapshot, Long>?): Answer {
            val said = whole?.let { (job, under) -> spoilt(job) to under } ?: return Answer("null")
            answers.getOrPut(said.first.id) { mutableListOf() } += said
            return Answer(JsonObject(Contract.json.encodeToJsonElement(JobInSnapshot.serializer(), said.first).jsonObject + mapOf("shopId" to JsonPrimitive(at), "rightsVersion" to JsonPrimitive(said.second))).toString(), said)
        }
        val ends = Instant.ofEpochMilli(START).plusSeconds(90_000).toString()
        when (name) {
            "open_guest_shop", "join_guest_shop" -> shops.keys.first { it != at }.let { return Answer("""{"shopId":"$it","guestCredential":"only-for-this-test-$it","endsAt":"$ends"}""") }
            "door" -> return Answer("""{"source":"aws","url":"wss://machine.example/live","token":"only-for-this-test","port":8080,"endsAt":"$ends","sees":"everything"}""")
            "wake" -> return Answer("""{"state":"starting"}""", status = 202)
        }
        val shop = shops[at] ?: return Answer("{}")
        when (name) {
            "add_job" -> {
                val job = ask.getValue("job").jsonObject
                val id = (job.getValue("id") as JsonPrimitive).content
                val lost = dice.chance(25)
                if (shop.jobs[id] != null) fail("C an entry went out again, and the shop had it")
                if (lost && dice.chance(50)) { saw("lost send"); say("lost: ${id.take(4)}"); throw IOException("lost") }
                say("arrives: ${id.take(4)} ${job["values"]?.jsonObject?.get("name")} lost=$lost")
                val words = job.getValue("values").jsonObject.mapValues { (it.value as JsonPrimitive).contentOrNull.orEmpty() }
                if (shop.asks.values.any { it.first["name"] == words["name"] }) fail("C the same words are two entries")
                val key = (job["editsRow"] as? JsonObject)?.let { (it.getValue("key") as JsonPrimitive).content }
                shop.asks[id] = words to key
                shop.jobs[id] = JobInSnapshot(id, if (key == null) JobKind.Add else JobKind.Edit, JobState.Waiting, 1, queuePosition = 0)
                if (lost) { saw("lost answer"); throw IOException("lost") }
                return of(said(id, shop))
            }
            "request_undo" -> {
                val id = text("request_id")
                val target = previews[text("preview_id")].orEmpty()
                if (shop.jobs[id] != null) return of(said(id, shop))
                if (shop.jobs[target]?.state != JobState.Saved) return Answer("""{"code":"book_moved"}""", status = 409)
                if (shop.over.any { it.value == target && shop.jobs[it.key]?.state != JobState.Refused }) fail("C one entry is taken back twice")
                saw("undo sent"); say("the undo arrives: ${id.take(4)} of ${target.take(4)}")
                shop.over[id] = target
                shop.jobs[id] = JobInSnapshot(id, JobKind.Undo, JobState.Waiting, 1, queuePosition = 0)
                return of(said(id, shop))
            }
            "read_job" -> {
                val old = one(answers[text("job_id")].orEmpty())
                if (old != null && dice.chance(25)) { saw("old answer"); return of(old) }
                return of(said(text("job_id"), shop))
            }
            "find_records" -> {
                val row = RecordRow(8, "customer", "23", 1, "0".repeat(64), mapOf("name" to "MARIA", "address" to "SECRET-${at!!.take(4)}-r${shop.rights}-"), "0".repeat(64))
                return Answer("[" + Contract.json.encodeToString(RecordRow.serializer(), row) + "]")
            }
            "preview_undo" -> {
                if (dice.chance(30)) return Answer("null")
                if (text("expected_head") != shop.head.toString()) return Answer("""{"code":"book_moved"}""", status = 409)
                val id = number()
                previews[id] = text("target_job_id")
                val gone = RowChange(FILE, 23, "7", mapOf("code" to "7", "name" to "SECRET-${at!!.take(4)}-r${shop.rights}-"), null, null, null)
                return Answer(Contract.json.encodeToString(UndoPreview.serializer(), UndoPreview(id, text("target_job_id"), shop.head, listOf(gone), 0, ends)))
            }
        }
        return Answer("{}")
    }
    /** What the shop says of it now, for the rights of now. A Saved has its receipt, and the receipt names the rights it was made for. */
    private fun said(id: String, shop: Shop): Pair<JobInSnapshot, Long>? = shop.jobs[id]?.let { full(it, shop) to shop.rights }
    private fun full(job: JobInSnapshot, shop: Shop): JobInSnapshot {
        if (job.state != JobState.Saved) return job
        val (words, edits) = shop.asks[job.id] ?: (emptyMap<String, String>() to null)
        val key = edits ?: "7"
        val lines = words.map { (box, value) -> ReceiptField(box, value, value, value) }
        // The program picks the number of a new customer, and the database fills in the group.
        val filled = if (job.kind == JobKind.Add) listOf(ReceiptField("code", shown = key, found = key), ReceiptField("group", "N", "N", "N")) else emptyList()
        val after = when (job.kind) { JobKind.Add -> 23L; JobKind.Edit -> 22L; else -> 21L }
        val at = shops.entries.first { it.value === shop }.key
        return job.copy(receipt = ReceiptView(job.id, Place.Cloud, job.kind, 1, "DEVICE-${at.take(4)}-r${shop.rights}-", FILE, changedRowKey = key.takeIf { job.kind != JobKind.Undo }, targetJobId = shop.over[job.id],
            goneRowKey = "7".takeIf { job.kind == JobKind.Undo }, rowsBefore = 22, rowsAfter = after, laterJobsSame = true.takeIf { job.kind == JobKind.Undo }, ms = 1, fields = filled + lines, hidden = emptyList()))
    }
    /** Something happens in the shop, and the phone does not know it yet. */
    private fun moves(shop: Shop) {
        val job = one(shop.jobs.values.filter { it.state != JobState.Undone && it.state != JobState.Refused }) ?: return
        val next = if (job.state == JobState.Saved) JobState.Undone else one(listOf(JobState.Typing, JobState.Checking, JobState.Saved, JobState.Saved, JobState.Saved, JobState.Unsure, JobState.SetAside, JobState.Refused))!!
        if (job.state == JobState.Saved && job.kind == JobKind.Undo) return
        settle(job.id, next, shop)
    }
    private fun settle(id: String, state: JobState, shop: Shop) {
        val old = shop.jobs.getValue(id)
        say("the shop: ${id.take(4)} $state ${old.stateVersion + 1}")
        shop.jobs[id] = JobInSnapshot(id, old.kind, state, old.stateVersion + 1)
        if (state == JobState.Saved || state == JobState.Undone) shop.head++
        shop.eventNo++
        val target = shop.over[id]
        if (state == JobState.Saved && target != null && shop.jobs[target]?.state == JobState.Saved) settle(target, JobState.Undone, shop)
    }

    // ---------- what the phone hears ----------

    private fun hear(jobs: List<JobInSnapshot>, under: Long) {
        moved()
        if (under < rights) return
        rights = under
        for (job in jobs) {
            val one = heard[job.id]?.takeIf { it.version >= job.stateVersion } ?: Heard(job.stateVersion).also { heard[job.id] = it }
            if (job.stateVersion == one.version) { one.states += job.state; if (job.receipt != null) one.proof = true }
        }
    }
    /** The receipt is too large, or it is missing. The state and its version can still be read. */
    private fun spoilt(job: JobInSnapshot) = if (job.receipt == null || !spoils.chance(8)) job else { saw("damaged"); job.copy(receipt = null, receiptTooLarge = true.takeIf { spoils.chance(50) }) }
    private fun picture(at: String, whole: Snapshot, last: Boolean = false) {
        val shot = if (last) whole else whole.copy(jobs = whole.jobs.map(::spoilt))
        val to = socket?.takeIf { !it.closed && at == here } ?: return
        moved()
        if (shot.rightsVersion >= rights && shot.eventNo >= this.last.second && shot.headRev >= this.last.first) { this.last = shot.headRev to shot.eventNo; shown++; hear(shot.jobs, shot.rightsVersion) }
        say("picture r${shot.rightsVersion} ${shot.jobs.map { "${it.id.take(4)} ${it.state} ${it.stateVersion}" }}")
        to.ears.message(Contract.json.encodeToString(Snapshot.serializer(), shot.copy(seq = ++to.seq)))
        rest()
    }
    private fun now(at: String): Snapshot = shops.getValue(at).let { shop -> Snapshot(at, 7, 0, "snapshot", shop.head, shop.eventNo, shop.rights, Power.On, false, shop.jobs.values.map { full(it, shop) }) }
    private fun shows(at: String, last: Boolean = false) { val shot = now(at); pictures += at to shot; picture(at, shot, last) }

    /** After a start on a disk that had failed: of every entry the phone knows what it could write, and no more. */
    private fun kept() {
        heard.clear()
        for (entry in mine) entry.mark?.let { heard[entry.id] = Heard(it.version, if (it.torn) mutableSetOf(JobState.Saved, JobState.Undone) else listOfNotNull(it.state).toMutableSet(), entry.last?.state == JobState.Saved) }
    }

    // ---------- the walk ----------

    fun run(): String? {
        start()
        if (here == null) { line.again(); rest() }
        for (i in 0 until 24) {
            if (broken != null) break
            steps++
            holds = dice.chance(30)
            if (mishaps.chance(20)) stumble = mishaps.roll(6)
            step()
            rest()
            check()
        }
        if (broken == null) ends()
        return broken
    }
    private fun step() {
        val at = here ?: return
        val shop = shops.getValue(at)
        // Nobody can read it, so it can have been about any entry.
        socket?.takeIf { !it.closed && spoils.chance(5) }?.let { saw("unreadable"); say("unreadable"); shown++; it.ears.message("{") }
        when (dice.roll(18)) {
            0, 1 -> writes()
            2 -> changes()
            3, 4, 5 -> { moves(shop); if (dice.chance(60)) shows(at) }
            6 -> shows(at)
            7 -> one(pictures.filter { it.first == at })?.let { saw("old picture"); picture(at, it.second) }
            8, 9 -> {
                saw("rights")
                if (heard.values.any { it.states.size > 1 }) saw("rights after torn")
                shop.rights++
                say("rights ${shop.rights}")
                if (dice.chance(60)) shows(at)
            }
            10 -> {
                // Something else under the same version. Only a higher one can settle it.
                val shot = now(at)
                val job = one(shot.jobs) ?: return
                if (job.stateVersion == 1L) return
                saw("torn")
                val other = JobInSnapshot(job.id, job.kind, if (job.state == JobState.Saved) JobState.Undone else JobState.Refused, job.stateVersion, receiptTooLarge = true.takeIf { spoils.chance(50) })
                if (other.receiptTooLarge == true) saw("another state beside a damaged receipt")
                picture(at, shot.copy(jobs = shot.jobs.map { if (it.id == job.id) other else it }))
            }
            11, 12 -> {
                saw("restart"); say("restart")
                shaken.clear()
                phone.hold()
                fuse.blow()
                for (one in held) one.complete(Unit)
                held.clear()
                scope.cancel(); rest(); db.close()
                stumble = null
                start()
                // What was heard and could not be written is known to nobody after this. Nothing that the rights forbade is left all the same.
                if (shaky) {
                    kept()
                    rights = minOf(rights, Session(db, NO_KEYS, { now }, db::store, ::number, CUSTOMER).rights(at))
                    shaky = false
                }
                if (dice.chance(70)) shows(at)
            }
            13 -> {
                if (!dice.chance(40)) return
                saw("other shop"); say("other shop")
                does { phone.join("abcd-1234", sendLoose = true, agreed = phone.leaving() ?: return@does) }
                moved()
                here?.let(::shows)
            }
            14 -> one(mine.filter { it.kind != JobKind.Undo })?.let { entry -> saw("again"); say("again ${entry.id.take(4)} ${line.news.value.said(entry.id).status.say}"); phone.show(entry.id); rest(); phone.tryAgain(entry) }
            15, 16 -> {
                val entry = one(mine.filter { line.news.value.said(it.id).status.say == Say.Saved && it.kind == JobKind.Add }) ?: one(mine) ?: return
                phone.show(entry.id); rest()
                val open = phone.preview
                if (open != null) phone.undo(open) else if (phone.mayUndo(entry)) { saw("undo asked"); phone.askUndo(entry); rest(); say("undo ${entry.id.take(4)}: ${phone.preview?.expectedHead}, ${phone.trouble}, head ${line.news.value.page?.headRev}"); phone.preview?.let(phone::undo) }
            }
            else -> if (dice.chance(50) && held.isNotEmpty()) held.removeAt(dice.roll(held.size)).complete(Unit) else clock.advanceTimeBy(if (dice.chance(80)) 2_000L else 21_000L)
        }
    }
    private fun writes() {
        phone.another()
        phone.another()
        counter++
        for ((key, value) in listOf("name" to "N$counter", "postcode" to "13010-000", "state" to "SP")) phone.change(key, value)
        val taken = phone.save(Reader())
        say("writes N$counter, taken $taken, ${phone.shown?.take(4)}")
    }
    private fun changes() {
        val n = ++counter
        does {
            val found = phone.find("MARIA")?.firstOrNull() ?: return@does
            phone.another()
            phone.another()
            phone.open(found)
            if (phone.draft.row == null) return@does
            saw("record kept")
            phone.change("name", "N$n")
            val done = if (n % 3 == 0) phone.hold() else phone.save(Reader())
            say("changes N$n, ${if (n % 3 == 0) "held" else "saved"} $done, ${phone.shown?.take(4)}")
        }
    }

    // ---------- what always holds ----------

    private fun old(text: String, kind: String): Boolean = here?.let { at -> (1 until rights).any { "$kind-${at.take(4)}-r$it-" in text } } ?: false
    private fun check() {
        moved()
        val news = line.news.value
        for (entry in mine) {
            if (news.said(entry.id).status.say == Say.Saved) {
                saw("saved")
                if (entry.id in shaken) fail("C it still says saved, and a late answer knew more")
                if (heard[entry.id]?.states != setOf(JobState.Saved)) fail("A it says saved, and the newest word is ${heard[entry.id]?.states}")
                if (heard[entry.id]?.proof != true) fail("A it says saved, and no receipt came with the newest word")
            }
            // What a late answer said may not stay in the book either.
            if ((entry.mark?.version ?: 0) > (heard[entry.id]?.version ?: 0)) fail("F the phone keeps a version that no word of now named")
            for (job in listOf(news.job(entry.id), news.answers[entry.id], news.page?.jobs?.get(entry.id))) if (old(job?.receipt?.device.orEmpty(), "DEVICE")) fail("B a receipt of older rights is shown")
            if (old(entry.record?.values?.values.orEmpty().joinToString(), "SECRET")) fail("B a record of older rights is kept")
        }
        if (old((phone.draft.values.values + phone.draft.row?.values?.values.orEmpty()).joinToString(), "SECRET")) fail("B a box of older rights stands in the form")
        if (old(phone.preview?.gone.orEmpty().mapNotNull { it.before }.flatMap { it.values }.joinToString(), "SECRET")) fail("B a preview of older rights is open")
        val disk = context.getDatabasePath(file).readBytes().toString(Charsets.ISO_8859_1)
        if ("DEVICE-" in disk) fail("B a receipt is on the disk")
        // When the disk failed the words can still be there. Then the mark says that they may never be shown, and it is gone.
        if (old(disk, "SECRET") && db.mayShow) fail("B a record of older rights is on the disk and may be shown")
    }
    /** At the end a newer version comes for every entry, and every one of them counts. */
    private fun ends() {
        holds = false
        stumble = null
        for (one in held) one.complete(Unit)
        held.clear()
        rest()
        val at = here ?: return
        val shop = shops.getValue(at)
        // First the line, because what still waited goes out with it.
        for (i in 0 until 5) if (socket?.closed != false) { clock.advanceTimeBy(20_000); rest(); line.again(); rest() }
        if (socket?.closed != false) return fail("E the phone finds no line at the end")
        for (job in shop.jobs.values.toList()) shop.jobs[job.id] = JobInSnapshot(job.id, job.kind, JobState.Saved, job.stateVersion + 1)
        shop.head++
        shop.eventNo++
        steps++
        shows(at, last = true)
        // A Saved that a late answer spoke against waits for an answer in time, and the shop can give an old one first.
        for (i in 0 until 8) if (mine.any { line.news.value.said(it.id).status.say == Say.Refreshing }) { clock.advanceTimeBy(20_000); rest() }
        for (entry in mine) if (shop.jobs[entry.id] != null && entry.kind != JobKind.Undo) line.news.value.said(entry.id).status.say.let { if (it != Say.Saved) fail("D a newer Saved does not count, it says $it") }
        check()
    }
    private companion object {
        const val FILE = "CVBCLIEN.DBF"
        val NO_KEYS = object : Safe { override fun seal(plain: String) = plain; override fun open(sealed: String) = sealed; override fun forget() = Unit }
    }
}
