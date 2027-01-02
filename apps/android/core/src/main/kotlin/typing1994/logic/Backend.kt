// The database functions and the Gatekeeper. The same calls and checks as apps/web/src/phone/backend.ts.
package typing1994.logic

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.plus
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.put
import typing1994.contract.*

class Reply(val status: Int, val body: String, /** What the header Retry-After says, when it is a number of seconds. */ val retryAfter: Long? = null)
/** One request over the network. It throws an IOException when there was no reply. */
fun interface Http { suspend fun call(method: String, url: String, headers: Map<String, String>, body: String?): Reply }

/** Where the servers are. They come from the build. Without all three this build has no old computer, and the app says so. */
data class Addresses(val url: String, val key: String, val gate: String) {
    companion object {
        fun of(url: String, key: String, gate: String): Addresses? {
            val (u, k, g) = listOf(url, key, gate).map { it.trim().trimEnd('/') }
            return if (u.isEmpty() || k.isEmpty() || g.isEmpty()) null else Addresses(u, k, g)
        }
    }
}

/** What it said about an entry is unknown then, so this is no failure of the entry. */
private fun readable(reply: Reply) { if (!fits(reply.body)) throw UnclearAnswer("The answer is too long") }

private val DOOR_STATUS = mapOf(DoorSource.Aws to 200, DoorSource.OldPc to 200, DoorSource.Starting to 202, DoorSource.Wait to 202, DoorSource.OldApp to 426, DoorSource.Practice to 503)

class Backend(private val at: Addresses, private val http: Http, private val scope: CoroutineScope, private var session: DoorRequest?, private val onWakeError: (Exception) -> Unit = {}, private val signIn: SignIn? = null) {
    private val wakes = mutableMapOf<String, Deferred<WakeAnswer>>()
    private val retries = mutableMapOf<String, kotlinx.coroutines.Job>()
    /** A wake that fails is heard by the one who waits for it, and ends nothing else. */
    private val waking = scope + SupervisorJob(scope.coroutineContext[kotlinx.coroutines.Job])
    private var wakeGeneration = 0
    private var opening = 0

    private fun current() = checkNotNull(session) { "Open a shop first" }

    /** Read anew for each call, because the person can sign out at any time. A guest has a credential, and needs no number. */
    private fun MutableMap<String, String>.sign(shop: DoorRequest?) { if (shop != null && shop.guestCredential == null) signIn?.number()?.let { put(SignIn.HEADER, it) } }

    fun stopWakes() {
        wakeGeneration++
        retries.values.forEach { it.cancel() }
        retries.clear()
        wakes.clear()
    }

    private suspend fun call(name: String, args: JsonObject): JsonElement {
        // These two are asked by somebody who has no shop yet. Every other question names its shop.
        val shop = if (name == "open_guest_shop" || name == "join_guest_shop") null else current()
        val who = listOfNotNull(shop?.let { "shop_id" to it.shopId }, shop?.guestCredential?.let { "guest_credential" to it })
        val body = JsonObject(args + who.associate { (key, value) -> key to JsonPrimitive(value) })
        val headers = buildMap { put("apikey", at.key); put("Content-Type", "application/json"); sign(shop) }
        val reply = http.call("POST", "${at.url}/rest/rpc/$name", headers, body.toString())
        readable(reply)
        val data = try { Contract.fromText(reply.body) } catch (_: SerializationException) { null }
        if (reply.status in 200..299) return data ?: throw UnclearAnswer("Invalid database answer")
        fun said(key: String) = ((data as? JsonObject)?.get(key) as? JsonPrimitive)?.contentOrNull
        val word = said("details")
        throw Refusal(
            said("code"), reply.status, Refusal.Word.entries.find { reply.status == 409 && it.text == word }, if (name == "read_job") (reply.retryAfter ?: 0) * 1000 else 0,
            Refusal.TooMuch.entries.find { reply.status == 422 && it.text == word },
        )
    }

    private suspend fun gate(path: String, body: JsonElement? = null): Reply {
        val headers = buildMap {
            if (body != null) put("Content-Type", "application/json") else current().guestCredential?.let { put("X-Guest-Credential", it) }
            sign(current())
        }
        val reply = http.call(if (body == null) "GET" else "POST", at.gate + path, headers, body?.toString())
        readable(reply)
        if (reply.status !in 200..299 && !(path == "/door" && (reply.status == 426 || reply.status == 503))) throw Refusal(null, reply.status)
        return reply
    }

    private fun parse(reply: Reply) = Contract.fromText(reply.body)

    /** Asks for the machine. A job wakes it once, and a wake that got lost is tried again by itself. */
    suspend fun wake(jobId: String? = null): WakeAnswer = sendWake(jobId, 1000).await()

