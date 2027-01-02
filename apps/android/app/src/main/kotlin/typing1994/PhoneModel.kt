// What the person is doing now: the open form, or one entry with its answer. The same rules as apps/web/src/app/usePhone.ts.
package typing1994

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import typing1994.contract.EditsRow
import typing1994.contract.Field
import typing1994.contract.Form
import typing1994.contract.JobState
import typing1994.contract.JobKind
import typing1994.contract.ReceiptView
import typing1994.contract.RecordRow
import typing1994.contract.Role
import typing1994.contract.UndoPreview
import typing1994.logic.Confidence
import typing1994.logic.DraftEntry
import typing1994.logic.Fix
import typing1994.logic.Found
import typing1994.logic.Go
import typing1994.logic.Held
import typing1994.logic.JobNumbers
import typing1994.logic.Line
import typing1994.logic.Link
import typing1994.logic.Mine
import typing1994.logic.NoRecord
import typing1994.logic.NoRoom
import typing1994.logic.Now
import typing1994.logic.OldPreview
import typing1994.logic.Origin
import typing1994.logic.Program
import typing1994.logic.Reader
import typing1994.logic.Refusal
import typing1994.logic.Same
import typing1994.logic.Say
import typing1994.logic.Stake
import typing1994.logic.Times
import typing1994.logic.UnclearAnswer
import typing1994.logic.UndoCannot
import typing1994.logic.UndoSlow
import typing1994.logic.WouldLose
import typing1994.logic.checkAll
import typing1994.logic.asRead
import typing1994.logic.fieldsFor
import typing1994.logic.inOrder
import typing1994.logic.letGo
import typing1994.logic.mayBeIn
import typing1994.logic.missing
import typing1994.logic.originOf
import typing1994.logic.paste
import typing1994.logic.ready
import typing1994.logic.turned

enum class Trouble { Full, Failed, /** These words are of another shop. */ Elsewhere, /** Nobody made the preview of an undo in time. */ UndoSlow, /** The shop does not take it back. */ UndoCannot, /** More records match than one answer holds. */ TooWide, /** The one that matches is too large. */ TooLarge, /** The shop has no such record any more. */ Gone }
internal fun troubleOf(error: Exception) = when {
    error is NoRoom -> Trouble.Full
    error is NoRecord -> Trouble.Gone
    error is Refusal && error.tooMuch == Refusal.TooMuch.Wide -> Trouble.TooWide
    error is Refusal && error.tooMuch == Refusal.TooMuch.Large -> Trouble.TooLarge
    else -> Trouble.Failed
}
/** What keeps Save from taking the words in the form. */
sealed interface WhyNot {
    /** The shop is over. */
    data object Over : WhyNot
    /** The words are of another shop. */
    data object Elsewhere : WhyNot
    /** The record is not in the book any more. */
    data object Gone : WhyNot
    /** The record has to be read again first. It could not be, or it is being read. */
    data class Unread(val trouble: Trouble?) : WhyNot
    /** The same words may be in already, and the person is asked. */
    data object Doubt : WhyNot
    /** Nothing is changed. */
    data object Same : WhyNot
}
/** The box that needs the person after a tap on Save. n changes with each tap, so the keyboard goes there again. */
data class Ask(val key: String? = null, val same: Boolean = false, val n: Int = 0)

/** What is in the form at this moment: nothing, the words of a new entry, or a change of a record. A record never goes into another shop. */
enum class Writing { Nothing, Words, Change }
/** All that goes away with a shop. */
data class Leaving(val stake: Stake, val writing: Writing) {
    val isNone get() = stake.isNone && writing == Writing.Nothing
    /** More than the person has seen. */
    fun exceeds(agreed: Leaving) = stake.exceeds(agreed.stake) || writing != Writing.Nothing && writing != agreed.writing
}

/** One box of a conflict. mine = null: this person did not touch that box, so what the other one wrote stays. */
data class Compared(val field: Field, val theirs: String, val mine: String?)

