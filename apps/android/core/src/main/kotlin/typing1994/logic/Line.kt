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
interface Keep { fun get(name: String): String?; fun set(name: String, value: String): Boolean; fun remove(name: String); fun clear() }

private const val LAST_JOBS = 12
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
        val at = last()?.takeIf { Instant.parse(it.endsAt).toEpochMilli() > now() } ?: return null
        // A key that cannot be opened any more is the end of this shop for this phone. The person is told, as with every end.
        val key = opened?.takeIf { it.first == at.guestCredential }?.second ?: safe.open(at.guestCredential)?.also { opened = at.guestCredential to it } ?: return null
        return at.copy(guestCredential = key)
    }
    /** The system's safe is slow, so it opens each key once. */
    private var opened: Pair<String, String>? = null
    fun keepShop(shop: GuestShop) = safe.seal(shop.guestCredential)?.let { write("shop", GuestShop.serializer(), shop.copy(guestCredential = it)) } == true

    /** True for the shop of somebody else, that this phone joined with an invitation. The form says so all the time. */
    fun joined(): Boolean = last()?.let { it.shopId == read("joined", String.serializer()) } == true
    fun markJoined(shopId: String) = write("joined", String.serializer(), shopId)
    /** A shop has no name in the contract. The start of its number tells two shops apart. */
    fun shopName(): String? = last()?.shopId?.take(4)?.uppercase()

    /** The shop goes, and with it everything that was written for it. Entries without a shop stay. */
    fun forgetShop() {
        val id = last()?.shopId ?: return
        keep.remove("shop")
        opened = null
        keep.remove("joined")
        write("waiting", ListSerializer(Mine.serializer()), waiting().filter { it.shopId != id })
        write("mine", ListSerializer(Mine.serializer()), waiting().filter { it.shopId == null }.reversed())
    }

    /** What the person decided about entries that had no shop yet, before they went to the shop of somebody else. */
    fun decideLoose(shopId: String, send: Boolean) {
        val kept = if (send) waiting().map { if (it.shopId == null) it.copy(shopId = shopId) else it } else waiting().filter { it.shopId != null }
        write("waiting", ListSerializer(Mine.serializer()), kept)
        write("mine", ListSerializer(Mine.serializer()), if (send) mine().map { if (it.shopId == null) it.copy(shopId = shopId) else it } else mine().filter { it.shopId != null })
    }

    /** Entries that no shop has yet. */
    fun waiting(): List<Mine> = read("waiting", ListSerializer(Mine.serializer())).orEmpty()
    /** False when the phone is full. Then the app must not promise that the entry is kept. */
    fun wait(entry: Mine) = write("waiting", ListSerializer(Mine.serializer()), waiting().filter { it.id != entry.id } + entry)
    fun sent(id: String) = write("waiting", ListSerializer(Mine.serializer()), waiting().filter { it.id != id })

    /** The last jobs of this phone in its present shop, the newest first. */
    fun mine(): List<Mine> = read("mine", ListSerializer(Mine.serializer())).orEmpty()
    fun remember(entry: Mine) = write("mine", ListSerializer(Mine.serializer()), (listOf(entry) + mine().filter { it.id != entry.id }).take(LAST_JOBS))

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
    /** Entries that are only on this phone. */
    val waiting: Int = 0,
    /** Those of them that belong to the present shop, and are lost when the phone leaves it. */
    val unsent: Int = 0,
    val mine: List<Mine> = emptyList(),
    /** False when this phone may not see the old screen. */
    val sees: Boolean = true,
    /** The letters that stand in the box being typed now, read from the old screen. */
    val typed: String? = null,
) {
    /** What the machine says goes before what the database once answered. */
    fun job(id: String): JobInSnapshot? = page?.jobs?.get(id) ?: answers[id]
    fun phases(id: String): Map<String, BoxPhase> = page?.boxes?.get(id).orEmpty()

    /** The page with the database's own answers put in, for a job that the machine has not spoken about. */
    fun whole(): Page = (page ?: Page("")).let { p -> p.copy(jobs = answers + p.jobs) }

    /** The box that the machine types into at this moment, and the job it is for. */
    val box: Pair<String, String>?
        get() = page?.takeIf { !it.needSnapshot }?.let { p ->
            p.boxes.firstNotNullOfOrNull { (id, boxes) ->
                if (p.jobs[id]?.state != JobState.Typing) null else boxes.entries.lastOrNull { it.value == BoxPhase.Started }?.let { id to it.key }
            }
        }
}

