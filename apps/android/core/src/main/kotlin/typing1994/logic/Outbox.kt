// Send later. An entry is on the phone's own disk before anything is sent, and it leaves the line only for a clear answer.
// The same rules as apps/web/src/phone/{answer,delivery,outbox}.ts.
package typing1994.logic

import java.security.MessageDigest
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import typing1994.contract.*

/** The reply does not tell whether the database took the job. */
open class UnclearAnswer(message: String) : Exception(message)
/** The database has no job with this number in this shop. */
class NoSuchJob : UnclearAnswer("No such job")
/** The other side said no, with its own code or the number of the reply. */
class Refusal(val code: String?, val status: Int?) : Exception("Request failed: ${code ?: status}")

fun cloudAnswer(data: JsonElement, id: String, kind: JobKind? = null): JobInSnapshot {
    if (data is JsonNull) throw NoSuchJob()
    val answer = Contract.jobAnswer(data)
    if (answer == null || answer.id != id || kind != null && answer.kind != kind) throw UnclearAnswer("Wrong job answer")
    val receipt = answer.receipt
    if (receipt != null && (receipt.place != Place.Cloud || receipt.jobId != id || receipt.kind != answer.kind)) throw UnclearAnswer("Wrong receipt")
    return answer
}

/** One entry on the disk. checking = the last reply was unclear, so it is read back before it goes again. */
data class Kept(val n: Long, val body: String, val checking: Boolean)
/** The entry stays readable for the person, also when it is damaged. */
data class Failed(val body: String, val reason: String)
enum class Added { New, Same, OtherBody }

/**
 * The line on the disk. Every call is one whole transaction.
 * An entry is moved only by copying it from its own row. When the row is gone, because the person deleted everything while a send
 * was on its way, nothing is written. So a late answer can never bring deleted words back.
 */
interface LineStore {
    fun add(id: String, digest: String, body: String): Added
    fun first(): Kept?
    fun mark(n: Long, checking: Boolean)
    fun done(n: Long)
    fun fail(n: Long, reason: String)
    fun count(): Int
    /** The refused entries of every shop this phone had. */
    fun failed(): List<Failed>
    /** A shop that ended takes nothing any more. Its entries go to the refused ones, where the person can send them again. */
    fun endOthers(reason: String)
}

private val temporary = setOf(
    "DB_UNAVAILABLE", "DATABASE_UNAVAILABLE", "DATABASE_CONNECTION_LIMIT", "DB_ASLEEP", "40001", "40P01", "55P03", "57014", "57P01", "57P02", "57P03", "53300",
)

private fun permanentReason(error: Exception): String? {
    if (error !is Refusal) return null
    val status = error.status
    // 401: the sign-in ran out. The entries wait on the phone until the person signs in again.
    if (status != null && (status == 0 || status == 401 || status == 408 || status == 429 || status >= 500)) return null
    val code = error.code.orEmpty()
    if (code in temporary || code.startsWith("08")) return null
    // Only codes are kept, never the text of an error, which could hold private words.
    return code.ifEmpty { status?.takeIf { it >= 400 }?.toString() }
}

internal sealed interface Delivered
internal data class Answered(val answer: JobInSnapshot) : Delivered
internal data class Refused(val reason: String) : Delivered
internal data object ReadIt : Delivered
internal data object SendAgain : Delivered
internal data class Later(val error: Exception) : Delivered

class Delivery(val shopId: String, val send: suspend (Job) -> JobInSnapshot, val read: suspend (String, String) -> JobInSnapshot)

internal suspend fun deliverOne(kept: Kept, to: Delivery): Delivered {
    val job = try { Contract.cloudJob(Contract.json.parseToJsonElement(kept.body)) } catch (_: SerializationException) { null } catch (_: NotTheContract) { null } ?: return Refused("Invalid job")
    if (job.shopId != to.shopId) return Refused("Wrong shop")
    return try {
        val answer = if (kept.checking) to.read(job.id, job.shopId) else to.send(job)
        if (answer.id != job.id || answer.kind != job.kind) throw UnclearAnswer("Wrong job answer")
        Answered(answer)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        val unclear = e is UnclearAnswer || e is NotTheContract || e is SerializationException
        when {
            kept.checking && e is NoSuchJob -> SendAgain // The database keeps one job for each number, so this is safe.
            unclear && !kept.checking -> ReadIt
            unclear -> Refused(if (e is UnclearAnswer) e.message!! else "Invalid job answer")
            else -> permanentReason(e)?.let(::Refused) ?: Later(e)
        }
    }
}

