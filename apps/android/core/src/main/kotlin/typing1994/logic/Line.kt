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
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import typing1994.contract.*

/** Small things that outlive the app. set is false when the phone is full. */
interface Keep { fun get(name: String): String?; fun set(name: String, value: String): Boolean; fun remove(name: String); fun clear() }

private const val LAST_JOBS = 12

class Session(private val keep: Keep, private val now: () -> Long, newId: () -> String) {
    private fun <T> read(name: String, type: KSerializer<T>): T? = keep.get(name)?.let { runCatching { Contract.json.decodeFromString(type, it) }.getOrNull() }
    private fun <T> write(name: String, type: KSerializer<T>, value: T) = keep.set(name, Contract.json.encodeToString(type, value))

    val deviceId: String = read("device", String.serializer()) ?: newId().also { write("device", String.serializer(), it) }

    /** The person's own copy of the shop, while it still runs. */
    fun shop(): GuestShop? = read("shop", GuestShop.serializer())?.takeIf { Instant.parse(it.endsAt).toEpochMilli() > now() }
    fun keepShop(shop: GuestShop) = write("shop", GuestShop.serializer(), shop)
    fun forgetShop() = keep.remove("shop")

    /** Entries that no shop has yet. */
    fun waiting(): List<Mine> = read("waiting", ListSerializer(Mine.serializer())).orEmpty()
    /** False when the phone is full. Then the app must not promise that the entry is kept. */
    fun wait(entry: Mine) = write("waiting", ListSerializer(Mine.serializer()), waiting().filter { it.id != entry.id } + entry)
    fun sent(id: String) = write("waiting", ListSerializer(Mine.serializer()), waiting().filter { it.id != id })

    /** The last jobs of this phone, the newest first. */
    fun mine(): List<Mine> = read("mine", ListSerializer(Mine.serializer())).orEmpty()
    fun remember(entry: Mine) = write("mine", ListSerializer(Mine.serializer()), (listOf(entry) + mine().filter { it.id != entry.id }).take(LAST_JOBS))
}

enum class Link {
    /** This build has no address of an old computer. */
    Off, Resting, Opening, Open, Lost, Ended, Busy, Closed, OldApp
}

