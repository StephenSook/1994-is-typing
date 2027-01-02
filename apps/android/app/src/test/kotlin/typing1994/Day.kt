// One phone on the real storage, on a clock that the test moves, against the small shop of ModelShop. Every answer goes the way that
// the world decides: it arrives, it gets lost, it is an old one. After each step check() holds the promises against the truth.
package typing1994

import android.content.Context
import java.io.IOException
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestCoroutineScheduler
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import typing1994.contract.*
import typing1994.logic.*

private val START = Instant.parse("2027-01-02T09:00:00Z").toEpochMilli()

/** How the next calls go: the shop does it and the answer is lost, the call is lost, an error, a clear no, an answer from before. */
enum class Bad { AnswerLost, CallLost, Broken, Refused, Old }

/** What the person wrote and the phone took. */
data class Wish(val name: String, val shop: String?, val kind: JobKind, val over: String? = null)

@OptIn(ExperimentalCoroutinesApi::class)
class Day(private val context: Context, val seed: Long, private val talk: Boolean = false) {
    val dice = Dice(seed)
    /** For everything about the preview of an undo. So the other steps of a day stay as they were. */
    val undos = Dice(seed xor 0x1994)
    /** For what the app does out of sight, and for a shop that forgets a number. */
    val flows = Dice(seed xor 0x2001)
    /** Somebody looks at the app. */
    private var looked = true
    /** How often the phone asked for a machine or for the door, and the number that the shop forgets for one answer. */
    private var rung = 0
    private var forgot: String? = null
    /**
     * The shop said that it does not know these numbers, and no word about them came since. true = the person sent it once more after that
     * (rule 18): its versions begin again, and nobody has to ask first. Once, and then the next one needs a new answer.
     */
    val denied = mutableMapOf<String, Boolean>()
    var deniedBefore = mapOf<String, Boolean>()
    /** How often the shop was asked for a preview, and how many of those questions are not answered yet. */
    var questions = 0; private set
    private var under = 0
    var steps = 0
    val seen = sortedMapOf<String, Int>()
    var broken: String? = null; private set
    private val file = "day-$seed-${UUID.randomUUID()}.db"
    private val clock = TestCoroutineScheduler()
    val now get() = START + clock.currentTime

    /**
     * On every third day the machine stops while it checks, and can say saved without a receipt. The other days stay as they were, so the
     * numbers of the days that once found something still find it.
     */
    val checks get() = seed % 3 == 0L
    val shops = linkedMapOf<String, ModelShop>()
    var fuse = Fuse(); private set
    lateinit var db: Db private set
    lateinit var session: Session private set
    lateinit var line: Line private set
    lateinit var phone: PhoneModel private set
    private lateinit var scope: CoroutineScope
    val news get() = line.news.value
    val here get() = news.shopId?.let(shops::get)

    var full = false; private set
    var offline = false; private set
    val trouble = mutableListOf<Bad>()

    /** Everything that the phone took and did not say goodbye to, by the number of the entry. */
    val wishes = linkedMapOf<String, Wish>()
    /** Entries of a shop that is left which it had taken and not ended. They stay until the person deletes them, each with its words. */
    val left = linkedMapOf<String, Wish>()
    var saving: Wish? = null
    /** What the shop last said about a number that left the phone: true = it can be there. */
    val out = mutableMapOf<String, Boolean>()
    /** Every number that ever left the phone. Nothing takes one out again. */
    val everLeft = mutableSetOf<String>()
    /** The shop changed, and the phone was not told. */
    private var missed = true
    /** The shop itself gave an answer from before about these. The phone cannot know that there is a newer one until it hears it. */
    private val stale = mutableSetOf<String>()
    /** How often of a hundred the picture of a new connection takes its time. */
    var late = 0
    private val refused = mutableSetOf<String>()
    /** The highest version that reached this phone, and the part of it that is on the disk for sure. */
    val told = mutableMapOf<String, Long>()
    var toldBefore = mapOf<String, Long>()
    /** Heard by a full phone, so it is known only as long as the app lives. After its death nobody here knows whether it got to the disk. */
    val soft = mutableSetOf<String>()
    val vague = mutableSetOf<String>()
    /** How often the person was warned and still wanted the same words twice. */
    val warned = mutableMapOf<String, Int>()
    /** Entries without a shop that the person let go into the shop of somebody else. */
    val yes = mutableSetOf<String>()
    /** Where each word was written, for those that only stand in the form. */
    val words = mutableMapOf<String, String?>()