    private fun sendWake(jobId: String?, pause: Long): Deferred<WakeAnswer> {
        jobId?.let { wakes[it] }?.let { return it }
        val body = Contract.WAKE_ASK.write(WakeRequest(current().shopId, jobId, current().guestCredential))
        val generation = wakeGeneration
        retries.remove(jobId)?.cancel()
        val sent = waking.async(start = CoroutineStart.LAZY) {
            try {
                Contract.WAKE.read(parse(gate("/wake", body)))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (generation == wakeGeneration) {
                    if (jobId != null) {
                        wakes.remove(jobId)
                        val status = (e as? Refusal)?.status
                        if (status == null || status >= 500 || status == 429) retries[jobId] = waking.launch {
                            delay(pause)
                            retries.remove(jobId)
                            if (generation == wakeGeneration) sendWake(jobId, minOf(60_000, pause * 2)).start()
                        }
                    }
                    onWakeError(e)
                }
                throw e
            }
        }
        if (jobId != null) wakes[jobId] = sent
        return sent
    }

    private suspend fun job(name: String, id: String, kind: JobKind?, args: JsonObject, draftId: String? = null): JobInSnapshot {
        val generation = wakeGeneration
        val shopId = current().shopId
        val answer = cloudAnswer(call(name, args), id, shopId, kind, draftId)
        // A wake that fails must not put an accepted job back on the phone. A job whose first answer was lost
        // is only seen here by reading it back, and it needs the machine just as much.
        if (generation == wakeGeneration && answer.state == JobState.Waiting) sendWake(id, 1000).start()
        return answer
    }

    suspend fun openGuestShop(): GuestShop {
        val attempt = ++opening
        val guest = Contract.GUEST.read(call("open_guest_shop", JsonObject(emptyMap())))
        check(attempt == opening) { "Another shop was requested" }
        stopWakes()
        session = DoorRequest(CONTRACT_VERSION, guest.shopId, guest.guestCredential)
        return guest
    }

    /** Joins the shop of another phone with the one-use invitation of its QR code. */
    suspend fun joinShop(invitation: String): GuestShop {
        val attempt = ++opening
        val guest = Contract.GUEST.read(call("join_guest_shop", buildJsonObject { put("invitation", invitation) }))
        check(attempt == opening) { "Another shop was requested" }
        stopWakes()
        session = DoorRequest(CONTRACT_VERSION, guest.shopId, guest.guestCredential)
        return guest
    }

    /** This phone leaves the shop, and the shop goes on. */
    suspend fun endGuestSession() { call("end_guest_session", JsonObject(emptyMap())) }
    /** The phone that opened the shop closes it, with every phone and invitation in it. Nobody else may. */
    suspend fun endGuestShop() { call("end_guest_shop", JsonObject(emptyMap())) }

    suspend fun addJob(job: Job): JobInSnapshot {
        val body = Contract.JOB.write(job)
        check(job.shopId == current().shopId) { "Wrong shop" }
        return job("add_job", job.id, job.kind, buildJsonObject { put("job", body) }, job.draft?.id)
    }

    suspend fun readJob(id: String, shopId: String = current().shopId, kind: JobKind? = null): JobInSnapshot {
        check(shopId == current().shopId) { "Wrong shop" }
        return job("read_job", id, kind, buildJsonObject { put("job_id", id) })
    }

    // Somebody can have a right in two shops, so every question names the one it is about.
    suspend fun findRecords(formId: String, query: String): List<RecordRow> {
        val rows = Contract.rows(call("find_records", buildJsonObject { put("form_id", formId); put("query", query) }))
        check(rows.all { it.formId == formId }) { "Wrong form" }
        return rows
    }

    suspend fun door(): DoorAnswer {
        val shop = current()
        val reply = gate("/door", Contract.DOOR_ASK.write(shop))
        val answer = Contract.DOOR.read(parse(reply))
        check(reply.status == DOOR_STATUS[answer.source] && (answer.source != DoorSource.Practice || shop.guestCredential != null)) { "Unexpected door answer" }
        return answer
    }

    suspend fun keepMine(id: String, previous: String, rowVersion: Long, seenHash: String) =
        job("keep_mine", id, JobKind.Edit, buildJsonObject { put("request_id", id); put("job_id", previous); put("row_version", rowVersion); put("seen_hash", seenHash) })

    suspend fun requestUndo(id: String, previewId: String) = job("request_undo", id, JobKind.Undo, buildJsonObject { put("request_id", id); put("preview_id", previewId) })

    /** One question. Null = the shop has asked a machine for it, and there is none yet. */
    suspend fun previewUndo(target: String, head: Long): UndoPreview? {
        val said = call("preview_undo", buildJsonObject { put("target_job_id", target); put("expected_head", head) })
        // Nobody has made it yet. The shop says that in two ways.
        if (said is JsonNull || said == buildJsonObject { put("state", "pending") }) return null
        val answer = Contract.PREVIEW.read(said)
        check(answer.expectedHead == head && answer.targetJobId == target) { "Wrong preview" }
        return answer
    }
}