class PhoneModel(val line: Line, val form: Form, val program: Program, private val scope: CoroutineScope, newId: () -> String = { java.util.UUID.randomUUID().toString() }, private val onSent: (String) -> Unit = {}) {
    val fields = fieldsFor(form, Role.Guest)
    var draft by mutableStateOf(DraftEntry()); private set
    /** The entry on the screen. Null = the open form. */
    var shown: String?
        get() = onScreen
        private set(id) { if (id != onScreen) { opened++; keepIt() }; onScreen = id; line.shows(id) }
    private var onScreen by mutableStateOf<String?>(null)
    /** The person tapped Undo, and what would go is not known yet. */
    var preparing by mutableStateOf(false); private set
    /** What would go. The person still has to say yes. */
    var preview by mutableStateOf<UndoPreview?>(null); private set
    /** Goes up with every tap that starts or stops an undo, so that an answer to an older one is thrown away. */
    private var undos = 0
    /** Goes up with every other entry on the screen, so that a late answer about the one before neither takes its place nor says something there. */
    private var opened = 0
    /** Entries whose undo the person said yes to, as long as the shop has not answered. Nobody can say "keep it" any more. */
    internal var approved by mutableStateOf(emptySet<String>()); private set
    val takingBack get() = shown in approved
    var ask by mutableStateOf(Ask()); private set
    /** How many saved entries the person has looked at and left. */
    var finished by mutableStateOf(0); private set
    var trouble by mutableStateOf<Trouble?>(null)
    /** Why the record that is open here could not be read again. It lives with that reading, and goes when the next one works. */
    private var unread by mutableStateOf<Trouble?>(null)
    /** The shop has no such record any more. What stands here stays to read and to copy, and only the person makes a new entry of it. */
    private var recordGone by mutableStateOf(false)
    /** The book in which the record that is open here was last seen. */
    private var lookedAt: Long? = null
    private var looking = false
    /** What keeps Save from taking these words. It always stands first above Save, and an error of something else never hides it. */
    fun whyNot(now: Now): WhyNot? {
        val over = now.link == Link.Ended
        return when {
            over && draft.shopId != null -> WhyNot.Over
            !draft.isEmpty && now.shopId != null && (draft.shopId != null || draft.row != null) && draft.shopId != now.shopId -> WhyNot.Elsewhere
            recordGone -> WhyNot.Gone
            draft.isBare -> WhyNot.Unread(unread)
            doubt -> WhyNot.Doubt
            ask.same -> WhyNot.Same
            over -> WhyNot.Over
            else -> null
        }
    }
    /** The error that stands under that reason, or alone. Not when it says the same. */
    fun also(why: WhyNot?): Trouble? = trouble.takeUnless { why is WhyNot.Unread && why.trouble == it || why == WhyNot.Elsewhere && it == Trouble.Elsewhere }
    /** What a pasted message had that fits no box. */
    var unused by mutableStateOf<List<String>?>(null); private set
    /** This would go away with the shop that is over. The person is asked, and lose goes on. */
    var wouldLose by mutableStateOf<Leaving?>(null)
    /** The shop knows the number of the entry on the screen. Its words under a new number can stand in the book twice, so the person is asked. */
    var mayDouble by mutableStateOf(false)
    /** Save was tapped on words that may be in already. Only saveTwice goes on, another tap on Save is no yes. */
    var doubt by mutableStateOf(false); private set
    private val numbers = JobNumbers(newId)
    /** Entries whose words are being sent once more. Each takes its place before the shop is asked, so a second tap finds it taken. */
    private val retrying = mutableSetOf<String>()
    /** Day, month and year as the language of now writes them. */
    private var order: String? = null
    /** True while the disk holds a draft too. */
    private var stored = false

    /** The record of a conflict as it is now. It stands beside the person's own words, and only this version goes out with "Keep mine". */
    var theirs by mutableStateOf<RecordRow?>(null); private set

    init {
        line.onLetGo = ::letGo
        line.onShow = { if (draft.isBare && !readRefused) { readFails = 0; readAgain() } }
        line.onBook = ::lookAgain
        line.inForm = { draft.takeUnless { it.isEmpty }?.shopId }
        if (!line.keeps()) trouble = Trouble.Full
        // What was being written when Android ended the app.
        line.held()?.let { held ->
            draft = held.draft
            stored = !draft.isEmpty
            shown = held.shown?.takeIf { id -> line.news.value.mine.any { it.id == id } }
        }
    }

