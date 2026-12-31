package typing1994.logic

import java.io.IOException
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import typing1994.contract.Contract

/** A line in memory with the rules of the real one. The one on the disk has the same test in the emulator. */
class MemoryLines(private val written: () -> Unit = {}, private val others: () -> Unit = {}) : LineStore {
    class Row(val n: Long, var body: String, var step: Step)
    val rows = mutableListOf<Row>()
    private val ids = mutableMapOf<String, String>()
    val refused = mutableListOf<Failed>()
    private var n = 0L
    override fun add(id: String, digest: String, body: String): Added {
        ids[id]?.let { return if (it == digest) Added.Same else Added.OtherBody }
        ids[id] = digest
        rows += Row(++n, body, Step.New)
        written()
        return Added.New
    }
    fun raw(body: String) { rows += Row(++n, body, Step.New) }
    override fun first() = rows.firstOrNull()?.let { Kept(it.n, it.body, it.step) }
    override fun mark(n: Long, step: Step) { rows.find { it.n == n }?.step = step; written() }
    fun wipe() { rows.clear(); ids.clear(); refused.clear() }
    override fun done(n: Long) { rows.removeAll { it.n == n }; written() }
    override fun fail(n: Long, reason: String) { rows.find { it.n == n }?.let { refused += Failed(it.body, reason) }; done(n) }
    override fun count() = rows.size
    override fun failed() = refused.toList()
    override fun tried() = rows.filter { it.step != Step.New }.associate { Contract.json.parseToJsonElement(it.body).jsonObject.getValue("id").jsonPrimitive.content to it.step }
    override fun forget() { wipe(); written() }
    override fun forgetOthers() { others(); written() }
    /** The same line in the file of a phone that stopped at this moment. */
    fun copy(written: () -> Unit = {}, others: () -> Unit = {}) = MemoryLines(written, others).also { to ->
        to.rows += rows.map { Row(it.n, it.body, it.step) }; to.ids += ids; to.refused += refused; to.n = n
    }
}

class MemoryKeep(private val written: () -> Unit = {}) : Keep {
    val all = mutableMapOf<String, String>()
    var full = false
    /** The phone is full for these names only: a long value finds no room where a short one still does. */
    var fullFor = emptySet<String>()
    override fun get(name: String) = all[name]
    override fun set(name: String, value: String): Boolean { if (full || name in fullFor) return false; all[name] = value; written(); return true }
    override fun remove(name: String) { all.remove(name); written() }
    override fun clear() { all.clear(); written() }
    override fun write(values: Map<String, String?>): Boolean {
        if (values.any { (name, value) -> value != null && (full || name in fullFor) }) return false
        for ((name, value) in values) if (value == null) all.remove(name) else all[name] = value
        written()
        return true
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

val OFFLINE get() = IOException("offline")
