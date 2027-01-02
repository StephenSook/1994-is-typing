// What this phone knows of the entries of one shop, what it may say of them, and when it asks. The rules stand in docs/plan/CONTRACT.md, "Only
// an answer to read_job proves", and the numbers here are theirs. Nothing in here waits, sends or stores: Line does that.
// The same names as in apps/ios/Kit/Sources/Kit/Phone/Book.swift.
package typing1994.logic

import kotlinx.serialization.Serializable
import typing1994.contract.*

/** What a word outside of an answer says about one entry. Its receipt is never read (rule 1). What nobody could read is null (rule 17). */
data class Hint(val id: String, val kind: JobKind?, val state: JobState?, val version: Long?, val reason: String? = null, val position: Int? = null, val target: String? = null,
    /** The number of the rights under which it was said. 0 = it came on the line, and that one is always of the rights of now. */ val rights: Long = 0) {
    constructor(job: JobInSnapshot) : this(job.id, job.kind, job.claim, job.stateVersion, job.reason, job.queuePosition, job.targetJobId, job.rights)
}

/** What is known of one entry and has to outlive the app. No box of the book and no reason of the shop is in it. */
@Serializable data class Facts(
    /** The highest version that was ever named. 0 = none. */
    val version: Long = 0,
    val state: JobState? = null,
    /** When that state was heard. */
    val at: Long? = null,
    val doubt: Doubt? = null,
    /** When the question of the proof went out, for a Saved or an Undone that stands. */
    val proven: Long? = null,
    /** A Saved or an Undone that stood there was taken away. */
    val taken: Boolean = false,
    /** The shop had it once and says now that it has no such number (rule 18). */
    val gone: Boolean = false,
) {
    /** Two different things under one version, or an answer whose receipt does not prove the entry (rule 11). */
    enum class Doubt { Torn, Receipt }
}

/** The one thing to say about an entry, before the state of the phone and of the machine is looked at. */
sealed interface Word {
    /** Nobody said anything about it yet. */
    data object Nothing : Word
    /** Any state but Saved and Undone stands there at once. */
    data class Of(val state: JobState) : Word
    /** Saved or Undone, and a line is open that would say when it changes. */
    data class Plain(val state: JobState) : Word
    /** Saved or Undone at this time (rule 12). */
    data class Timed(val state: JobState, val at: Long) : Word
    /** It is said to be saved or undone, and nothing proves it yet. again = a Saved or an Undone was taken away. */
    data class Checking(val again: Boolean) : Word
    data object CouldNotTell : Word
}
/** Only these two are believed over an answer alone. */
val JobState.needsProof get() = this == JobState.Saved || this == JobState.Undone
fun Facts.word(plain: Boolean = false): Word = when {
    doubt != null || gone -> Word.CouldNotTell
    state == null -> if (version == 0L && !taken) Word.Nothing else Word.Checking(taken)
    !state.needsProof -> Word.Of(state)
    proven == null -> Word.Checking(taken)
    else -> if (plain) Word.Plain(state) else Word.Timed(state, proven)
}

/**
 * The end of a wait is one point in the time in which somebody may ask, and that time stands still while nobody may (rule 10). So no wait holds
 * longer than it is, whether it began before the phone was put away, while it was away, or a moment after it came back. rested = all the rest
 * until the wait began. Work in the background asks while the others rest, so for it the time goes on.
 */
data class Wait(val end: Long, val rested: Long)