    /** The person reads the app in this language now. A date that stands in the form stays the same day. */
    fun readAs(reader: Reader) { order = reader.order; draft = draft.inOrder(form, order) }
    /** The words of an entry, with its dates in the order of now. */
    fun words(entry: Mine) = turned(entry.values, form, entry.order, order)
    /**
     * Reads the record that is open here again, with what the person typed on top. It stays the version that they opened, so the shop can still
     * tell when somebody else changed it. When nobody can be asked, the form says so and stays as it is.
     */
    private fun readAgain(tapped: Boolean = false) {
        val row = draft.row ?: return
        readRefused = false
        if (tapped) unread = null
        // An entry can stand on the screen meanwhile, and nothing of this is said under it.
        if (shown == null) trouble = null
        val head = line.news.value.page?.headRev
        scope.launch {
            val now = try { line.again(row.key) } catch (e: CancellationException) { throw e } catch (e: Exception) {
                if (draft.row != row) return@launch
                if (e is NoRecord) { unread = null; recordGone = true; lookedAt = head; return@launch }
                unread = troubleOf(e)
                if (shown == null) trouble = unread
                if (!tapped && e is Refusal && e.isNo) readRefused = true
                return@launch readLater(e)
            }
            if (draft.row == row) {
                unread = null
                recordGone = false
                lookedAt = head
                draft = draft.readAgain(now, form)
                // The question was about the record of before, so Save asks anew.
                doubt = false
            }
        }
    }
    /**
     * The shop said no to the last reading that went out by itself. The next one is the person's own, with Save, so that no reading repeats because
     * of its own no.
     */
    private var readRefused = false
    /** How often in a row nobody answered that reading, and the next one that waits. */
    private var readFails = 0
    private var nextRead: Job? = null
    /** Nobody answered, which says nothing about the record. So it is asked for again, a little later each time. */
    private fun readLater(error: Exception) {
        if (!(error is IOException || error is UnclearAnswer || error is Refusal && error.isNoAnswer)) return
        readFails++
        nextRead?.cancel()
        nextRead = scope.launch {
            do delay(maxOf((error as? Refusal)?.after ?: 0, Times.waitAfter(readFails))) while (!line.mayAsk)
            // Without the right to see nobody asks. When it is there again the reading begins by itself.
            if (draft.row != null && line.news.value.mayShow) if (draft.isBare) readAgain() else lookAgain()
        }
    }
    /**
     * The book is another one, so somebody can have deleted the record that is open here, or brought it back. Nobody waits for this answer, so it
     * says nothing when none comes.
     */
    private fun lookAgain() {
        val row = draft.row ?: return
        val head = line.news.value.page?.headRev ?: return
        if (head == lookedAt || !line.news.value.mayShow || !line.mayAsk || looking) return
        if (draft.isBare) { if (recordGone) readAgain(); return }
        looking = true
        scope.launch {
            var failed: Exception? = null
            val gone = try { line.again(row.key); false } catch (_: NoRecord) { true } catch (e: CancellationException) { throw e } catch (e: Exception) { failed = e; false } finally { looking = false }
            if (draft.row != row) return@launch lookAgain()
            failed?.let { return@launch readLater(it) }
            recordGone = gone
            lookedAt = head
            readFails = 0
            lookAgain()
        }
    }
    val writing get() = if (draft.row != null) Writing.Change else if (draft.isEmpty) Writing.Nothing else Writing.Words
    /** What goes away with the shop of now. Null = it cannot be counted, and then nothing may go. */
    fun leaving(now: Now = line.news.value): Leaving? = now.stake?.let { Leaving(it, writing) }
    /** What goes away with "delete everything". */
    fun everything(now: Now = line.news.value): Leaving? = now.everything?.let { Leaving(it, writing) }

    /** The app goes out of sight and may be ended any time. False = this phone has no room for the words, and the form says so. */
    fun hold(): Boolean {
        val kept = line.hold(if (draft.isEmpty && shown == null) null else Held(draft, shown))
        if (kept) stored = !draft.isEmpty else if (!draft.isEmpty || stored) trouble = Trouble.Full
        return kept || draft.isEmpty && !stored
    }

    /** Everything was deleted, so the form holds nothing either. */
    fun forget() { stored = false; fresh(); ask = Ask(); wouldLose = null }

    /** What came out of the book goes, at the moment when this person may not see it any more. Their own words stay. The record is read again when the shop says that they may. */
    private fun letGo() {
        // Whoever still waits for the question of an undo goes on waiting. The line ends that when it has to.
        preview = null
        theirs = null
        recordGone = false
        val less = draft.letGo(form)
        if (less == draft) return
        draft = less
        // A join took the draft off the disk already, and then it must not come back.
        if (stored && line.held() != null) hold()
    }

