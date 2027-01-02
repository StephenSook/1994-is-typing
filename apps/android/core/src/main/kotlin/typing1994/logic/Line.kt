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

/** Nobody answered in the time that a question has. */
class NoAnswer : UnclearAnswer("No answer in time")

enum class Link {
    /** This build has no address of an old computer. */
    Off, Resting, Opening, Open, Lost, Ended, Busy, Closed, OldApp
}

/** One row of a search, with the shop where it was found. The same key is somebody else in another shop. */
data class Found(val row: RecordRow, val shopId: String, /** The time of the phone in this shop when it was asked for (Now.turn). */ val turn: Int, /** The number of the person's rights that was known then. 0 = nobody had named one. */ val rights: Long = 0)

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
    /** What is known of the entries of this shop: one moment of the Book. */
    val entries: Map<String, One> = emptyMap(),
    /** The highest number of this person's rights that was ever named. */
    val rights: Long = 0,
    /** May the shop's values stand there now? See Right. Whoever shows one of them asks here, and when this ends all of them go. */
    val mayShow: Boolean = false,
    /** Is the line open? Its first picture came, and it did not end since then. */
    val hasLine: Boolean = false,
    /** The last word about that was a no, so the line is not lost. The shop says that this person may not see it. */
    val saysNo: Boolean = false,
    /** The shop itself is over, so nobody can ever be asked about its entries. False = only this session is. */
    val shopIsOver: Boolean = false,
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
    /** Goes up when this phone goes into a shop or out of one, when its shop is over, and when this person may see more or less than before. */
    val turn: Int = 0,
) {
    /** Is it an entry of the shop of now? What this shop says under the same number is never about one of another shop. */
    internal fun isHere(entry: Mine) = shopId != null && entry.shopId == shopId
    /** May this row still be shown? The same key is somebody else in another shop, and what was found before this person's rights changed can hold what they may no longer see. */
    fun shows(found: Found) = mayShow && found.shopId == shopId && found.turn == turn && found.rights == rights
    /** The old screen, while it may be shown. */
    val screen: OldScreen? get() = page?.screen?.takeIf { mayShow && sees }
    /** Is there an old screen that can still come? Its place is kept free before the first picture, also while the line is lost. */
    val awaitsScreen: Boolean get() = sees && link != Link.Off && link != Link.Ended && link != Link.Closed && link != Link.OldApp
    /** Did the shop have this entry once, and say since then that it has no such number? */
    fun isForgotten(id: String) = link != Link.Ended && entries[id]?.facts?.gone == true && mine.any { it.id == id && isHere(it) }
    /** The receipt of an entry, while it may be shown. */
    fun receipt(id: String): ReceiptView? = if (mayShow) entries.receipt(id) else null
    /** Why the shop refused it, in its own words. */
    fun reason(id: String): String? = if (mayShow) entries[id]?.reason else null
    fun phases(id: String): Map<String, BoxPhase> = page?.boxes?.get(id).orEmpty()

    /** The one word about an entry, for the form, the list, the history and the lock screen. */
    fun word(id: String): Word {
        val entry = mine.find { it.id == id }
        val here = entry == null || isHere(entry)
        val word = if (here) entries[id]?.let { it.facts.word(it.plain) } ?: Word.Nothing else entry.facts?.word() ?: Word.Nothing
        // Nobody can ever be asked about it, and it can stand in the file.
        val never = !here || shopIsOver
        return if (never && (word is Word.Checking || word is Word.Of && !word.state.settled)) Word.CouldNotTell else word
    }
    /** The state that stands there now. Null = nobody can say. */
    fun state(id: String): JobState? = when (val word = word(id)) {
        is Word.Of -> word.state
        is Word.Plain -> word.state
        is Word.Timed -> word.state
        Word.Nothing, is Word.Checking, Word.CouldNotTell -> null
    }
    /** Nothing of it is in the book, or can still get there. */
    internal fun isOut(id: String): Boolean = when (word(id)) {
        // Refused by the shop, or its shop was over before it went out.
        Word.Nothing -> surelyOver(id)
        is Word.Checking, Word.CouldNotTell -> false
        else -> state(id)?.isNotIn == true
    }

    /** The one thing to say about an entry. */
    fun said(id: String): Said {
        val entry = mine.find { it.id == id }
        val word = word(id)
        val here = entry == null || isHere(entry)
        val ended = link == Link.Ended
        // Nobody can be asked about an entry of another shop either.
        val over = !here || ended
        val silent = here && !over && entries.isSilent(id)
        val went = line[id]?.wentOut == true
        // The others wait on this phone. This one does not when it went out, or when the shop has spoken about it.
        val phone = if (went || id !in line && word != Word.Nothing) phone.copy(waiting = 0) else phone
        fun tell(status: Status, asks: Boolean = false, sent: Boolean = false) = Said(status, link, ended, asks = !over && (asks || silent), kind = entry?.kind, sent = sent, silent = silent, over = entry?.shopId != null && (ended || !here))
        fun say(say: Say, asks: Boolean = false, sent: Boolean = false) = tell(Status(say, phone.offline, phone.waiting), asks, sent)
        if (entry?.held == true) return say(Say.WaitingOnPhone).let { it.copy(status = it.status.copy(waiting = 1)) }
        // Nobody can read what this phone kept of it, so there is nothing that an answer could be compared with.
        if (entry?.unread == true) return say(Say.Unsure)
        when (word) {
            Word.CouldNotTell -> return say(Say.Unsure, asks = true)
            is Word.Plain, is Word.Timed -> {
                val state = checkNotNull(state(id))
                val said = say(if (state == JobState.Saved) Say.Saved else Say.Undone)
                val timed = said.copy(at = if (word is Word.Timed) word.at else entries[id]?.facts?.proven)
                if (word is Word.Plain && page?.needSnapshot == false && !over) return if (state == JobState.Saved) timed.copy(status = said.status.copy(line = receipt(id)?.let(::savedLine))) else timed
                return timed.copy(before = state)
            }
            is Word.Checking -> return say(if (word.again) Say.Refreshing else Say.Checking)
            is Word.Of -> if (word.state.settled) return tell(says(word.state, null, page ?: Page(""), phone))
            Word.Nothing -> Unit
        }
        val state = (word as? Word.Of)?.state
        if (id in failed) return say(Say.Dropped)
        // It was asked for, and the answer got lost.
        if (state == null && entry != null && id !in line && id !in beside) return say(Say.Unsure, asks = true, sent = true)
        if (!here || shopIsOver) {
            // An entry that went out can stand in the file, also when nobody can be asked any more.
            if (state != null || went) return say(Say.Unsure)
            if (id in line || entry?.shopId != null) return say(Say.Dropped)
        }
        // It went out and no answer came. While that answer can still come there is nothing for the person to do.
        if (state == null && went && phone.machine != Machine.OldApp) return say(Say.Unsure, asks = line[id] != Step.Sent, sent = true)
        return tell(says(state, entries[id]?.position, page ?: Page(""), phone))
    }
    /** Nothing of it can stand in the book, so its words may be used for another entry: it was refused, or it left the line before its turn. */
    fun surelyOver(id: String): Boolean = said(id).status.say.let { it == Say.Refused || it == Say.Dropped }
    /** The wish to take this entry back that went out, when the shop did not say no to it. */
    fun undoOf(id: String): Mine? = mine.find { it.kind == JobKind.Undo && it.over == id && it.state?.isNotIn != true }

    /** The box that the machine types into at this moment, and the job it is for. */
    val box: Pair<String, String>?
        get() = page?.takeIf { !it.needSnapshot }?.let { p ->
            p.boxes.firstNotNullOfOrNull { (id, boxes) ->
                if (word(id) != Word.Of(JobState.Typing)) null else boxes.entries.lastOrNull { it.value == BoxPhase.Started }?.let { id to it.key }
            }
        }
}