    fun say(text: String) { if (talk) println("  $steps $text") }
    fun saw(what: String) { seen[what] = (seen[what] ?: 0) + 1 }
    fun fail(what: String) { if (broken == null) { broken = what; say("BROKEN $what") } }

    // ---------- the phone ----------

    private val keys = object : Safe { override fun seal(plain: String) = plain; override fun open(sealed: String) = sealed; override fun forget() = Unit }
    private inner class Socket(val ears: Ears, val fuse: Fuse) : Wire {
        var closed = false
        /** It had its first picture. */
        var pictured = false
        var seq = 0L
        override fun send(text: String) = !closed && !fuse.dead && !offline
        override fun close() { closed = true }
    }
    private var socket: Socket? = null
    private var fence = 1L
    private var ids = 0

    /** The app starts, with what is on the disk and nothing else. */
    fun start(online: Boolean = true, look: (Session) -> Unit = {}) {
        offline = !online
        val fuse = Fuse()
        this.fuse = fuse
        socket = null
        missed = true
        val hands = if (dice.chance(50)) StandardTestDispatcher(clock) else UnconfinedTestDispatcher(clock)
        scope = CoroutineScope(SupervisorJob() + hands + CoroutineExceptionHandler { _, e -> if (!fuse.dead) fail("the app fell over: $e") })
        val file = Db(context, file)
        db = file
        file.dead = { fuse.dead }
        file.written = { fuse.wrote() }
        room()
        fun newId(): String = UUID.nameUUIDFromBytes("$seed ${++ids}".encodeToByteArray()).toString()
        session = Session(file, keys, { now }, file::store, ::newId, CUSTOMER)
        line = Line(
            Addresses("https://db.example.org", "k", "https://gate.example.org"), session, CUSTOMER, SCCV, scope,
            { _, url, _, body -> called(url.substringAfterLast('/'), Contract.json.parseToJsonElement(body ?: "null"), fuse) },
            { _, _, ears -> Socket(ears, fuse).also { if (!fuse.dead) { socket = it; missed = true; fence++ } } },
            { now }, ::newId, seen = { looked }, disk = hands,
        )
        look(session)
        phone = PhoneModel(line, CUSTOMER, SCCV, scope, ::newId)
        // Every state that a screen could draw, also the short ones between two steps.
        val line = line
        scope.launch(UnconfinedTestDispatcher(clock)) { line.news.collect { if (!fuse.dead) glance(it) } }
        line.setOnline(!offline)
        line.look()
        rest()
    }
    private fun room() { db.writableDatabase.rawQuery("PRAGMA query_only = ${if (full) "ON" else "OFF"}", null).use { it.moveToFirst() } }
    fun setFull(value: Boolean) { full = value; room() }
    fun setOffline(value: Boolean) { offline = value; if (value) socket?.let { it.closed = true; it.ears.gone() }; line.setOnline(!value) }
    /** The old one writes nothing and hears nothing from here on. */
    fun stop() { fuse.blow(); scope.cancel(); clock.runCurrent(); db.close() }
    fun clear() { stop(); context.deleteDatabase(file) }

    /** Somebody has the list open, so the phone asks about its rows. */
    fun lists() { for (entry in news.mine) line.shows(entry.id, true); rest() }
    /** Until nothing moves any more at this moment. */
    fun rest() = clock.runCurrent()
    /** Something that a screen does, until it is done. A phone that dies in the middle of it says nothing about it. */
    fun <T> does(work: suspend () -> T): Result<T>? {
        var out: Result<T>? = null
        val fuse = fuse
        scope.launch { out = try { Result.success(work()) } catch (e: CancellationException) { throw e } catch (e: Exception) { Result.failure(e) } }
        rest()
        return if (fuse.dead) null else out
    }
    /** The same for what a screen does at once. */
    fun <T> tap(work: () -> T): T? = try { work().also { rest() }.takeIf { !fuse.dead } } catch (e: Exception) { if (!fuse.dead) throw e; null }

