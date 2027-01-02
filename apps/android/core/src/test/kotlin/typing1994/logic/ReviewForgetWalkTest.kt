// The same walk as ReviewWalkTest, with a shop that forgets entries, a person who sends them again, work in the background, and a check that no entry
// goes out a second time without a question before.
// A random walk over the whole line of the phone, with a judge written from docs/plan/CONTRACT.md. The judge knows only what reached the phone.
package typing1994.logic

import java.io.IOException
import java.time.Instant
import java.util.UUID
import kotlin.random.Random
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job as Work
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

@OptIn(ExperimentalCoroutinesApi::class)
class ReviewForgetWalkTest {
    private val form = Recorded.form
    private val guestA = Contract.GUEST.read(Recorded.value("requests/guest-shop"))
    private val start = Instant.parse(guestA.endsAt).toEpochMilli() - 3_600_000
    private val far = Instant.ofEpochMilli(start + 900_000_000).toString()
    private class Wrong(text: String) : AssertionError(text)

    private class Row(val id: String, val kind: JobKind, val send: Vals, var state: JobState, var version: Long, val target: String? = null, var receipt: ReceiptView? = null, var reason: String? = null, var key: String = "7")
    private data class Ask(val id: String, val steady: Long, val wall: Long, val at: Int, val rows: Map<String, Int>, val all: Int, var weak: Int, val offline: Int, val life: Int)
    private data class Proof(val wall: Long, val state: JobState, val version: Long, val receipt: ReceiptView?, val number: Int = 0)

    private val counts = mutableMapOf<String, Int>()
    private fun seen(what: String) { counts.merge(what, 1, Int::plus) }