/** What the phone says about one entry, with the reason why it still waits. */
data class Said(
    val status: Status, val link: Link, val ended: Boolean,
    /** Nobody knows yet, and the shop can be asked again. */
    val asks: Boolean = false,
    /** Saved or Undone, and no open line would say when it changes. at = the time of the proof, also while there is such a line. */
    val before: JobState? = null, val at: Long? = null, val kind: JobKind? = null,
    /** It went out, and the shop never said a word about it. */
    val sent: Boolean = false,
    /** The shop did not answer three times in a row. */
    val silent: Boolean = false,
    /** Its shop is over for this phone: that one ended, or the phone is in another one now. So nobody can be asked about it. */
    val over: Boolean = false,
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
    private val signIn: SignIn? = null,
) {
    private val state = MutableStateFlow(Now(if (addresses == null) Link.Off else Link.Resting))
    val news: StateFlow<Now> = state.asStateFlow()

    /** The shop of the words that stand in the open form and nobody saved. A full phone has them nowhere else. */
    var inForm: () -> String? = { null }
    /** Called at the moment when what came out of the book has to go, so that the form lets go of it too. */
    var onLetGo: () -> Unit = {}
    /** Called when the shop's values may stand there again. */
    var onShow: () -> Unit = {}
    /** Called when the book of the shop is another one than before. */
    var onBook: () -> Unit = {}

    private var api: Backend? = null
    private var shop: GuestShop? = null
    private var live: Live? = null
    private var outbox: Outbox? = null
    private var online = true
    private var deleting = false
    /** The system woke the app to send, so there is a way to the server, whatever the phone said about its signal before it slept. */
    private var woken = false
    /** Nothing goes out while the phone is offline, or while the person deletes everything. A shop that is over gets nothing more. */
    private val mayGoOut get() = (online || woken) && !deleting && state.value.link != Link.Ended
    private var failures = 0
    private var retry: kotlinx.coroutines.Job? = null
    private val opening = Mutex()
    /** Goes up when the person deletes everything or goes to another shop. What was asked before that may not write any more. */
    private var life = 0
    private fun <T> T.ifStill(asked: Int): T { if (asked != life) throw CancellationException("Another shop, or none"); return this }

    /** What the door of this shop said last about the right to see. Null = it said nothing yet. */
    private var mayLook: Boolean? = null
    /** Goes up with every sign-in and every shop. An answer from the session before is about somebody else, also in the same shop. */
    private var visit = 0
    /** What is known of the entries of this shop, what may be said of them, and when the shop is asked. */
    private var book = Book("")
    private fun newBook(shopId: String) = Book(shopId, session.rights(shopId), session.operations(shopId), book.order).also { wiped = it.rights; written = it.operations }

    // ---------- the right to see ----------

    private var hides: kotlinx.coroutines.Job? = null
    /** The records behind the entries of this phone, as the person opened them. */
    private val records = mutableMapOf<String, RecordRow>()
    /**
     * Shows or hides the shop's values, as it is now. A timer of a sleeping app comes too late, so whoever comes back to the screen calls this
     * before anything is drawn.
     */
    fun lookAtRight() {
        hides?.cancel()
        hides = null
        val left = book.right.left(steady())
        if (left > 0) {
            hides = scope.launch { delay(left); hides = null; lookAtRight() }
            if (state.value.mayShow) return
            // An answer to something else brings the values back. The line itself still stands at the no of the door.
            state.update { it.copy(mayShow = true, saysNo = it.saysNo && it.link == Link.Lost).typed() }
            onShow()
        } else if (state.value.mayShow) hide()
    }
    /** The one place where the shop's values go. Versions, states, proofs and the person's own words stay. */
    private fun hide() {
        records.clear()
        state.update { it.copy(mayShow = false, page = it.page?.hidden(), typed = null, mine = it.mine.map(Mine::letGo)) }
        live?.hide()
        onLetGo()
    }
    /** The shop said no to a question. What it gave goes at once, and what was asked before is from before the no. */
    private fun refused() {
        if (state.value.link == Link.Ended) return
        state.update { it.copy(turn = it.turn + 1) }
        book.refused()
        stopUndo()
        hide()
        state.update { it.copy(saysNo = true) }
        live?.giveUp()
    }
    /**
     * The rights of this person are others now. now = their number, when somebody named it. line = the line of now is of the new ones already, so
     * it stays. Every other line is given up. The entries on their way keep their numbers.
     */
    private fun otherRights(now: Long = book.rights, line: Boolean) {
        state.update { it.copy(turn = it.turn + 1) }
        book.newRights(now)
        stopUndo()
        hide()
        sameRights()
        if (!line) live?.giveUp()
    }
    /**
     * The one place that tells the page and the line what the book knows, also for the first number that anybody names. So no picture under lower
     * rights counts, wherever the higher number came from.
     */
    private fun sameRights() {
        state.update { it.copy(page = it.page?.raised(book.rights)) }
        live?.raise(book.rights)
    }
    /** What a no to a question about the book means: the session is over, or this person may not see it now. */
    private fun heardNo(error: Exception) {
        val no = error as? Refusal ?: return
        if (no.status in SHOP_OVER) over(no.status!!) else if (no.isNo) refused()
    }
    /**
     * The one gate after every wait, for somebody who goes on with an entry. It gives the entry as this phone keeps it now. Null = the shop said
     * something else about it meanwhile, for example that it was saved, so what the person wanted is not what they would want now.
     */
    fun still(entry: Mine, turn: Int): Mine? = since(turn) { state.value.mine.find { it.id == entry.id }?.takeIf { it.state == entry.state && (it.facts?.gone == true || it.facts?.version == entry.facts?.version) } }
    /**
     * The one way to go on with something that was read before a wait. In between this person may have lost the right to see it, or the phone went
     * into another shop, or the shop is over. Then nothing of it is written.
     */
    fun <T> since(turn: Int, write: () -> T): T {
        if (turn != state.value.turn || state.value.link == Link.Ended) throw CancellationException("Another right to see, or the shop is over")
        return write()
    }

    // ---------- what is heard ----------

    private fun onWord(word: LineWord) {
        if (state.value.link == Link.Ended) return
        when (word) {
            LineWord.Knocks -> book.knocks()
            LineWord.Opens -> { pictures = listOf(lives.toMap()); book.lineOpens() }
            LineWord.Asks -> pictures += lives.toMap()
            LineWord.Ends -> book.lineEnds()
            LineWord.Lost -> book.lost()
            LineWord.Speaks -> book.speaks(steady())
            is LineWord.Job -> book.hint(word.job, steady(), now())
            is LineWord.Picture -> {
                // What was read under older rights can hold what this person may no longer see, so it goes before this picture counts.
                if (book.rights in 1 until word.rights) otherRights(word.rights, line = true)
                val before = pictures.firstOrNull() ?: lives
                pictures = pictures.drop(1)
                val old = word.jobs.map { it.id }.filter { it in lost && lives[it] != before[it] }.toSet()
                book.picture(word.jobs, word.rights, steady(), now(), old)
                old.forEach(::had)
            }
        }
        settle()
    }
    /** Somebody named the rights of this person. Lower ones say nothing. */
    private fun heardRights(now: Long) { if (book.rights in 1 until now) otherRights(now, line = false) else if (now > book.rights) book.newRights(now) }
    /**
     * What the answer to something that makes a job says. Its rights count, and the rest is a word like one of the line.
     * before = the lives when it was sent. When the shop said since then that it has no such number, the answer is about the life before.
     */
    private fun hinted(job: JobInSnapshot, before: Map<String, Int>) {
        heardRights(job.rights)
        if (lives[job.id] != before[job.id]) {
            had(job.id)
            return settle()
        }
        book.hint(Hint(job), steady(), now())
        // It says which number to follow, and that number is asked about.
        book.follow(job.id, steady())
        settle()
    }

    /** Heard, but this phone had no room to write it down. The next word tries it again. */
    private val unwritten = mutableSetOf<String>()
    /** The undos and the rights that stand on the disk. */
    private var written: Map<String, Long> = emptyMap()
    private var wiped = 0L
    /** After every word and every answer: what is known now goes to the lists, the disk and the lock screen, and whatever is due is asked. */
    private fun settle() {
        sameRights()
        val was = state.value
        val heard = was.mine.filter(was::isHere).mapNotNull { entry -> book.facts(entry.id)?.takeIf { it != entry.facts || entry.id in unwritten }?.let { entry.id to it } }.toMap()
        state.update { it.copy(entries = book.all, rights = book.rights, hasLine = book.hasLine, mine = if (heard.isEmpty()) it.mine else it.mine.map { m -> heard[m.id]?.let { facts -> m.copy(facts = facts) } ?: m }) }
        unwritten += heard.keys
        var left = false
        for ((id, facts) in heard) {
            // The shop has it, so it does not wait on this phone any more.
            val waits = id in was.line || id in was.failed || id in was.beside
            if (written { session.keep(id, facts) }) {
                unwritten -= id
                // The first word about it also changes what would be lost.
                left = left || waits && (facts.version > 0 || facts.gone) || was.mine.any { it.id == id && it.facts == null }
            }
        }
        val at = was.shopId
        if (at != null && at == book.shopId) {
            if (book.operations != written && written { session.operations(at, book.operations) }) written = book.operations
            if (book.rights > wiped && written { session.raise(at, book.rights) }) wiped = book.rights
        }
        lookAtRight()
        // What the shop ended has an answer now, so the question before "delete everything" names one less. refresh counts by itself.
        if (heard.isNotEmpty() && !left) try { val all = session.everything(); state.update { it.copy(everything = all) } } catch (e: Exception) { onError(e); state.update { it.copy(everything = null) } }
        if (left) refresh() else ask()
    }
    /** False = this phone had no room. */
    private fun written(write: () -> Unit): Boolean = try { write(); true } catch (e: NoRoom) { onError(e); false }

    /** All lists as they stand on the disk now. */
    private fun refresh() {
        try {
            val last = session.last()
            val (line, failed) = last?.let { stores(it.shopId) }.let { it?.steps().orEmpty() to it?.failed().orEmpty() }
            val waiting = session.waiting()
            val beside = waiting.count { !it.held && !it.unread && it.id !in line }
            val goes = beside + line.count { !it.value.wentOut }
            val before = state.value.mine.associateBy { it.id }
            val kept = session.mine()
            if (last != null && book.shopId != last.shopId) book = newBook(last.shopId)
            for (entry in kept) if (last != null && entry.shopId == last.shopId) book.remember(entry.id, entry.kind, entry.facts, steady())
            // What was heard a moment ago may not be on the disk, when the phone had no room for it at that moment.
            val mine = kept.map { m -> m.copy(facts = before[m.id]?.facts ?: m.facts, record = records[m.id] ?: m.record) }
            state.update {
                it.copy(
                    shopId = last?.shopId, shopName = session.shopName(), joined = session.joined(), mine = mine, line = line, beside = waiting.filter { w -> !w.unread }.map { w -> w.id }.toSet(),
                    failed = failed.mapNotNull { f -> f.id?.let { id -> id to f.reason } }.toMap(), waiting = goes, unanswered = beside + line.size, held = waiting.count { w -> w.held },
                    loose = waiting.count { w -> w.shopId == null && !w.held && !w.unread }, stake = last?.let { at -> session.stake(at.shopId) } ?: Stake(), everything = session.everything(),
                    phone = it.phone.copy(waiting = goes),
                )
            }
            // It went out, and its answer got lost with the app. The shop is asked under its own number.
            val now = state.value
            if (now.link != Link.Ended) for (m in now.mine) if (now.isHere(m) && !m.unread && m.facts == null && m.id !in now.line && m.id !in now.failed && m.id !in now.beside && m.id !in sending && !book.knows(m.id)) book.follow(m.id, steady())
            settle()
        } catch (e: Exception) {
            onError(e)
            state.update { it.copy(stake = null, everything = null) }
        }
    }
    private fun stores(shopId: String) = session.store(shopId)

    // ---------- asking ----------

    /** Who waits for an answer about an entry, the first one first. */
    private val waiters = mutableListOf<Pair<String, CompletableDeferred<JobInSnapshot>>>()
    /** Looks again when a question is due. */
    private var looks: kotlinx.coroutines.Job? = null
    /** The entry on the screen, and the rows of an open list. */
    private var opened: String? = null
    private val rows = mutableSetOf<String>()
    /** The entry of a notice. */
    var noticed: String? = null
        set(id) { if (id != field) { field = id; settle() } }
    /** Wishes that are being sent. */
    private val sending = mutableSetOf<String>()
    private var asking = false

    /** The person sees this entry now, or none. */
    fun shows(entry: String?) { if (entry != opened) { opened = entry; settle() } }
    /** A row of a list came onto the screen, or left it. */
    fun shows(row: String, now: Boolean) { if (if (now) rows.add(row) else rows.remove(row)) settle() }
    /** Every entry that somebody sees: the open one first, then the rows from above, then the one of a notice. An undo is seen with its entry. */
    private fun seenNow(): List<String> {
        // The shop was entered just now and its line opens next. That one says all of it, so nobody is impatient.
        if (live == null) return emptyList()
        val now = state.value
        val ids = listOfNotNull(opened) + now.mine.map { it.id }.filter { it in rows } + listOfNotNull(noticed)
        // Before a forgotten undo goes once more, the phone has to know what stands there of the entry that it takes back.
        fun of(id: String) = if (now.isForgotten(id)) now.mine.filter { it.id == id }.mapNotNull { it.over } else emptyList()
        return ids.flatMap { id -> listOf(id) + now.mine.filter { it.kind == JobKind.Undo && it.over == id }.map { it.id } + of(id) }.distinct()
            .filter { id -> id !in now.line && now.mine.any { it.id == id && !it.unread && now.isHere(it) } }
    }
    /** Asks whatever is due. Questions of the line of this phone go first, also when nobody looks. */
    private fun ask() {
        // An answer can come back before the question has returned. Then the loop that runs sees to what is due now.
        if (asking) return
        looks?.cancel()
        looks = null
        val client = api ?: return
        if (shop == null || state.value.link == Link.Ended || deleting) return
        for (id in book.giveUp(steady())) answer(id) { it.completeExceptionally(NoAnswer()) }
        asking = true
        val later = try {
            var next = book.next(seenNow(), waiters.map { it.first }, steady())
            while (next.id != null) { ask(next.id, client); next = book.next(seenNow(), waiters.map { it.first }, steady()) }
            next.later
        } finally { asking = false }
        if (later != null && api === client) looks = scope.launch { delay(maxOf(10, later - steady())); looks = null; settle() }
    }
    private fun ask(id: String, client: Backend) {
        val number = book.ask(id, steady(), now())
        val kind = state.value.mine.find { it.id == id }?.kind
        val here = visit
        fun isNow() = here == visit && state.value.link != Link.Ended
        scope.launch {
            val said = try { client.readJob(id, kind = kind) } catch (e: CancellationException) { throw e } catch (_: NoSuchJob) { null } catch (e: DamagedAnswer) { e.job } catch (e: Exception) {
                // Also when the entry went again meanwhile and nobody waits for this number: a no is about the person or the shop (rule 15).
                if (!isNow()) return@launch
                if (book.fails(number, steady(), after = (e as? Refusal)?.after ?: 0)) answer(id) { it.completeExceptionally(e) }
                onError(e)
                heardNo(e)
                return@launch settle()
            }
            answered(number, id, said, isNow())
        }
    }
    private fun answered(number: Int, id: String, said: JobInSnapshot?, isNow: Boolean) {
        when (val meant = book.answer(number, said, proves = said?.proves(state.value.mine.find { it.id == id }) == true, steady())) {
            // The shop said since then that it has no such number, so the job in it is from before (rule 18). But the rights that it names are of the
            // person who is here, and the shop once had the entry.
            Book.Meaning.Nothing -> if (said != null && isNow) { heardRights(said.rights); had(id) } else return
            Book.Meaning.Late -> Unit
            Book.Meaning.OtherRights -> otherRights(line = false)
            Book.Meaning.Good -> answer(id) { it.complete(checkNotNull(said)) }
            is Book.Meaning.Unknown -> {
                lives[id] = (lives[id] ?: 0) + 1
                if (meant.knew) lost += id
                answer(id) { it.completeExceptionally(NoSuchJob()) }
            }
        }
        settle()
    }
    /** Everybody who waits for an answer about this entry has it now. */
    private fun answer(id: String, tell: (CompletableDeferred<JobInSnapshot>) -> Unit) {
        val all = waiters.filter { it.first == id }
        waiters -= all.toSet()
        for ((_, one) in all) tell(one)
    }
    private fun nobodyAnswers(why: Exception) {
        val all = waiters.toList()
        waiters.clear()
        for ((_, one) in all) one.completeExceptionally(why)
    }
    /** Asks about one entry as soon as the book allows it. Returns when an answer came that counts, and throws when none came. */
    internal suspend fun question(id: String): JobInSnapshot {
        check(api != null && shop != null && state.value.link != Link.Ended) { "Nobody can be asked" }
        // The shop of now knows nothing of an entry of the one before, and its no would stand beside that entry for ever.
        check(state.value.mine.none { it.id == id && it.shopId != null && !state.value.isHere(it) }) { "An entry of another shop" }
        // Nobody is asked without a network, and that can take hours. Whoever wanted to know hears so at once.
        if (!online && !woken) throw NoAnswer()
        val waits = id to CompletableDeferred<JobInSnapshot>()
        waiters += waits
        return try { settle(); waits.second.await() } finally { waiters -= waits }
    }
    /** Sends something for an entry, and gives it up after 25 seconds. What the shop says is a hint, and it counts also when it comes late. */
    private suspend fun send(run: suspend () -> JobInSnapshot): JobInSnapshot {
        val here = visit
        val before = lives.toMap()
        val answer = CompletableDeferred<JobInSnapshot>()
        val stop = scope.launch { delay(Times.QUESTION_LIMIT); answer.completeExceptionally(NoAnswer()) }
        scope.launch {
            fun isNow() = here == visit && state.value.link != Link.Ended
            try {
                val said = run()
                if (isNow()) hinted(said, before)
                answer.complete(said)
            } catch (e: Exception) {
                if (e is DamagedAnswer && isNow()) hinted(e.job, before)
                if (e is Refusal && e.status in SHOP_OVER && isNow()) over(e.status!!)
                answer.completeExceptionally(e)
                if (e is CancellationException) throw e
            } finally { stop.cancel() }
        }
        return answer.await()
    }

    /** What waits until somebody looks again. A hidden app rings nobody. */
    private var owed: (suspend () -> Unit)? = null
    private fun later(ms: Long, run: suspend () -> Unit) { retry?.cancel(); owed = null; retry = scope.launch { delay(ms); retry = null; if (seen()) run() else owed = run } }

    /** Without a network and with the app away nobody asks, and every wait stands still. Called when nobody follows an entry from outside any more. */
    fun rest() {
        book.rests(!online || !seen(), steady())
        settle()
    }
    /** Without a network and with the app away nobody asks. */
    val mayAsk get() = online && seen()
    /** Only the wakes of the session of now come here. A 401 or a 410 says the same there as everywhere. */
    private fun wakeFailed(error: Exception) {
        onError(error)
        if (error is Refusal && error.status in SHOP_OVER && shop != null) over(error.status!!)
    }
    /** The app is on the screen, or the network came back. */
    fun look() {
        if (addresses == null) return
        if (seen()) { woken = false; lookAtRight() }
        rest()
        val open = live
        open?.looked()
        // What waits beside the line goes too, also when the work in the background or a search opened the line while nobody looked.
        if (open == null || seen() && state.value.link != Link.Ended) go()
        if (seen()) owed?.let { run -> owed = null; scope.launch { quietly(run) } }
    }

    fun setOnline(value: Boolean) {
        online = value
        state.update { it.copy(phone = it.phone.copy(offline = !value)) }
        if (!value) book.offline()
        rest()
        if (!value && !woken) nobodyAnswers(NoAnswer())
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
                if (left) { over(410); return null }
            }
            val client = Backend(checkNotNull(addresses), http, scope, kept?.let { DoorRequest(CONTRACT_VERSION, it.shopId, it.guestCredential) }, ::wakeFailed, signIn)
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
        nothingKnown()
        book = newBook(next.shopId)
        return openLine(client, next)
    }

    private fun openLine(client: Backend, at: GuestShop): Outbox {
        api = client
        shop = at
        val here = visit
        fun isNow() = check(here == visit) { "Another shop, or none" }
        // A forgotten one goes only when the person says so. The disk may still be busy with taking it out of this line.
        // Looked at in the moment in which it goes: an old answer can have come since this line took it.
        fun mayGoAgain(id: String) = check(!state.value.isForgotten(id)) { "The person is asked first" }
        val line = Outbox(
            Delivery(at.shopId, { job -> isNow(); send { mayGoAgain(job.id); sentNow += job.id; client.addJob(job) } }, { id, _ -> isNow(); if (id !in sentNow) book.wentOutBefore(id); question(id) }), stores(at.shopId), scope, mayGoOut, disk,
            onChange = { _, _ -> refresh() }, onError = onError, onTaken = { n, id, answer -> session.finish(at.shopId, n, id, answer.id) },
        )
        outbox = line
        state.update { it.copy(shop = true) }
        refresh()
        return line
    }

    /**
     * The shop of this phone is over. It stays remembered until the person opens another one, so that its entries are never without an owner.
     * Nobody can be asked any more, so nothing that was known is said as the state of now.
     * A 401 says that only this session is over. The shop can go on for the same person.
     */
    private fun over(status: Int) {
        if (state.value.link == Link.Ended) return
        live?.close()
        state.update { it.copy(link = Link.Ended, shopIsOver = status != 401, turn = it.turn + 1, page = it.page?.quiet()) }
        book.ends()
        stopUndo()
        hide()
        nobodyAnswers(IllegalStateException("The shop is over"))
        val line = outbox
        if (line != null) scope.launch { quietly { line.setOnline(false) } }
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

    /** Somebody looks. A search can have opened the shop, or the work in the background, and no line went with it. */
    private suspend fun shopWithLine(): Outbox? = ensureShop()?.also { if (live == null) open() }

    private suspend fun begin() {
        outbox?.let { if (live != null || state.value.link == Link.Ended) return moveWaiting(it) }
        val asked = life
        state.update { it.copy(link = Link.Opening) }
        try {
            val line = shopWithLine() ?: return
            failures = 0
            moveWaiting(line)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            onError(e)
            Unit.ifStill(asked)
            if (live != null) return // It is in the shop. What could not be written now is tried again with the next look.
            state.update { it.copy(link = Link.Lost) }
            later(Times.waitAfter(++failures)) { begin() }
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
                val client = Backend(at, http, scope, null, ::wakeFailed, signIn)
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
            ?: Page(at.shopId, book.rights)
        state.update { it.copy(link = Link.Opening, page = known) }
        live = Live(known, scope, ::door, wires, now, seen, ::onPage, ::onDoor, onError, steady, ::onWord).also { it.open() }
        val client = api
        // onError hears it when it fails. The door asks for the machine too.
        val ring: suspend () -> Unit = { try { client?.wake() } catch (e: CancellationException) { throw e } catch (_: Exception) { } }
        if (seen()) scope.launch { ring() } else owed = ring
    }

    private suspend fun door(): DoorAnswer {
        val (asked, here, turn) = Triple(life, visit, state.value.turn)
        try {
            return checkNotNull(api).door()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Unit.ifStill(asked)
            // A no counts also when it is late. A slow failure from before the last no says nothing about the line of now.
            val isLate = turn != state.value.turn
            if (here == visit) heardNo(e)
            if (here == visit && !isLate) {
                state.update { if (it.link == Link.Ended) it else it.copy(link = Link.Lost, saysNo = it.saysNo && e is Refusal && e.isNo) }
            }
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
            if (mayLook?.let { it != sees } ?: !sees) { otherRights(line = true); settle() }
            mayLook = sees
        }
        if (link == Link.Busy) later(20_000) { open() }
    }

    private fun onPage(page: Page) {
        if (state.value.link == Link.Ended) return
        val moved = page.headRev != state.value.page?.headRev
        state.update { it.copy(page = page, link = if (page.needSnapshot) it.link else Link.Open, saysNo = it.saysNo && page.needSnapshot).typed() }
        // The shop of somebody else runs after all. So what was written when it seemed to be over stays here until the person sends it.
        if (state.value.link == Link.Open && state.value.joined && state.value.loose > 0) try { session.holdBack(); refresh() } catch (e: Exception) { onError(e) }
        if (moved) onBook()
    }
    /** The letters of the box that is being typed, read from the old screen. */
    private fun Now.typed(): Now {
        val at = box?.let { (_, key) -> form.fields.find { it.key == key }?.box?.at }
        return copy(typed = if (at != null) screen?.let { letters?.typedSoFar(it, at) } else null)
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
        remember(new)
        try { session.keep(new.copy(shopId = new.shopId ?: if (ended) null else session.shop()?.shopId)) } catch (e: NoRoom) { onError(e); return false }
        refresh()
        if (addresses != null && !ended) go()
        return true
    }

    private fun remember(entry: Mine) { if (state.value.mayShow) entry.record?.takeIf { it.values.isNotEmpty() }?.let { records[entry.id] = it } }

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

    /**
     * The person throws away an entry that stayed here, or one of a shop that is over for this phone. As long as the shop can still say what became of it,
     * it stays. The app asks before this.
     */
    fun throwAway(id: String) {
        val said = state.value.said(id)
        if (session.waiting().none { it.id == id && it.held } && (!said.over || said.status.say == Say.Saved || said.status.say == Say.Undone)) return
        session.throwAway(id)
        refresh()
    }

    /** "Try again" for an entry of which nobody knows the outcome. It asks with the same number, so nothing can be typed twice. */
    suspend fun ask(id: String) {
        check(state.value.link != Link.Ended) { "The shop is over" }
        book.tryAgain(id, steady())
        if (id in state.value.line) checkNotNull(outbox) { "The shop is over" }.setOnline(mayGoOut) else question(id)
    }
    /**
     * The person says that a forgotten entry goes once more. The same words go under the same number (rule 18). An undo needs a new look at what
     * would go, so that one goes through undo().
     */
    suspend fun sendAgain(id: String) {
        val entry = state.value.mine.find { it.id == id }
        val at = session.shop()
        check(state.value.isForgotten(id) && entry != null && entry.mayChange && at != null && at.shopId == entry.shopId) { "Nothing that could go again" }
        begins(id)
        // When it could not be kept it says again what the disk says of it.
        try { session.sendAgain(entry, at.shopId) } finally { refresh() }
        checkNotNull(outbox) { "The shop is over" }.setOnline(mayGoOut)
    }
    /** Goes up when the shop says that it has no such number. What was sent before says nothing about its state then (rule 18). */
    private val lives = mutableMapOf<String, Int>()
    /**
     * The lives when each picture that did not come yet was asked for. It can show the shop as it was then, so what it says of an entry that the
     * shop did not know since is about the life before.
     */
    private var pictures = listOf<Map<String, Int>>()
    /**
     * What the shop had once and did not know later. Of any other entry nobody knows that it was there before, and then a picture that names it says
     * that it arrived by now.
     */
    private val lost = mutableSetOf<String>()
    /** What went out since the app was started. Of any other one the phone can have heard more than it could write down. */
    private val sentNow = mutableSetOf<String>()
    /**
     * An answer to something from before the shop said that it has no such number. The person is asked then, also one who was asked before.
     * An undo takes nothing back twice.
     */
    private fun had(id: String) {
        val entry = state.value.mine.find { it.id == id } ?: return
        if (entry.kind == JobKind.Undo) return
        lost += id
        book.had(id, steady(), now())
    }
    /** Nothing that was heard of this number counts any more. */
    private fun begins(id: String) {
        book.forgets(id)
        unwritten -= id
        state.update { now -> now.copy(entries = book.all, mine = now.mine.map { if (it.id == id) it.copy(facts = null) else it }) }
    }
    /** Asks whether the shop knows this number at all. False only when the shop itself said that it does not. */
    suspend fun isThere(id: String): Boolean {
        // One that still waits on this phone goes out under its own number. The shop cannot know it yet, and that would mean nothing.
        check(shop != null && state.value.link != Link.Ended && id !in state.value.line && id !in state.value.beside) { "Nobody can be asked" }
        val turn = state.value.turn
        val there = try { question(id); true } catch (_: NoSuchJob) { false }
        return since(turn) { there }
    }

    private suspend fun quietly(run: suspend () -> Unit) = try { run() } catch (e: CancellationException) { throw e } catch (e: Exception) { onError(e) }

    /** The work in the background: sends what waits, without a socket. True when nothing is left. */
    suspend fun sendWaiting(): Boolean {
        if (addresses == null) return true
        if (deleting) return false // That can still fail, and then they go on waiting.
        refresh()
        if (state.value.unanswered == 0 && session.shop() == null) return true
        val line = ensureShop() ?: return true // It waits for the person, not for the network.
        woken = !seen() // The person can be back by now. Then the phone itself knows its signal.
        moveWaiting(line)
        line.setOnline(mayGoOut)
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

    suspend fun find(query: String): List<Found> {
        checkNotNull(shopWithLine()) { "The shop is over" }
        val (here, rights) = visit to book.rights
        val (turn, at) = state.value.turn to checkNotNull(shop).shopId
        val rows = try { checkNotNull(api).findRecords(form.id, query) } catch (e: Refusal) { if (here == visit) heardNo(e); throw e }
        return since(turn) { rows.map { Found(it, at, turn, rights) } }
    }
    /** One record as it is now. */
    suspend fun again(key: String): RecordRow {
        val rights = book.rights
        val rows = find(key)
        // What this person may not see is not gone.
        check(state.value.mayShow && rights == book.rights) { "Another right to see" }
        val found = rows.find { it.row.key == key } ?: throw NoRecord()
        check(state.value.shows(found)) { "Another right to see" }
        return found.row
    }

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
            val here = visit
            val found = try { client.previewUndo(jobId, page?.headRev ?: 0) } catch (e: Refusal) { if (here == visit) refusedUndo(jobId, e); throw e }
            // One for a book that has moved meanwhile, or that shows nothing, is not one to ask the person about.
            if (found != null && (here != visit || !isOfNow(found) || !state.value.mayShow)) throw Refusal(null, 409, Refusal.Word.BookMoved)
            // It names another record than the saved entry. That one is never shown, and never taken back.
            if (found != null && state.value.receipt(jobId)?.let(found::takes) == false) throw UndoCannot()
            found
        }, ring = { quietly { client.wake() } })
        undoing = wait
        wait.look(front)
        return try { wait.value() } finally { if (undoing === wait) undoing = null }
    }
    /**
     * The shop can say at that moment that the entry is not saved any more. Then that is asked about. Or the shop is over. Any other no is only the
     * answer to this wish, and hides nothing.
     */
    private fun refusedUndo(of: String, error: Refusal) {
        if (error.status in SHOP_OVER) over(error.status!!) else if (error.word == Refusal.Word.NotSaved) { book.notSaved(of); settle() }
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
        // The shop had it and forgot it. The person says it once more, and it goes under the same number (rule 18).
        if (state.value.isForgotten(first.id)) return first.id
        first.state?.let { return first.id.takeIf { _ -> !it.isNotIn } }
        return first.id.takeIf { isThere(it) || state.value.isForgotten(it) }
    }
    /** turn = when the person said it, before the shop was asked anything. */
    private suspend fun wish(entry: Mine, turn: Int, run: suspend (Backend) -> JobInSnapshot): String {
        val asked = life
        val here = checkNotNull(shop).shopId
        val before = state.value.mine.any { it.id == entry.id }
        // Written down first: when the answer gets lost, the shop may have taken it, and the phone still knows its number.
        sending += entry.id
        try {
            since(turn) { if (state.value.isForgotten(entry.id)) begins(entry.id); remember(entry); session.remember(entry) }
            refresh()
            val client = checkNotNull(api)
            try { send { run(client) } } catch (e: UnclearAnswer) { Unit.ifStill(asked); onError(e) }.ifStill(asked)
            check(state.value.link != Link.Ended && shop?.shopId == here) { "The shop is over" }
        } catch (e: Refusal) {
            // A clear no to the first try: there is nothing to remember. The words of one that went out before stay, because that first one can
            // still be on its way. An undo has none.
            if (asked == life && permanentReason(e) != null && !(before && entry.kind == JobKind.Edit)) { session.drop(entry.id); refresh() }
            throw e
        } finally {
            sending -= entry.id
            // Without an answer nobody knows what became of it. It is followed under its own number.
            if (asked == life && !book.knows(entry.id)) refresh()
        }
        return entry.id
    }

    /** Is it still about the book of now, and is there something to see in it? */
    private fun isOfNow(preview: UndoPreview) = preview.showsARow && preview.expectedHead == state.value.page?.headRev && Instant.parse(preview.endsAt).toEpochMilli() > now()
    /** The person said yes to exactly this preview. When it does not stand any more it throws OldPreview, and nothing went out. */
    suspend fun undo(preview: UndoPreview, turn: Int = state.value.turn): String = once("undo ${preview.targetJobId}") {
        val first = askedBefore(JobKind.Undo, preview.targetJobId)
        if (first != null && !state.value.isForgotten(first)) return@once first
        // Asked last, because the book can move while the shop answers.
        val here = state.value
        val of = here.mine.find { it.id == preview.targetJobId }
        val receipt = here.receipt(preview.targetJobId)
        if (here.link == Link.Ended || of == null || of.shopId == null || of.shopId != shop?.shopId || here.turn != turn || here.page?.needSnapshot != false || !isOfNow(preview) || receipt == null || !preview.takes(receipt)) throw OldPreview()
        val entry = Mine(first ?: numberFor("undo", preview.previewId), JobKind.Undo, form.id, form.version, shopId = of.shopId, over = preview.targetJobId, goneRow = receipt.changedRowKey)
        try { wish(entry, turn) { it.requestUndo(entry.id, preview.previewId) } } catch (e: Refusal) {
            refusedUndo(preview.targetJobId, e)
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
        val first = askedBefore(JobKind.Edit, entry.id)
        if (first != null && !state.value.isForgotten(first)) return@once first
        val now = checkNotNull(still(entry, turn)) { "The shop said something newer" }
        val id = first ?: numberFor("keep", entry.id, "${there.rowVersion}", there.hash)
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
                over(410)
                throw e
            }
            signIn?.end()
            closeLine()
        } finally {
            deleting = false
            // The server said no, so what waits goes on.
            if (state.value.link != Link.Ended) scope.launch { outbox?.setOnline(mayGoOut) }
        }
        nothingKnown()
        book = Book("", order = book.order)
        state.value = Now(if (addresses == null) Link.Off else Link.Resting, phone = Phone(offline = !online), turn = state.value.turn + 1)
        refresh()
    }

    private suspend fun end() {
        // As long as there is a key, the server is asked. That the shop is over may be only what this phone thinks: its clock can be wrong,
        // and the server can have moved the time.
        val at = session.withKey()
        if (at != null && addresses != null) try {
            val client = api ?: Backend(addresses, http, scope, DoorRequest(CONTRACT_VERSION, at.shopId, at.guestCredential), onError, signIn)
            if (session.joined()) client.endGuestSession() else client.endGuestShop()
        } catch (e: Exception) {
            // A shop that is already over cannot be ended, and that keeps nothing on this phone.
            if (e !is Refusal || e.status !in SHOP_OVER) throw e
        }
    }

    fun close() { life++; closeLine() }

    /** Nothing of the shop before counts for the next one. The numbers of the questions go on, so nothing that began for the person before confirms anything. */
    private fun nothingKnown() {
        onLetGo()
        unwritten.clear()
        records.clear()
        sending.clear()
        mayLook = null
        hides?.cancel()
        state.update { it.copy(page = null, entries = emptyMap(), mayShow = false, saysNo = false, shopIsOver = false, typed = null, mine = it.mine.map(Mine::letGo), turn = it.turn + 1) }
    }

    private fun closeLine() {
        visit++
        // The shop goes first. What stops below still says a word, and after a word somebody may be asked: about the shop that this phone leaves.
        val (client, line, entries) = Triple(api, live, outbox)
        live = null; outbox = null; api = null; shop = null
        stopUndo()
        nobodyAnswers(IllegalStateException("The phone went into another shop"))
        looks?.cancel()
        retry?.cancel()
        retry = null
        owed = null
        client?.stopWakes()
        line?.close()
        entries?.close()
    }

    // Last, because it needs everything above.
    init { refresh() }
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