    /** Time goes on until there is a new connection, and the shop says how things are. */
    fun time(seconds: Int) {
        say("time, $seconds s")
        clock.advanceTimeBy(seconds * 1000L)
        rest()
        for (i in 0 until 40) { if (offline || fuse.dead || news.link == Link.Ended || socket?.closed == false) break; clock.advanceTimeBy(1000); rest() }
        if (!fuse.dead && (late == 0 || !dice.chance(late))) hears()
    }
    /** The app goes out of sight, and time goes by. */
    fun hides() {
        say("nobody looks")
        looked = false
        line.look(); rest()
        val before = rung
        clock.advanceTimeBy(61_000); rest()
        if (rung != before) fail("G it rings while nobody looks")
        saw("out of sight")
        looked = true
        if (!fuse.dead) { line.look(); rest() }
        if (!fuse.dead) hears()
    }
    /** The shop says that it does not know the number of a saved entry. Then nobody can say any more that it is saved, and nothing goes out again. */
    fun forgets() {
        if (offline || trouble.isNotEmpty()) return
        val entry = news.mine.firstOrNull { it.kind == JobKind.Add && news.said(it.id).status.say == Say.Saved } ?: return
        say("the shop forgets a number")
        if (phone.shown != entry.id) tap { phone.show(entry.id) }
        forgot = entry.id
        tap { phone.ask(entry) }
        if (fuse.dead || forgot != null) { forgot = null; return }
        saw("a forgotten number")
        if (entry.id in denied && news.said(entry.id).status.say == Say.Saved) fail("C saved, and the shop does not know the number")
        if (news.surelyOver(entry.id)) fail("C it says no about an entry that was saved")
        // The same tap again sends it once more, and the shop knows it again. The machine had it, so the person is asked first.
        tap { phone.ask(entry) }
        if (fuse.dead || !phone.mayDouble || flows.chance(30)) return
        saw("a forgotten number went again")
        tap { phone.typeTwice(entry) }
    }
    fun cut() { say("new connection"); socket?.let { it.closed = true; it.ears.gone() }; rest() }

    // ---------- what reaches the phone ----------

    /** The shop said no to these or took them back, and the phone heard it, also when it could not write that down before it died. */
    private val heardNo = mutableSetOf<String>()
    /** The line may say saved without a receipt. Nothing is proven by it. */
    private fun isBare(job: JobInSnapshot) = job.state == JobState.Saved && job.receipt == null
    private fun hear(job: JobInSnapshot) {
        val newest = job.stateVersion >= (told[job.id] ?: 0)
        if (job.stateVersion == here?.work?.get(job.id)?.job?.stateVersion) stale -= job.id
        // After "no such number" the versions begin again, also with the word of an older picture to a phone that just started.
        told[job.id] = if (job.id in denied) job.stateVersion else maxOf(told[job.id] ?: 0, job.stateVersion)
        // An older picture says nothing to a phone that knows a newer one. The shop's word of now ends it.
        if (!missed) denied -= job.id
        if (job.state == JobState.Refused || job.state == JobState.Undone) heardNo += job.id
        // An old answer alone writes nothing.
        if (full) soft += job.id else if (newest) { soft -= job.id; vague -= job.id }
    }
    /** On the open line. A phone that is dead or off hears nothing. */
    private fun <T : LiveEvent> tell(type: kotlinx.serialization.KSerializer<T>, jobs: List<JobInSnapshot>, event: (shopId: String, seq: Long) -> T) {
        val to = socket
        val shop = here
        // The machine says nothing on a new connection before its picture.
        val early = type != Snapshot.serializer() && to?.pictured != true
        if (to == null || shop == null || early || to.closed || shop.over || offline || fuse.dead) { missed = true; return }
        if (jobs.any(::isBare)) saw("saved without a receipt")
        for (job in jobs) { hear(job); out[job.id] = true }
        to.ears.message(Contract.json.encodeToString(type, event(shop.shop.shopId, ++to.seq)))
        rest()
        // The contract refuses a message with the receipt of another job, and its version and its state count all the same.
        if (!fuse.dead && jobs.any { job -> job.receipt != null && job.receipt?.jobId != job.id }) saw("receipt of another job")
    }
    fun snapshot(shot: ModelShop.Shot) {
        val to = socket?.takeIf { !it.closed && here?.over == false && !offline && !fuse.dead } ?: return
        if (news.mine.any { entry -> told[entry.id] != null && shot.jobs.none { it.id == entry.id } }) saw("picture without a known job")
        to.pictured = true
        missed = shot.eventNo != here!!.shot.eventNo
        picture(shot)
        // With a picture everything that was heard is written down, when there is room.
        if (!full && !fuse.dead) soft.clear()
    }
    private fun picture(shot: ModelShop.Shot) = tell(Snapshot.serializer(), shot.jobs) { shop, seq -> Snapshot(shop, fence, seq, "snapshot", shot.headRev, shot.eventNo, 1, Power.On, false, shot.jobs) }
    fun news(job: JobInSnapshot) = tell(JobSaid.serializer(), listOf(job)) { shop, seq ->
        JobSaid(shop, fence, seq, "job", job.id, job.kind, job.state, job.stateVersion, headRev = here!!.headRev, queuePosition = job.queuePosition, reason = job.reason, receipt = job.receipt)
    }
    /** There is a connection, and it said nothing yet. */
    val early get() = socket?.let { !it.closed && !it.pictured } == true && !offline && here?.over == false
    /** The next connection begins with a snapshot, sometimes with one from before. */
    fun hears() {
        val shop = here ?: return
        // The oldest that this phone cannot know to be old would be believed by anyone. So it is one whose jobs it has all heard of.
        val old = shop.before.filter { s -> s.jobs.any { it.stateVersion < (told[it.id] ?: 0) } && s.jobs.all { shop.work.getValue(it.id).job.stateVersion <= (told[it.id] ?: 0) } }
        if (dice.chance(40) && old.isNotEmpty()) {
            saw("older snapshot"); say("an older snapshot")
            snapshot(dice.one(old)!!)
            if (dice.chance(50)) return
        }
        snapshot(shop.shot)
    }

