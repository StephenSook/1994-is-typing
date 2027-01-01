// The line to the old computer: the person's shop, the door, the socket and the entries that go out.
// It writes what it hears into the one state of the app and invents nothing. The same rules as apps/web/src/app/line.ts.
package typing1994.logic

import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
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
import typing1994.contract.*

private const val READS = 4
/** How long after a question that got no answer it is asked again. */
private const val ASK_AGAIN = 9_000L

enum class Link {
    /** This build has no address of an old computer. */
    Off, Resting, Opening, Open, Lost, Ended, Busy, Closed, OldApp
}

/** One row of a search, with the shop where it was found. The same key is somebody else in another shop. */
data class Found(val row: RecordRow, val shopId: String, /** The time of the phone in this shop when it was asked for (Now.turn). */ val turn: Int)

/** Everything the app knows about the old computer, in one place. Line writes it, the screens only read it. */
data class Now(
    val link: Link,
    val shop: Boolean = false,
    /** The shop that this phone is in, or was in last. */
    val shopId: String? = null,
    /** Its short name, and whether it is the shop of somebody else. */
    val shopName: String? = null,
    val joined: Boolean = false,
    val page: Page? = null,
    /** Answers of the database about jobs that the machine did not speak about yet. */
    val answers: Map<String, JobInSnapshot> = emptyMap(),
    val phone: Phone = Phone(),
    /** Entries that the shop refused to take at all, with its code. They were never typed. */
    val failed: Map<String, String> = emptyMap(),
    /** Entries that stand in the line of this shop, each with how far it is. */
    val line: Map<String, Step> = emptyMap(),
    /** Entries that are in no line yet. */
    val beside: Set<String> = emptySet(),
    /** Entries that never left this phone and go out by themselves. */
    val waiting: Int = 0,
    /** These, and the ones that went out and have no answer yet. As long as there is one, the line has something to do. */
    val unanswered: Int = 0,
    /** Entries that stay on this phone until the person sends them or throws them away. */
    val held: Int = 0,
    /** Entries that have no shop yet. They go to a joined shop only when the person says so. */
    val loose: Int = 0,
    /** What goes away when the phone leaves this shop, and what with "delete everything". Null = it cannot be counted, and then nothing may go. */
    val stake: Stake? = Stake(),
    val everything: Stake? = Stake(),
    val mine: List<Mine> = emptyList(),
    /** False when this phone may not see the old screen. */
    val sees: Boolean = true,
    /** The letters that stand in the box being typed now, read from the old screen. */
    val typed: String? = null,
    /** Saved entries of which the shop says that it does not know their number. Only a word from after the question brings Saved back. */
    val gone: Map<String, Gone> = emptyMap(),
    /** Saved entries of which a late answer said something else. Only an answer to a newer question brings Saved back. */
    val doubted: Set<String> = emptySet(),
    /** Goes up when this phone goes into a shop or out of one, when its shop is over, and when this person may see more or less than before. */
    val turn: Int = 0,
) {
    /** The picture and the version that were known when the shop said so. */
    data class Gone(val picture: Long, val version: Long)
    /** What is known about one job. This is the only place that decides it: the form, the list, the history and the lock screen all ask here. */
    private sealed interface Known
    /** The machine or the database speaks for it now. */
    private data class Present(val job: JobInSnapshot) : Known
    /** It was so once. Nobody can say at this moment whether it still is. */
    private data class Past(val job: JobInSnapshot, val at: Long?) : Known

    /** The word of the machine and that of the database as one. Only what was said under the rights of now is still there. */
    private fun live(id: String): JobInSnapshot? = page?.jobs?.get(id).let { said -> answers[id]?.let { latest(said, it) } ?: said }
    /** May this row still be shown? The same key is somebody else in another shop, and what was found before this person's rights changed can hold what they may no longer see. */
    fun shows(found: Found) = found.shopId == shopId && found.turn == turn
    /** The highest version of a job that this phone ever heard of, also when nothing says so any more. */
    internal fun highest(id: String): Long = maxOf(page?.omitted?.get(id) ?: 0, page?.proofs?.version(id) ?: 0, mine.find { it.id == id }?.mark?.version ?: 0)
    private fun known(id: String): Known? {
        val entry = mine.find { it.id == id }
        // What this shop says under the same number is about its own entry, never about one of another shop.
        if (entry?.shopId != null && entry.shopId != shopId) return entry.last?.let { Past(it, entry.lastAt) }
        val live = live(id)
        if (live != null && live.stateVersion >= highest(id)) {
            // Two different things were said under this version, perhaps before the app was closed. Only a higher one can settle it.
            if (listOf(entry?.mark, page?.proofs?.marks?.get(id)).any { it?.torn == true && it.version == live.stateVersion }) return Present(neither(live))
            val job = live.believed(entry)
            val open = live.state == JobState.Saved && live.proof(entry, page?.headRev) == Proof.Open
            // A book that this phone has not seen can have undone it.
            return if (open || job.state == JobState.Saved && (page?.needSnapshot != false || link == Link.Ended || id in gone || id in doubted)) Past(job, entry?.lastAt) else Present(job)
        }
        return entry?.last?.let { Past(it, entry.lastAt) }
    }

    /** What a late answer says can only take Saved away. */
    internal fun isShaken(late: JobInSnapshot): Boolean {
        val said = known(late.id).let { (it as? Present)?.job ?: (it as? Past)?.job }
        val marks = listOfNotNull(mine.find { it.id == late.id }?.mark, page?.proofs?.marks?.get(late.id))
        return said?.state == JobState.Saved && marks.isNotEmpty() && marks.all { Proofs.speaksAgainst(it, late) }
    }

    /** Nothing of it is in the book, or can still get there. */
    internal fun isOut(id: String): Boolean = when (val known = known(id)) {
        is Present -> known.job.state.isNotIn
        is Past -> known.job.state.isNotIn
        // Refused by the shop, or its shop was over before it went out.
        null -> surelyOver(id)
    }

    /** One job as it is now, as far as its own evidence agrees with the entry that this phone sent. */
    fun job(id: String): JobInSnapshot? = (known(id) as? Present)?.job
    fun phases(id: String): Map<String, BoxPhase> = page?.boxes?.get(id).orEmpty()

    /** The one thing to say about an entry. */
    fun said(id: String): Said = tell(id).copy(kind = mine.find { it.id == id }?.kind)
    private fun tell(id: String): Said {
        val entry = mine.find { it.id == id }
        val known = known(id)
        val job = (known as? Present)?.job
        val past = known as? Past
        val ended = link == Link.Ended
        val went = line[id]?.wentOut == true
        // The others wait on this phone. This one does not when it went out, or when the shop has spoken about it.
        val phone = if (went || id !in line && entry?.known == true) phone.copy(waiting = 0) else phone
        fun say(say: Say, asks: Boolean = false, sent: Boolean = false) = Said(Status(say, phone.offline, phone.waiting), link, ended, asks, sent = sent)
        if (entry?.held == true) return say(Say.WaitingOnPhone).let { it.copy(status = it.status.copy(waiting = 1)) }
        // The shop calls it saved, and its receipt does not hold these words.
        if (job?.state == JobState.Unsure && live(id)?.state == JobState.Saved) return say(Say.Unsure, asks = !ended)
        // It was saved once, and now the shop does not know its number. Nobody can say what is in the book.
        if (id in gone && (job ?: past?.job)?.state == JobState.Saved) return say(Say.Unsure, asks = !ended)
        if ((job ?: past?.job)?.state?.settled != true) {
            if (id in failed) return say(Say.Dropped)
            // It was asked for, and the answer got lost.
            if (known == null && entry != null && !entry.known && id !in line && id !in beside) return say(Say.Unsure, asks = !ended, sent = true)
            // An entry that went out can stand in the file, also when nobody can be asked any more.
            if (ended && (known != null || entry?.known == true || went)) return say(Say.Unsure)
            if (ended && (id in line || entry?.shopId != null)) return say(Say.Dropped)
            // It went out and no answer came. While that answer can still come there is nothing for the person to do.
            if (known == null && went && phone.machine != Machine.OldApp) return say(Say.Unsure, asks = line[id] != Step.Sent, sent = true)
        }
        // What was proven stays what it is while only the connection is new, the phone is offline or the shop is over. The line speaks for itself.
        // A word that got lost is something else: it can have said anything.
        if (job != null && job.state.settled && page?.needSnapshot == false) {
            val open = says(page.copy(jobs = page.jobs + (id to job), power = Power.On), id, Phone(machine = Machine.Aws))
            if (open.say != Say.Refreshing) return Said(open.copy(offline = phone.offline, waiting = phone.waiting), link, ended)
        }
        val before = past?.job?.state
        if ((before == JobState.Saved && entry?.proven != null || before == JobState.Undone) && (ended || id !in doubted && page?.needSnapshot != false && page?.doubt != true))
            return say(if (before == JobState.Saved) Say.Saved else Say.Undone).copy(before = before, at = entry?.proven ?: past.at)
        val status = says((page ?: Page("")).let { p -> p.copy(jobs = if (job == null) p.jobs - id else p.jobs + (id to job)) }, id, phone)
        // What was known is never said as the state of now.
        if (past != null && (ended || status.say in setOf(Say.Refreshing, Say.Offline, Say.Idle)))
            return say(if (status.say == Say.Offline) Say.Offline else Say.Refreshing).copy(before = past.job.state.takeIf { ended && it.settled }, at = past.at)
        return Said(status, link, ended)
    }
    /** Nothing of it can stand in the book, so its words may be used for another entry: it was refused, or it left the line before its turn. */
    fun surelyOver(id: String): Boolean = said(id).status.say.let { it == Say.Refused || it == Say.Dropped }
    /** The wish to take this entry back that went out, when the shop did not say no to it. */
    fun undoOf(id: String): Mine? = mine.find { it.kind == JobKind.Undo && it.over == id && it.last?.state?.isNotIn != true }

    /** The box that the machine types into at this moment, and the job it is for. */
    val box: Pair<String, String>?
        get() = page?.takeIf { !it.needSnapshot }?.let { p ->
            p.boxes.firstNotNullOfOrNull { (id, boxes) ->
                if (p.jobs[id]?.state != JobState.Typing) null else boxes.entries.lastOrNull { it.value == BoxPhase.Started }?.let { id to it.key }
            }
        }
}