    private fun launch(work: suspend (Line) -> Unit) = scope.launch { run(work) }
    /** Something that needs the old computer. When it fails the app says so, once, in words. */
    suspend fun <T> run(work: suspend (Line) -> T): T? {
        trouble = null
        return try { work(line) } catch (e: CancellationException) { throw e } catch (e: Exception) { trouble = troubleOf(e); null }
    }

    /** The same for the entry on the screen. When another one is there meanwhile, nothing is said on it. */
    private fun about(work: suspend (Line) -> Unit) = scope.launch {
        val here = opened
        trouble = null
        try { work(line) } catch (e: CancellationException) { throw e } catch (e: Exception) { if (here == opened) trouble = troubleOf(e) }
    }

    private val over get() = line.news.value.link == Link.Ended
    /** The first word tells the shop. When it is over, the words wait for the next one. */
    private fun begun() = if (draft.isEmpty) draft.copy(shopId = if (over) null else line.shopId, order = order) else draft

    fun change(key: String, value: String) {
        draft = begun().let { it.copy(values = if (value.isEmpty() && it.isBare) it.values - key else it.values + (key to value), unsure = it.unsure - key) }
        if (ask.key == key || ask.same) ask = Ask(n = ask.n)
        doubt = false
    }

    /** True when an entry went out. */
    fun save(reader: Reader): Boolean = save(reader, sure = false)
    /** The person read that there may be two. */
    fun saveTwice(reader: Reader): Boolean = doubt && save(reader, sure = true)
    private fun save(reader: Reader, sure: Boolean): Boolean {
        doubt = false
        if (reader.order != order) readAs(reader)
        // These words were written for a shop that is over. The person says whether they come along, before they go anywhere.
        if (over && draft.shopId != null) { openShop(); return false }
        // A change needs its record. The form says that there is none, with the way to a new entry.
        if (recordGone) { ask = Ask(n = ask.n + 1); return false }
        // The person sees the record before a change of it goes out.
        if (draft.isBare) { readAgain(tapped = true); return false }
        return when (val next = ready(draft, form, fields, checkAll(draft, form, fields, reader), numbers.save())) {
            is Go -> {
                val origin = draft.origin ?: return post(next.entry)
                val rest = line.news.value.mayBeIn(origin).filter { it != next.entry.id }
                if (rest.isNotEmpty() && !sure) { doubt = true; ask = Ask(n = ask.n + 1); return false }
                post(next.entry.copy(kin = origin.kin, heirs = rest + next.entry.id))
            }
            is Fix -> { ask = Ask(key = next.key, n = ask.n + 1); false }
            Same -> { ask = Ask(same = true, n = ask.n + 1); false }
        }
    }

    /** False when a box that the old program needs is empty, or when the entry could not be kept. Then the form stays as it is and says so. */
    private fun post(entry: Mine): Boolean {
        missing(entry, form)?.let { ask = Ask(key = it, n = ask.n + 1); return false }
        val kept = try { line.post(entry) } catch (_: IllegalStateException) { trouble = if (entry.shopId != null && entry.shopId != line.shopId) Trouble.Elsewhere else Trouble.Failed; return false }
        if (!kept) { trouble = Trouble.Full; return false }
        // The draft went away with the same write. The form keeps nothing of it, so other words can never go under its number.
        stored = false
        fresh()
        shown = entry.id
        onSent(entry.id)
        return true
    }

    /** The record is not in the book any more, and the person makes a new entry of what stands here. Nothing goes out by that. */
    fun asNew() {
        if (!recordGone) return
        numbers.start()
        draft = draft.copy(row = null)
        recordGone = false
        unread = null
        trouble = null
        doubt = false
        ask = Ask(n = ask.n)
        if (stored) hold()
    }

    private fun fresh(next: DraftEntry = DraftEntry()) {
        numbers.start()
        draft = next.copy(order = order)
        shown = null
        trouble = null
        unread = null
        recordGone = false
        lookedAt = next.row?.let { line.news.value.page?.headRev }
        unused = null
        mayDouble = false
        doubt = false
        ask = Ask(n = ask.n)
        if (stored) hold()
    }

