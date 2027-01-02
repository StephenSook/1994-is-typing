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
        for (what in listOf("saved", "torn", "rights", "rights after torn", "restart", "old picture", "late answer", "old answer", "other shop", "again", "undo asked", "undo sent", "record kept", "lost send", "failed write", "asked before a picture", "sent before a newer word", "said on the line", "another state in an answer", "damaged", "another state beside a damaged receipt", "unreadable",
            "another person in the same shop", "picture of lower rights", "a no", "a no with the door under way", "values shown", "values hidden"))
            assertTrue("never happened: $what", (seen[what] ?: 0) > 0)
        // It comes about once in 250 walks, so 300 of them can be without one. The shared stories about late answers hold it every time.
        if (runs >= 3000) assertTrue((seen["asked before an answer"] ?: 0) > 0)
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
    /** What the phone heard of one entry: the highest version, every state that was named under it, and if an answer of read_job proves it that nothing has
     *  disturbed since its question. */
    private class Heard(val version: Long = 0, val states: MutableSet<JobState> = mutableSetOf(), var proof: Boolean = false)
    private class Socket(val ears: Ears, val fuse: Fuse, /** The number of the way to the door that it came from. */ val from: Int) : Wire {
        var closed = false
        /** It had a picture that counts. */
        var pictured = false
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
    private val denying = Dice(seed xor 0x403)
    private val living = Dice(seed xor 0x94)
    /** The end of the walk, when nothing is damaged any more. */
    private var calm = false
    /** The last steps of the walk. Every question gets its answer now. */
    private var ending = false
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
    private lateinit var session: Session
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
    /** What was heard of the entries of a shop, or as a person, that the phone has left since. It can still stand in the list. */
    private val once = mutableMapOf<String, Heard>()
    private var rights = 0L
    private var last = 0L to 0L
    /** How often something disturbed every entry, and one of them. An answer to a question from before that proves nothing. */
    private var shown = 0
    private val told = mutableMapOf<String, Int>()
    /** The undos that took the proof of their entry away already, each with its version. */
    private val undos = mutableMapOf<String, Long>()
    /**
     * Every question and every way to the door has a number, and so has every no of the shop. Only what has a higher one than the last no confirms
     * the right to see, and it does so for half a minute.
     */
    private var order = 0
    private val noes = mutableMapOf<String?, Int>()
    private val no get() = noes[who] ?: 0
    private var allowed: Long? = null
    private var denies = false
    private var doors = 0
    private val pictures = mutableListOf<Pair<String, Snapshot>>()
    private val answers = mutableMapOf<String, MutableList<Pair<JobInSnapshot, Long>>>()
    private val previews = mutableMapOf<String, String>()
    private val here get() = line.news.value.shopId
    /** The person in the shop. Another one in the same shop has other rights. */
    private val who get() = session.withKey()?.guestCredential
    /** The person that the numbers above are about. An answer to a join can come later than the step that asked for it. */
    private var about: String? = null
    private fun moved() { who.let { if (it != about) { about = it; once += heard; heard.clear(); rights = 0; last = 0L to 0L; allowed = null; undos.clear() } } }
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
        session = Session(db, keys, { now }, db::store, ::number, CUSTOMER)
        line = Line(
            Addresses("https://db.example.org", "k", "https://gate.example.org"), session, CUSTOMER, SCCV, scope,
            { _, url, _, body -> called(url.substringAfterLast('/'), Contract.json.parseToJsonElement(body ?: "null") as? JsonObject ?: JsonObject(emptyMap()), fuse) },
            { _, words, ears -> Socket(ears, fuse, words.firstNotNullOf { KEY.find(it) }.groupValues[1].toInt()).also { if (!fuse.dead) socket = it } }, { now }, ::number, disk = hands,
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

    private suspend fun called(name: String, ask: JsonObject, fuse: Fuse): Reply {
        if (fuse.dead) throw IOException("dead")
        // The shop that the question names. The phone can be in another one by the time that it gets here.
        val at = ((ask["shop_id"] ?: (ask["job"] as? JsonObject)?.get("shopId")) as? JsonPrimitive)?.contentOrNull ?: here
        moved()
        // The key in the question says who asks. The phone can have changed the shop since it was written.
        val (began, asked, person) = Triple(++order, now, (ask["guest_credential"] as? JsonPrimitive)?.contentOrNull ?: who)
        if (name == "door" && denying.chance(30) && !ending) {
            // The shop can say no to something else before the door has answered.
            doors++
            CompletableDeferred<Unit>().also { held += it }.await()
            doors--
            if (fuse.dead) throw IOException("dead")
        }
        if (name == "find_records" && denies) {
            denies = false
            saw(if (doors > 0) "a no with the door under way" else "a no"); say("no")
            if (person == who) { noes[who] = ++order; allowed = null }
            return Reply(403, "{}")
        }
        val answer = answer(name, ask, at, began)
        val (job, under) = answer.said ?: (null to 0L)
        val before = shown to told[job?.id]
        if (holds && dice.chance(50)) {
            saw("late answer")
            CompletableDeferred<Unit>().also { held += it }.await()
            if (fuse.dead) throw IOException("dead")
        }
        if (job == null || person != who || fuse.dead) return Reply(answer.status, answer.text)
        val isLate = before != shown to told[job.id] || now - asked >= Times.QUESTION_LIMIT
        if (isLate) saw(if (name != "read_job") "sent before a newer word" else if (before.first != shown) "asked before a picture" else "asked before an answer")
        val known = heard[job.id]
        if (isLate && job.stateVersion == known?.version && known.states != setOf(job.state) && line.news.value.said(job.id).status.say == Say.Saved) saw("late against saved")
        val old = under < rights
        val raises = rights > 0 && under > rights
        if (under > rights) { rights = under; allowed = null }
        hint(job)
        if (name != "read_job") return Reply(answer.status, answer.text)
        if (!old && began > no && now - asked < Times.QUESTION_LIMIT) allowed = maxOf(allowed ?: asked, asked)
        if (!isLate && !old && !raises && job.stateVersion >= (known?.version ?: 0) && job.receiptTooLarge != true && (job.state != JobState.Saved || job.receipt != null)) heard.getValue(job.id).proof = true
        return Reply(answer.status, answer.text)
    }
    private fun answer(name: String, ask: JsonObject, at: String?, began: Int): Answer {
        fun text(key: String) = (ask[key] as? JsonPrimitive)?.contentOrNull.orEmpty()
        fun of(whole: Pair<JobInSnapshot, Long>?): Answer {
            val said = whole?.let { (job, under) -> spoilt(job) to under } ?: return Answer("null")
            answers.getOrPut(said.first.id) { mutableListOf() } += said
            return Answer(JsonObject(Contract.json.encodeToJsonElement(JobInSnapshot.serializer(), said.first).jsonObject + mapOf("shopId" to JsonPrimitive(at), "rightsVersion" to JsonPrimitive(said.second))).toString(), said)
        }
        val ends = Instant.ofEpochMilli(START).plusSeconds(90_000).toString()
        when (name) {
            "open_guest_shop", "join_guest_shop" -> {
                val same = name == "join_guest_shop" && here != null && denying.chance(40)
                if (same) saw("another person in the same shop")
                val to = if (same) here else shops.keys.first { it != here }
                return Answer("""{"shopId":"$to","guestCredential":"only-for-this-test-$began-$to","endsAt":"$ends"}""")
            }
            "door" -> return Answer("""{"source":"aws","url":"wss://machine.example/live","token":"only-for-this-test-$began","port":8080,"endsAt":"$ends","sees":"everything"}""")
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
                if (text("job_id") !in shop.jobs && shops.any { it.key != at && text("job_id") in it.value.jobs }) fail("G a shop is asked about an entry of another one")
                val old = one(answers[text("job_id")].orEmpty())
                if (old != null && dice.chance(25)) { saw("old answer"); return of(old) }
                val job = said(text("job_id"), shop)
                if (job != null && !calm && job.first.stateVersion > 1 && living.chance(10)) { saw("another state in an answer"); return of(another(job.first) to job.second) }
                return of(job)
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
    private fun full(whole: JobInSnapshot, shop: Shop): JobInSnapshot {
        val job = if (whole.kind == JobKind.Undo) whole.copy(targetJobId = shop.over[whole.id]) else whole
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

    /** One word about an entry, wherever it came from. It proves nothing. */
    private fun hint(job: JobInSnapshot) {
        val known = heard[job.id] ?: Heard()
        if (job.stateVersion > known.version || job.stateVersion == known.version && job.state !in known.states) {
            heard[job.id] = (if (job.stateVersion > known.version) Heard(job.stateVersion) else known).also { it.states += job.state; it.proof = false }
            told.merge(job.id, 1, Int::plus)
        }
        val target = job.targetJobId.takeIf { job.kind == JobKind.Undo && job.state == JobState.Saved && job.stateVersion > (undos[job.id] ?: 0) } ?: return
        undos[job.id] = job.stateVersion
        heard[target]?.proof = false
        told.merge(target, 1, Int::plus)
    }
    /** The receipt is too large, or it is missing. The state and its version can still be read. */
    private fun spoilt(job: JobInSnapshot) = if (job.receipt == null || calm || !spoils.chance(8)) job else { saw("damaged"); job.copy(receipt = null, receiptTooLarge = true.takeIf { spoils.chance(50) }) }
    private fun picture(at: String, whole: Snapshot) {
        val to = socket?.takeIf { !it.closed && at == here } ?: return
        moved()
        val shot = whole.copy(jobs = whole.jobs.map(::spoilt))
        val low = shot.rightsVersion < rights
        if (!low && shot.eventNo >= last.second && shot.headRev >= last.first) {
            if (shot.rightsVersion > rights) { rights = shot.rightsVersion; allowed = null }
            last = shot.headRev to shot.eventNo
            shown++
            shot.jobs.forEach(::hint)
            if (to.from > no) allowed = now
            to.pictured = true
        }
        say("picture r${shot.rightsVersion} ${shot.jobs.map { "${it.id.take(4)} ${it.state} ${it.stateVersion}" }}")
        to.ears.message(Contract.json.encodeToString(Snapshot.serializer(), shot.copy(seq = ++to.seq)))
        rest()
        if (low) { saw("picture of lower rights"); if (!to.closed) fail("G a line that brought lower rights stays") }
    }
    /** Something else under the same version. */
    private fun another(job: JobInSnapshot) = JobInSnapshot(job.id, job.kind, if (job.state == JobState.Saved) JobState.Undone else JobState.Refused, job.stateVersion, receiptTooLarge = true.takeIf { spoils.chance(50) })
    /** The phone has the newest picture, and the line says what happens next. */
    private fun says(at: String, shop: Shop) {
        val to = socket?.takeIf { !it.closed && it.pictured } ?: return
        if (last != shop.head to shop.eventNo || line.news.value.page?.needSnapshot != false) return
        val before = shop.jobs.toMap()
        moves(shop)
        last = shop.head to shop.eventNo
        for (job in shop.jobs.values.filter { it != before[it.id] }.map { full(it, shop) }) {
            saw("said on the line")
            hint(job)
            if (to.from > no) allowed = now
            to.ears.message(Contract.json.encodeToString(JobSaid.serializer(), JobSaid(at, 7, ++to.seq, "job", job.id, job.kind, job.state, job.stateVersion, shop.head, receipt = job.receipt, targetJobId = job.targetJobId)))
            rest()
        }
    }
    private fun now(at: String): Snapshot = shops.getValue(at).let { shop -> Snapshot(at, 7, 0, "snapshot", shop.head, shop.eventNo, shop.rights, Power.On, false, shop.jobs.values.map { full(it, shop) }) }
    private fun shows(at: String) { val shot = now(at); pictures += at to shot; picture(at, shot) }

    /** After a start on a disk that had failed: of every entry the phone knows what it could write, and no more. */
    private fun kept() {
        heard.clear()
        for (entry in mine) entry.facts?.let { heard[entry.id] = Heard(it.version, if (it.doubt == Facts.Doubt.Torn) mutableSetOf(JobState.Saved, JobState.Undone) else listOfNotNull(it.state).toMutableSet(), it.proven != null) }
        undos.clear()
        undos += session.operations(here)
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
        socket?.takeIf { !it.closed && spoils.chance(5) }?.let { saw("unreadable"); say("unreadable"); shown++; for (one in heard.values) one.proof = false; it.ears.message("{") }
        if (denying.chance(8)) { denies = true; does { phone.find("NOBODY") }; denies = false; return }
        if (living.chance(30)) says(at, shop)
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
                val other = another(job)
                if (other.receiptTooLarge == true) saw("another state beside a damaged receipt")
                picture(at, shot.copy(jobs = shot.jobs.map { if (it.id == job.id) other else it }))
            }
            11, 12 -> {
                saw("restart"); say("restart")
                allowed = null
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
                    rights = minOf(rights, session.rights(at))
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
    /** Somebody has the list open, so the phone asks about its rows. */
    private fun looks() { for (entry in mine) line.shows(entry.id, true); rest() }
    private fun check() {
        moved()
        looks()
        val news = line.news.value
        saw(if (news.mayShow) "values shown" else "values hidden")
        if (news.mayShow && allowed.let { it == null || now - it >= Times.HIDE_VALUES_AFTER }) { say("allowed $allowed now $now no $no"); fail("G the shop's values stand there, and nothing confirmed the right to see them") }
        for (entry in mine) {
            val its = if (entry.shopId == news.shopId) heard[entry.id] else once[entry.id]
            if (news.said(entry.id).status.say == Say.Undone && (its?.states != setOf(JobState.Undone) || !its.proof)) fail("A it says undone, and nothing proves it")
            if (news.said(entry.id).status.say == Say.Saved) {
                saw("saved")
                if (its?.states != setOf(JobState.Saved)) fail("A it says saved, and the newest word is ${its?.states}")
                if (its?.proof != true) fail("A it says saved, and no answer proves the newest word")
            }
            // A version that nobody named may not be in the book.
            if (entry.shopId == news.shopId && (entry.facts?.version ?: 0) > (heard[entry.id]?.version ?: 0)) fail("F the phone keeps a version that no word of now named")
            if (old(news.copy(mayShow = true).receipt(entry.id)?.device.orEmpty(), "DEVICE")) fail("B a receipt of older rights is shown")
            if (old(entry.record?.values?.values.orEmpty().joinToString(), "SECRET")) fail("B a record of older rights is kept")
        }
        if (old((phone.draft.values.values + phone.draft.row?.values?.values.orEmpty()).joinToString(), "SECRET")) fail("B a box of older rights stands in the form")
        if (old(phone.preview?.gone.orEmpty().mapNotNull { it.before }.flatMap { it.values }.joinToString(), "SECRET")) fail("B a preview of older rights is open")
        val disk = context.getDatabasePath(file).readBytes().toString(Charsets.ISO_8859_1)
        if ("DEVICE-" in disk) fail("B a receipt is on the disk")
        if ("SECRET-" in disk) fail("B something of a record is on the disk")
    }
    /** At the end a newer version comes for every entry, and every one of them counts. */
    private fun ends() {
        ending = true
        holds = false
        stumble = null
        for (one in held) one.complete(Unit)
        held.clear()
        rest()
        val at = here ?: return
        val shop = shops.getValue(at)
        // First the line, because what still waited goes out with it. After two late answers in a row the next question waits for a moment, and
        // the entry that it is about waits with it.
        for (i in 0 until 25) {
            val noLine = socket?.closed != false
            if (noLine || i < 20 && line.news.value.unanswered > 0) { clock.advanceTimeBy(2_000); rest(); if (noLine) { line.again(); rest() } }
        }
        if (socket?.closed != false) return fail("E the phone finds no line at the end")
        for (job in shop.jobs.values.toList()) shop.jobs[job.id] = JobInSnapshot(job.id, job.kind, JobState.Saved, job.stateVersion + 1)
        shop.head++
        shop.eventNo++
        steps++
        calm = true
        shows(at)
        // An entry that was kept in the last step is in the list too.
        looks()
        // An entry that is asked about waits for an answer, and the shop can give an old one first.
        for (i in 0 until 40) if (mine.any { line.news.value.said(it.id).status.say in setOf(Say.Refreshing, Say.Checking) }) { clock.advanceTimeBy(20_000); rest() }
        for (entry in mine) if (entry.shopId == at && shop.jobs[entry.id] != null && entry.kind != JobKind.Undo) line.news.value.said(entry.id).status.say.let { if (it != Say.Saved) fail("D a newer Saved does not count, it says $it") }
        check()
    }
    private companion object {
        const val FILE = "CVBCLIEN.DBF"
        val KEY = Regex("only-for-this-test-([0-9]+)")
    }
}