/** What the phone says about one entry, with the reason why it still waits. Only the store and the database's own answers decide it. */
data class Said(val status: Status, val link: Link, val ended: Boolean)
fun Now.said(id: String): Said {
    val status = says(whole(), id, phone)
    val settled = job(id)?.state?.settled == true
    val ended = link == Link.Ended
    return if (!settled && (id in failed || ended)) Said(status.copy(say = Say.Dropped, line = null), link, ended) else Said(status, link, ended)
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
    private val state = MutableStateFlow(Now(if (addresses == null) Link.Off else Link.Resting, shopName = session.shopName(), joined = session.joined(), waiting = session.waiting().size, phone = Phone(waiting = session.waiting().size), mine = session.mine()))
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

    private fun answered(job: JobInSnapshot) = state.update { it.copy(answers = it.answers + (job.id to job)) }
    /** The entry that goes from the waiting list into the line now. For a moment it is in both, and it is still one entry. */
    private var moving: String? = null
    private fun counted(inOutbox: Int) {
        val all = session.waiting().filter { it.id != moving }
        val here = session.last()?.shopId
        val n = inOutbox + all.size
        state.update { it.copy(waiting = n, unsent = inOutbox + all.count { e -> e.shopId != null && e.shopId == here }, phone = it.phone.copy(waiting = n), mine = session.mine()) }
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
    private suspend fun ensureShop(join: String? = null, sendLoose: Boolean = true): Outbox? {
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
            if (kept == null) session.forgetShop()
            // First the mark, so that the phone never shows a joined shop as its own.
            check((join == null || session.markJoined(open.shopId)) && session.keepShop(open)) { "The phone is full" }
            if (join != null) session.decideLoose(open.shopId, sendLoose)
            closeLine()
            api = client
            shop = open
            val store = stores(open.shopId)
            val line = Outbox(Delivery(open.shopId, client::addJob, client::readJob), store, scope, online, disk, onChange = { n, answer ->
                counted(n)
                answer?.let(::answered)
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

    private suspend fun refused() {
        val from = outbox ?: return
        val all = from.failed()
        if (from !== outbox) return
        val failed = all.mapNotNull { f -> runCatching { Contract.json.parseToJsonElement(f.body).jsonObject.getValue("id").jsonPrimitive.content }.getOrNull()?.let { it to f.reason } }.toMap()
        val never = session.mine().filter { missing(it, form, program) != null }.associate { it.id to INCOMPLETE }
        state.update { it.copy(failed = never + failed) }
    }

    /**
     * Entries that wait beside the line go into it, with the number they always had. One that was written before there was a shop goes
     * by itself only into the shop that this phone opened for it. For the shop of somebody else decideLoose asked the person before.
     */
    private suspend fun moveWaiting(line: Outbox) {
        val asked = life
        val here = checkNotNull(shop).shopId
        for (entry in session.waiting()) {
            if (entry.shopId != null && entry.shopId != here) continue
            // The old program would stop at an empty box that it needs. So it is never asked, and the person sees that nothing was typed.
            if (missing(entry, form, program) != null) {
                session.remember(entry.copy(shopId = here))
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
                session.remember(entry.copy(shopId = here))
                session.sent(entry.id)
            } finally { moving = null }
            counted(line.count())
            Unit.ifStill(asked)
        }
        line.drain()
    }

    private suspend fun start(join: String? = null, sendLoose: Boolean = true) {
        val asked = life
        state.update { it.copy(link = Link.Opening) }
        try {
            val line = ensureShop(join, sendLoose) ?: return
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
            val over = e is Refusal && e.status in setOf(401, 403, 404, 410)
            state.update { it.copy(link = if (over) Link.Ended else Link.Lost) }
            if (over) { live?.close(); outbox?.setOnline(false) }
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

    private fun onPage(page: Page) = state.update { was ->
        // A book that went to another version can have undone an entry, so an old answer of the database counts no more.
        val answers = if (was.page != null && was.page.headRev != page.headRev) emptyMap() else was.answers
        val next = was.copy(page = page, answers = answers, link = if (page.needSnapshot) was.link else Link.Open)
        val at = next.box?.let { (_, key) -> form.fields.find { it.key == key }?.box?.at }
        next.copy(typed = if (at != null && page.screen != null) letters?.typedSoFar(page.screen, at) else null)
    }

    /**
     * First on this phone, then to the shop. So a phone that dies now has lost nothing. False = the phone is full.
     * An entry without a box that the old program needs is a mistake of the app. The form asks for it first.
     */
    fun post(new: Mine): Boolean {
        require(missing(new, form, program) == null) { "A box that the old program needs is empty" }
        val entry = new.copy(shopId = session.shop()?.shopId?.takeIf { state.value.link != Link.Ended })
        session.remember(entry)
        val kept = session.wait(entry)
        state.update { it.copy(mine = session.mine(), waiting = it.waiting + 1, unsent = it.unsent + if (entry.shopId != null) 1 else 0, phone = it.phone.copy(waiting = it.waiting + 1)) }
        if (kept && addresses != null && state.value.link != Link.Ended) scope.launch { outbox?.let { quietly { moveWaiting(it) } } ?: start() }
        return kept
    }

    private suspend fun quietly(run: suspend () -> Unit) = try { run() } catch (e: CancellationException) { throw e } catch (e: Exception) { onError(e) }

    /** The work in the background: sends what waits, without a socket. True when nothing is left. */
    suspend fun sendWaiting(): Boolean {
        if (addresses == null) return true
        if (session.waiting().isEmpty() && session.shop() == null) return true
        val line = ensureShop() ?: return true // It waits for the person, not for the network.
        moveWaiting(line)
        line.setOnline(true)
        return line.count() == 0 && session.waiting().isEmpty()
    }

    /** How many entries have no shop yet. They go to a joined shop only when the person says so. */
    val loose get() = session.waiting().count { it.shopId == null }

    /** Goes to the shop of an invitation. The unsent entries of the shop of before go away, so the app must have said how many (Now.unsent). */
    suspend fun join(invitation: String, sendLoose: Boolean) {
        life++ // An older join, or the opening of a shop, that is still on its way does not count any more.
        failures = 0
        retry?.cancel()
        start(invitation, sendLoose)
    }

    suspend fun read(jobId: String) { val asked = life; answered(checkNotNull(api).readJob(jobId).ifStill(asked)) }
    suspend fun find(query: String): List<RecordRow> { checkNotNull(ensureShop()) { "The shop is over" }; return api!!.findRecords(form.id, query) }
    suspend fun previewUndo(jobId: String): UndoPreview = checkNotNull(api).previewUndo(jobId, state.value.page?.headRev ?: 0)

    private fun remember(entry: Mine) { session.remember(entry); state.update { it.copy(mine = session.mine()) } }
    fun note(entry: Mine, noted: String) { remember(entry.copy(noted = noted)); live?.send(ClientMessage("need_snapshot")) }

    suspend fun undo(preview: UndoPreview): String {
        val id = newId()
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
        val id = newId()
        remember(entry.copy(id = id, kind = JobKind.Edit, noted = null, row = EditsRow(there.key, there.rowVersion, there.hash)))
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
        state.value = Now(Link.Resting, waiting = session.waiting().size, phone = Phone(offline = !online, waiting = session.waiting().size), mine = session.mine())
        if (old != null) withContext(disk) { stores(old.shopId).forget() }
    }

    /** Ends the shop at the database first. Only when it said yes is everything on this phone taken away. */
    suspend fun deleteAccount(forget: suspend () -> Unit) {
        life++ // A join or an opening that is still on its way brings nothing back.
        val at = session.shop()
        if (at != null && addresses != null) (api ?: Backend(addresses, http, scope, DoorRequest(CONTRACT_VERSION, at.shopId, at.guestCredential), onError)).endGuestSession()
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