    /** Back to the form. Words that were not saved yet are still in it. */
    fun another() {
        if (shown?.let { line.news.value.state(it) } == JobState.Saved) finished++
        if (shown != null && !draft.isEmpty) { shown = null; trouble = null; mayDouble = false } else fresh()
    }
    /** Not into another shop than the one where it was found. */
    fun open(found: Found) { if (line.news.value.shows(found) && !over) fresh(DraftEntry(asRead(found.row, form, order), found.row, shopId = found.shopId)) else trouble = if (over) Trouble.Failed else Trouble.Elsewhere }

    fun show(id: String) {
        shown = id
        trouble = null
        mayDouble = false
    }

    /**
     * The words of an entry that is surely not in the book go back into the form. A change stays a change of the same record as the person saw
     * it, so the old program can still tell when somebody else changed it in the meantime. The refused one makes room when the new one is kept.
     */
    fun changeIt(tapped: Mine) {
        val entry = asKept(tapped)
        if (!entry.mayChange) return
        val now = line.news.value
        // Nobody can say any more whether this one is in. Its words can go into the next shop, and its number goes with them, so Save asks.
        if (now.said(entry.id).let { it.over && (it.status.say == Say.Unsure || it.status.say == Say.SetAside) } && entry.kind == JobKind.Add)
            return fresh(DraftEntry(words(entry), origin = originOf(entry).let { Origin(it.kin, now.mayBeIn(it)) }))
        if (!now.surelyOver(entry.id)) return
        // This one is surely not in, and it goes off the list when the next one is kept.
        val origin = originOf(entry).let { o -> Origin(o.kin, line.news.value.mayBeIn(o.copy(heirs = o.heirs - entry.id))) }
        val row: EditsRow = entry.row ?: return fresh(DraftEntry(words(entry), shopId = if (over) null else line.shopId, replaces = entry.id, origin = origin))
        fun open(record: RecordRow) = fresh(DraftEntry(asRead(record, form, order) + words(entry), record, shopId = entry.shopId, replaces = entry.id, origin = origin))
        entry.record?.takeIf { it.values.isNotEmpty() }?.let { return open(it) }
        val (here, turn) = opened to now.turn
        about { l ->
            val there = l.again(row.key).copy(rowVersion = row.rowVersion, hash = row.seenHash)
            if (here == opened && l.still(entry, turn) != null) open(there)
        }
    }

    /**
     * "Try again" for an entry that says that nobody can tell. The shop is asked about its number. An entry that the shop had and then forgot
     * goes once more instead, and keeps its number (rule 18): asking about that one would only bring the same answer again. The machine can have
     * typed it before the shop forgot it, whatever this phone heard last. So the person is always asked whether it may stand in the book twice.
     */
    fun ask(entry: Mine) {
        val now = line.news.value
        val over = entry.over
        if (!now.isForgotten(entry.id)) about { it.ask(entry.id) }
        // Nothing is taken back that the person did not see first.
        else if (entry.kind == JobKind.Undo && over != null) { if (shown == entry.id && !preparing && preview == null && !takingBack) prepare(over) }
        else if (!entry.mayChange) about { it.ask(entry.id) }
        else if (shown == entry.id) mayDouble = true
    }
    private fun sendAgain(entry: Mine) {
        if (retrying.add(entry.id)) about { it.sendAgain(entry.id); onSent(entry.id) }.invokeOnCompletion { retrying -= entry.id }
    }
    fun sendHeld(entry: Mine) { trouble = if (line.sendHeld(entry.id)) null else Trouble.Failed; if (trouble == null) onSent(entry.id) }
    fun throwAway(entry: Mine) { val here = opened; about { it.throwAway(entry.id); if (here == opened) another() } }

