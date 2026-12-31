package typing1994.logic

import java.io.IOException
import typing1994.contract.Contract

/** A line in memory with the rules of the real one. The one on the disk has the same test in the emulator. */
class MemoryLines(private val others: () -> Unit = {}) : LineStore {
    class Row(val n: Long, var body: String, var checking: Boolean)
    val rows = mutableListOf<Row>()
    private val ids = mutableMapOf<String, String>()
    val refused = mutableListOf<Failed>()
    private var n = 0L
    override fun add(id: String, digest: String, body: String): Added {
        ids[id]?.let { return if (it == digest) Added.Same else Added.OtherBody }
        ids[id] = digest
        rows += Row(++n, body, false)
        return Added.New
    }
    fun raw(body: String) { rows += Row(++n, body, false) }
    override fun first() = rows.firstOrNull()?.let { Kept(it.n, it.body, it.checking) }
    override fun mark(n: Long, checking: Boolean) { rows.find { it.n == n }?.checking = checking }
    fun wipe() { rows.clear(); ids.clear(); refused.clear() }
    override fun done(n: Long) { rows.removeAll { it.n == n } }
    override fun fail(n: Long, reason: String) { rows.find { it.n == n }?.let { refused += Failed(it.body, reason) }; done(n) }
    override fun count() = rows.size
    override fun failed() = refused.toList()
    override fun forget() = wipe()
    override fun forgetOthers() = others()
}

class MemoryKeep : Keep {
    val all = mutableMapOf<String, String>()
    var full = false
    override fun get(name: String) = all[name]
    override fun set(name: String, value: String): Boolean { if (!full) all[name] = value; return !full }
    override fun remove(name: String) { all.remove(name) }
    override fun clear() = all.clear()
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
