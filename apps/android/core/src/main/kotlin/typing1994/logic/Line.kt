// The line to the old computer: the person's shop, the door, the socket and the entries that go out.
// It writes what it hears into the one state of the app and invents nothing. The same rules as apps/web/src/app/line.ts.
package typing1994.logic

import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import typing1994.contract.*

/** Small things that outlive the app. set is false when the phone is full. */
interface Keep {
    fun get(name: String): String?
    fun set(name: String, value: String): Boolean
    fun remove(name: String)
    fun clear()
    /** All of these or none, in one step. Null takes a name away. */
    fun write(values: Map<String, String?>): Boolean
}

private const val LAST_JOBS = 12
private const val READS = 4
/** Why an entry was never sent, beside the codes of the shop. */
private const val INCOMPLETE = "incomplete"

/** Locks the key of the shop, so that the file of the app alone opens nothing. Null when it cannot. */
interface Safe { fun seal(plain: String): String?; fun open(sealed: String): String?; fun forget() }

class Session(private val keep: Keep, private val safe: Safe, private val now: () -> Long, private val newId: () -> String) {
    private fun <T> read(name: String, type: KSerializer<T>): T? = keep.get(name)?.let { runCatching { Contract.json.decodeFromString(type, it) }.getOrNull() }
    private fun <T> write(name: String, type: KSerializer<T>, value: T) = keep.set(name, Contract.json.encodeToString(type, value))

    val deviceId: String get() = read("device", String.serializer()) ?: newId().also { write("device", String.serializer(), it) }

    /** The last shop, also when its time is over. Its key is still sealed here. */
    fun last(): GuestShop? = read("shop", GuestShop.serializer())
    /** The shop of this phone, while it still runs. */
    fun shop(): GuestShop? {
        val at = last()?.takeIf { runCatching { Instant.parse(it.endsAt).toEpochMilli() }.getOrDefault(0) > now() } ?: return null
        // A key that cannot be opened any more is the end of this shop for this phone. The person is told, as with every end.
        val key = opened?.takeIf { it.first == at.guestCredential }?.second ?: safe.open(at.guestCredential)?.also { opened = at.guestCredential to it } ?: return null
        return at.copy(guestCredential = key)
    }
    /** The system's safe is slow, so it opens each key once. */
    private var opened: Pair<String, String>? = null
    private val mines = ListSerializer(Mine.serializer())
    private fun <T> json(type: KSerializer<T>, value: T) = Contract.json.encodeToString(type, value)

    /** True for the shop of somebody else, that this phone joined with an invitation. The form says so all the time. */
    fun joined(): Boolean = last()?.let { it.shopId == read("joined", String.serializer()) } == true
    /** A shop has no name in the contract. The start of its number tells two shops apart. */
    fun shopName(): String? = last()?.shopId?.take(4)?.uppercase()

    /**
     * The next shop, with everything that changes with it, in one step. What was written for the shop of before goes. Entries without a shop
     * stay. sendLoose is what the person said about them before going to the shop of somebody else. Null = this phone opened the shop itself.
     */
    fun enter(shop: GuestShop, sendLoose: Boolean? = null): Boolean {
        val sealed = safe.seal(shop.guestCredential) ?: return false
        val stay = without(last()?.shopId).map {
            if (it.shopId != null || it.held || sendLoose == null) it else if (sendLoose) it.copy(shopId = shop.shopId) else it.copy(held = true)
        }
        return keep.write(mapOf(
            "shop" to json(GuestShop.serializer(), shop.copy(guestCredential = sealed)), "joined" to if (sendLoose == null) null else json(String.serializer(), shop.shopId),
            "waiting" to json(mines, stay), "mine" to json(mines, stay.reversed()),
        ))
    }

    private fun without(shopId: String?) = waiting().filter { it.shopId == null || it.shopId != shopId }

    /** The shop goes, and with it everything that was written for it. Entries without a shop stay. */
    fun forgetShop() {
        val id = last()?.shopId ?: return
        opened = null
        val stay = without(id)
        keep.write(mapOf("shop" to null, "joined" to null, "waiting" to json(mines, stay), "mine" to json(mines, stay.reversed())))
    }