    /** A test can hold a question back here. */
    var slow: suspend (name: String) -> Unit = {}
    private suspend fun called(name: String, body: JsonElement, fuse: Fuse): Reply {
        if (fuse.dead || offline) throw IOException("offline")
        val ask = body as? JsonObject ?: JsonObject(emptyMap())
        fun text(key: String) = (ask[key] as? JsonPrimitive)?.contentOrNull.orEmpty()
        val job = ask["job"]?.jsonObject
        val how = if (name in OF_JOBS && trouble.isNotEmpty()) trouble.removeAt(0) else null
        if (name == "add_job") left(job!!.getValue("id").jsonPrimitive.content, job.getValue("shopId").jsonPrimitive.content)
        if (name == "request_undo") {
            if (out[text("request_id")] == true) fail("C an undo went out again without a question")
            out[text("request_id")] = true
            everLeft += text("request_id")
        }
        if (name == "preview_undo" && ++under > 1) fail("C two questions about an undo at once")
        try { slow(name) } finally { if (name == "preview_undo") under-- }
        if (how == Bad.CallLost) { saw("lost call"); throw IOException("lost") }
        if (how == Bad.Broken) return Reply(503, "")
        val answer = answer(name, ask, ::text, how)
        if (how == Bad.AnswerLost) { saw("lost answer"); throw IOException("lost") }
        // From here on the phone knows it.
        if (!fuse.dead) answer.about?.let { (id, job) -> if (job == null) { out[id] = false; denied[id] = false } else {
            // Its version and its state count, also when its receipt is the one of another job, or has a box twice, or is missing.
            hear(job)
            out[id] = true
            if (name == "read_job" && socket?.pictured != true) saw("answer before the first picture")
        } }
        return Reply(answer.status, answer.text)
    }
    /** An entry is on its way to a shop. */
    private fun left(id: String, shop: String) {
        if (out[id] == true && denied[id] != false) fail("C an entry went out again before the shop was asked about its number")
        out[id] = true
        if (id in denied) denied[id] = true
        everLeft += id
        val wish = wishes[id] ?: saving ?: return fail("E an entry went out that nobody saved")
        if (wish.shop != null && wish.shop != shop) fail("E words went into another shop")
        if (wish.shop == null && !shops.getValue(shop).own && id !in yes) fail("E words from before went into a joined shop without a yes")
    }

