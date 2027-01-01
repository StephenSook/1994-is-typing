package typing1994.logic

import java.io.IOException
import typing1994.contract.Contract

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
    fun raw(body: String) { rows = rows + Row(++n, "raw$n", body, Step.New) }
    override fun first() = rows.firstOrNull()?.let { Kept(it.n, it.body, it.step) }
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
    fun store(id: String): LineStore = lines.getOrPut(id) { MemoryLines(this) }
    override fun <T> step(work: () -> T): T {
        if (full) throw NoRoom()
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
    /** As on the phone: no write, so it needs no room. */
    override var mayShow = false
    override fun show(may: Boolean) { if (!may || !full) mayShow = may }
    override fun get(name: String) = all[name]
    override fun set(name: String, value: String) = write(mapOf(name to value))
    override fun remove(name: String) = step { all.remove(name); Unit }
    override fun clear() = step { all.clear(); lines.values.forEach { it.forget() } }
    override fun write(values: Map<String, String?>): Boolean {
        if (full || values.any { (name, value) -> value != null && name in fullFor }) return false
        return step { for ((name, value) in values) if (value == null) all.remove(name) else all[name] = value; true }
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
fun goes(words: Map<String, String> = mapOf("name" to "MARIA", "state" to "SP")) = listOf(typing1994.contract.RowChange("CVBCLIEN.DBF", 23, "23", words, null, null, null))

val OFFLINE get() = IOException("offline")

/** Both taps of "Keep mine": the person sees the record as it is now, and sends the words over exactly that one. */
internal suspend fun Line.keep(entry: Mine) = keepMine(entry, theirs(entry))