    /** The same words under a new number. The shop is asked first. When it knows or knew the number, the person has to say that they want it twice. */
    fun tryAgain(entry: Mine) {
        if (!entry.mayChange || !retrying.add(entry.id)) return
        val turn = line.news.value.turn
        about { l ->
            if (!l.isThere(entry.id)) {
                // The shop can have said something newer while this older answer was on its way.
                val kept = l.still(entry, turn) ?: return@about
                // It never said a word about this one, and its words went out under no other number. So they go without a question.
                // One that it had and forgot can have been typed before.
                if (!kept.known && l.news.value.mayBeIn(originOf(kept)).all { it == entry.id }) return@about again(kept)
            }
            // The answer can have settled it. Then there is nothing to try again.
            if (shown == entry.id && isOpen(entry.id)) mayDouble = true
        }.invokeOnCompletion { retrying -= entry.id }
    }
    /** The person saw the warning. */
    fun typeTwice(entry: Mine) {
        if (!mayDouble || !entry.mayChange || !isOpen(entry.id) || entry.id in retrying) return
        mayDouble = false
        // One from an older app without a box that 1994 needs never goes out as it is.
        if (line.news.value.isForgotten(entry.id) && missing(asKept(entry), form) == null) sendAgain(entry) else again(entry)
    }
    private fun isOpen(id: String) = line.news.value.said(id).status.say.let { it == Say.Unsure || it == Say.SetAside }
    /** The entry as this phone keeps it now. The one that a screen or a question held since before can still have what had to go. */
    private fun asKept(entry: Mine) = line.news.value.mine.find { it.id == entry.id } ?: entry.letGo()
    private fun again(before: Mine) {
        val entry = asKept(before)
        if (shown != entry.id) return
        // Written by an older app that did not ask for a box that 1994 needs. So the words go into the form, with that box asking.
        missing(entry, form)?.let { key ->
            val row = entry.row
            if (row != null && entry.record?.values.isNullOrEmpty()) {
                val turn = line.news.value.turn
                about { l ->
                    val now = l.again(row.key).copy(rowVersion = row.rowVersion, hash = row.seenHash)
                    if (shown == entry.id && l.still(entry, turn) != null) { fresh(DraftEntry(asRead(now, form, order) + words(entry), now, shopId = entry.shopId, origin = originOf(entry))); ask = Ask(key = key, n = ask.n + 1) }
                }
                return
            }
            fresh(DraftEntry(entry.record?.let { asRead(it, form, order) }.orEmpty() + words(entry), entry.record, shopId = entry.shopId, origin = originOf(entry)))
            ask = Ask(key = key, n = ask.n + 1)
            return
        }
        numbers.start()
        val (id, origin) = numbers.save() to originOf(entry)
        post(entry.begin(id, entry.kind).copy(replaces = null, over = null, kin = origin.kin, heirs = line.news.value.mayBeIn(origin) + id))
    }

    /** A shop of one's own. When something of the shop before would go away, nothing happens until the person has seen what. */
    fun openShop() = go(null, taking = true)
    /** The person has seen what goes. taking = the words in the form come along. */
    fun lose(agreed: Leaving, taking: Boolean) { wouldLose = null; go(agreed, taking) }
    private fun go(agreed: Leaving?, taking: Boolean) {
        if (!over) return line.again()
        launch { l ->
            // Words that belong to no shop yet go along by themselves.
            val now = checkNotNull(leaving()) { "It cannot be counted" }.let { if (draft.shopId == null) it.copy(writing = Writing.Nothing) else it }
            if (agreed?.let(now::exceeds) ?: !now.isNone) { wouldLose = now; return@launch }
            // An empty form takes nothing along. The disk can still have words that a full phone could not clear.
            val takes = taking && draft.row == null && !draft.isEmpty
            if (takes && !hold()) return@launch
            try { l.openAnother(now.stake, takes) } catch (e: WouldLose) { wouldLose = Leaving(e.stake, writing); return@launch }
            // The change of shop wrote the draft too, in the same step.
            shown = null
            if (takes) draft = draft.copy(shopId = l.shopId, replaces = null) else { stored = false; fresh() }
        }
    }

    /** The person said yes to the question before a phone goes into the shop of somebody else. False = more would go than they saw, so it is asked again. */
    suspend fun join(invitation: String, sendLoose: Boolean, agreed: Leaving): Boolean {
        if (checkNotNull(leaving()) { "It cannot be counted" }.exceeds(agreed)) return false
        try { line.join(invitation, sendLoose, agreed.stake) } catch (_: WouldLose) { return false }
        stored = false
        fresh()
        return true
    }