    private class Answer(val status: Int, val text: String, val about: Pair<String, JobInSnapshot?>? = null)
    private fun saidOf(job: JobInSnapshot) = Answer(200, JsonObject(Contract.json.encodeToJsonElement(JobInSnapshot.serializer(), job).jsonObject + mapOf("shopId" to JsonPrimitive(here!!.shop.shopId), "rightsVersion" to JsonPrimitive(1))).toString(), job.id to job)
    private fun saidNo(id: String) = Answer(400, """{"code":"23514"}""").also { refused += id; saw("refused") }
    private val previews = mutableMapOf<String, String>()

    private fun answer(name: String, ask: JsonObject, text: (String) -> String, how: Bad?): Answer {
        when (name) {
            "open_guest_shop", "join_guest_shop" -> {
                if (how == Bad.Refused) return Answer(400, """{"code":"23505"}""")
                val lives = if (dice.chance(10)) 60L else 10_800L
                val guest = GuestShop(UUID.nameUUIDFromBytes("$seed shop ${shops.size}".encodeToByteArray()).toString(), "guest-example-credential-${1000 + shops.size}", Instant.ofEpochMilli(now).plusSeconds(lives).toString())
                shops[guest.shopId] = ModelShop(guest, own = name == "open_guest_shop", lists = if (dice.chance(40)) 2 else 30, checks = checks) { now }
                // The server gave this one more time than the phone was told.
                if (lives < 10_800) shops.getValue(guest.shopId).endsAt += 10_740_000
                return Answer(200, Contract.json.encodeToString(GuestShop.serializer(), guest))
            }
            "door" -> { rung++; return if (shops[text("shopId")]?.over != false) Answer(410, "") else Answer(200, """{"source":"aws","url":"wss://machine.example.com/live","token":"t","port":8080,"endsAt":"${Instant.ofEpochMilli(now).plusSeconds(100_000)}","sees":"everything"}""") }
            // One for an entry that just arrived belongs to sending it, and that goes on out of sight.
            "wake" -> { if (text("jobId").isEmpty()) rung++; return Answer(200, """{"state":"starting"}""") }
        }
        val shop = shops.values.find { it.shop.guestCredential == text("guest_credential") } ?: return Answer(401, "")
        val job = ask["job"]?.jsonObject
        if (name == "end_guest_session" || name == "end_guest_shop") {
            if (name == "end_guest_shop" && !shop.own) fail("only the phone that opened a shop may close it")
            shop.end(); return Answer(200, "null")
        }
        if (shop.over) {
            // To a first try this is a clear no.
            job?.getValue("id")?.jsonPrimitive?.content?.let { if (it !in shop.work) refused += it }
            return Answer(410, "")
        }
        return when (name) {
            "add_job" -> job!!.getValue("id").jsonPrimitive.content.let { id -> if (how == Bad.Refused && id !in shop.work) saidNo(id) else saidOf(shop.take(job)) }
            "read_job" -> {
                val id = text("job_id")
                if (id == forgot) { forgot = null; return Answer(200, "null", id to null) }
                // Asked once more, the shop knows it again.
                // Only one from before that the phone could know is asked for: about anything newer it cannot know better.
                val old = shop.before.lastOrNull { s -> s.jobs.any { it.id == id } }?.jobs?.first { it.id == id }
                if (how == Bad.Old && old != null && old.stateVersion <= (told[id] ?: 0)) {
                    saw("older answer")
                    if (old.stateVersion < shop.work.getValue(id).job.stateVersion) stale += id
                    saidOf(old)
                }
                else shop.work[id]?.let { saidOf(it.job) } ?: Answer(200, "null", id to null)
            }
            "find_records" -> Answer(200, shop.rows.filter { it.key == text("query") || text("query") in it.words["name"].orEmpty() }.joinToString(",", "[", "]") {
                Contract.json.encodeToString(RecordRow.serializer(), RecordRow(shop.headRev, "customer", it.key, it.version, "a".repeat(64), it.words, "a".repeat(64)))
            })
            "preview_undo" -> {
                val target = text("target_job_id")
                val head = text("expected_head").toLong()
                questions++
                // The first answer is always null, as from the real one. Now and then the machine cannot build the book again.
                val no = shop.mayUndo(target, head) { 1 + undos.roll(3) }.let { if (it == null && undos.chance(15)) "cannot_rebuild" else it }
                if (no == "") { saw("preview not ready"); return Answer(200, "null") }
                if (no != null) { saw(if (no == "book_moved") "book moved" else "preview refused"); return Answer(409, """{"code":"PT409","details":"$no"}""") }
                val preview = UndoPreview(UUID.nameUUIDFromBytes("$seed preview ${previews.size}".encodeToByteArray()).toString(), target, head, listOfNotNull(shop.rows.find { it.by == target }?.let { RowChange(ModelShop.FILE, 1, it.key, it.words + ("code" to it.key), null, null, null) }), 0, shop.shop.endsAt)
                previews[preview.previewId] = target
                Answer(200, Contract.json.encodeToString(UndoPreview.serializer(), preview))
            }
            "request_undo" -> previews[text("preview_id")].let { target -> if (how == Bad.Refused || target == null) saidNo(text("request_id")).also { out -= text("request_id") /* A clear no to the first try: it is not there. */ } else saidOf(shop.undo(text("request_id"), target)) }
            else -> Answer(400, "{}")
        }
    }

