package typing1994.logic

import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import typing1994.contract.Contract
import typing1994.contract.JobInSnapshot
import typing1994.contract.JobKind
import typing1994.contract.JobState

/** A line in memory with the rules of the real one. DbTest and RandomTest ask the same of the one on the disk. */
class MemoryLines(private val keep: MemoryKeep? = null) : LineStore {
    data class Row(val n: Long, val id: String, val body: String, val step: Step, val refusal: String? = null)
    var rows = listOf<Row>()
    private var ids = mapOf<String, String>()
    var refused = listOf<Failed>()
    private var n = 0L
    private fun <T> step(work: () -> T): T = keep?.step(work) ?: work()
    override fun add(id: String, digest: String, body: String): Added = step {
        ids[id]?.let { return@step if (it == digest) Added.Same else Added.OtherBody }
        ids = ids + (id to digest)
        rows = rows + Row(++n, id, body, Step.New)
        Added.New
    }
    override fun again(id: String, digest: String, body: String) = step {
        (ids[id] == null || ids[id] == digest).also { same -> if (same) { ids = ids + (id to digest); forget(id); rows = rows + Row(++n, id, body, Step.Again) } }
    }
    fun raw(body: String) { rows = rows + Row(++n, "raw$n", body, Step.New) }
    override fun first(besides: Set<Long>) = rows.firstOrNull { it.n !in besides }?.let { Kept(it.n, it.body, it.step) }
    override fun mark(n: Long, step: Step) = step { rows = rows.map { if (it.n == n) it.copy(step = step) else it } }
    override fun doubt(n: Long, reason: String) = step { rows = rows.map { if (it.n == n) it.copy(step = Step.Ask, refusal = reason) else it } }
    override fun refusal(n: Long) = rows.find { it.n == n }?.refusal
    override fun done(n: Long) = step { rows = rows.filter { it.n != n } }
    override fun fail(n: Long, reason: String) = step { rows.find { it.n == n }?.let { refused = refused + Failed(it.id, it.body, reason) }; done(n) }
    override fun refuse(id: String, body: String, reason: String) = step { refused = refused + Failed(id, body, reason) }
    override fun forget(id: String) = step { rows = rows.filter { it.id != id }; refused = refused.filter { it.id != id } }
    override fun count() = rows.size
    override fun failed() = refused
    override fun steps() = rows.associate { it.id to it.step }
    override fun forget() = step { rows = emptyList(); ids = emptyMap(); refused = emptyList() }
    /** The same line in the file of a phone that stopped at this moment. */
    fun copy(keep: MemoryKeep? = null) = MemoryLines(keep).also { it.become(this) }
    fun become(from: MemoryLines) { rows = from.rows; ids = from.ids; refused = from.refused; n = from.n }
}

/** The file of the phone in memory: the small things and every line. written is called after each whole step. */
class MemoryKeep(private val written: () -> Unit = {}) : Keep {
    val all = mutableMapOf<String, String>()
    val lines = mutableMapOf<String, MemoryLines>()
    var full = false
    /** The phone is full for these names only: a long value finds no room where a short one still does. */
    var fullFor = emptySet<String>()
    private var depth = 0
    /** The disk fails at this step, counted from now, and that can be inside of another one. Null = it does not fail. */
    var stumble: Int? = null
    fun store(id: String): LineStore = lines.getOrPut(id) { MemoryLines(this) }
    override fun <T> step(work: () -> T): T {
        if (full) throw NoRoom()
        stumble?.let { left -> stumble = if (left > 0) left - 1 else null; if (left == 0) throw NoRoom() }
        val (before, rows) = all.toMap() to lines.mapValues { it.value.copy() }
        depth++
        val out = try { work() } catch (e: Throwable) {
            all.clear(); all += before
            for ((id, line) in lines) line.become(rows[id] ?: MemoryLines())
            throw e
        } finally { depth-- }
        if (depth == 0) written()
        return out
    }
    override fun get(name: String) = all[name]
    override fun set(name: String, value: String) = write(mapOf(name to value))
    override fun remove(name: String) = step { all.remove(name); Unit }
    override fun clear() = step { all.clear(); lines.values.forEach { it.forget() } }
    override fun write(values: Map<String, String?>): Boolean {
        if (full || values.any { (name, value) -> value != null && name in fullFor }) return false
        return try { step { for ((name, value) in values) if (value == null) all.remove(name) else all[name] = value; true } } catch (_: NoRoom) { false }
    }
}

class FakeWire(val url: String, val protocols: List<String>, val ears: Ears) : Wire {
    val sent = mutableListOf<String>()
    var closed = 0
    var dead = false
    override fun send(text: String): Boolean { if (!dead) sent += text; return !dead }
    override fun close() { closed++ }
    fun say(e: typing1994.contract.LiveEvent) = ears.message(Contract.EVENT.write(e).toString())
}

/** What would go, as the shop says it: one row. */
/** The row that an undo takes away. Like every row of this form it has the box with the key, unless there is nothing in it at all. */
fun goes(words: Map<String, String> = mapOf("name" to "MARIA", "state" to "SP"), key: String = "7") =
    listOf(typing1994.contract.RowChange("CVBCLIEN.DBF", 23, key, if (words.values.all { it.isEmpty() }) words else words + ("code" to key), null, null, null))

/** A phone that asks again and again without a pause would run for ever here, so it is stopped and the test fails. */
fun <T> MutableList<T>.askedOnceMore(what: T) { add(what); if (size > 5_000) throw AssertionError("The phone asks without a pause: $what") }

val OFFLINE get() = IOException("offline")

/** Both taps of "Keep mine": the person sees the record as it is now, and sends the words over exactly that one. */
internal suspend fun Line.keep(entry: Mine) = entry.asOf(this).let { keepMine(it, theirs(it)) }
/** The entry with what the shop said last about it, as the person sees it. */
internal fun Mine.asOf(line: Line) = copy(facts = line.news.value.mine.find { it.id == id }?.facts)

/** What is kept of an entry and may be said of it. Saved and Undone only over their proof. */
internal data class Last(val state: JobState, val version: Long)
internal val Mine.last: Last? get() = facts?.let { f ->
    Last(when (val word = f.word()) { Word.Nothing, is Word.Checking -> JobState.Checking; Word.CouldNotTell -> JobState.Unsure; is Word.Of -> word.state; is Word.Plain -> word.state; is Word.Timed -> word.state }, f.version)
}
/** The entry as the lists show it. Null = nobody can say how it stands. */
internal fun Now.job(id: String): JobInSnapshot? {
    val state = when (word(id)) { Word.CouldNotTell -> JobState.Unsure; else -> state(id) ?: return null }
    return JobInSnapshot(id, mine.find { it.id == id }?.kind ?: JobKind.Add, state, maxOf(1, entries.facts(id)?.version ?: 0), entries[id]?.position, reason(id), receipt(id))
}
/** Asks and waits for an answer that counts. A question that would have to wait is a tap on "Try again". */
internal suspend fun Line.read(id: String) { if ((news.value.entries[id]?.fails ?: 0) > 0) ask(id) else question(id) }
/** Somebody has the list of all entries open, so the shop is asked about each of them. */
internal fun Line.listOpen(scope: CoroutineScope) = scope.launch(start = CoroutineStart.UNDISPATCHED) { news.map { now -> now.mine.map { it.id } }.distinctUntilChanged().collect { ids -> for (id in ids) shows(id, true) } }
