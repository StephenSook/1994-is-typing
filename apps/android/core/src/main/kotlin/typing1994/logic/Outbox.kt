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
class Refusal(val code: String?, val status: Int?, val word: Word? = null) : Exception("Request failed: ${code ?: status}") {
    /** Why the shop does not take an entry back, in the `details` of its answer. */
    enum class Word(val text: String) {
        OnlyAnAdd("only_an_add"), NotSaved("not_saved"), ChangedLater("changed_later"), CannotRebuild("cannot_rebuild"), Index("index"), PreviewTooLarge("preview_too_large"),
        /** The preview does not stand any more, and a new one can. */
        BookMoved("book_moved"), NoPreview("no_preview");
        /** Another question brings no other answer. A word that this app does not know is none of these: then it did not work, and nothing more is said. */
        val isFinal get() = this != BookMoved && this != NoPreview
    }
}

fun cloudAnswer(data: JsonElement, id: String, kind: JobKind? = null): JobInSnapshot {
    if (data is JsonNull) throw NoSuchJob()
    val answer = Contract.jobAnswer(data)
    if (answer == null || answer.id != id || kind != null && answer.kind != kind) throw UnclearAnswer("Wrong job answer")
    val receipt = answer.receipt
    if (receipt != null && (receipt.place != Place.Cloud || receipt.jobId != id || receipt.kind != answer.kind)) throw UnclearAnswer("Wrong receipt")
    return answer
}

/**
 * How far an entry in the line is. New = it never went out. Sent = it went out, and nobody knows whether it arrived. Ask = its last answer was
 * unclear. Again = it went out before, and since then the shop said that it does not know the number. The numbers are on the disk.
 */
enum class Step {
    New, Ask, Sent, Again;
    /** May it be sent now? Only these two may. Every other one is asked about first, also after the app was closed. */
    val maySend get() = this == New || this == Again
    /** Was it ever sent? Then the shop can have it, whatever was said since, and it does not wait on this phone any more. */
    val wentOut get() = this != New
}
data class Kept(val n: Long, val body: String, val step: Step)
/** The entry stays readable for the person, also when it is damaged. */
data class Failed(val id: String?, val body: String, val reason: String)
enum class Added { New, Same, OtherBody }

/**
 * The line on the disk. Every call is one whole transaction.
 * An entry is moved only by copying it from its own row. When the row is gone, because the person deleted everything while a send
 * was on its way, nothing is written. So a late answer can never bring deleted words back.
 */
interface LineStore {
    fun add(id: String, digest: String, body: String): Added
    fun first(): Kept?
    fun mark(n: Long, step: Step)
    fun done(n: Long)
    fun fail(n: Long, reason: String)
    /** Refused, but an earlier try can have arrived. It is final only when the shop then says that it does not know the number. */
    fun doubt(n: Long, reason: String)
    fun refusal(n: Long): String?
    /** An entry that never goes into the line, with the reason. */
    fun refuse(id: String, body: String, reason: String)
    /** This one is in no list of the line any more. Its number stays used. */
    fun forget(id: String)
    fun count(): Int
    /** The entries that this shop refused to take. */
    fun failed(): List<Failed>
    /** The numbers in the line, each with how far it is. */
    fun steps(): Map<String, Step>
    /** Takes everything of this shop away. */
    fun forget()
}

private val temporary = setOf(
    "DB_UNAVAILABLE", "DATABASE_UNAVAILABLE", "DATABASE_CONNECTION_LIMIT", "DB_ASLEEP", "40001", "40P01", "55P03", "57014", "57P01", "57P02", "57P03", "53300",
)