    // ---------- the promises ----------

    /** Null = the book of the phone's shop holds exactly these words now, or the phone has no way to know that it does not any more. */
    private fun wrongSaved(id: String, now: Now, past: Boolean): String? {
        val shop = shops.values.find { id in it.work } ?: return "a job that no shop knows"
        val one = shop.work.getValue(id)
        val wish = wishes[id]
        return when {
            // What the phone heard before it left that shop stays true with its time, also when there was no room to write it down.
            shop.shop.shopId != now.shopId -> if (past && now.mine.find { it.id == id }?.shopId == shop.shop.shopId) null else "an entry of another shop"
            !past && shop.over && now.link != Link.Open -> "a shop that is over"
            one.job.state == JobState.Checking && (told[id] ?: 0) >= one.job.stateVersion -> "the machine still checks it, and the phone had heard so"
            !one.right -> "other words are in the book"
            wish?.kind == JobKind.Add && one.send["name"] != wish.name -> "other words were sent"
            !shop.holds(id) && (told[id] ?: 0) >= one.job.stateVersion -> "it was taken back, and the phone had heard of it"
            else -> null
        }
    }
    /** What any surface could say of this state: they all read said(). */
    private fun glance(now: Now) {
        for (entry in now.mine) if (now.copy(mayShow = true).receipt(entry.id).let { it != null && it.jobId != entry.id }) fail("A it keeps the receipt of another job")
        for (entry in now.mine) if (now.said(entry.id).status.say == Say.Saved) {
            saw("saved")
            // With its time it says what was proven, while only the line is new. Without its time it is the present.
            val past = now.said(entry.id).before != null
            wrongSaved(entry.id, now, past)?.let { fail("B saved, but $it") }
            if (past) saw("saved with its time")
            if (if (past) now.said(entry.id).at == null else now.page?.needSnapshot != false) fail("A saved while a new snapshot is needed")
            if (!past && next(LockCard(entry.id, JobState.Waiting, 0), now)?.state != JobState.Saved) fail("A the form and the lock screen say different things")
        }
    }

    /**
     * What is open in one shop, or without one: the phone took it, and the shop never said anything about it to this phone. Or it goes once more,
     * and the shop said nothing since.
     */
    fun open(shop: String?) = wishes.filter { it.value.shop == shop && (told[it.key] == null || it.key in denied && news.entries[it.key]?.facts == null) }.keys
    fun honest(count: Int, open: Int) = count in open - vague.size..open + soft.size