    /** First what stands there now. Nothing goes out before the person has seen it beside their own words. */
    fun askMine(entry: Mine) {
        if (shown != entry.id || entry.kind != JobKind.Edit || theirs != null || line.news.value.said(entry.id).status.say != Say.Conflict) return
        val (here, turn) = opened to line.news.value.turn
        about { l -> val now = l.theirs(entry); if (here == opened && turn == l.news.value.turn) theirs = now }
    }
    /** The person saw both. Only the version that stood on the screen goes out. */
    fun keepMine(entry: Mine, seen: RecordRow) {
        if (seen != theirs || shown != entry.id) return
        theirs = null
        val (here, turn) = opened to line.news.value.turn
        about { l -> val id = l.keepMine(entry, seen, turn); if (here == opened) shown = id }
    }
    /** Both answers, box by box: what this person wrote, and every box that the other one changed. */
    fun compared(entry: Mine, theirs: RecordRow): List<Compared> {
        val (now, before, mine) = Triple(asRead(theirs, form, order), entry.record?.let { asRead(it, form, order) }.orEmpty(), words(entry))
        return fields.filter { it.key in mine || now[it.key].orEmpty() != before[it.key].orEmpty() }.map { Compared(it, now[it.key].orEmpty(), mine[it.key]) }
    }
    /** A receipt without the boxes that this person is not asked for. Those are not theirs to see, and only the checks count them. */
    fun seen(receipt: ReceiptView) = receipt.copy(fields = receipt.fields.filter { box -> fields.any { it.key == box.key } })
    fun note(entry: Mine, noted: String) { about { it.note(entry, noted) } }
    /** Only an entry that was added can be taken back. A change has an old record under it. */
    fun mayUndo(entry: Mine, now: Now = line.news.value) = entry.kind == JobKind.Add && now.said(entry.id).let { it.status.say == Say.Saved && it.before == null && !it.status.offline }
    /** First what would go. A second tap while it waits changes nothing. */
    fun askUndo(entry: Mine) {
        if (shown != entry.id || !mayUndo(entry) || preparing || preview != null || takingBack) return
        prepare(entry.id)
    }
    private fun prepare(id: String) {
        val mine = ++undos
        val turn = line.news.value.turn
        preparing = true
        trouble = null
        scope.launch {
            var found: UndoPreview? = null
            val why = try { found = line.previewUndo(id); null } catch (e: CancellationException) { throw e } catch (_: UndoSlow) { Trouble.UndoSlow } catch (_: UndoCannot) { Trouble.UndoCannot } catch (_: Exception) { Trouble.Failed }
            if (mine != undos) return@launch
            // Between the answer and this line the right to see it can have gone.
            preview = found?.takeIf { line.news.value.let { now -> now.turn == turn && now.mayShow } }
            trouble = why
            preparing = false
        }
    }
    /** "Keep it", also while it still waits. */
    fun keepIt() {
        undos++
        if (preparing) line.stopUndo()
        preparing = false
        preview = null
        theirs = null
    }
    /** The person said yes to what stands on the screen. */
    fun undo(preview: UndoPreview) {
        val id = preview.targetJobId
        // On the screen is the entry itself, or an undo of it that the shop forgot.
        val on = shown
        if (preview != this.preview || on == null || id != on && line.news.value.mine.find { it.id == on }?.over != id) return
        val (here, turn) = opened to line.news.value.turn
        this.preview = null
        trouble = null
        approved += setOf(id, on)
        scope.launch {
            try {
                val wish = line.undo(preview, turn)
                if (here == opened) show(wish)
            } catch (e: CancellationException) { throw e } catch (_: OldPreview) {
                // The book moved, or the time of the preview is over. So the person sees what would go now, and is asked again.
                if (here == opened) prepare(id)
            } catch (_: UndoCannot) {
                if (here == opened) trouble = Trouble.UndoCannot
            } catch (e: Exception) {
                // Without an answer nobody knows whether the shop has it. It is an entry of its own, and that one is asked about.
                val wish = line.news.value.undoOf(id)
                if (here != opened) Unit else if (wish != null) show(wish.id) else trouble = if (e is NoRoom) Trouble.Full else Trouble.Failed
            } finally { approved -= setOf(id, on) }
        }
    }
    suspend fun find(query: String): List<Found>? = run { it.find(query) }

    fun paste(message: String, reader: Reader) {
        val found = paste(form.copy(fields = fields), message, reader)
        val filled = found.boxes.filterValues { it.value.isNotEmpty() }
        draft = begun().let { it.copy(values = it.values + filled.mapValues { box -> box.value.value }, unsure = filled.filterValues { box -> box.confidence != Confidence.Sure }.keys) }
        unused = found.unused
        doubt = false
    }
}