internal fun permanentReason(error: Exception): String? {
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
/** Refused, but an earlier try can have arrived. So the shop is asked before this is believed. */
internal data class Doubted(val reason: String) : Delivered
internal data class ReadIt(val error: Exception) : Delivered
internal data object SendAgain : Delivered
internal data class Later(val error: Exception) : Delivered

/** The shop does not know this phone any more. That tells nothing about an entry which went out before. */
internal val SHOP_OVER = setOf(401, 403, 404, 410)

class Delivery(val shopId: String, val send: suspend (Job) -> JobInSnapshot, val read: suspend (String, String) -> JobInSnapshot)

internal suspend fun deliverOne(kept: Kept, to: Delivery): Delivered {
    val job = try { Contract.cloudJob(Contract.json.parseToJsonElement(kept.body)) } catch (_: SerializationException) { null } catch (_: NotTheContract) { null } ?: return Refused("Invalid job")
    if (job.shopId != to.shopId) return Refused("Wrong shop")
    return try {
        val answer = if (kept.step.maySend) to.send(job) else to.read(job.id, job.shopId)
        if (answer.id != job.id || answer.kind != job.kind) throw UnclearAnswer("Wrong job answer")
        Answered(answer)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        val gone = e is Refusal && e.status in SHOP_OVER
        when {
            // Only "null" says that the shop does not know the number. A 404 can also mean that the shop itself is gone, and whatever else is
            // wrong with the question is no answer about the entry either.
            !kept.step.maySend -> if (e is NoSuchJob) SendAgain else Later(e)
            e is UnclearAnswer || e is NotTheContract || e is SerializationException -> ReadIt(e)
            gone && kept.step == Step.Again -> Later(e)
            else -> permanentReason(e)?.let { if (kept.step == Step.New) Refused(it) else Doubted(it) } ?: Later(e)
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
    /** The shop has it. What it said goes to the entry in the same step that takes it out of the line, so no entry is ever in no list at all. */
    private val onTaken: suspend (n: Long, answer: JobInSnapshot) -> Unit = { n, _ -> withContext(disk) { store.done(n) } },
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
    private suspend fun write(work: () -> Unit) = withContext(disk) { work() }

    /** Sends what waits, one at a time and in order. Does nothing while a pause runs. */
    suspend fun drain() {
        if (!online || closed) return
        lock.withLock {
            // A phone that cannot write sends nothing: after a restart it would not know that the entry went out.
            try { deliver() } catch (e: CancellationException) { throw e } catch (e: Exception) { retryLater(); onError(e) }
        }
    }

    private suspend fun deliver() {
        while (online && !closed && pause == null) {
            val kept = withContext(disk) {
                // From here on nobody can know whether the shop has it, so that stands on the disk before it goes.
                store.first()?.also { if (it.step.maySend && !closed) store.mark(it.n, Step.Sent) }
            } ?: return
            if (kept.step.maySend && !closed && online) changed(null) // From now on it counts as one that went out.
            // The person may have gone to another shop, or the network went, while the disk was busy.
            if (closed || !online) {
                // It did not go out after all.
                if (kept.step.maySend) { write { store.mark(kept.n, kept.step) }; changed(null) }
                return
            }
            val result = deliverOne(kept, to)
            if (closed) return
            when (result) {
                is ReadIt -> { write { store.mark(kept.n, Step.Ask) }; changed(null) }
                is SendAgain -> {
                    // Refused before and still unknown: now the refusal counts.
                    val reason = withContext(disk) { store.refusal(kept.n).also { if (it == null) store.mark(kept.n, Step.Again) else store.fail(kept.n, it) } }
                    if (reason == null) retryLater() else { failures = 0; onError(Exception(reason)) }
                    changed(null)
                }
                is Doubted -> { write { store.doubt(kept.n, result.reason) }; changed(null) }
                is Later -> { retryLater(); onError(result.error) }
                is Refused -> { write { store.fail(kept.n, result.reason) }; failures = 0; onError(Exception(result.reason)); changed(null) }
                is Answered -> {
                    // Without room the person still hears it now, and it is read once more later.
                    try { onTaken(kept.n, result.answer) } catch (e: NoRoom) { changed(result.answer); throw e }
                    failures = 0
                    changed(result.answer)
                }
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