/** Everything the app knows about the old computer, in one place. Line writes it, the screens only read it. */
data class Now(
    val link: Link,
    val shop: Boolean = false,
    val page: Page? = null,
    /** Answers of the database about jobs that the machine did not speak about yet. */
    val answers: Map<String, JobInSnapshot> = emptyMap(),
    val phone: Phone = Phone(),
    /** Entries that the shop refused to take at all, with its code. They were never typed. */
    val failed: Map<String, String> = emptyMap(),
    /** Entries that are only on this phone. */
    val waiting: Int = 0,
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

private const val ENDED = "SHOP_ENDED"

/** What the phone says about one entry, with the reason why it still waits. Only the store and the database's own answers decide it. */
data class Said(val status: Status, val link: Link, val ended: Boolean)
fun Now.said(id: String): Said {
    val status = says(whole(), id, phone)
    val settled = job(id)?.state?.settled == true
    val ended = link == Link.Ended && phone.waiting == 0 || failed[id] == ENDED
    return if (!settled && (id in failed || ended)) Said(status.copy(say = Say.Dropped, line = null), link, ended) else Said(status, link, ended)
}

class Line(
    private val addresses: Addresses?,
    private val session: Session,
    private val form: Form,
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
    private val state = MutableStateFlow(Now(if (addresses == null) Link.Off else Link.Resting, waiting = session.waiting().size, phone = Phone(waiting = session.waiting().size), mine = session.mine()))
    val news: StateFlow<Now> = state.asStateFlow()

    private var api: Backend? = null
    private var shop: GuestShop? = null
    private var live: Live? = null
    private var outbox: Outbox? = null
    private var online = true
    private var failures = 0
    private var retry: kotlinx.coroutines.Job? = null
    private val opening = Mutex()
    /** Goes up when the person deletes everything. What was asked before may not write any more. */
    private var life = 0
    private fun <T> T.ifStill(asked: Int): T { if (asked != life) throw CancellationException("Everything was deleted"); return this }

    private fun answered(job: JobInSnapshot) = state.update { it.copy(answers = it.answers + (job.id to job)) }
    private fun counted(inOutbox: Int) = (inOutbox + session.waiting().size).let { n -> state.update { it.copy(waiting = n, phone = it.phone.copy(waiting = n)) } }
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
            outbox?.setOnline(value)
            if (value && addresses != null && (live == null || state.value.link == Link.Lost)) { failures = 0; if (live == null) start() else live?.open() }
        }
    }

    /** The shop, from the disk or a new one, with its line. Used by the open app and by the work in the background. */
    private suspend fun ensureShop(join: String? = null): Outbox = opening.withLock {
        outbox?.takeIf { join == null }?.let { return it }
        val at = checkNotNull(addresses)
        val kept = if (join == null) session.shop() else null
        val client = Backend(at, http, scope, kept?.let { DoorRequest(CONTRACT_VERSION, it.shopId, it.guestCredential) }, onError)
        val asked = life
        val open = (kept ?: if (join == null) client.openGuestShop() else client.joinShop(join)).ifStill(asked)
        check(session.keepShop(open)) { "The phone is full" }
        close()
        api = client
        shop = open
        val store = stores(open.shopId)
        store.endOthers(ENDED)
        val line = Outbox(Delivery(open.shopId, client::addJob, client::readJob), store, scope, online, disk, onChange = { n, answer ->
            counted(n)
            answer?.let(::answered)
            scope.launch { refused() }
        }, onError = onError)
        outbox = line
        state.update { it.copy(shop = true, page = null, answers = emptyMap()) }
        counted(line.count())
        refused()
        line
    }

    private suspend fun refused() {
        val all = outbox?.failed().orEmpty()
        if (outbox == null) return
        val failed = all.mapNotNull { f -> runCatching { Contract.json.parseToJsonElement(f.body).jsonObject.getValue("id").jsonPrimitive.content }.getOrNull()?.let { it to f.reason } }.toMap()
        state.update { it.copy(failed = failed) }
    }

    /** Entries that were written before there was a shop. The same number goes with them. */
    private suspend fun moveWaiting(line: Outbox) {
        val asked = life
        for (entry in session.waiting()) {
            line.keep(bodyOf(entry, shop!!.shopId, session.deviceId))
            Unit.ifStill(asked)
            session.sent(entry.id)
            counted(line.count())
        }
        line.drain()
    }

    private suspend fun start(join: String? = null) {
        state.update { it.copy(link = Link.Opening) }
        try {
            val line = ensureShop(join)
            failures = 0
            open()
            moveWaiting(line)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            onError(e)
            state.update { it.copy(link = Link.Lost) }
            if (join != null) throw e
            later(minOf(30_000L, 1000L shl minOf(failures++, 5))) { start() }
        }
    }

    private fun open() {
        val at = shop ?: return
        live?.close()
        live = Live(at.shopId, scope, ::door, wires, now, seen, ::onPage, ::onDoor, onError).also { it.open() }
        scope.launch { try { api?.wake() } catch (e: CancellationException) { throw e } catch (_: Exception) { /* onError heard it. The door asks for the machine too. */ } }
    }

    private suspend fun door(): DoorAnswer = try {
        api!!.door()
    } catch (e: Refusal) {
        if (e.status in setOf(401, 403, 404, 410)) { live?.close(); state.update { it.copy(link = Link.Ended) } } else state.update { it.copy(link = Link.Lost) }
        throw e
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        state.update { it.copy(link = Link.Lost) }
        throw e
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

    /** First on this phone, then to the shop. So a phone that dies now has lost nothing. False = the phone is full. */
    fun post(entry: Mine): Boolean {
        session.remember(entry)
        val kept = session.wait(entry)
        state.update { it.copy(mine = session.mine(), waiting = it.waiting + 1, phone = it.phone.copy(waiting = it.waiting + 1)) }
        if (kept && addresses != null) scope.launch { outbox?.let { quietly { moveWaiting(it) } } ?: start() }
        return kept
    }

    private suspend fun quietly(run: suspend () -> Unit) = try { run() } catch (e: CancellationException) { throw e } catch (e: Exception) { onError(e) }

    /** The work in the background: sends what waits, without a socket. True when nothing is left. */
    suspend fun sendWaiting(): Boolean {
        if (addresses == null) return true
        if (session.waiting().isEmpty() && session.shop() == null) return true
        val line = ensureShop()
        moveWaiting(line)
        line.setOnline(true)
        return line.count() == 0 && session.waiting().isEmpty()
    }

    suspend fun join(invitation: String) { failures = 0; start(invitation) }
    suspend fun read(jobId: String) { val asked = life; answered(checkNotNull(api).readJob(jobId).ifStill(asked)) }
    suspend fun find(query: String): List<RecordRow> { ensureShop(); return api!!.findRecords(form.id, query) }
    suspend fun previewUndo(jobId: String): UndoPreview = checkNotNull(api).previewUndo(jobId, state.value.page?.headRev ?: 0)

    private fun remember(entry: Mine) { session.remember(entry); state.update { it.copy(mine = session.mine()) } }
    fun note(entry: Mine, noted: String) { remember(entry.copy(noted = noted)); live?.send(ClientMessage("need_snapshot")) }

    suspend fun undo(preview: UndoPreview): String {
        val id = newId()
        val asked = life
        remember(Mine(id, JobKind.Undo, form.id, form.version))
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

    /** Starts again after "busy", "closed" or the end of the shop. */
    fun again() {
        failures = 0
        if (state.value.link == Link.Ended) { session.forgetShop(); close(); state.update { it.copy(page = null, answers = emptyMap()) }; scope.launch { start() } } else open()
    }

    /** Ends the shop at the database first. Only when it said yes is everything on this phone taken away. */
    suspend fun deleteAccount(forget: () -> Unit) {
        if (session.shop() != null) { ensureShop(); api!!.endGuestSession() }
        life++
        outbox?.closeForGood()
        close()
        forget()
        state.value = Now(if (addresses == null) Link.Off else Link.Resting)
    }

    fun close() {
        retry?.cancel()
        api?.stopWakes()
        live?.close()
        outbox?.close()
        live = null; outbox = null; api = null; shop = null
    }
}