/** All that is known of one entry in this session. The Facts of it go to the disk, and nothing else. */
data class One(
    /** When it was asked about last. */
    val asked: Long,
    val facts: Facts = Facts(), val kind: JobKind? = null, val position: Int? = null,
    /** Only from an answer or a word under the rights of now, and only in memory. */
    val reason: String? = null, val receipt: ReceiptView? = null,
    /** The mark of the newest receipt that proved it under these rights. */
    val print: String? = null,
    /** Nobody has to ask, because an open line would say when it changes. */
    val plain: Boolean = false,
    /** Why it needs a question: its last answer was late, the last picture did not name it, the person tapped "Try again". */
    val late: Boolean = false, val unnamed: Boolean = false, val tried: Boolean = false,
    /** Nobody asks before its end. How many questions in a row had no answer. */
    val wait: Wait? = null, val fails: Int = 0,
    /** How many answers in a row came late. */
    val lates: Int = 0,
) {
    /** A Saved or an Undone that stood there does not stand there any more. */
    internal fun take() = copy(facts = facts.copy(proven = null, taken = facts.taken || facts.state?.needsProof == true && facts.proven != null), plain = false, receipt = null)
    /** An answer came in its time, so nothing is owed any more. */
    internal fun answered(time: Long) = copy(late = false, unnamed = false, tried = false, wait = null, fails = 0, lates = 0, asked = time)
}

/** After so many questions in a row without an answer the entry says that the shop does not answer (rule 10). */
private const val SILENT_AFTER = 3
/** So many questions are on their way at one moment. */
private const val AT_ONCE = 3