/** The same words in any order of their keys give the same digest. */
internal fun digest(job: JsonElement): String {
    fun sorted(e: JsonElement): JsonElement = when (e) {
        is JsonObject -> JsonObject(e.entries.sortedBy { it.key }.associateTo(linkedMapOf()) { it.key to sorted(it.value) })
        is JsonArray -> JsonArray(e.map(::sorted))
        else -> e
    }
    return Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(sorted(job).toString().encodeToByteArray()))
}

class Outbox(
    private val to: Delivery,
    private val store: LineStore,
    private val scope: CoroutineScope,
    online: Boolean,
    private val disk: CoroutineDispatcher = Dispatchers.IO,
    private val onChange: (Int, JobInSnapshot?) -> Unit = { _, _ -> },
    private val onError: (Exception) -> Unit = {},
) {
    private var online = online
    private var closed = false
    private var failures = 0
    private var pause: kotlinx.coroutines.Job? = null
    private val lock = locks.computeIfAbsent(to.shopId) { Mutex() }
    private val writing = Mutex()

    suspend fun count(): Int = withContext(disk) { store.count() }
    suspend fun failed(): List<Failed> = withContext(disk) { store.failed() }

    /** Returns when the entry is safe on the disk and the line had its chance to go. */
    suspend fun enqueue(job: Job) {
        keep(job)
        drain()
    }

    suspend fun keep(job: Job) {
        val body = Contract.JOB.write(job)
        check(job.shopId == to.shopId) { "Wrong shop" }
        val added = writing.withLock {
            check(!closed) { "Line closed" }
            withContext(disk) { store.add(job.id, digest(body), body.toString()) }
        }
        check(added != Added.OtherBody) { "Job number used again with another body" }
        changed(null)
    }

    private suspend fun changed(answer: JobInSnapshot?) {
        val n = count()
        if (!closed) onChange(n, answer)
    }

    /** Sends what waits, one at a time and in order. Does nothing while a pause runs. */
    suspend fun drain() = lock.withLock {
        while (online && !closed && pause == null) {
            val kept = withContext(disk) { store.first() } ?: return@withLock
            val result = deliverOne(kept, to)
            if (closed) return@withLock
            when (result) {
                ReadIt -> withContext(disk) { store.mark(kept.n, checking = true) }
                SendAgain -> { withContext(disk) { store.mark(kept.n, checking = false) }; retryLater() }
                is Later -> { retryLater(); onError(result.error) }
                is Refused -> { withContext(disk) { store.fail(kept.n, result.reason) }; failures = 0; onError(Exception(result.reason)); changed(null) }
                is Answered -> { withContext(disk) { store.done(kept.n) }; failures = 0; changed(result.answer) }
            }
        }
    }

    private fun retryLater() {
        if (!online || closed) return
        val ms = minOf(60_000L, 1000L shl minOf(failures++, 6))
        pause = scope.launch { delay(ms); pause = null; drain() }
    }

    /** The network came or went, or somebody wants it now. A pause ends in both cases. */
    suspend fun setOnline(value: Boolean) {
        online = value
        pause?.cancel()
        pause = null
        drain()
    }

    fun close() {
        closed = true
        pause?.cancel()
    }

    /** After this no new entry can reach the disk. A send that is still on its way finds no row to change once the disk is wiped. */
    suspend fun closeForGood() {
        close()
        writing.withLock { }
    }

    private companion object {
        /** The open app and the work in the background may both hold a line of one shop. Only one of them sends. */
        val locks = ConcurrentHashMap<String, Mutex>()
    }
}