    /** From now on the entry is of this shop and of no other. It is written down before anything goes out. */
    fun give(id: String, shopId: String): Boolean {
        fun List<Mine>.given() = map { if (it.id == id) it.copy(shopId = shopId, held = false) else it }
        return keep.write(mapOf("waiting" to json(mines, waiting().given()), "mine" to json(mines, mine().given())))
    }

    /** The person threw it away. */
    fun drop(id: String) = keep.write(mapOf("waiting" to json(mines, waiting().filter { it.id != id }), "mine" to json(mines, mine().filter { it.id != id })))

    /** Entries that no shop has yet. */
    fun waiting(): List<Mine> = read("waiting", mines).orEmpty()
    /** False when the phone is full. Then the app must not promise that the entry is kept. */
    fun wait(entry: Mine, also: Map<String, String?> = emptyMap()) = keep.write(also + mapOf(
        "waiting" to json(mines, waiting().filter { it.id != entry.id } + entry), "mine" to json(mines, newest(entry)),
    ))
    fun sent(id: String) = write("waiting", mines, waiting().filter { it.id != id })

    /** The last jobs of this phone in its present shop, the newest first. */
    fun mine(): List<Mine> = read("mine", mines).orEmpty()
    fun remember(entry: Mine) = write("mine", mines, newest(entry))
    /** An entry that no shop has yet is never pushed out by newer ones. */
    private fun newest(entry: Mine) = (listOf(entry) + mine().filter { it.id != entry.id }).filterIndexed { i, e -> i < LAST_JOBS || !e.taken }
    fun taken(id: String) { mine().let { all -> if (all.any { it.id == id && !it.taken }) write("mine", mines, all.map { if (it.id == id) it.copy(taken = true) else it }) } }

    /** Everything goes, also the number of this phone. */
    fun clear() { keep.clear(); opened = null; safe.forget() }
}

enum class Link {
    /** This build has no address of an old computer. */
    Off, Resting, Opening, Open, Lost, Ended, Busy, Closed, OldApp
}

/** Everything the app knows about the old computer, in one place. Line writes it, the screens only read it. */
data class Now(
    val link: Link,
    val shop: Boolean = false,
    /** The short name of the shop that this phone is in, and whether it is the shop of somebody else. */
    val shopName: String? = null,
    val joined: Boolean = false,
    val page: Page? = null,
    /** Answers of the database about jobs that the machine did not speak about yet. */
    val answers: Map<String, JobInSnapshot> = emptyMap(),
    val phone: Phone = Phone(),
    /** Entries that the shop refused to take at all, with its code. They were never typed. */
    val failed: Map<String, String> = emptyMap(),
    /** Entries that went out and have no clear answer. Ask = the shop is asked about them, with the same number. */
    val tried: Map<String, Step> = emptyMap(),
    /** Entries that are only on this phone and go out by themselves. */
    val waiting: Int = 0,
    /** Entries that stay on this phone until the person sends them or throws them away. */
    val held: Int = 0,
    /** Those of them that belong to the present shop, and are lost when the phone leaves it. */
    val unsent: Int = 0,
    val mine: List<Mine> = emptyList(),
    /** False when this phone may not see the old screen. */
    val sees: Boolean = true,
    /** The letters that stand in the box being typed now, read from the old screen. */
    val typed: String? = null,
) {
    /** The newest that the machine or the database said, as far as its own evidence agrees with the entry that this phone sent. */
    fun job(id: String): JobInSnapshot? = page?.jobs?.get(id).let { said -> answers[id]?.let { latest(said, it) } ?: said }?.believed(mine.find { it.id == id })
    fun phases(id: String): Map<String, BoxPhase> = page?.boxes?.get(id).orEmpty()

    /** The page with the database's own answers put in, for a job that the machine has not spoken about. */
    fun whole(): Page = (page ?: Page("")).let { p -> p.copy(jobs = (answers.keys + p.jobs.keys).associateWith { job(it)!! }) }

    /** The box that the machine types into at this moment, and the job it is for. */
    val box: Pair<String, String>?
        get() = page?.takeIf { !it.needSnapshot }?.let { p ->
            p.boxes.firstNotNullOfOrNull { (id, boxes) ->
                if (p.jobs[id]?.state != JobState.Typing) null else boxes.entries.lastOrNull { it.value == BoxPhase.Started }?.let { id to it.key }
            }
        }
}