class Book(
    val shopId: String,
    /** The highest number of this person's rights that was ever named. 0 = nobody named one yet. */
    rights: Long = 0,
    operations: Map<String, Long> = emptyMap(),
    /**
     * Every question and every line has a number, so that a no of the shop can say which of them began before it. The numbers go on in the next
     * session, and no answer of this one counts there.
     */
    order: Int = 0,
) {
    /** Knocking = the door is asked for a line. Opening = there is one, and its first picture is on its way. */
    enum class Wire { None, Knocking, Opening, Open }
    private data class Call(
        val id: String, val at: Long, val date: Long, val late: Boolean = false,
        /** Its time is over. An answer that still comes is a late one. */
        val over: Boolean = false,
        /** The app went away while it was under way, so a failure of it means nothing. */
        val cut: Boolean = false,
    )
    /** What an answer of read_job meant. */
    sealed interface Meaning {
        /** It belongs to another session, or nobody waits for it any more. */
        data object Nothing : Meaning
        /** It came in its time and nothing disturbed it. */
        data object Good : Meaning
        data object Late : Meaning
        /** The shop has no such job, and that counts. knew = it had it once. */
        data class Unknown(val knew: Boolean) : Meaning
        /** It brought higher rights, so the line is given up and everything is read again. */
        data object OtherRights : Meaning
    }

    var rights = rights; private set
    var wire = Wire.None; private set
    val hasLine get() = wire == Wire.Open
    var right = Right(after = order); private set
    /** Never changed in place, so whoever shows it has one moment of it. */
    var all: Map<String, One> = emptyMap(); private set
    /** The highest version of each undo and restore that said saved. Each disturbs only once (rule 5), also after a restart. */
    var operations = operations; private set
    var order = order; private set
    private var calls: Map<Int, Call> = emptyMap()
    /** Sent by an earlier run of the app, see wentOutBefore. */
    private var before = emptySet<String>()
    private var wireBegan = 0
    /** Since when nobody may ask: no network, or the app is away. The waits stand still (rule 10). */
    private var rests: Long? = null
    /** How long all the rests were that are over. */
    private var rested = 0L

    private fun change(id: String, with: (One) -> One) { all[id]?.let { all = all + (id to with(it)) } }
    private fun changeAll(with: (One) -> One) { all = all.mapValues { with(it.value) } }
    private fun calls(with: (Call) -> Call) { calls = calls.mapValues { with(it.value) } }

    // ---------- what is said ----------

    fun word(id: String): Word = all[id]?.let { it.facts.word(it.plain) } ?: Word.Nothing
    /** Null = nobody said anything about it yet. */
    fun facts(id: String): Facts? = all.facts(id)
    fun position(id: String): Int? = all[id]?.position
    fun reason(id: String): String? = all[id]?.reason
    /** Whoever shows it asks first if this person may see it now. */
    fun receipt(id: String): ReceiptView? = all.receipt(id)
    fun isSilent(id: String): Boolean = all.isSilent(id)

    // ---------- what is heard ----------

    /** What was on the disk. What was heard since then counts more. */
    fun remember(id: String, kind: JobKind, facts: Facts?, now: Long) { if (facts != null && id !in all) all = all + (id to One(now, facts, kind)) }
    /** Was it asked about or heard of in this session? */
    fun knows(id: String) = id in all

    /** The answers on their way about these are late now, and a Saved or an Undone goes (rule 6). */
    private fun disturb(ids: Collection<String>) { for (id in ids) { lateNow(id); change(id, One::take) } }
    private fun lateNow(id: String) = calls { if (it.id == id) it.copy(late = true) else it }
    /** A word got lost, or nobody could read one (rule 4). */
    fun lost() = disturb(all.keys)
    /** The shop says that this entry is not saved any more (rule 3). */
    fun notSaved(id: String) = disturb(listOf(id))

    /** The client goes to the door, and then a line opens. That disturbs nothing. */
    fun knocks() { wireBegan = ++order; wire = Wire.Knocking }
    fun lineOpens() { wire = Wire.Opening }
    /** The line is gone, or the network, or the session. What is proven stays true, with its time (rule 12). */
    fun lineEnds() {
        val was = wire
        wire = Wire.None
        if (was != Wire.Opening && was != Wire.Open) return
        calls { if (it.id in all) it.copy(late = true) else it }
        changeAll { it.copy(plain = false) }
    }
    /**
     * The network is gone. What is proven is true still, and has its time from now on. The shop can go on meanwhile, so an answer to a question
     * from before does not bring plain Saved back.
     */
    fun offline() {
        calls { if (it.id in all) it.copy(late = true) else it }
        changeAll { it.copy(plain = false) }
    }
    /** Each message of a line that brought its picture confirms the right (rule 13). */
    fun speaks(now: Long) { if (wire == Wire.Open) right = right.confirm(wireBegan, now) }

    /** A picture under rights that are not lower than the known ones. */
    fun picture(jobs: List<Hint>, now: Long, time: Long, date: Long, before: Set<String> = emptySet()) {
        if (now > rights) newRights(now)
        // It was made for the rights of now, whatever its line was opened under.
        wire = Wire.Open
        val named = jobs.map { it.id }.toSet()
        for (id in all.keys) {
            lateNow(id)
            change(id) { one -> (if (one.plain) one.take() else one).let { it.copy(unnamed = id !in named && (it.facts.version > 0 || it.facts.taken || it.facts.gone)) } }
        }
        for (job in jobs) if (job.id in before) follow(job.id, time) else hint(job, time, date)
        speaks(time)
    }
    /** One job on the line, or the answer to a call that makes a job (rules 1, 2 and 17). */
    fun hint(job: Hint, time: Long, date: Long) {
        all = all + (job.id to (all[job.id] ?: One(time)).let { it.copy(kind = job.kind ?: it.kind) })
        if (job.version != null && job.state != null) {
            // The words of the shop are for the rights under which they were said, and two of them are compared only under the same (rule 11).
            if (hear(job.id, job.version, job.state, if (job.rights == 0L || job.rights == rights) job.reason else null, date)) change(job.id) { it.copy(position = job.position) }
        } else {
            // Nobody knows what it says, so what stands there proves nothing, and the shop is asked.
            disturb(listOf(job.id))
            change(job.id) { it.copy(late = true) }
        }
        val mayBe = job.kind == null || job.kind == JobKind.Undo || job.kind == JobKind.Restore
        if (!mayBe || job.state != null && job.state != JobState.Saved) return
        if (job.kind == null || job.state == null || job.version == null) return lost()
        operation(job.id, job.kind, job.version, job.target)
    }
    /** A saved undo or restore, wherever it was learnt first. */
    private fun operation(id: String, kind: JobKind, version: Long, target: String?) {
        if (version <= (operations[id] ?: 0)) return
        operations = operations + (id to version)
        disturb(if (kind == JobKind.Undo && target != null) listOf(target) else all.keys - id)
    }
    /** One state under one version. False = it is from before something that was heard. */
    private fun hear(id: String, version: Long, state: JobState, reason: String?, date: Long): Boolean {
        val one = all.getValue(id)
        val known = one.facts
        if (version < known.version) return false
        if (version > known.version) {
            lateNow(id)
            val next = Facts(version, state, date, taken = state.needsProof && (known.taken || known.proven != null))
            change(id) { it.copy(facts = next, reason = reason, receipt = null, print = null, plain = false, position = null) }
            return true
        }
        val other = known.state != null && known.state != state || reason != null && one.reason != null && one.reason != reason
        if (other) tear(id) else change(id) { it.copy(facts = if (known.state == null) known.copy(state = state, at = date) else known, reason = it.reason ?: reason) }
        return true
    }
    private fun tear(id: String) {
        lateNow(id)
        change(id) { one -> one.take().let { it.copy(facts = it.facts.copy(doubt = Facts.Doubt.Torn)) } }
    }

    /**
     * Other rights. What was read before may hold what this person may see no more (rule 14). The versions, the states and two different
     * contents stay.
     */
    fun newRights(now: Long) {
        val first = rights == 0L
        rights = maxOf(rights, now)
        // The first number that anybody names says nothing about what was before it.
        if (first) return
        right = right.forget()
        calls { if (it.id in all) it.copy(late = true) else it }
        changeAll { one ->
            val kept = (if (one.plain) one.take() else one).copy(reason = null, receipt = null, print = null)
            if (kept.facts.doubt == Facts.Doubt.Receipt) kept.copy(facts = kept.facts.copy(doubt = null, taken = true)) else kept
        }
    }
    /** A no to a question about the shop. Only what begins after it confirms anything (rule 15). */
    fun refused() { right = right.refuse(order) }
    /** The session is over. Nobody can be asked any more, and no answer counts. */
    fun ends() { lineEnds(); calls = emptyMap(); right = right.end() }

    // ---------- asking ----------

    /** The question goes out now. Gives its number. */
    fun ask(id: String, time: Long, date: Long): Int {
        val number = ++order
        calls = calls + (number to Call(id, time, date))
        all = all + (id to (all[id] ?: One(time)).copy(asked = time))
        return number
    }
    /** job = null: the shop has no such number. proves = its receipt proves the entry, or it needs none. */
    fun answer(number: Int, job: JobInSnapshot?, proves: Boolean, time: Long): Meaning {
        val call = calls[number] ?: return Meaning.Nothing
        calls = calls - number
        val id = call.id
        if (id !in all) {
            // The person sent it again meanwhile, and nobody heard of it since then.
            if (job == null) return Meaning.Nothing
            all = all + (id to One(time))
        }
        if (job == null) {
            if (call.late || call.over || call.isOver(time)) { cameLate(id, time); return Meaning.Late }
            val knew = all.getValue(id).facts.let { it.version > 0 || it.gone } || id in before
            // What was asked before this says nothing about the entry any more.
            dropCalls(id)
            change(id) { one ->
                // Whether it may have been typed is known still, and nothing else.
                if (!knew) one.answered(time) else one.answered(time).copy(facts = one.facts.copy(version = 0, at = call.date, proven = null, taken = false, gone = true), plain = false, reason = null, receipt = null, print = null, position = null)
            }
            return Meaning.Unknown(knew)
        }
        val raises = rights > 0 && job.rights > rights
        val known = all.getValue(id).facts.version
        if (job.rights > rights) newRights(job.rights)
        val inTime = !call.over && !call.isOver(time)
        val late = call.late || !inTime || raises || job.stateVersion < known || job.rights < rights
        // Only a receipt under the rights of now is compared with another one.
        val whole = job.rights == rights
        val state = job.claim ?: JobState.Unsure
        change(id) { it.copy(kind = job.kind) }
        if (hear(id, job.stateVersion, state, if (whole) job.reason else null, call.date)) {
            if (!late) change(id) { it.copy(position = job.queuePosition) }
            if (whole && proves && job.receipt != null) {
                val print = job.receipt.print
                val old = all.getValue(id).print
                if (old != null && old != print) tear(id) else change(id) { it.copy(print = print) }
            }
        }
        if (state == JobState.Saved && (job.kind == JobKind.Undo || job.kind == JobKind.Restore)) operation(id, job.kind, job.stateVersion, job.targetJobId ?: job.receipt?.targetJobId)
        if (whole && inTime) right = right.confirm(number, call.at)
        if (late) {
            cameLate(id, time)
            return if (raises) Meaning.OtherRights else Meaning.Late
        }
        val tried = all.getValue(id).tried
        change(id) { it.answered(time) }
        val now = all.getValue(id).facts
        if (!state.needsProof || now.doubt == Facts.Doubt.Torn) return Meaning.Good
        if (!proves) change(id) { it.copy(facts = now.copy(doubt = Facts.Doubt.Receipt, proven = null), plain = false, receipt = null) }
        else if (now.doubt == null || tried) change(id) { it.copy(facts = now.copy(doubt = null, proven = call.date, taken = false), plain = wire == Wire.Open && rests == null, receipt = job.receipt) }
        return Meaning.Good
    }
    /** The first late answer is asked again at once. After the second one in a row the next question waits, or a shop that stays behind is asked without end. */
    private fun cameLate(id: String, time: Long) =
        change(id) { one ->
            val next = if (one.lates > 0) wait(time, Times.waitAfter(one.lates)) else null
            one.copy(late = true, lates = one.lates + 1, wait = listOfNotNull(one.wait, next).maxByOrNull { it.end })
        }
    private fun Call.isOver(time: Long) = time - at >= Times.QUESTION_LIMIT
    /** Is this question of this session, and can its answer still say something? */
    fun waits(number: Int) = number in calls
    /**
     * No answer came: a broken call, one that says nothing, a server without time, or a no. after = the shop said how long to wait.
     * False = it was given up before, or it was cut off and counts as never asked.
     */
    fun fails(number: Int, time: Long, after: Long = 0): Boolean {
        val call = calls[number] ?: return false
        calls = calls - number
        if (call.over || call.cut) return false
        fail(call.id, time, after)
        return true
    }
    private fun fail(id: String, time: Long, after: Long = 0) = change(id) { it.copy(fails = it.fails + 1, late = true, wait = wait(time, maxOf(after, Times.waitAfter(it.fails + 1)))) }
    private fun wait(time: Long, length: Long): Wait {
        val all = rested + (rests?.let { time - it } ?: 0)
        return Wait(end = time - all + length, rested = all)
    }
    private fun Wait.isOverAt() = end + maxOf(this@Book.rested, rested)
    /** An entry that went out and has no answer. It is followed under its own number (rule 2). */
    fun follow(id: String, time: Long) { all = all + (id to (all[id] ?: One(time)).copy(late = true)) }
    /**
     * The person says that an entry which the shop forgot goes once more, under its number. Its versions begin at 1 again, so nothing that was
     * heard before counts. What was asked since the shop said that it has no such number can be true, so its answer counts as a late one (rule 18).
     */
    fun forgets(id: String) { calls { if (it.id == id) it.copy(over = true) else it }; all = all - id; before -= id }
    /**
     * An earlier run of the app sent it. That one can have heard that the shop has it and lost the word, because the phone was full when it was
     * closed. So when the shop has no such number, the person is asked (rule 18).
     */
    fun wentOutBefore(id: String) { before += id }
    /**
     * The answer to something from before the shop said that it has no such number. It says nothing about the state and proves nothing. But the
     * shop once had the entry, so as long as it has not taken it again, the entry is a forgotten one and the person is asked (rule 18).
     * The shop can have taken that one after it said so. So each such answer after a "no such number" is a reason for one question.
     */
    fun had(id: String, time: Long, date: Long) {
        val one = all[id] ?: One(time)
        if (one.facts.version == 0L) all = all + (id to one.copy(facts = if (one.facts.gone) one.facts else one.facts.copy(gone = true, at = date), unnamed = true))
    }
    private fun dropCalls(id: String) { calls = calls.filterValues { it.id != id } }
    /** The person tapped "Try again", so nothing waits any more. */
    fun tryAgain(id: String, time: Long) { if (id !in all) follow(id, time) else change(id) { it.copy(tried = true, wait = null, fails = 0, lates = 0) } }
    /** Gives up every question whose time is over, and names their entries. */
    fun giveUp(time: Long): List<String> {
        val over = calls.filter { !it.value.over && it.value.isOver(time) }.toSortedMap()
        calls = calls + over.mapValues { it.value.copy(over = true) }
        return over.values.filter { !it.cut }.map { it.id }.onEach { fail(it, time) }
    }
    /** May anybody be asked now? Without a network and with the app away nobody is, and the waits stand still. */
    fun rests(now: Boolean, time: Long) {
        val since = rests
        if (now) {
            if (since != null) return
            rests = time
            calls { it.copy(cut = true) }
        } else if (since != null) {
            rests = null
            rested += time - since
            // A question that was cut off counts as never asked.
            calls { if (it.cut && it.isOver(time)) it.copy(over = true) else it }
        }
    }

    /** Since when this entry needs a question. Null = it needs none (rule 9). */
    private fun needs(one: One, time: Long): Long? {
        val facts = one.facts
        if (facts.doubt != null || facts.gone) return time.takeIf { one.unnamed || one.tried }
        if (one.late || one.unnamed || one.tried) return time
        val state = facts.state ?: return null
        if (state.needsProof) return time.takeIf { facts.proven == null || !one.plain && wire == Wire.Open }
        return if (!state.settled && wire != Wire.Open) one.asked + Times.ASK_OPEN_ENTRIES_EVERY else null
    }
    data class Next(val id: String?, val later: Long? = null)
    /**
     * The entry to ask about now, or the moment when somebody has to look again. seen = the entries on the screen and in notices, the open
     * one first. must = entries that went out without an answer: those are asked about also when nobody looks.
     */
    fun next(seen: List<String>, must: List<String>, time: Long): Next {
        val going = calls.values.filter { !it.over }
        val later = going.map { it.at + Times.QUESTION_LIMIT }.toMutableList()
        if (going.size >= AT_ONCE) return Next(null, later.min())
        for ((ids, always) in listOf(must to true, (if (rests == null) seen else emptyList()) to false)) for (id in ids) {
            if (going.any { it.id == id }) continue
            val one = all[id] ?: if (always) return Next(id) else continue
            val at = (if (always) time else needs(one, time)) ?: continue
            val due = one.wait?.isOverAt()?.let { maxOf(at, it) } ?: at
            if (due <= time) return Next(id)
            later += due
        }
        // The right to see is asked about with one entry that the shop has (rule 13). One that waits for the picture of a new line is not impatient.
        val at = if (rests == null && going.isEmpty()) right.asks(opening = wire == Wire.Knocking || wire == Wire.Opening) else null
        if (at != null) {
            val who = seen.mapNotNull { id -> all[id]?.takeIf { it.facts.version > 0 }?.let { one -> id to (one.wait?.isOverAt()?.let { maxOf(at, it) } ?: at) } }
            who.firstOrNull { it.second <= time }?.let { return Next(it.first) }
            later += who.map { it.second }
        }
        return Next(null, later.minOrNull())
    }

    /** The same from the file, which was read a moment after the shop was entered. */
    fun remember(now: Long, known: Map<String, Long>) {
        if (now > rights) newRights(now)
        operations = (operations.keys + known.keys).associateWith { maxOf(operations[it] ?: 0, known[it] ?: 0) }
    }
}

/** The same questions to one moment of a book, for whoever shows it. */
internal fun Map<String, One>.facts(id: String): Facts? = get(id)?.facts?.takeIf { it != Facts() }
internal fun Map<String, One>.receipt(id: String): ReceiptView? = get(id)?.takeIf { it.facts.proven != null }?.receipt
internal fun Map<String, One>.isSilent(id: String) = (get(id)?.fails ?: 0) >= SILENT_AFTER

/** One short text for the whole receipt, whatever the order of its lists. */
internal val ReceiptView.print get() = digest(Contract.json.encodeToJsonElement(ReceiptView.serializer(), inOrder()))