    private inner class World(val t: TestScope, val rnd: Random, val immediate: Boolean) {
        val trace = mutableListOf<String>()
        var slept = 0L
        val steady get() = 5_000_000 + t.currentTime + slept
        val wall get() = start + t.currentTime + slept
        fun log(text: String) { trace += "${(t.currentTime + slept) / 1000.0}: $text" }
        fun wrong(text: String): Nothing = throw Wrong(text + "\n" + trace.takeLast(System.getenv("TRACE")?.toInt() ?: 70).joinToString("\n"))

        // ---------- the shop ----------
        val rows = linkedMapOf<String, Row>()
        val shopOf = mutableMapOf<String, String>()
        var head = 40L
        var eventNo = 100L
        var rights = 1L
        var allowed = true
        var ended: Int? = null
        var mode = "ok"
        var network = true
        var keyNo = 7
        val previews = mutableMapOf<String, UndoPreview>()
        fun job(r: Row) = JobInSnapshot(r.id, r.kind, r.state, r.version, if (r.state == JobState.Waiting) 0 else null, if (r.state == JobState.Saved || r.state == JobState.Undone) null else r.reason, if (r.state == JobState.Saved) r.receipt else null, targetJobId = if (r.kind == JobKind.Undo) r.target else null)
        fun receipt(r: Row) = if (r.kind == JobKind.Undo) ReceiptView(r.id, Place.Cloud, JobKind.Undo, head, "aws", "CVBCLIEN.DBF", targetJobId = r.target, goneRowKey = rows[r.target]?.key, laterJobsSame = true, rowsBefore = 23, rowsAfter = 22, ms = 9, fields = emptyList(), hidden = emptyList())
            else if (r.kind == JobKind.Restore) ReceiptView(r.id, Place.Cloud, JobKind.Restore, head, "aws", sameAsRev = 3, ms = 9, fields = emptyList(), hidden = emptyList())
            else receiptFor(Mine(r.id, r.kind, form.id, form.version, send = r.send), head, r.key)
        fun set(r: Row, state: JobState) {
            r.state = state; r.version++; eventNo++
            r.reason = if (state == JobState.Refused || state == JobState.Unsure) "no $${r.id.take(4)} ${r.version}" else null
            if (state == JobState.Saved) { head++; r.receipt = receipt(r) }
            log("SHOP ${r.kind} ${r.id.take(4)} is $state v${r.version}")
            tell(r)
        }
        fun tell(r: Row) {
            val w = wires.lastOrNull { !it.closed && it.fed } ?: return
            if (rnd.nextInt(25) == 0) { w.seq++; log("SHOP loses the word"); return }
            val j = job(r)
            w.put(JobSaid(shop, 2, ++w.seq, "job", j.id, j.kind, j.state, j.stateVersion, head, j.queuePosition, j.reason, if (rnd.nextBoolean()) j.receipt else null, targetJobId = if (rnd.nextInt(3) == 0) null else j.targetJobId))
        }
        fun goes() {
            val open = rows.values.filter { shopOf[it.id] == shop }
            if (open.isEmpty()) return
            val r = open.random(rnd)
            when (r.state) {
                JobState.Waiting -> set(r, JobState.Typing)
                JobState.Typing -> set(r, if (rnd.nextInt(6) == 0) JobState.Waiting else JobState.Checking)
                JobState.Checking -> if (r.kind == JobKind.Undo) finish(r) else set(r, listOf(JobState.Saved, JobState.Saved, JobState.Saved, JobState.Saved, JobState.Refused, JobState.Unsure).random(rnd))
                JobState.Saved -> if (r.kind == JobKind.Add) { val u = Row(UUID.randomUUID().toString(), JobKind.Undo, emptyMap(), JobState.Checking, 3, r.id); rows[u.id] = u; shopOf[u.id] = shop; finish(u) }
                JobState.Unsure -> set(r, JobState.Saved)
                else -> Unit
            }
        }
        private fun finish(u: Row) {
            val of = rows[u.target]
            if (of?.state != JobState.Saved) return set(u, JobState.Conflict)
            set(u, JobState.Saved); set(of, JobState.Undone)
        }
        /** An entry went out, and since then nobody heard that the shop does not know it. */
        val out = mutableSetOf<String>()
        val heardUnknown = mutableSetOf<String>()
        /** The shop once had these, and it has not taken them again. So the person is asked first (rule 18). */
        private val asksFirst = mutableSetOf<String>()
        private val againAt = mutableMapOf<String, Int>()
        /** The disk had no room once, so the phone could not write down that the shop forgot an entry. Only then a restart may lose that. */
        var wasFull = false
        /** The shop comes back from an older copy, so its line breaks too. */
        fun forget() {
            val r = rows.values.filter { shopOf[it.id] == shop && it.kind == JobKind.Add }.randomOrNull(rnd) ?: return
            rows -= r.id; eventNo++
            log("SHOP forgets ${r.id.take(4)}"); seen("forgotten")
            wires.lastOrNull()?.takeIf { !it.closed }?.ears?.gone()
        }
        fun sendsAgain(id: String) {
            if (over || now.link == Link.Ended || !now.isForgotten(id)) return
            log("PERSON sends ${id.take(4)} again"); seen("sent again")
            asksFirst -= id
            heardUnknown += id // The yes lets it go once.
            version -= id; states -= id; torn -= id; off(id)
            scope.launch { try { line.sendAgain(id) } catch (e: NoRoom) { } }
        }
        fun restore() {
            val r = Row(UUID.randomUUID().toString(), JobKind.Restore, emptyMap(), JobState.Checking, 3); rows[r.id] = r; shopOf[r.id] = shop
            set(r, JobState.Saved)
            for (x in rows.values.filter { shopOf[it.id] == shop && it.kind == JobKind.Add }) if (x.state == JobState.Saved && rnd.nextBoolean()) set(x, JobState.Undone) else if (x.state == JobState.Undone && rnd.nextBoolean()) set(x, JobState.Saved)
        }

        inner class Plug(val ears: Ears, val cred: String) : Wire {
            var closed = false; var fed = false; var silent = false; var seq = 0L
            val born = idx
            /** Since when it owes a picture (rule 16). */
            var owes: Long? = steady
            private val queue = ArrayDeque<String>()
            fun put(e: LiveEvent) = put(Contract.EVENT.write(e).toString())
            fun put(text: String) { queue += text; val l = life; t.backgroundScope.launch { delay(rnd.nextLong(5, 400)); while (!network || silent) { if (closed) return@launch; delay(200) }; if (!closed && !dead && l == life) queue.removeFirstOrNull()?.let { hears(this@Plug, it) } } }
            fun picture() {
                val named = rows.values.filter { shopOf[it.id] == shop }.filter { rnd.nextInt(8) != 0 || !it.state.settled }.map { job(it).copy(receipt = null) }
                put(Snapshot(shop, 2, ++seq, "snapshot", head, eventNo, rights, Power.On, false, named)); fed = true
            }
            override fun send(text: String): Boolean {
                if (closed || dead) return false
                if ("need_snapshot" in text) owes = steady
                val l = life
                t.backgroundScope.launch { delay(rnd.nextLong(5, 200)); if (closed || !network || silent || l != life) return@launch; if ("need_snapshot" in text) picture() else if ("here" in text && fed) put(HereSaid(shop, 2, ++seq, "here")) }
                return true
            }
            override fun close() { if (!closed) { closed = true; lineEnds(this) } }
        }
        val wires = mutableListOf<Plug>()

        // ---------- what the judge knows ----------
        var life = 0
        var idx = 0
        var known = 0L // the rights
        var lastNo = 0
        var turns = 0
        var confirmed: Long? = null
        val version = mutableMapOf<String, Long>()
        val states = mutableMapOf<String, MutableSet<JobState>>()
        val torn = mutableSetOf<String>()
        val strong = mutableMapOf<String, Int>()
        var strongAll = 0
        var weak = 0
        var offs = 0
        val proofs = mutableMapOf<String, Proof>()
        val all = mutableMapOf<String, MutableList<Proof>>()
        val plain = mutableSetOf<String>()
        val ops = mutableMapOf<String, Long>()
        var picEvent = 0L; var picHead = 0L
        var lineOpen: Plug? = null
        var spoke = 0L
        val receipts = mutableMapOf<String, ReceiptView>()
        val refusals = mutableListOf<Pair<String, Long>>()
        var unstored = false
        private val lastOff = mutableMapOf<String, Int>()
        private var lastOffAll = 0
        private fun off(id: String) { lastOff[id] = idx; strong.merge(id, 1, Int::plus); proofs -= id; plain -= id }
        private fun offAll(but: String? = null) { lastOffAll = idx; strongAll++; val keep = but?.let { proofs[it] }; val p = but in plain; proofs.clear(); plain.clear(); if (but != null && keep != null) { proofs[but] = keep; if (p) plain += but } }
        private fun softAll() { weak++; plain.clear() }
        private fun raise(to: Long) { if (to > known) { if (known > 0) { softAll(); turns++; confirmed = null }; known = to } }
        private fun word(id: String, kind: JobKind, v: Long, s: JobState, target: String?, answer: Boolean) {
            val was = version[id] ?: 0
            asksFirst -= id
            if (v > was) { version[id] = v; states[id] = mutableSetOf(s); torn -= id; if (!answer) off(id) else { proofs -= id; plain -= id } }
            else if (v == was) { states.getOrPut(id) { mutableSetOf() } += s; if (states[id]!!.size > 1) { torn += id; off(id) } }
            if (s == JobState.Saved && (kind == JobKind.Undo || kind == JobKind.Restore) && v > (ops[id] ?: 0)) {
                ops[id] = v
                if (kind == JobKind.Undo && target != null) off(target) else offAll(but = id)
            }
        }
        /** The phone decides it first and closes the line a moment later. A question of that very moment went out after the decision. */
        private val asks = mutableListOf<Ask>()
        private fun undisturbed(a: Ask) = a.weak == weak
        private var lineEndedAt = -1L
        fun lineEnds(w: Plug) { lineEndedAt = steady; if (lineOpen === w) { lineOpen = null }; asks.forEach { if (it.steady == steady && it.weak == weak) it.weak++ }; softAll(); log("PHONE line ends") }
        fun hears(w: Plug, text: String) {
            if (w.closed) return
            idx++
            val e = try { Contract.liveEvent(Contract.fromText(text)) } catch (_: Exception) { null }
            // The phone gives up a line that is silent for too long, or that owes its picture for 8 seconds, so this word does not count then.
            val stale = lineOpen === w && steady - spoke >= 25_000 || w.owes.let { it != null && steady - it >= 8_000 }
            log("LINE says ${text.take(0)}${e?.let { it.javaClass.simpleName + " seq " + it.seq } ?: "nothing that can be read"}${(e as? JobSaid)?.let { " ${it.id.take(4)} ${it.state} v${it.stateVersion}" }.orEmpty()}${(e as? Snapshot)?.let { " rights ${it.rightsVersion} event ${it.eventNo} " + it.jobs.joinToString { j -> "${j.id.take(4)} ${j.state} v${j.stateVersion}" } }.orEmpty()}${if (stale) " (too late)" else ""}")
            if (!stale) {
                if (e == null) offAll()
                else {
                    val gap = e.seq != heardSeq(w) + 1
                    if (gap && heardSeq(w) > 0) offAll()
                    heard[w] = e.seq
                    when (e) {
                        is JobSaid -> { word(e.id, e.kind, e.stateVersion, e.state, e.targetJobId, false); if (e.kind == JobKind.Undo || e.kind == JobKind.Restore) picHead = maxOf(picHead, 0) }
                        is Snapshot -> if (e.rightsVersion >= known) {
                            raise(e.rightsVersion)
                            softAll()
                            for (j in e.jobs) word(j.id, j.kind, j.stateVersion, j.state, j.targetJobId, false)
                            lineOpen = w
                            w.owes = null
                        }
                        else -> Unit
                    }
                    if (lineOpen === w) { spoke = steady; if (w.born > lastNo) confirmed = steady }
                }
            }
            w.ears.message(text)
            check("the line")
        }
        var doorNo = 0
        private val heard = mutableMapOf<Plug, Long>()
        private fun heardSeq(w: Plug) = heard[w] ?: 0

        // ---------- the network ----------
        private fun arg(body: String, name: String) = Contract.json.parseToJsonElement(body).jsonObject[name]?.jsonPrimitive?.content
        private fun say(r: Row?) = Reply(200, if (r == null) "null" else answerOf(job(r), shop).with("rightsVersion", JsonPrimitive(rights)).toString())
        private val reads = mutableListOf<Long>()
        private suspend fun call(name: String, body: String): Reply {
            val l = life
            if (dead) throw IOException("dead")
            idx++
            val id = arg(body, "job_id").orEmpty()
            val ask = Ask(id, steady, wall, idx, strong.toMap(), strongAll, weak, offs, l).also { asks += it }
            if (name == "read_job") { reads += t.currentTime; if (reads.count { it > t.currentTime - 1000 } > 60) wrong("the phone asks without a pause") }
            log("PHONE asks $name ${id.take(4)}")
            if (name == "add_job") {
                val sent = Contract.JOB.read(Contract.json.parseToJsonElement(body).jsonObject.getValue("job")).id
                if (!out.add(sent) && !heardUnknown.remove(sent)) wrong("${sent.take(4)} goes out again, and nobody asked first")
                heardUnknown -= sent
                if (sent in asksFirst) wrong("${sent.take(4)} goes out again, and the person was not asked")
            }
            fun lost(): Nothing { log("the answer of $name ${id.take(4)} is lost"); throw IOException("lost") }
            delay(rnd.nextLong(5, 300))
            if (!network || rnd.nextInt(30) == 0) lost()
            if (rnd.nextInt(60) == 0) { delay(rnd.nextLong(10_000, 60_000)) }
            val reply = when {
                name == "open_guest_shop" -> Reply(200, Contract.GUEST.write(GuestShop(nextShop(), "g".repeat(guestA.guestCredential.length - 1) + "abcdef"[rnd.nextInt(6)], far)).toString())
                name == "wake" -> Reply(200, """{"state":"on"}""")
                ended != null -> Reply(ended!!, "{}")
                mode == "down" -> Reply(listOf(500, 503, 429, 404).random(rnd), "{}")
                mode == "odd" -> Reply(200, "{\"x\":1}")
                name in setOf("read_job", "find_records", "door") && !allowed -> Reply(403, "{}")
                name == "door" -> if (mode == "starting") Reply(202, Contract.DOOR.write(DoorAnswer(DoorSource.Starting, waitingFor = "machine", retryAfterSeconds = 2)).toString())
                    else Reply(200, Contract.DOOR.write(Contract.DOOR.read(Recorded.value("requests/door-answer-aws")).copy(endsAt = far)).toString())
                name == "read_job" -> say(rows[id]?.takeIf { shopOf[id] == shop })
                name == "add_job" -> {
                    val j = Contract.JOB.read(Contract.json.parseToJsonElement(body).jsonObject.getValue("job"))
                    if (j.shopId != shop) wrong("an entry goes to another shop")
                    val r = rows.getOrPut(j.id) { Row(j.id, j.kind, j.values!!, JobState.Waiting, 1, key = "${++keyNo}").also { shopOf[j.id] = shop; log("SHOP takes ${j.id.take(4)}") } }
                    say(r)
                }
                name == "find_records" -> Reply(200, "[" + Recorded.value("shapes/record-row") + "]")
                name == "preview_undo" -> {
                    val of = rows[arg(body, "target_job_id")]
                    if (of?.state != JobState.Saved) Reply(409, """{"code":"PT409","details":"not_saved"}""") else if (arg(body, "expected_head") != "$head") Reply(409, """{"code":"PT409","details":"book_moved"}""")
                    else if (rnd.nextBoolean()) Reply(200, "null")
                    else UndoPreview(UUID.randomUUID().toString(), of.id, head, goes(key = of.key), 0, far).let { previews[it.previewId] = it; Reply(200, Contract.PREVIEW.write(it).toString()) }
                }
                name == "request_undo" -> {
                    val (rid, p) = arg(body, "request_id")!! to previews.getValue(arg(body, "preview_id")!!)
                    rows[rid]?.let { say(it) } ?: if (p.expectedHead != head) Reply(409, """{"code":"PT409","details":"book_moved"}""") else if (rows[p.targetJobId]?.state != JobState.Saved) Reply(409, """{"code":"PT409","details":"not_saved"}""")
                    else Row(rid, JobKind.Undo, emptyMap(), JobState.Waiting, 1, p.targetJobId).let { rows[rid] = it; shopOf[rid] = shop; say(it) }
                }
                else -> Reply(200, "null")
            }
            delay(if (rnd.nextInt(12) == 0) rnd.nextLong(1_000, 24_000) else rnd.nextLong(5, 300))
            if (rnd.nextInt(25) == 0) lost()
            if (dead || l != life) awaitCancellation()
            idx++
            log("the shop answers $name ${id.take(4)}: ${reply.status} ${if (name.endsWith("job") || name == "request_undo") reply.body.let { b -> Regex("\"(state|stateVersion|rightsVersion)\":\"?\\w+").findAll(b).joinToString { it.value } } else ""}")
            if (reply.status in setOf(401, 410)) { lineOpen = null; softAll(); confirmed = null; over = true }
            if (!over) {
                if (reply.status == 403 && name in setOf("read_job", "find_records", "door")) { lastNo = ++idx; turns++; confirmed = null; refusals += (if (name == "read_job") id else name) to t.currentTime; if (refusals.count { it.first == (if (name == "read_job") id else name) && it.second > t.currentTime - 10_000 } > 12) wrong("a no is asked for again without end") }
                if (reply.status == 409 && "not_saved" in reply.body) (arg(body, "target_job_id") ?: previews[arg(body, "preview_id")]?.targetJobId)?.let { off(it) }
                if (reply.status == 200 && name in setOf("read_job", "add_job", "request_undo") && mode != "x" && reply.body != "null" && "\"state\"" in reply.body) heardAnswer(name, ask, Contract.JOB_ANSWER_OF(reply.body))
                if (reply.status == 200 && name == "read_job" && reply.body == "null") { heardUnknown += id; nullOf(ask) }
            }
            if (name == "door" && reply.status == 200) doorNo = ask.at
            t.backgroundScope.launch { check("an answer to $name") }
            return reply
        }
        private fun nullOf(a: Ask) {
            // A question and the end of the line at the same moment: the phone may take the null as late.
            if (a.at >= (againAt[a.id] ?: 0) && a.steady != lineEndedAt && steady - a.steady < 25_000 && a.all == strongAll && undisturbed(a) && a.offline == offs && a.rows[a.id] == strong[a.id]) {
                if ((version[a.id] ?: 0) > 0) asksFirst += a.id
                version -= a.id; states -= a.id; proofs -= a.id; plain -= a.id
                // What was asked or sent before this says nothing about the entry any more (rule 18).
                againAt[a.id] = ++idx
            }
        }
        private fun heardAnswer(name: String, a: Ask, j: JobAnswer) {
            val raises = known in 1 until j.rightsVersion
            val lower = j.rightsVersion < known
            raise(j.rightsVersion)
            val proving = name == "read_job"
            val inTime = steady - a.steady < 25_000
            if (a.at < (againAt[j.id] ?: 0)) {
                if ((version[j.id] ?: 0) == 0L && j.kind == JobKind.Add) { asksFirst += j.id; seen("the shop once had it") }
                if (proving && inTime && j.rightsVersion == known && a.at > lastNo) confirmed = maxOf(confirmed ?: a.steady, a.steady); return }
            val good = proving && inTime && !raises && !lower && a.all == strongAll && undisturbed(a) && a.offline == offs && a.rows[j.id] == strong[j.id] && j.stateVersion >= (version[j.id] ?: 0)
            word(j.id, j.kind, j.stateVersion, j.state, j.targetJobId ?: j.receipt?.targetJobId, good)
            if (proving && inTime && j.rightsVersion == known && a.at > lastNo) confirmed = maxOf(confirmed ?: a.steady, a.steady)
            if (!good) return
            seen("good answers")
            proofs -= j.id; plain -= j.id
            if (j.id in torn) return
            if (j.state == JobState.Saved || j.state == JobState.Undone) {
                val p = Proof(a.wall, j.state, j.stateVersion, j.receipt, idx)
                proofs[j.id] = p; all.getOrPut(j.id) { mutableListOf() } += p
                if (undisturbed(a) && a.offline == offs && lineOpen != null && online) plain += j.id
            }
        }

        // ---------- the phone ----------
        private var shops = 0
        var shop = guestA.shopId
        private fun nextShop(): String { if (shops++ > 0) shop = UUID.randomUUID().toString(); ended = null; rights = 1; allowed = true; log("SHOP a new shop"); return shop }
        var dead = false
        var over = false
        var online = true
        var open = true
        var keep = MemoryKeep()
        val lives get() = scope
        lateinit var scope: CoroutineScope
        lateinit var line: Line
        private val safe = object : Safe { override fun seal(plain: String) = "s:$plain"; override fun open(sealed: String) = sealed.drop(2); override fun forget() = Unit }
        fun boot() {
            dead = false; life++
            val l = life
            scope = CoroutineScope(t.backgroundScope.coroutineContext + SupervisorJob(t.backgroundScope.coroutineContext[Work]) + if (immediate) UnconfinedTestDispatcher(t.testScheduler) else StandardTestDispatcher(t.testScheduler))
            val file = keep
            line = Line(Addresses("https://db.example.org", "k", "https://gate.example.org"), Session(file, safe, { wall }, file::store, { UUID.randomUUID().toString() }, form), form, SCCV, scope,
                { _, url, _, body -> call(url.substringAfterLast('/'), body ?: "{}") }, { _, p, ears -> Plug(ears, p.joinToString()).also { w ->
                    wires += w; log("PHONE opens a line")
                    t.backgroundScope.launch { delay(rnd.nextLong(5, if (rnd.nextInt(6) == 0) 12_000 else 300)); if (!w.closed && l == life) w.picture() }
                } },
                { wall }, { UUID.randomUUID().toString() }, seen = { open }, disk = StandardTestDispatcher(t.testScheduler), steady = { steady },
                onError = { e -> if (e is IllegalStateException && e.message?.contains("without a number") == true) wrong("$e") })
            if (!online) line.setOnline(false)
            line.listOpen(scope)
            line.inFront(open)
            line.look()
        }
        val now get() = line.news.value
        fun die(at: MemoryKeep) {
            dead = true; scope.cancel(); wires.forEach { it.closed = true }
            lineOpen = null; softAll(); confirmed = null; over = false
            keep = MemoryKeep().also { k -> k.all += at.all; at.lines.forEach { (id, x) -> k.lines[id] = x.copy(k) } }
            log("PHONE starts again")
            // What was known only in memory is lost, and "Saved at" stays true by its time. So the judge goes on from what stands on the disk.
            open = true
            strongAll++ // no answer of the life before counts
            boot()
            for (m in now.mine) { val f = m.facts; if (wasFull && f?.gone != true) asksFirst -= m.id; version[m.id] = f?.version ?: 0; states -= m.id; torn -= m.id; f?.state?.let { states[m.id] = mutableSetOf(it) }
                proofs -= m.id
                if (f?.proven != null) proofs[m.id] = all[m.id]?.find { it.wall == f.proven && it.state == f.state && it.version == f.version } ?: wrong("${m.id.take(4)} has a proof on the disk that nobody gave") }
            known = now.rights
            ops.clear(); line.let { Session(keep, safe, { wall }, keep::store, { "" }, form).operations(now.shopId) }.let { ops += it }
        }

        /** What only the line of this phone knows, for a walk that went wrong. */
        fun inside(): String {
            fun Any.of(name: String): Any? = javaClass.getDeclaredField(name).also { it.isAccessible = true }.get(this)
            val out = line.of("outbox")
            return "waiters=${line.of("waiters")} calls=${line.of("book")!!.of("calls")} looks=${line.of("looks")} pause=${out?.of("pause")} aside=${out?.of("aside")} online=${out?.of("online")} lock=${out?.of("lock")} steady=$steady"
        }

        // ---------- the judge ----------
        fun check(after: String) {
            if (dead) return
            val n = now
            for (m in n.mine) {
                if (!n.isHere(m)) continue
                val s = n.said(m.id)
                val say = s.status.say
                if (say == Say.Saved || say == Say.Undone) {
                    val p = proofs[m.id] ?: wrong("after $after: ${m.id.take(4)} says $say without a proof (${n.entries[m.id]})")
                    if (p.version != (version[m.id] ?: 0) || p.state != (if (say == Say.Saved) JobState.Saved else JobState.Undone)) wrong("after $after: ${m.id.take(4)} says $say over a proof of ${p.state} v${p.version}, known v${version[m.id]}")
                    if (m.id in torn) wrong("$say over two contents")
                    if (s.before == null) {
                        seen("plain $say")
                        if (m.id !in plain) wrong("after $after: ${m.id.take(4)} plain $say, and its line, its picture or its network went (${n.entries[m.id]})")
                        if (!online) wrong("plain $say without a network")
                        if (open && steady - spoke > 25_050) wrong("plain $say on a silent line")
                    } else { seen("timed $say"); if (s.at != p.wall && all[m.id].orEmpty().none { it.wall == s.at && it.version == p.version && it.state == p.state && it.number > (lastOff[m.id] ?: 0) && it.number > lastOffAll }) wrong("$say at ${s.at}, and the question went out at ${p.wall}") }
                } else if (!s.ended) (n.word(m.id) as? Word.Of)?.let { w -> if (w.state !in states[m.id].orEmpty() && states[m.id] != null) wrong("after $after: ${m.id.take(4)} says ${w.state}, heard ${states[m.id]} v${version[m.id]}") }
                n.receipt(m.id)?.let { r ->
                    seen("receipts")
                    if (r.jobId != m.id || r != proofs[m.id]?.receipt) wrong("after $after: the receipt of ${m.id.take(4)} is another one")
                    if (confirmed == null || steady - confirmed!! > 30_050 && open) wrong("after $after: a receipt stands there, and the right was confirmed at $confirmed, now $steady")
                }
                n.reason(m.id)?.let { r -> if (!r.startsWith("no $${m.id.take(4)} ${version[m.id]}")) wrong("the reason of another: $r at ${m.id.take(4)} v${version[m.id]}") }
            }
            if (n.mayShow && open && (confirmed == null || steady - confirmed!! > 30_050)) wrong("after $after: the values may stand there, and the right was confirmed at $confirmed, now $steady, last no $lastNo")
        }
    }

    private fun walk(seed: Int, immediate: Boolean, steps: Int = 120) = runTest(timeout = kotlin.time.Duration.parse("60s")) {
        val w = World(this, Random(seed), immediate)
        val rnd = w.rnd
        val posted = mutableMapOf<String, Pair<String, String>>()
        suspend fun turn(what: String) { runCurrent(); w.check(what) }
        try {
            w.boot(); turn("the start")
            var lost = false
            repeat(steps) { n ->
                when (val x = rnd.nextInt(100)) {
                    in 0..8 -> if (posted.size < 10 && !w.over && w.now.link != Link.Ended) {
                        val name = "P$seed N$n"
                        val e = Mine(UUID.randomUUID().toString(), JobKind.Add, form.id, form.version, mapOf("name" to name), allBoxes("name" to name, "postcode" to "13010000", "state" to "SP"), shopId = w.line.shopId)
                        w.log("PERSON saves ${e.id.take(4)}")
                        if (w.line.post(e)) posted[e.id] = name to w.shop
                    }
                    in 9..34 -> w.goes()
                    in 35..36 -> w.restore()
                    in 37..40 -> { w.network = !w.network; w.online = w.network; if (!w.online) { w.offs++; w.plain.clear() }; w.log("network ${w.network}"); w.line.setOnline(w.online) }
                    in 41..46 -> if (w.open) { w.open = false; w.log("PERSON leaves"); w.line.inFront(false); w.line.look(); if (rnd.nextBoolean()) { runCurrent(); w.slept += rnd.nextLong(1_000, 200_000); w.log("the phone slept") ; if (rnd.nextBoolean()) { advanceTimeBy(rnd.nextLong(1, 500)) } } }
                        else { w.open = true; w.log("PERSON is back"); w.line.look(); w.line.inFront(true); w.check("coming back") }
                    in 47..49 -> w.wires.lastOrNull()?.takeIf { !it.closed }?.let { it.log(w); it.ears.gone() }
                    50 -> w.wires.lastOrNull()?.let { it.silent = true; w.log("the line is silent") }
                    in 51..55 -> { w.mode = listOf("ok", "ok", "down", "odd", "starting").random(rnd); w.log("the shop is ${w.mode}") }
                    in 56..58 -> { w.rights++; w.eventNo++; w.allowed = rnd.nextInt(3) > 0; w.log("SHOP rights ${w.rights} allowed ${w.allowed}"); if (rnd.nextBoolean()) w.wires.lastOrNull()?.takeIf { !it.closed && it.fed }?.picture() }
                    59 -> w.wires.lastOrNull()?.takeIf { !it.closed && it.fed }?.put("{\"t\":\"what\"}")
                    in 60..63 -> w.now.mine.randomOrNull(rnd)?.let { m -> if (!w.over) { w.log("PERSON asks for ${m.id.take(4)}"); w.scope.launch { try { w.line.ask(m.id) } catch (_: Exception) { } } } }
                    in 64..67 -> w.now.mine.filter { w.now.said(it.id).let { s -> s.status.say == Say.Saved && s.before == null } && it.kind == JobKind.Add }.randomOrNull(rnd)?.let { m -> w.log("PERSON takes back ${m.id.take(4)}"); w.scope.launch { try { w.line.previewUndo(m.id)?.let { w.line.undo(it) } } catch (_: Exception) { } } }
                    in 68..69 -> { w.scope.launch { try { w.line.find("ann") } catch (_: Exception) { } } }
                    in 70..71 -> { val at = w.keep; runCurrent(); w.die(at) }
                    72 -> { w.keep.full = true; w.wasFull = true; w.log("the disk is full"); lost = true }
                    73 -> if (seed % 4 == 0) { w.ended = if (rnd.nextBoolean()) 401 else 410; w.log("SHOP ends ${w.ended}") }
                    74, 75 -> w.forget()
                    in 76..78 -> posted.keys.forEach { w.sendsAgain(it) }
                    79, 80 -> if (!w.open) { w.log("WORK in the background"); w.scope.launch { try { w.line.sendWaiting() } catch (_: Exception) { } } }
                    81 -> if (!w.network) { w.network = true; w.log("the network is back, and nobody told the phone") }
                    else -> advanceTimeBy(if (x % 3 == 0) rnd.nextLong(100, 40_000) else rnd.nextLong(1, 1_500))
                }
                if (w.keep.full && rnd.nextInt(4) == 0) { w.keep.full = false; w.log("the disk has room") }
                turn("step $n")
                // Names that went out twice.
                w.rows.values.filter { it.kind == JobKind.Add }.groupBy { it.send["name"] }.forEach { (name, r) -> if (r.size > 1) w.wrong("$name is there twice") }
            }
            // Everything is well again. Then the phone says what the shop knows, about every entry.
            w.keep.full = false; w.network = true; w.online = true; w.mode = "ok"; w.allowed = true; w.open = true
            w.wires.forEach { it.silent = false }
            w.log("ALL IS WELL")
            w.line.setOnline(true); w.line.look(); w.line.inFront(true)
            repeat(260) { posted.keys.forEach { w.sendsAgain(it) }; advanceTimeBy(1_500); turn("the end") }
            for ((id, at) in posted) {
                if (w.over || at.second != w.shop) continue
                val m = w.now.mine.find { it.id == id } ?: w.wrong("${id.take(4)} is in no list")
                val truth = w.rows[id]
                val say = w.now.said(id).status.say
                if (truth == null) { if (id !in w.now.failed) w.wrong("${id.take(4)} never went out: $say ${w.now.line} ${m.facts} ${w.inside()}"); continue }
                val want = when (truth.state) { JobState.Saved -> Say.Saved; JobState.Undone -> Say.Undone; else -> null }
                if (want != null && (say != want || w.now.said(id).before != null)) w.wrong("${id.take(4)} is $want in the shop, and the phone says $say ${w.now.said(id)} ${w.now.entries[id]}")
                if (want == null && say.name != truth.state.name) w.wrong("${id.take(4)} is ${truth.state} in the shop, and the phone says $say")
                seen("ends as ${truth.state}")
            }
            if (w.over) seen("walks that end with a shop that is over")
        } catch (e: Wrong) {
            throw AssertionError("seed $seed immediate $immediate: ${e.message}")
        } finally { w.dead = true; w.scope.cancel() }
    }
    private fun World.noop() = Unit
    private fun World.Plug.log(w: World) = w.log("the line breaks")
    @Suppress("FunctionName") private fun Contract.JOB_ANSWER_OF(body: String): JobAnswer = json.decodeFromString(JobAnswer.serializer(), body)

    @Test fun `a random walk`() {
        val from = System.getenv("WALK_FROM")?.toInt() ?: 0
        val n = System.getenv("WALKS")?.toInt() ?: 100
        val wrong = mutableListOf<String>()
        for (seed in from until from + n) for (immediate in listOf(false, true)) try { walk(seed, immediate) } catch (e: Throwable) { wrong += e.message ?: "$e\n${e.stackTraceToString().take(1500)}" }
        java.io.File(System.getProperty("java.io.tmpdir"), "review-forget.txt").writeText("$counts\n${wrong.size} wrong\n" + wrong.groupBy { it.lineSequence().first().substringAfter(": ").replace(Regex("[0-9a-f]{4}|[0-9]+"), "#").take(90) }.map { (k, v) -> "== ${v.size} x $k\n${v.minBy { it.length }}" }.joinToString("\n\n"))
        println(counts)
        assertEquals(wrong.take(1).joinToString(), 0, wrong.size)
        assertTrue("$counts", (counts["plain Saved"] ?: 0) > n)
    }
}