/** What the phone says about one entry, with the reason why it still waits. */
data class Said(
    val status: Status, val link: Link, val ended: Boolean,
    /** Nobody knows yet, and the shop can be asked again. */
    val asks: Boolean = false,
    /** The last thing a shop that is over said, and when. It is only shown with that time. */
    val before: JobState? = null, val at: Long? = null, val kind: JobKind? = null,
    /** It went out, and the shop never said a word about it. */
    val sent: Boolean = false,
)

class Line(
    private val addresses: Addresses?,
    private val session: Session,
    private val form: Form,
    private val program: Program,
    private val scope: CoroutineScope,
    private val http: Http,
    private val wires: Wires,
    private val now: () -> Long,
    private val newId: () -> String,
    private val seen: () -> Boolean = { true },
    private val letters: OldLetters? = null,
    private val disk: CoroutineDispatcher = Dispatchers.IO,
    private val onError: (Exception) -> Unit = {},
    /** Counts on whatever somebody does to the clock on the wall. */
    private val steady: () -> Long = now,
) {
    private val state = MutableStateFlow(Now(if (addresses == null) Link.Off else Link.Resting))
    val news: StateFlow<Now> = state.asStateFlow()

    /** The shop of the words that stand in the open form and nobody saved. A full phone has them nowhere else. */
    var inForm: () -> String? = { null }
    /** Called at the moment when what came out of the book has to go, so that the form lets go of it too. raised = the rights of this person went up, and the record can be read again. */
    var onLetGo: (raised: Boolean) -> Unit = {}

    private var api: Backend? = null
    private var shop: GuestShop? = null
    private var live: Live? = null
    private var outbox: Outbox? = null
    private var online = true
    private var deleting = false
    /** Nothing goes out while the phone is offline, or while the person deletes everything. */
    private val mayGoOut get() = online && !deleting
    private var failures = 0
    private var retry: kotlinx.coroutines.Job? = null
    private val opening = Mutex()
    /** Goes up when the person deletes everything or goes to another shop. What was asked before that may not write any more. */
    private var life = 0
    private fun <T> T.ifStill(asked: Int): T { if (asked != life) throw CancellationException("Another shop, or none"); return this }

    /** What the door of this shop said last about the right to see. Null = it said nothing yet. */
    private var mayLook: Boolean? = null
    /** Entries that are asked about again at the first picture, because what was known of them had to go. */
    private val again = mutableSetOf<String>()

    /**
     * The one place that lets go of what was shown: pictures, answers, previews, and what the kept entries hold of the book.
     * raised = the rights of this person went up, and the picture of now was made under the new ones, so that one stays.
     */
    private fun letGo(raised: Boolean = false) {
        stopUndo()
        state.update { it.copy(turn = it.turn + 1, page = if (raised) it.page else it.page?.emptied(it.answers), answers = emptyMap(), typed = null, mine = it.mine.map(Mine::letGo)) }
        unwritten.replaceAll { _, entry -> entry.letGo() }
        onLetGo(raised)
        wipe()
    }
    /** The highest number of this person's rights in this shop that was ever named, also before the app was closed. Nothing said under a lower one counts. */
    private var rights = 0L
    /** The same for the disk. It goes up only after the wipe worked. A full phone owes it: no read shows those boxes, and every picture tries again. */
    private var wiped = 0L
    private fun wipe() { try { session.letGo(shop?.shopId, rights); wiped = rights } catch (e: NoRoom) { onError(e) } }
    /** The rights of this person went up, so what was read before can hold what they may no longer see. */
    private fun raise(to: Long) {
        rights = to
        state.update { it.copy(page = it.page?.raised(to), answers = emptyMap()) }
        live?.raise(to)
        letGo(raised = true)
    }
    /** The one gate for every answer of the database, before anything of it is shown or written. Under lower rights it does not count. Higher ones first take away what was read before. */
    private fun counts(job: JobInSnapshot, at: String): JobInSnapshot {
        if (at != shop?.shopId) return job
        if (job.rights < rights) throw UnclearAnswer("From before the rights of this person changed")
        if (job.rights > rights) raise(job.rights)
        words.one(job.id)
        return job
    }
    /** The same for a question that goes out now. An answer whose receipt nobody can read stays unclear, but the version and the state that it names are kept. */
    private suspend fun counts(at: String, ask: suspend () -> JobInSnapshot): JobInSnapshot = try { counts(ask(), at) } catch (e: DamagedAnswer) { noted(counts(e.job, at), at); throw e }
    /** An answer that came after a newer word. It gives nothing. Higher rights count all the same, and what it knows better takes Saved away until the next answer. */
    private fun late(job: JobInSnapshot, at: String) {
        if (at != shop?.shopId || state.value.link == Link.Ended || job.rights < rights) return
        if (job.rights > rights) raise(job.rights)
        if (state.value.isShaken(job)) state.update { it.copy(doubted = it.doubted + job.id) }
    }
    private fun noted(job: JobInSnapshot, at: String) {
        if (at != shop?.shopId || state.value.link == Link.Ended) return
        state.update { it.copy(doubted = it.doubted - job.id) }
        state.value.page?.proofs?.let { book -> state.update { it.copy(page = it.page?.copy(proofs = book.note(job))) } }
        live?.note(job)
        val entry = state.value.mine.find { it.id == job.id } ?: return
        val next = entry.noted(job)
        if (next == entry) return
        state.update { it.copy(mine = it.mine.map { m -> if (m.id == job.id) next else m }) }
        try { session.noted(job) } catch (e: NoRoom) { onError(e) }
    }
    /** The shop says that it has no such job, and that counts. It ends the history of this number, and a Saved from before is an open question. */
    private fun ended(id: String) {
        words.one(id)
        state.update { s ->
            val version = maxOf(s.page?.jobs?.get(id)?.stateVersion ?: 0, s.answers[id]?.stateVersion ?: 0, s.highest(id), s.gone[id]?.version ?: 0)
            val own = s.mine.any { it.id == id }
            s.copy(
                answers = s.answers - id, doubted = s.doubted - id, page = s.page?.ended(id), mine = s.mine.map { if (it.id == id) it.ended() else it },
                gone = if (own) s.gone + (id to Now.Gone(s.page?.eventNo ?: 0, version)) else s.gone,
            )
        }
        live?.ended(id)
        unwritten[id]?.let { unwritten[id] = it.ended() }
        try { session.ended(id) } catch (e: NoRoom) { onError(e) }
    }
    /** How many words about each entry were taken in, over every connection. */
    private val words = WordCount()
    /** How a job stands now. An answer to a question from before the newest word about it says nothing, so the question goes out again. */
    private suspend fun readNow(client: Backend, id: String, at: String): JobInSnapshot {
        repeat(READS) {
            val before = words.of(id)
            val said = try { client.readJob(id, at) } catch (e: CancellationException) { throw e } catch (e: UnclearAnswer) {
                if (words.of(id) != before) { if (e is DamagedAnswer) late(e.job, at); return@repeat }
                if (e is DamagedAnswer) noted(counts(e.job, at), at)
                if (e is NoSuchJob && at == shop?.shopId) ended(id)
                throw e
            }
            if (words.of(id) == before) return counts(said, at)
            late(said, at)
        }
        throw UnclearAnswer("New words come too fast")
    }
    /**
     * The answer to a call that sends something for an entry. When a newer word about the entry came first it says nothing, and the caller asks how
     * the entry stands. A clear no goes through: it is about the call and not about the entry.
     */
    private suspend fun inTime(id: String, at: String, send: suspend () -> JobInSnapshot): JobInSnapshot {
        val before = words.now()
        fun isLate(said: JobInSnapshot) = listOf(id, said.id).any { before(it) != words.of(it) }.also { if (it) late(said, at) }
        val said = try { send() } catch (e: DamagedAnswer) { throw if (isLate(e.job)) LateAnswer() else e }
        return if (isLate(said)) throw LateAnswer() else said
    }
    /** One entry goes out of the line. A newer word can have taken it out of the line already, and then the line asks nobody about it any more. */
    private suspend fun sent(client: Backend, job: Job, at: String) = try { counts(at) { inTime(job.id, at) { client.addJob(job) } } } catch (e: LateAnswer) {
        if (at == shop?.shopId && job.id !in state.value.line) scope.launch { quietly { check(job.id) } }
        throw e
    }
    /**
     * The one gate after every wait, for somebody who goes on with an entry. It gives the entry as this phone keeps it now. Null = the shop said
     * something else about it meanwhile, for example that it was saved, so what the person wanted is not what they would want now.
     */
    fun still(entry: Mine, turn: Int): Mine? = since(turn) { state.value.mine.find { it.id == entry.id }?.takeIf { it.last?.stateVersion == entry.last?.stateVersion && it.last?.state == entry.last?.state } }
    /**
     * The one way to write something that was read before a wait. In between this person may have lost the right to see it, or the phone went
     * into another shop, or the shop is over. Then nothing of it is written.
     */
    fun <T> since(turn: Int, write: () -> T): T {
        if (turn != state.value.turn || state.value.link == Link.Ended) throw CancellationException("Another right to see, or the shop is over")
        return write()
    }
    /** Another right to see in the same shop. Everything is asked for again, and the entries on their way keep their numbers. */
    private fun otherRights() {
        val was = state.value
        again += (was.answers.keys + was.page?.jobs?.keys.orEmpty() + listOfNotNull(looked)).filter { id -> was.mine.any { it.id == id } }
        live?.letGo(was.answers)
        letGo()
    }

    /** What the shop said and the phone had no room to write down. Without it an old answer could count again after the next start. */
    private val unwritten = mutableMapOf<String, Mine>()

    /** All lists as they stand on the disk now. */
    private fun refresh() {
        try {
            val last = session.last()
            try { session.erase() } catch (_: NoRoom) { } // Said once, when it was asked for.
            for ((id, entry) in unwritten.toMap()) try { session.catchUp(entry); unwritten -= id } catch (_: NoRoom) { break }
            val (line, failed) = last?.let { stores(it.shopId) }.let { it?.steps().orEmpty() to it?.failed().orEmpty() }
            val waiting = session.waiting()
            val beside = waiting.count { !it.held && !it.unread && it.id !in line }
            val goes = beside + line.count { !it.value.wentOut }
            val mine = session.mine().map { m -> unwritten[m.id]?.let(m::take) ?: m }
            state.update {
                it.copy(
                    shopId = last?.shopId, shopName = session.shopName(), joined = session.joined(), mine = mine, line = line, beside = waiting.filter { w -> !w.unread }.map { w -> w.id }.toSet(),
                    failed = failed.mapNotNull { f -> f.id?.let { id -> id to f.reason } }.toMap(), waiting = goes, unanswered = beside + line.size, held = waiting.count { w -> w.held },
                    loose = waiting.count { w -> w.shopId == null && !w.held && !w.unread }, stake = last?.let { at -> session.stake(at.shopId) } ?: Stake(), everything = session.everything(),
                    phone = it.phone.copy(waiting = goes),
                )
            }
        } catch (e: Exception) {
            onError(e)
            state.update { it.copy(stake = null, everything = null) }
        }
    }
    private fun stores(shopId: String) = session.store(shopId)
    init { refresh() }

    /** Keeps the newest state beside the entry, with its time. */
    private fun heard(job: JobInSnapshot) {
        val entry = state.value.mine.find { it.id == job.id } ?: return
        val at = now()
        val next = entry.heard(job, at)
        val waited = job.id in state.value.line || job.id in state.value.failed || job.id in state.value.beside || !entry.known
        if (next == entry && !waited && job.id !in unwritten) return
        unwritten[job.id] = next
        if (waited) return refresh()
        try { session.catchUp(next); unwritten -= job.id } catch (e: NoRoom) { onError(e) }
        state.update { it.copy(mine = it.mine.map { m -> if (m.id == job.id) next else m }) }
    }

    /** An answer of the database. One that is older than anything known is thrown away, also when the machine no longer lists the entry. */
    private fun answered(job: JobInSnapshot) {
        val was = state.value
        // Nobody can be asked any more, so it is only what was known, with its time.
        if (was.link == Link.Ended) return heard(job)
        val page = was.page ?: remembered(checkNotNull(shop).shopId)
        val (next, now) = job.takeIf { it.stateVersion >= was.highest(it.id) }?.let { page.weigh(it, was.answers[it.id]) } ?: run {
            // It is older than what is known, so it settles nothing.
            if (job.id in was.doubted) askLater(job.id, UnclearAnswer("Older than what is known"))
            return
        }
        live?.weigh(job, was.answers[job.id])
        state.update { it.copy(page = next, answers = it.answers + (job.id to now), gone = it.gone - job.id, doubted = it.doubted - job.id) }
        heard(now)
        mark()
    }
    /** What this phone knows of this shop from before the app was closed. */
    private fun remembered(shopId: String) = Page(Proofs(shopId, rights, state.value.mine.filter { it.shopId == shopId }.mapNotNull { m -> m.mark?.let { m.id to it } }.toMap()))
    /** Writes down which entries are proven now, so that a new connection, or a right that goes, does not take the word Saved away. */
    private fun mark() {
        val now = state.value
        if (now.page?.needSnapshot != false || now.link == Link.Ended) return
        for (entry in now.mine) {
            val job = now.job(entry.id) ?: continue
            val proven = if (job.state == JobState.Saved) entry.proven ?: entry.lastAt ?: now() else null
            if (proven == entry.proven) continue
            state.update { it.copy(mine = it.mine.map { m -> if (m.id == entry.id) m.copy(proven = proven) else m }) }
            try { session.prove(entry.id, proven) } catch (e: NoRoom) { onError(e) }
        }
    }
    /** The entry that the person looked at last. When the book changes, it is asked about again. */
    private var looked: String? = null
    /** What waits until somebody looks again. A hidden app rings nobody. */
    private var owed: (suspend () -> Unit)? = null
    private fun later(ms: Long, run: suspend () -> Unit) { retry?.cancel(); owed = null; retry = scope.launch { delay(ms); retry = null; if (seen()) run() else owed = run } }

    /** The app is on the screen, or the network came back. */
    fun look() {
        if (addresses == null) return
        val open = live
        if (open != null) open.looked() else go()
        if (seen()) owed?.let { run -> owed = null; scope.launch { quietly(run) } }
    }

    fun setOnline(value: Boolean) {
        online = value
        state.update { it.copy(phone = it.phone.copy(offline = !value)) }
        scope.launch {
            if (state.value.link != Link.Ended) outbox?.setOnline(mayGoOut)
            if (value && addresses != null && (live == null || state.value.link == Link.Lost)) { failures = 0; if (live == null) begin() else live?.open() }
        }
    }

    /** The door, the socket and the entries that wait. One at a time, and a second wish only makes the first one look again. */
    private fun go() { scope.launch { quietly { begin() } } }

    /**
     * The shop, from the disk or a new one of this phone's own, with its line. Used by the open app and by the work in the background.
     * Null = the last shop is over, and something of it is still here. Only the person may let that go.
     */
    private suspend fun ensureShop(): Outbox? {
        val asked = life
        return opening.withLock {
            Unit.ifStill(asked)
            if (state.value.link == Link.Ended && outbox != null) return null
            outbox?.let { return it }
            val old = session.last()
            val kept = session.shop()
            if (old != null && kept == null) {
                val left = !session.stake(old.shopId).isNone || session.mine().any { it.shopId == old.shopId } || session.held()?.draft?.shopId == old.shopId || inForm() == old.shopId
                if (left) { over(); return null }
            }
            val client = Backend(checkNotNull(addresses), http, scope, kept?.let { DoorRequest(CONTRACT_VERSION, it.shopId, it.guestCredential) }, onError)
            if (kept != null) return openLine(client, kept)
            enter(client, client.openGuestShop(), asked) { session.enter(it, takesDraft = true) }
        }
    }

    /** From here to the end nothing waits. So nobody sees a shop that is half there. */
    private fun enter(client: Backend, next: GuestShop, asked: Int, write: (GuestShop) -> Unit): Outbox {
        try {
            // The person went on while the answer was on its way. This phone does not keep the shop, so nobody needs its key.
            Unit.ifStill(asked)
            write(next)
        } catch (e: Exception) {
            scope.launch { quietly { client.endGuestSession() } }
            refresh()
            throw e
        }
        closeLine()
        unwritten.clear()
        looked = null
        askNoMore()
        mayLook = null
        again.clear()
        marks = emptyMap()
        onLetGo(false)
        state.update { it.copy(page = null, answers = emptyMap(), gone = emptyMap(), doubted = emptySet(), turn = it.turn + 1) }
        return openLine(client, next)
    }

    private fun openLine(client: Backend, at: GuestShop): Outbox {
        api = client
        shop = at
        // Every start and every new line begins with the highest number that was ever named here.
        rights = session.rights(at.shopId)
        wiped = rights
        val line = Outbox(Delivery(at.shopId, { job -> sent(client, job, at.shopId) }, { id, shop -> readNow(client, id, shop) }), stores(at.shopId), scope, mayGoOut, disk, onChange = { _, answer ->
            // An answer about something finished may have been on its way while the book changed. So it is asked for once more.
            answer?.let { if (it.state.settled) { heard(it); scope.launch { quietly { read(it.id) } } } else answered(it) }
            refresh()
        }, onError = onError, onTaken = { n, id, answer -> session.finish(at.shopId, n, id, answer, now()) })
        outbox = line
        state.update { it.copy(shop = true) }
        refresh()
        return line
    }

    /** The shop of this phone is over. It stays remembered until the person opens another one, so that its entries are never without an owner. */
    private fun over() {
        live?.close()
        state.update { it.copy(link = Link.Ended) }
        letGo()
        refresh()
    }

    /**
     * Entries that wait beside the line go into it, with the number they always had. One that was written before there was a shop goes
     * by itself only into the shop that this phone opened for it. For the shop of somebody else the person was asked before.
     */
    private suspend fun moveWaiting(line: Outbox) {
        val here = checkNotNull(shop).shopId
        for (entry in session.waiting()) {
            if (entry.held || entry.unread || entry.shopId != null && entry.shopId != here || session.unasked(entry)) continue
            // The old program would stop at an empty box that it needs. So it is never asked, and the person sees that nothing was typed.
            session.intoLine(entry, here, incomplete = missing(entry, form) != null)
        }
        refresh()
        line.drain()
    }

    private suspend fun begin() {
        outbox?.let { return moveWaiting(it) }
        val asked = life
        state.update { it.copy(link = Link.Opening) }
        try {
            val line = ensureShop() ?: return
            failures = 0
            if (live == null) open()
            moveWaiting(line)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            onError(e)
            Unit.ifStill(asked)
            if (live != null) return // It is in the shop. What could not be written now is tried again with the next look.
            state.update { it.copy(link = Link.Lost) }
            later(minOf(30_000L, 1000L shl minOf(failures++, 5))) { begin() }
        }
    }

    /** One of the two ways out of a shop. losing = what the person agreed to, and it is counted again inside of the change. */
    private suspend fun change(losing: Stake, next: suspend (Backend) -> GuestShop, write: (GuestShop) -> Unit) {
        val at = checkNotNull(addresses)
        // Before the invitation is used, because it works only once.
        session.last()?.let { old -> session.stake(old.shopId).let { if (it.exceeds(losing)) { refresh(); throw WouldLose(it) } } }
        val asked = ++life // An older join, or the opening of a shop, that is still on its way does not count any more.
        failures = 0
        retry?.cancel()
        val was = state.value.link
        try {
            opening.withLock {
                val client = Backend(at, http, scope, null, onError)
                enter(client, next(client), asked, write)
            }
        } catch (e: Exception) {
            // The shop of before is still there and goes on.
            if (asked == life && e !is CancellationException) {
                state.update { it.copy(link = was) }
                if (was != Link.Ended) { if (live != null) open() else later(1000) { begin() } }
            }
            throw e
        }
        open()
        scope.launch { quietly { outbox?.let { moveWaiting(it) } } }
    }

    private fun open() {
        val at = shop ?: return
        live?.close()
        // The versions that this phone knows go into the next connection, also after a new start. So nothing older comes back with it.
        val known = state.value.page?.takeIf { it.shopId == at.shopId }?.let(::reconnect)
            ?: remembered(at.shopId)
        state.update { it.copy(link = Link.Opening, page = known) }
        live = Live(known, scope, ::door, wires, now, seen, ::onPage, ::onDoor, onError, steady, words).also { it.open() }
        val client = api
        // onError hears it when it fails. The door asks for the machine too.
        val ring: suspend () -> Unit = { try { client?.wake() } catch (e: CancellationException) { throw e } catch (_: Exception) { } }
        if (seen()) scope.launch { ring() } else owed = ring
    }

    private suspend fun door(): DoorAnswer {
        val asked = life
        try {
            return checkNotNull(api).door()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Unit.ifStill(asked)
            if (e is Refusal && e.status in SHOP_OVER) { outbox?.setOnline(false); over() }
            // A slow failure from before the end does not open the shop again.
            else state.update { if (it.link == Link.Ended) it else it.copy(link = Link.Lost) }
            throw e
        }
    }

    private fun onDoor(answer: DoorAnswer) {
        if (state.value.link == Link.Ended) return
        // There is no practice copy in this app. So it says why no computer is free, and never that one runs here.
        val said = if (answer.source == DoorSource.Practice) Phone(machine = Machine.Wait) else fromDoor(answer)
        val link = when (answer.source) {
            DoorSource.Practice -> if (answer.reason == "full") Link.Busy else Link.Closed
            DoorSource.OldApp -> Link.OldApp
            else -> Link.Opening
        }
        val sees = answer.source != DoorSource.Aws || answer.sees == "everything"
        state.update { it.copy(link = link, phone = said.copy(offline = it.phone.offline, waiting = it.phone.waiting), sees = sees) }
        if (answer.source == DoorSource.Aws) {
            if (mayLook?.let { it != sees } ?: !sees) otherRights()
            mayLook = sees
        }
        if (link == Link.Busy) later(20_000) { open() }
    }

    /** The entries in the last picture that nobody could read, just as the line gave them. */
    private var marks: Map<String, JobInSnapshot> = emptyMap()

    private fun onPage(said: Page) {
        if (state.value.link == Link.Ended) return
        // What was read under older rights can hold what this person may no longer see. So it goes before anything of this picture counts.
        val answers = state.value.answers
        val raised = said.rights > rights
        if (raised) raise(said.rights)
        val before = state.value
        val seen = marks
        // Before a new picture an entry can stand in both lists: as the old picture had it, and as the line named it since.
        marks = said.jobs.filterValues { it.unread } + said.early.filterValues { it.unread }
        // What the database said before this counts no more. What it says from now on does.
        val fresh = marks.filter { (id, job) -> seen[id] !== job }.keys
        var page = said.copy(jobs = said.jobs.mapValues { (id, job) -> if (!job.dark) job else job.copy(stateVersion = maxOf(job.stateVersion, before.highest(id), before.answers[id]?.stateVersion ?: 0)) })
        // The machine and the database said two different things under one version. That is written down before the answer goes away.
        for ((id, answer) in before.answers) if (id !in fresh && page.jobs[id]?.stateVersion == answer.stateVersion) page.weigh(answer, null)?.let { (next, now) -> if (now.torn) { page = next; live?.weigh(answer, null) } }
        state.update { it.copy(answers = it.answers - fresh) }
        onPageNow(page)
        // The shop of somebody else runs after all. So what was written when it seemed to be over stays here until the person sends it.
        if (state.value.link == Link.Open && state.value.joined && state.value.loose > 0) try { session.holdBack(); refresh() } catch (e: Exception) { onError(e) }
        // A phone that was full at the change still owes the number of the rights, or the erase.
        if (wiped < rights) wipe()
        for (job in page.jobs.values + page.early.values) if (!job.unread || job.id in fresh) heard(job)
        mark()
        // Something that a full phone heard, and this picture leaves the entry out or knows less of it. There may be room again.
        if (unwritten.isNotEmpty()) refresh()
        // Every answer from before the first picture was only for the time being, and one about an entry on its way counts until the next
        // picture. The entries that the picture leaves out, or knows less of, are asked about again.
        val first = before.page?.power == null && page.power != null
        val early = answers.filter { (id, job) -> (first || raised || before.page?.eventNo != page.eventNo && !job.state.settled) && (page.jobs[id]?.stateVersion ?: 0) < job.stateVersion }.keys
        for (id in early) if (id != looked) scope.launch { quietly { check(id) } }
        if (!page.needSnapshot && again.isNotEmpty()) {
            val ids = again.filter { it !in page.jobs && it !in early }
            again.clear()
            for (id in ids) scope.launch { quietly { check(id) } }
        }
        val id = looked ?: return
        if ((id in answers || raised && id !in state.value.line) && id !in state.value.answers && id !in page.jobs) scope.launch { quietly { check(id) } }
    }

    private fun onPageNow(page: Page) = state.update { was ->
        // A book that went to another version can have undone an entry, so an old answer of the database counts no more.
        // Until the first picture nobody knows how the book stands. Version 0 is the first one of a new book, and a page that heard nothing yet
        // has no power, so that tells the first picture and not the head.
        val answers = if (was.page?.power == null && page.power != null || was.page?.headRev != page.headRev) emptyMap() else was.answers.filter { (id, job) ->
            // An entry on its way goes on without a new book. So after each picture only what was over by then is still known.
            job.stateVersion >= (page.omitted[id] ?: 0) && (job.state.settled || was.page.eventNo == page.eventNo)
        }
        val gone = was.gone.filter { (id, then) -> page.jobs[id]?.let { it.stateVersion <= then.version && page.eventNo <= then.picture } ?: true }
        val next = was.copy(page = page, answers = answers, gone = gone, link = if (page.needSnapshot) was.link else Link.Open)
        val at = next.box?.let { (_, key) -> form.fields.find { it.key == key }?.box?.at }
        next.copy(typed = if (at != null && page.screen != null) letters?.typedSoFar(page.screen, at) else null)
    }

    /**
     * First on this phone, then to the shop. So a phone that dies now has lost nothing. False = the phone is full.
     * An entry without a box that the old program needs is a mistake of the app. The form asks for it first.
     */
    fun post(new: Mine): Boolean {
        require(missing(new, form) == null) { "A box that the old program needs is empty" }
        require(new.kind == JobKind.Add || new.kind == JobKind.Edit) { "Only an entry of the form goes this way" }
        session.mine().find { it.id == new.id }?.let { old ->
            // A second tap. The same number never carries other words.
            check(old.send == new.send && old.kind == new.kind && old.row == new.row) { "Job number used again with another body" }
            return true
        }
        val ended = state.value.link == Link.Ended
        // Words belong to the shop where they were written, and a record to the one where it was opened. A shop that is over takes nothing.
        if (new.shopId != null || new.kind == JobKind.Edit) check(new.shopId == shopId && !ended) { "The words are of another shop" }
        try { session.keep(new.copy(shopId = new.shopId ?: if (ended) null else session.shop()?.shopId)) } catch (e: NoRoom) { onError(e); return false }
        refresh()
        if (addresses != null && !ended) go()
        return true
    }

    /** The shop that this phone is in, or was in last. */
    val shopId: String? get() = session.last()?.shopId

    /** What the person was doing when the app was closed. Never the words of another shop. */
    fun held(): Held? = session.held()?.let { h -> if (h.draft.shopId == null && h.draft.row == null || h.draft.shopId == shopId) h else h.copy(draft = DraftEntry()) }
    /** Can this phone keep anything now? Asked before the person types, not only at Save. */
    fun keeps(): Boolean = try { session.keeps() } catch (e: Exception) { onError(e); false }
    /** False = this phone has no room for it, and the person has to know. */
    fun hold(held: Held?): Boolean = try { session.hold(held) } catch (e: Exception) { onError(e); false }

    /** The person sends an entry that stayed here, to the shop that the phone is in now. */
    fun sendHeld(id: String): Boolean {
        val here = session.shop()?.shopId ?: return false
        if (state.value.link == Link.Ended || session.waiting().none { it.id == id && it.held }) return false
        try { session.give(id, here) } catch (e: NoRoom) { onError(e); return false }
        refresh()
        go()
        return true
    }

    /** The person throws away an entry that stayed here. The app asks before this. */
    fun throwAway(id: String) { if (session.waiting().any { it.id == id && it.held }) { session.drop(id); refresh() } }

    /** Asks about an entry again, with the number that it always had. */
    suspend fun ask(id: String) { if (id in state.value.line) checkNotNull(outbox) { "The shop is over" }.setOnline(online) else read(id) }
    /** Asks whether the shop knows this number at all. False only when the shop itself said that it does not. */
    suspend fun isThere(id: String): Boolean {
        // One that still waits on this phone goes out under its own number. The shop cannot know it yet, and that would mean nothing.
        check(shop != null && state.value.link != Link.Ended && id !in state.value.line && id !in state.value.beside) { "Nobody can be asked" }
        return try { read(id); true } catch (_: NoSuchJob) { false }
    }

    private suspend fun quietly(run: suspend () -> Unit) = try { run() } catch (e: CancellationException) { throw e } catch (e: Exception) { onError(e) }

    /** The work in the background: sends what waits, without a socket. True when nothing is left. */
    suspend fun sendWaiting(): Boolean {
        if (addresses == null) return true
        if (deleting) return false // That can still fail, and then they go on waiting.
        refresh()
        if (state.value.unanswered == 0 && session.shop() == null) return true
        val line = ensureShop() ?: return true // It waits for the person, not for the network.
        moveWaiting(line)
        line.setOnline(!deleting)
        // Something is left. When the shop is over, no wake helps it, and only the door knows that for sure.
        if (line.count() > 0) try { door() } catch (e: CancellationException) { throw e } catch (_: Exception) { if (state.value.link == Link.Ended) return true }
        return line.count() == 0 && session.waiting().none { !it.held && !session.unasked(it) }
    }

    /** Goes to the shop of an invitation. losing = what the app said about the entries that go away with the shop of before (Now.stake). */
    suspend fun join(invitation: String, sendLoose: Boolean, losing: Stake = Stake()) =
        change(losing, { it.joinShop(invitation) }) { session.enter(it, sendLoose, losing) }

    /** After the end of a shop: the next one of this phone's own. takesDraft = the words in the form come along. */
    suspend fun openAnother(losing: Stake, takesDraft: Boolean) {
        check(state.value.link == Link.Ended) { "The shop still runs" }
        change(losing, { it.openGuestShop() }) { session.enter(it, losing = losing, takesDraft = takesDraft) }
    }

    suspend fun read(jobId: String) {
        looked = jobId
        check(jobId)
    }
    private suspend fun check(jobId: String) = try { checkNow(jobId) } catch (e: CancellationException) { throw e } catch (e: Exception) { askLater(jobId, e); throw e }
    /** Questions that got no answer and are asked again after a while. */
    private val asking = mutableMapOf<String, kotlinx.coroutines.Job>()
    /** As long as nobody knows how the entry stands, it is asked again. Else the app would say for ever that it is checking. */
    private fun askLater(jobId: String, after: Exception) {
        val at = shop?.shopId ?: return
        if (after is NoSuchJob || after is Refusal && after.status in SHOP_OVER || jobId in asking) return
        asking[jobId] = scope.launch {
            // Nobody looks, or there is no network: later.
            do delay(ASK_AGAIN) while (!seen() || !online)
            asking -= jobId
            val now = state.value
            if (shop?.shopId == at && now.link != Link.Ended && now.job(jobId) == null && jobId !in now.line) quietly { check(jobId) }
        }
    }
    private fun askNoMore() { asking.values.forEach { it.cancel() }; asking.clear() }
    private suspend fun checkNow(jobId: String) {
        val asked = life
        val here = checkNotNull(shop) { "No shop" }.shopId
        // The book can change while the answer is on its way. Then the answer may be about the time before, and it is asked for again.
        repeat(READS) {
            val turn = state.value.turn
            fun book() = state.value.page.let { it?.headRev to (it?.power != null) }
            val before = book()
            val heard = words.of(jobId)
            val said = try { checkNotNull(api).readJob(jobId).ifStill(asked) } catch (e: DamagedAnswer) {
                Unit.ifStill(asked)
                if (state.value.turn != turn || words.of(jobId) != heard) { late(e.job, here); return@repeat }
                noted(try { counts(e.job, here) } catch (_: UnclearAnswer) { return@repeat }, here)
                throw e
            } catch (e: NoSuchJob) {
                Unit.ifStill(asked)
                val now = state.value
                if (now.link == Link.Ended) return
                if (now.turn != turn) return@repeat
                // Something was said about it while the question was on its way. That counts more, and the shop is asked again.
                if (words.of(jobId) != heard) return@repeat
                ended(jobId)
                throw e
            }
            if (state.value.link == Link.Ended) return
            // It is an answer for somebody who could see something else. The number stays, and the question goes out again.
            // Or it was asked before the newest word about this entry came in, so it gives nothing.
            if (state.value.turn != turn || words.of(jobId) != heard) { late(said, here); return@repeat }
            // A late one from before the rights changed. The next one is of now.
            val job = try { counts(said, here) } catch (_: UnclearAnswer) { return@repeat }
            if (book() == before) return answered(job)
            // It does not count as the state of now, but its version stays known, also when the next question gets lost.
            heard(job)
        }
        throw UnclearAnswer("The book changes too fast")
    }
    suspend fun find(query: String): List<Found> {
        checkNotNull(ensureShop()) { "The shop is over" }
        val (asked, turn) = life to state.value.turn
        val here = checkNotNull(shop).shopId
        val rows = api!!.findRecords(form.id, query).ifStill(asked)
        return since(turn) { rows.map { Found(it, here, turn) } }
    }
    /** One record as it is now. */
    suspend fun again(key: String): RecordRow = checkNotNull(find(key).find { it.row.key == key }) { "The record is gone" }.row

    /** The preview of an undo that is not there yet. */
    private var undoing: UndoWait? = null
    private var front = true
    /** The app comes in front of the person or goes away. The lock screen does not count: nobody can say yes to an undo there. */
    fun inFront(now: Boolean) { front = now; undoing?.look(now) }
    /**
     * What would go. A machine has to make it, so this waits and asks again, at most two minutes. Null = it was stopped: by the person, or
     * because the shop is another one or over.
     */
    suspend fun previewUndo(jobId: String): UndoPreview? {
        undoing?.let { if (it.id == jobId) return it.value() }
        val client = checkNotNull(api) { "No shop" }
        check(state.value.page != null && state.value.link != Link.Ended && !deleting) { "No shop" }
        stopUndo()
        // The book as this phone knows it now. It can have moved since the last question.
        val wait = UndoWait(jobId, scope, steady, ask = {
            val page = state.value.page
            // A new picture is on its way. The head of the old one brings nothing, so the next question waits for it. Without a line the old
            // head is the best that there is.
            if (page != null && page.needSnapshot && page.seq > 0) throw Refusal(null, 409, Refusal.Word.BookMoved)
            val found = client.previewUndo(jobId, page?.headRev ?: 0)
            // One for a book that has moved meanwhile, or that shows nothing, is not one to ask the person about.
            if (found != null && !isOfNow(found)) throw Refusal(null, 409, Refusal.Word.BookMoved)
            // It names another record than the saved entry. That one is never shown, and never taken back.
            if (found != null && state.value.job(jobId)?.receipt?.let(found::takes) == false) throw UndoCannot()
            found
        }, ring = { quietly { client.wake() } })
        undoing = wait
        wait.look(front)
        return try { wait.value() } finally { if (undoing === wait) undoing = null }
    }
    /** The person wants no undo any more, or has left the entry. An answer that is still on its way changes nothing. */
    fun stopUndo() { undoing?.end(null); undoing = null }

    fun note(entry: Mine, noted: String) { session.note(entry.id, noted); refresh(); live?.send(ClientMessage("need_snapshot")) }

    /** "Take it back" and "keep mine" that are under way. Two taps at the same moment are one wish, with one outcome. */
    private val wishes = mutableMapOf<String, CompletableDeferred<String>>()
    private suspend fun once(wish: String, run: suspend () -> String): String {
        wishes[wish]?.let { return it.await() }
        val going = CompletableDeferred<String>().also { wishes[wish] = it }
        return try { run().also(going::complete) } catch (e: Throwable) { going.completeExceptionally(e); throw e } finally { wishes -= wish }
    }
    /**
     * The same wish went out before. When the shop has it and did not say no, it is that one. When its answer got lost the shop is asked about it
     * first, and only when the shop does not know its number the wish goes out again. The first one goes away in the same write that remembers the next.
     */
    private suspend fun askedBefore(kind: JobKind, over: String): String? {
        val first = state.value.mine.find { it.kind == kind && it.over == over } ?: return null
        if (first.known) return first.id.takeIf { first.last?.state?.isNotIn != true }
        return first.id.takeIf { isThere(it) }
    }
    /** turn = when the person said it, before the shop was asked anything. */
    private suspend fun wish(entry: Mine, turn: Int, run: suspend (Backend) -> JobInSnapshot): String {
        val asked = life
        val here = checkNotNull(shop).shopId
        val before = state.value.mine.any { it.id == entry.id }
        // Written down first: when the answer gets lost, the shop may have taken it, and the phone still knows its number.
        since(turn) { session.remember(entry) }
        refresh()
        try {
            val answer = try { inTime(entry.id, here) { run(checkNotNull(api)) } } catch (_: LateAnswer) { null }.ifStill(asked)
            // The same shop, and another right to see or a newer word about it. The number stays, and the shop is asked about it.
            if (answer == null || turn != state.value.turn && state.value.link != Link.Ended) scope.launch { quietly { check(entry.id) } } else answered(counts(answer, here))
        } catch (e: Refusal) {
            // A clear no to the first try: there is nothing to remember. The words of one that went out before stay, because that first one can
            // still be on its way. An undo has none.
            if (asked == life && permanentReason(e) != null && !(before && entry.kind == JobKind.Edit)) { session.drop(entry.id); refresh() }
            throw e
        }
        return entry.id
    }

    /** Is it still about the book of now, and is there something to see in it? */
    private fun isOfNow(preview: UndoPreview) = preview.showsARow && preview.expectedHead == state.value.page?.headRev && Instant.parse(preview.endsAt).toEpochMilli() > now()
    /** The person said yes to exactly this preview. When it does not stand any more it throws OldPreview, and nothing went out. */
    suspend fun undo(preview: UndoPreview, turn: Int = state.value.turn): String = once("undo ${preview.targetJobId}") {
        askedBefore(JobKind.Undo, preview.targetJobId)?.let { return@once it }
        // Asked last, because the book can move while the shop answers.
        val here = state.value
        val of = here.mine.find { it.id == preview.targetJobId }
        val receipt = here.job(preview.targetJobId)?.receipt
        if (here.link == Link.Ended || of == null || of.shopId == null || of.shopId != shop?.shopId || here.turn != turn || here.page?.needSnapshot != false || !isOfNow(preview) || receipt == null || !preview.takes(receipt)) throw OldPreview()
        val entry = Mine(numberFor("undo", preview.previewId), JobKind.Undo, form.id, form.version, shopId = of.shopId, over = preview.targetJobId, goneRow = receipt.changedRowKey)
        try { wish(entry, turn) { it.requestUndo(entry.id, preview.previewId) } } catch (e: Refusal) {
            // The shop says why. Either a new preview can stand, or nothing can take this entry back.
            throw when (e.word?.isFinal) { null -> e; true -> UndoCannot(); false -> OldPreview() }
        }
    }

    /** The record of a conflict as it stands in the book now, for the person to see beside their own words. */
    suspend fun theirs(entry: Mine): RecordRow {
        val row = checkNotNull(entry.row)
        check(entry.shopId != null && entry.shopId == shop?.shopId && state.value.link != Link.Ended) { "The record is of another shop" }
        val there = again(row.key)
        // The old program gives a number again when its customer was deleted. Then this is somebody else, and the words were never meant for them.
        check(entry.record?.let { there.goesOn(it, form) } == true) { "The record is another one" }
        return there
    }
    /**
     * The person saw the other change and still wants their own. What goes out is the version that stood on the screen, never a newer one. When there
     * is a newer one the shop says that, and the person is asked again.
     */
    suspend fun keepMine(entry: Mine, there: RecordRow, turn: Int = state.value.turn): String = once("keep ${entry.id}") {
        check(entry.shopId != null && entry.shopId == shop?.shopId && entry.row?.key == there.key) { "The record is another one" }
        askedBefore(JobKind.Edit, entry.id)?.let { return@once it }
        val now = checkNotNull(still(entry, turn)) { "The shop said something newer" }
        val id = numberFor("keep", entry.id, "${there.rowVersion}", there.hash)
        val next = now.begin(id, JobKind.Edit).copy(replaces = null, over = entry.id, kin = null, heirs = null, record = there, row = EditsRow(there.key, there.rowVersion, there.hash))
        wish(next, turn) { it.keepMine(id, entry.id, there.rowVersion, there.hash) }
    }

    /** Starts again after "busy" or "closed". After the end of a shop only openAnother or join goes on. */
    fun again() {
        failures = 0
        if (state.value.link == Link.Ended) return
        if (shop == null) go() else open()
    }

    /**
     * Ends the shop at the database first. Only when it said yes, or that the shop is over, is everything on this phone taken away, in one step.
     * losing = what the person was told (Now.everything), null = nobody was asked. forget = the parts that are not in the file.
     */
    suspend fun deleteAccount(losing: Stake? = null, forget: suspend () -> Unit) {
        if (losing != null) session.everything().let { if (it.exceeds(losing)) { refresh(); throw WouldLose(it) } }
        life++ // A join or an opening that is still on its way brings nothing back.
        // Nothing more goes out for a shop that is over.
        stopUndo()
        val line = outbox
        deleting = true
        try {
            line?.setOnline(false)
            end()
            life++
            forget()
            try { session.clear() } catch (e: Exception) {
                // The shop is over, but its entries are still on this phone, and the app goes on saying so.
                closeLine()
                over()
                throw e
            }
            closeLine()
        } finally {
            deleting = false
            // The server said no, so what waits goes on.
            if (state.value.link != Link.Ended) scope.launch { outbox?.setOnline(mayGoOut) }
        }
        unwritten.clear()
        looked = null
        state.value = Now(if (addresses == null) Link.Off else Link.Resting, phone = Phone(offline = !online), turn = state.value.turn + 1)
        refresh()
    }

    private suspend fun end() {
        // As long as there is a key, the server is asked. That the shop is over may be only what this phone thinks: its clock can be wrong,
        // and the server can have moved the time.
        val at = session.withKey()
        if (at != null && addresses != null) try {
            val client = api ?: Backend(addresses, http, scope, DoorRequest(CONTRACT_VERSION, at.shopId, at.guestCredential), onError)
            if (session.joined()) client.endGuestSession() else client.endGuestShop()
        } catch (e: Exception) {
            // A shop that is already over cannot be ended, and that keeps nothing on this phone.
            if (e !is Refusal || e.status !in SHOP_OVER) throw e
        }
    }

    fun close() { life++; closeLine() }

    private fun closeLine() {
        stopUndo()
        retry?.cancel()
        retry = null
        owed = null
        askNoMore()
        api?.stopWakes()
        live?.close()
        outbox?.close()
        live = null; outbox = null; api = null; shop = null
    }
}

/**
 * Is it still the record that the person opened, only later? Its version went on, and the first words by which the lists call it are the same.
 * A new record under an old number starts again at version 1, and can have been changed often since. So both are asked, and a no only means that
 * the person has to open the record again.
 */
internal fun RecordRow.goesOn(before: RecordRow, form: Form): Boolean {
    if (key != before.key || formId != before.formId || rowVersion < before.rowVersion || rowVersion == before.rowVersion && hash != before.hash) return false
    val called = fieldsFor(form, Role.Guest).find { !before.values[it.key].isNullOrBlank() }?.key ?: return false
    return values[called] == before.values[called]
}

/** The same wish always gets the same number. */
private fun numberFor(vararg wish: String) = java.util.UUID.nameUUIDFromBytes(wish.joinToString("") { "${it.length}:$it" }.encodeToByteArray()).toString()