/** What the phone says about one entry, with the reason why it still waits. Only the store and the database's own answers decide it. */
data class Said(val status: Status, val link: Link, val ended: Boolean, /** Nobody knows yet, and the shop can be asked again. */ val asks: Boolean = false)
fun Now.said(id: String): Said {
    val status = says(whole(), id, phone)
    val ended = link == Link.Ended
    fun say(say: Say, asks: Boolean = false) = Said(status.copy(say = say, line = null), link, ended, asks)
    val entry = mine.find { it.id == id }
    val job = job(id)
    if (entry?.held == true) return say(Say.WaitingOnPhone).let { it.copy(status = it.status.copy(waiting = 1)) }
    if (job?.state?.settled == true) return if (job.state == JobState.Unsure && (page?.jobs?.get(id) ?: answers[id])?.state == JobState.Saved) say(Say.Unsure, asks = !ended) else Said(status, link, ended)
    if (id in failed) return say(Say.Dropped)
    // An entry that went out can stand in the file, also when nobody can be asked any more.
    if (ended) return say(if (id in tried || entry?.taken == true || job != null) Say.Unsure else Say.Dropped)
    return if (job == null && tried[id] == Step.Ask) say(Say.Unsure, asks = true) else Said(status, link, ended)
}

class Line(
    private val addresses: Addresses?,
    private val session: Session,
    private val form: Form,
    private val program: Program,
    private val scope: CoroutineScope,
    private val http: Http,
    private val wires: Wires,
    private val stores: (shopId: String) -> LineStore,
    private val now: () -> Long,
    private val newId: () -> String,
    private val seen: () -> Boolean = { true },
    private val letters: OldLetters? = null,
    private val disk: CoroutineDispatcher = Dispatchers.IO,
    private val onError: (Exception) -> Unit = {},
) {
    private val state = MutableStateFlow(Now(if (addresses == null) Link.Off else Link.Resting, shopName = session.shopName(), joined = session.joined(), waiting = goes().size, held = session.waiting().count { it.held }, phone = Phone(waiting = goes().size), mine = session.mine()))
    val news: StateFlow<Now> = state.asStateFlow()

    private var api: Backend? = null
    private var shop: GuestShop? = null
    private var live: Live? = null
    private var outbox: Outbox? = null
    private var online = true
    private var failures = 0
    private var retry: kotlinx.coroutines.Job? = null
    private val opening = Mutex()
    /** Goes up when the person deletes everything or goes to another shop. What was asked before that may not write any more. */
    private var life = 0
    private fun <T> T.ifStill(asked: Int): T { if (asked != life) throw CancellationException("Another shop, or none"); return this }

    /** What waits and goes out by itself. */
    private fun goes() = session.waiting().filter { !it.held }

    /** An answer that is older than what is known is thrown away, also when the machine no longer lists the entry. */
    private fun answered(job: JobInSnapshot) {
        session.taken(job.id)
        state.update { was ->
            val known = maxOf(was.page?.jobs?.get(job.id)?.stateVersion ?: 0, was.page?.omitted?.get(job.id) ?: 0, was.answers[job.id]?.stateVersion ?: 0)
            was.copy(answers = if (job.stateVersion < known) was.answers else was.answers + (job.id to job), mine = session.mine())
        }
    }
    /** The entry that the person looked at last. When the book changes, it is asked about again. */
    private var looked: String? = null
    /** The entry that goes from the waiting list into the line now. For a moment it is in both, and it is still one entry. */
    private var moving: String? = null
    private var inLine = 0
    private fun counted(inOutbox: Int) {
        inLine = inOutbox
        val all = goes().filter { it.id != moving }
        val here = session.last()?.shopId
        val n = inOutbox + all.size
        state.update { it.copy(waiting = n, unsent = inOutbox + all.count { e -> e.shopId != null && e.shopId == here }, held = session.waiting().count { e -> e.held }, phone = it.phone.copy(waiting = n), mine = session.mine()) }
    }
    private fun later(ms: Long, run: suspend () -> Unit) { retry?.cancel(); retry = scope.launch { delay(ms); retry = null; run() } }

    /** The app is on the screen, or the network came back. */
    fun look() {
        if (addresses == null) return
        val open = live
        if (open != null) open.looked() else scope.launch { start() }
    }

    fun setOnline(value: Boolean) {
        online = value
        state.update { it.copy(phone = it.phone.copy(offline = !value)) }
        scope.launch {
            if (state.value.link != Link.Ended) outbox?.setOnline(value)
            if (value && addresses != null && (live == null || state.value.link == Link.Lost)) { failures = 0; if (live == null) start() else live?.open() }
        }
    }

    /**
     * The shop, from the disk or a new one, with its line. Used by the open app and by the work in the background.
     * Null = the last shop is over and still has entries that were never sent. Only the person may let them go.
     */
    private suspend fun ensureShop(join: String? = null, sendLoose: Boolean = true, losing: Int = Int.MAX_VALUE): Outbox? {
        val asked = life
        return opening.withLock {
            Unit.ifStill(asked)
            outbox?.takeIf { join == null }?.let { return it }
            val at = checkNotNull(addresses)
            val old = session.last()
            val kept = if (join == null) session.shop() else null
            if (join == null && old != null && kept == null) {
                val left = withContext(disk) { stores(old.shopId).count() } + session.waiting().count { it.shopId == old.shopId }
                Unit.ifStill(asked)
                if (left > 0) {
                    troubles(old.shopId)
                    counted(left - session.waiting().count { it.shopId == old.shopId })
                    state.update { it.copy(link = Link.Ended) }
                    return null
                }
            }
            val client = Backend(at, http, scope, kept?.let { DoorRequest(CONTRACT_VERSION, it.shopId, it.guestCredential) }, onError)
            val open = kept ?: if (join == null) client.openGuestShop() else client.joinShop(join)
            if (asked != life) {
                // The person went on while the answer was on its way. This phone does not keep the shop, so nobody needs its key.
                if (kept == null) scope.launch { try { client.endGuestSession() } catch (e: CancellationException) { throw e } catch (e: Exception) { onError(e) } }
                Unit.ifStill(asked)
            }
            if (join != null) old?.let { was ->
                val left = withContext(disk) { stores(was.shopId).count() } + session.waiting().count { it.shopId == was.shopId }
                if (asked != life || left > losing) {
                    // More would be lost than the person was told. They stay where they are, and the next question says the new number.
                    scope.launch { quietly { client.endGuestSession() } }
                    Unit.ifStill(asked)
                    counted(left - session.waiting().count { it.shopId == was.shopId })
                    error("More entries wait than the person was told")
                }
            }
            if (kept == null) check(session.enter(open, sendLoose.takeIf { join != null })) { "The phone is full" }
            closeLine()
            api = client
            shop = open
            val store = stores(open.shopId)
            val line = Outbox(Delivery(open.shopId, client::addJob, client::readJob), store, scope, online, disk, onChange = { n, answer ->
                counted(n)
                // An answer about something finished may have been on its way while the book changed. So it is asked for once more.
                answer?.let { if (it.state.settled) scope.launch { quietly { read(it.id) } } else answered(it) }
                scope.launch { refused() }
            }, onError = onError)
            outbox = line
            state.update { it.copy(shop = true, shopName = session.shopName(), joined = session.joined(), page = null, answers = emptyMap()) }
            withContext(disk) { store.forgetOthers() }
            Unit.ifStill(asked)
            counted(line.count())
            Unit.ifStill(asked)
            refused()
            line
        }
    }

    private suspend fun refused() { shop?.shopId?.let { troubles(it) } }

    private suspend fun troubles(shopId: String) {
        val (all, tried) = withContext(disk) { stores(shopId).let { it.failed() to it.tried() } }
        if (session.last()?.shopId != shopId) return
        val failed = all.mapNotNull { f -> runCatching { Contract.json.parseToJsonElement(f.body).jsonObject.getValue("id").jsonPrimitive.content }.getOrNull()?.let { it to f.reason } }.toMap()
        val never = session.mine().filter { missing(it, form, program) != null }.associate { it.id to INCOMPLETE }
        state.update { it.copy(failed = never + failed, tried = tried) }
    }

    /**
     * Entries that wait beside the line go into it, with the number they always had. One that was written before there was a shop goes
     * by itself only into the shop that this phone opened for it. For the shop of somebody else the person was asked before.
     */
    private suspend fun moveWaiting(line: Outbox) {
        val asked = life
        val here = checkNotNull(shop).shopId
        for (entry in session.waiting()) {
            if (entry.held || entry.shopId != null && entry.shopId != here) continue
            check(entry.shopId == here || session.give(entry.id, here)) { "The phone is full" }
            // The old program would stop at an empty box that it needs. So it is never asked, and the person sees that nothing was typed.
            if (missing(entry, form, program) != null) {
                session.sent(entry.id)
                refused()
                counted(line.count())
                Unit.ifStill(asked)
                continue
            }
            try {
                moving = entry.id
                line.keep(bodyOf(entry, here, session.deviceId))
                Unit.ifStill(asked)
                session.sent(entry.id)
            } finally { moving = null }
            counted(line.count())
            Unit.ifStill(asked)
        }
        line.drain()
    }

    private suspend fun start(join: String? = null, sendLoose: Boolean = true, losing: Int = Int.MAX_VALUE) {
        val asked = life
        state.update { it.copy(link = Link.Opening) }
        try {
            val line = ensureShop(join, sendLoose, losing) ?: return
            failures = 0
            open()
            moveWaiting(line)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            onError(e)
            Unit.ifStill(asked)
            if (join != null) {
                // The shop of before is still there and goes on.
                state.update { it.copy(link = if (live != null) Link.Opening else Link.Lost) }
                if (live != null) open()
                throw e
            }
            state.update { it.copy(link = Link.Lost) }
            later(minOf(30_000L, 1000L shl minOf(failures++, 5))) { start() }
        }
    }

    private fun open() {
        val at = shop ?: return
        live?.close()
        live = Live(at.shopId, scope, ::door, wires, now, seen, ::onPage, ::onDoor, onError).also { it.open() }
        scope.launch { try { api?.wake() } catch (e: CancellationException) { throw e } catch (_: Exception) { /* onError heard it. The door asks for the machine too. */ } }
    }

    private suspend fun door(): DoorAnswer {
        val asked = life
        try {
            return checkNotNull(api).door()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Unit.ifStill(asked)
            val over = e is Refusal && e.status in SHOP_OVER
            state.update { it.copy(link = if (over) Link.Ended else Link.Lost) }
            if (over) { live?.close(); outbox?.setOnline(false); refused() }
            throw e
        }
    }

    private fun onDoor(answer: DoorAnswer) {
        // There is no practice copy in this app. So it says why no computer is free, and never that one runs here.
        val said = if (answer.source == DoorSource.Practice) Phone(machine = Machine.Wait) else fromDoor(answer)
        val link = when (answer.source) {
            DoorSource.Practice -> if (answer.reason == "full") Link.Busy else Link.Closed
            DoorSource.OldApp -> Link.OldApp
            else -> Link.Opening
        }
        state.update { it.copy(link = link, phone = said.copy(offline = it.phone.offline, waiting = it.phone.waiting), sees = answer.source != DoorSource.Aws || answer.sees == "everything") }
        if (link == Link.Busy) later(20_000) { open() }
    }

    private fun onPage(page: Page) {
        val before = state.value
        onPageNow(page)
        val id = looked ?: return
        if (id in before.answers && id !in state.value.answers && id !in page.jobs) scope.launch { quietly { read(id) } }
    }

    private fun onPageNow(page: Page) = state.update { was ->
        // A book that went to another version can have undone an entry, so an old answer of the database counts no more.
        val answers = if (was.page != null && was.page.headRev != page.headRev) emptyMap() else was.answers.filter { (id, job) -> job.stateVersion >= (page.omitted[id] ?: 0) }
        val next = was.copy(page = page, answers = answers, link = if (page.needSnapshot) was.link else Link.Open)
        val at = next.box?.let { (_, key) -> form.fields.find { it.key == key }?.box?.at }
        next.copy(typed = if (at != null && page.screen != null) letters?.typedSoFar(page.screen, at) else null)
    }

    /**
     * First on this phone, then to the shop. So a phone that dies now has lost nothing. False = the phone is full.
     * An entry without a box that the old program needs is a mistake of the app. The form asks for it first.
     */
    fun post(new: Mine, also: Map<String, String?> = emptyMap()): Boolean {
        require(missing(new, form, program) == null) { "A box that the old program needs is empty" }
        require(new.kind == JobKind.Add || new.kind == JobKind.Edit) { "Only an entry of the form goes this way" }
        session.mine().find { it.id == new.id }?.let { old ->
            // A second tap. The same number never carries other words.
            check(old.send == new.send && old.kind == new.kind && old.row == new.row) { "Job number used again with another body" }
            return true
        }
        // A change belongs to the shop of its record, also when that shop is over. It is never typed into another one.
        val entry = new.copy(shopId = if (new.kind == JobKind.Edit) new.shopId ?: shopId else session.shop()?.shopId?.takeIf { state.value.link != Link.Ended })
        check(new.kind == JobKind.Add || entry.shopId != null && entry.shopId == shopId) { "The record is of another shop" }
        if (!session.wait(entry, also)) return false
        state.update { it.copy(mine = session.mine(), waiting = it.waiting + 1, unsent = it.unsent + if (entry.shopId != null) 1 else 0, phone = it.phone.copy(waiting = it.waiting + 1)) }
        if (addresses != null && state.value.link != Link.Ended) go()
        return true
    }

    /** The shop that this phone is in, or was in last. */
    val shopId: String? get() = session.last()?.shopId

    private fun go() { scope.launch { outbox?.let { quietly { moveWaiting(it) } } ?: start() } }

    /** The person sends an entry that stayed here, to the shop that the phone is in now. */
    fun sendHeld(id: String): Boolean {
        val here = session.shop()?.shopId ?: return false
        if (state.value.link == Link.Ended || session.waiting().none { it.id == id && it.held } || !session.give(id, here)) return false
        recount()
        go()
        return true
    }

    /** The person throws away an entry that stayed here. The app asks before this. */
    fun throwAway(id: String) { if (session.waiting().any { it.id == id && it.held }) { session.drop(id); recount() } }
    private fun recount() = counted(inLine)

    /** Asks about an entry again, with the number that it always had. */
    suspend fun ask(id: String) { if (id in state.value.tried) checkNotNull(outbox) { "The shop is over" }.setOnline(online) else read(id) }

    private suspend fun quietly(run: suspend () -> Unit) = try { run() } catch (e: CancellationException) { throw e } catch (e: Exception) { onError(e) }

    /** The work in the background: sends what waits, without a socket. True when nothing is left. */
    suspend fun sendWaiting(): Boolean {
        if (addresses == null) return true
        if (goes().isEmpty() && session.shop() == null) return true
        val line = ensureShop() ?: return true // It waits for the person, not for the network.
        moveWaiting(line)
        line.setOnline(true)
        return line.count() == 0 && goes().isEmpty()
    }

    /** How many entries have no shop yet. They go to a joined shop only when the person says so. */
    val loose get() = goes().count { it.shopId == null }

    /** Goes to the shop of an invitation. The unsent entries of the shop of before go away, so the app must have said how many (Now.unsent). */
    suspend fun join(invitation: String, sendLoose: Boolean, losing: Int = state.value.unsent) {
        life++ // An older join, or the opening of a shop, that is still on its way does not count any more.
        failures = 0
        retry?.cancel()
        start(invitation, sendLoose, losing)
    }

    suspend fun read(jobId: String) {
        val asked = life
        looked = jobId
        // The book can change while the answer is on its way. Then the answer may be about the time before, and it is asked for again.
        repeat(READS) {
            val head = state.value.page?.headRev
            val job = checkNotNull(api).readJob(jobId).ifStill(asked)
            if (state.value.page?.headRev == head) return answered(job)
        }
        throw UnclearAnswer("The book changes too fast")
    }
    suspend fun find(query: String): List<RecordRow> { checkNotNull(ensureShop()) { "The shop is over" }; return api!!.findRecords(form.id, query) }
    suspend fun previewUndo(jobId: String): UndoPreview = checkNotNull(api).previewUndo(jobId, state.value.page?.headRev ?: 0)

    private fun remember(entry: Mine) { session.remember(entry); state.update { it.copy(mine = session.mine()) } }
    fun note(entry: Mine, noted: String) { remember(entry.copy(noted = noted)); live?.send(ClientMessage("need_snapshot")) }

    suspend fun undo(preview: UndoPreview): String {
        // One number for one wish: a second tap after a lost answer asks for the same thing.
        val id = numberFor("undo", preview.previewId)
        val asked = life
        remember(Mine(id, JobKind.Undo, form.id, form.version, shopId = shop?.shopId))
        answered(api!!.requestUndo(id, preview.previewId).ifStill(asked))
        return id
    }

    /** The person looked at both and keeps their own words, over the row as it stands now. */
    suspend fun keepMine(entry: Mine): String {
        val row = checkNotNull(entry.row)
        val asked = life
        val there = checkNotNull(api!!.findRecords(entry.formId, row.key).ifStill(asked).find { it.key == row.key }) { "The record is gone" }
        val id = numberFor("keep", entry.id, "${there.rowVersion}", there.hash)
        remember(entry.copy(id = id, kind = JobKind.Edit, noted = null, taken = false, record = there, row = EditsRow(there.key, there.rowVersion, there.hash)))
        answered(api!!.keepMine(id, entry.id, there.rowVersion, there.hash).ifStill(asked))
        return id
    }

    /** Starts again after "busy", "closed" or the end of the shop. An ended shop takes its unsent entries with it, so the app asks first. */
    fun again() {
        failures = 0
        if (state.value.link != Link.Ended) return open()
        life++
        scope.launch { forgetShop(); start() }
    }

    private suspend fun forgetShop() {
        val old = session.last()
        outbox?.closeForGood()
        closeLine()
        session.forgetShop()
        state.value = Now(Link.Resting, waiting = goes().size, held = session.waiting().count { it.held }, phone = Phone(offline = !online, waiting = goes().size), mine = session.mine())
        if (old != null) withContext(disk) { stores(old.shopId).forget() }
    }

    /** Ends the shop at the database first. Only when it said yes is everything on this phone taken away. */
    suspend fun deleteAccount(forget: suspend () -> Unit) {
        life++ // A join or an opening that is still on its way brings nothing back.
        val at = session.shop()
        if (at != null && addresses != null) try {
            (api ?: Backend(addresses, http, scope, DoorRequest(CONTRACT_VERSION, at.shopId, at.guestCredential), onError)).endGuestSession()
        } catch (e: Refusal) {
            if (e.status !in SHOP_OVER) throw e // A shop that is already over cannot be ended, and that keeps nothing on this phone.
        }
        life++
        outbox?.closeForGood()
        closeLine()
        session.clear()
        forget()
        state.value = Now(if (addresses == null) Link.Off else Link.Resting, phone = Phone(offline = !online))
    }

    fun close() { life++; closeLine() }

    private fun closeLine() {
        retry?.cancel()
        api?.stopWakes()
        live?.close()
        outbox?.close()
        live = null; outbox = null; api = null; shop = null
    }
}

/** The same wish always gets the same number. */
private fun numberFor(vararg wish: String) = java.util.UUID.nameUUIDFromBytes(wish.joinToString("") { "${it.length}:$it" }.encodeToByteArray()).toString()
