package typing1994.logic

import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job as Work
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import typing1994.contract.*

/** Two shops, their servers, and a phone that can stop after every single write. TrustTest and LetGoTest live in this world. */
@OptIn(ExperimentalCoroutinesApi::class)
abstract class TwoShops {
    protected val form = Recorded.form
    protected val shopA = Contract.GUEST.read(Recorded.value("requests/guest-shop"))
    protected val shopB = shopA.copy(shopId = UUID.randomUUID().toString(), guestCredential = "b".repeat(shopA.guestCredential.length))
    protected val start = Instant.parse(shopA.endsAt).toEpochMilli() - 3_600_000
    /** The door of a later day must not be over already, or the phone knocks for ever. */
    protected val far = Instant.ofEpochMilli(start + 20_000_000).toString()
    protected val token = "t".repeat(24)
    protected val safe = object : Safe {
        override fun seal(plain: String) = "sealed:" + plain.reversed()
        override fun open(sealed: String) = sealed.drop(7).reversed()
        override fun forget() = Unit
    }

    /** The servers. They live on when the phone stops. */
    protected inner class Servers {
        /** The shop that each job was given to, for every time it was given. */
        val given = mutableListOf<Pair<String, Job>>()
        val jobs = mutableMapOf<String, JobInSnapshot>()
        var opens = shopA
        val instead = mutableMapOf<String, suspend (String) -> Reply>()
        val asked = mutableListOf<String>()
        fun say(job: JobInSnapshot?) = Reply(200, if (job == null) "null" else answerOf(job, shopAsked).toString())
        /** The shop that the last call with one named. */
        private var shopAsked = ""
        fun text(body: String, name: String) = Contract.json.parseToJsonElement(body).jsonObject.getValue(name).jsonPrimitive.content
        suspend fun answer(path: String, body: String): Reply {
            asked.askedOnceMore(path)
            if ("\"shop_id\"" in body) shopAsked = text(body, "shop_id")
            if (path == "add_job") Contract.JOB.read(Contract.json.parseToJsonElement(body).jsonObject.getValue("job")).let { given += it.shopId to it }
            instead[path]?.let { return it(body) }
            return when (path) {
                "open_guest_shop" -> Reply(200, Contract.GUEST.write(opens).toString())
                "join_guest_shop" -> Reply(200, Contract.GUEST.write(shopB).toString())
                "door" -> Reply(200, Contract.DOOR.write(Contract.DOOR.read(Recorded.value("requests/door-answer-aws")).copy(endsAt = far)).toString())
                "wake" -> Reply(200, """{"state":"on"}""")
                "add_job" -> given.last().second.let { say(jobs.getOrPut(it.id) { JobInSnapshot(it.id, it.kind, JobState.Waiting, 1, queuePosition = 0) }) }
                "read_job" -> say(jobs[text(body, "job_id")])
                else -> Reply(200, "null")
            }
        }
        fun shopsOf(id: String) = given.filter { it.second.id == id }.map { it.first }.distinct()
    }

    protected class Stop(val keep: Map<String, String>, val lines: Map<String, MemoryLines>, val given: List<Pair<String, Job>>)

    /** One phone with its file. */
    protected inner class Phone(private val scope: TestScope, val at: Servers, from: Stop? = null, val shift: Long = 0) {
        val stops = mutableListOf<Stop>()
        val keep: MemoryKeep = MemoryKeep { stopped() }
        val lines get() = keep.lines
        val wires = mutableListOf<FakeWire>()
        val errors = mutableListOf<Exception>()
        private val life = CoroutineScope(scope.backgroundScope.coroutineContext + SupervisorJob(scope.backgroundScope.coroutineContext[Work]))
        private var dead = false
        /** Somebody looks at the app. */
        var looks = true
        init {
            from?.let { f -> keep.all += f.keep; f.lines.forEach { (id, l) -> lines[id] = l.copy(keep) } }
        }
        /** The file as it stands at this moment. */
        fun stop() = Stop(keep.all.toMap(), lines.mapValues { it.value.copy() }, at.given.toList())
        private fun stopped() { if (!dead) stops += Stop(keep.all.toMap(), lines.mapValues { it.value.copy() }, at.given.toList()) }
        val session get() = Session(keep, safe, { start + scope.currentTime + shift }, keep::store, { Recorded.add.deviceId }, form)
        val line = Line(
            Addresses("https://db.example.org", "k", "https://gate.example.org"), session, form, SCCV, life,
            { _, url, _, body -> if (dead) throw OFFLINE else at.answer(url.substringAfterLast('/'), body ?: "null") },
            { url, p, ears -> FakeWire(url, p, ears).also { wires += it } }, 
            { start + scope.currentTime + shift }, { UUID.randomUUID().toString() }, seen = { looks }, disk = StandardTestDispatcher(scope.testScheduler), onError = { errors += it },
        )
        init { line.listOpen(life) }
        val now get() = line.news.value
        fun kill() { dead = true; life.cancel() }
        fun does(work: suspend () -> Unit): Work = life.launch { try { work() } catch (_: Exception) { } }
        fun says(id: String) = now.said(id).status.say
        /** The machine tells what the shop has. So whoever asks the shop hears the same, unless it knows something newer. */
        fun snapshot(seq: Long = 1, head: Long = 41, jobs: List<JobInSnapshot> = emptyList()) {
            for (job in jobs) if ((at.jobs[job.id]?.stateVersion ?: 0) <= job.stateVersion) at.jobs[job.id] = job
            wires.last().say(Recorded.snapshot.copy(shopId = shopHere(), seq = seq, headRev = head, eventNo = 100 + seq, jobs = jobs))
            scope.runCurrent()
        }
        private fun shopHere() = session.last()!!.shopId
    }

    protected fun entry(id: String = Recorded.add.id, name: String = "Maria") =
        Mine(id, JobKind.Add, form.id, form.version, mapOf("name" to name), allBoxes("name" to name.uppercase(), "postcode" to "13010000", "state" to "SP"))
    protected fun TestScope.settle(ms: Long = 120_000) { advanceTimeBy(ms); runCurrent() }
    protected fun saved(entry: Mine, version: Long = 4, rev: Long = 41): JobInSnapshot {
        return JobInSnapshot(entry.id, entry.kind, JobState.Saved, version, receipt = receiptFor(entry, rev))
    }
    protected val ann = Contract.ROW.read(Recorded.value("shapes/record-row")).copy(rowVersion = 3, values = mapOf("name" to "ANN", "city" to "RECIFE", "state" to "SP"))
    /** The same shop and the same phone, and from now on this person may see less. */
    protected fun Servers.seesLess() { instead["door"] = { Reply(200, Contract.DOOR.write(Contract.DOOR.read(Recorded.value("requests/door-answer-aws")).copy(endsAt = far, sees = "no_screen")).toString()) } }
}