    fun check() {
        val now = news
        val kept = session.mine()
        glance(now)
        // What was written before there was a shop goes by itself into the visitor's own, and only by a yes into another.
        for (entry in kept) wishes[entry.id]?.let { if (it.shop == null && entry.shopId != null) {
            if (shops.getValue(entry.shopId!!).own || entry.id in yes) wishes[entry.id] = it.copy(shop = entry.shopId) else fail("E an entry came into a joined shop without a yes")
        } }
        for (entry in now.mine) {
            val say = now.said(entry.id).status.say
            // The shop can say that it has no such number, and then its versions begin again.
            if (!(entry.id in denied && entry.facts?.gone != false) && (entry.facts?.version ?: 0) < (told[entry.id] ?: 0) && !full && entry.id !in soft) { say("${entry.send["name"]} ${entry.facts} told ${told[entry.id]}"); fail("A a version that was known is forgotten") }
            if (say == Say.Undone) saw("undone")
            if (say == Say.Checking) saw("checking")
            // With its time it is what was known before, and no word about now.
            if (say == Say.Saved && now.said(entry.id).before == null && !missed && entry.id !in stale && now.link == Link.Open && here?.holds(entry.id) == false) fail("A saved, and the shop took it back before the picture that the phone has")
            if (say == Say.WaitingOnPhone && entry.id in everLeft && denied[entry.id] != false) fail("F it waits on this phone, and it went out")
            val there = shops.values.firstNotNullOfOrNull { it.work[entry.id] }
            if (say in setOf(Say.Refused, Say.Dropped) && there != null && there.job.state == JobState.Saved && (told[entry.id] ?: 0) < there.job.stateVersion) fail("C it says no about an entry that is in the book")
        }
        // Nothing that was taken is lost, and its words are the same. Only the newest of those that the shop has stay in the list.
        for ((id, wish) in wishes.toMap()) {
            val entry = kept.find { it.id == id }
            if (entry == null) { if (told[id] != null && kept.size >= 12) wishes -= id else fail("D an entry is lost"); continue }
            if (wish.kind != JobKind.Undo && entry.send["name"] != wish.name) fail("D an entry has other words")
            if (wish.shop != null && entry.shopId != wish.shop) fail("E an entry is in another shop")
        }
        for ((id, wish) in left) {
            val entry = kept.find { it.id == id }
            if (entry == null) { fail("D an entry of a shop that is over is lost"); continue }
            if (wish.kind != JobKind.Undo && entry.send["name"] != wish.name) fail("D an entry of a shop that is over has other words")
            if (entry.shopId == null || entry.shopId == now.shopId) fail("E an entry of a shop that is over is in the next one")
            if (now.mine.any { it.id == id } && now.said(id).let { !it.over || it.asks }) fail("F an entry of a shop that is over looks like one that somebody can be asked about")
        }
        for (entry in kept) if (entry.id !in wishes && entry.id !in left) fail("E an entry is still here after it went away, or was never taken")
        // What is open now is counted, each in its kind.
        val open = now.shopId?.let(::open).orEmpty()
        val stake = now.stake ?: return fail("F it does not count")
        val sum = stake.never + stake.unknown + stake.refused
        // While the phone is full it cannot write down what it heard, and then it counts one too many rather than one too few.
        if (!honest(sum, open.size)) fail("F it counts $sum of ${open.size} open entries")
        if (stake.never > open.count { it !in everLeft }) fail("F an entry that went out counts as never sent")
        if (now.waiting > wishes.count { (id, wish) -> (wish.shop == null || wish.shop == now.shopId) && id !in everLeft }) fail("F more wait on this phone than never went out")
        if (stake.refused > open.count { it in refused }) fail("F an entry counts as refused that nobody refused")
        // Two records for one wish only after a warning.
        // One that the shop refused or that was taken back is no record, and when the phone has heard so its words may go again under a new number.
        fun gone(job: JobInSnapshot) = job.state in setOf(JobState.Refused, JobState.Undone) && job.id in heardNo
        for ((name, works) in shops.values.flatMap { it.work.values }.filter { it.job.kind == JobKind.Add && !gone(it.job) }.groupBy { it.send["name"] }) if (works.size > 1 + (warned[name] ?: 0)) fail("C two records for one entry without a warning")
        // The words in the form are of this shop, or of none.
        phone.draft.values["name"]?.let { name -> if (phone.shown == null && words[name] != null && words[name] != now.shopId && now.link != Link.Ended) fail("E words of another shop are in the form") }
    }

    private companion object { val OF_JOBS = setOf("add_job", "read_job", "request_undo", "find_records", "preview_undo", "open_guest_shop", "join_guest_shop") }
}
