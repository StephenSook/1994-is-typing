// The truth for RandomTest: a small shop that keeps jobs and records as the real one does, and remembers what it was sent.
// It judges nothing about the app. It only knows what it was asked, what it answered, and what stands in its book.
package typing1994

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import typing1994.contract.*

/** Everything the random test does comes from one number, so a day can be walked again. The same steps as Dice of the iOS test. */
class Dice(private var state: Long) {
    private fun next(): Long {
        state += -0x61c8864680b583ebL
        var z = state
        z = (z xor (z ushr 30)) * -0x40a7b892e31b1a47L
        z = (z xor (z ushr 27)) * -0x6b2fb644ecceee15L
        return z xor (z ushr 31)
    }
    fun roll(sides: Int): Int = java.lang.Long.remainderUnsigned(next(), sides.toLong()).toInt()
    fun chance(percent: Int) = roll(100) < percent
    fun <T> one(of: List<T>): T? = if (of.isEmpty()) null else of[roll(of.size)]
}

/**
 * `lists` = how many of the last jobs a picture has. A small one leaves some out that the phone knows.
 * `checks` = the machine also says when it has typed everything and reads it back.
 */
class ModelShop(val shop: GuestShop, val own: Boolean, private val lists: Int = 30, private val checks: Boolean = false, private val now: () -> Long) {
    class Work(var job: JobInSnapshot, val send: Vals, val target: String? = null, val key: String? = null, val rowVersion: Long? = null, var right: Boolean = true)
    class Row(val key: String, var version: Long, var words: Vals, var by: String)
    class Shot(val headRev: Long, val eventNo: Long, val jobs: List<JobInSnapshot>)
    /**
     * How the machine ends with a job. In the wrong ones the book holds other words and the machine still calls it saved: the check read
     * something else, the machine was asked for something else, the box is not on the receipt at all, it is there twice, a box that nobody
     * filled is there too, it is the receipt of another job, or there is no receipt at all.
     */
    enum class End { Saved, Refused, Unsure, SetAside, WrongFound, WrongAsked, Missing, Twice, Extra, OtherJob, NoReceipt; val wrong get() = this >= WrongFound }

    val work = linkedMapOf<String, Work>()
    val rows = mutableListOf<Row>()
    var headRev = 1L; private set
    private var eventNo = 1L
    private var nextKey = 100
    private var ended = false
    var endsAt = java.time.Instant.parse(shop.endsAt).toEpochMilli()
    val over get() = ended || now() >= endsAt
    fun end() { ended = true }
    /** What it could have said at each moment before now. */
    val before = mutableListOf<Shot>()
    val shot get() = Shot(headRev, eventNo, work.values.toList().takeLast(lists).map { it.job })
    private fun changed() { before += shot; eventNo++ }

    fun take(job: JsonObject): JobInSnapshot {
        val id = job.getValue("id").jsonPrimitive.content
        work[id]?.let { return it.job }
        val kind = if (job.getValue("kind").jsonPrimitive.content == "edit") JobKind.Edit else JobKind.Add
        val row = job["editsRow"]?.jsonObject
        return add(id, kind, Work(waiting(id, kind), job.getValue("values").jsonObject.mapValues { it.value.jsonPrimitive.contentOrNull }.mapValues { it.value.orEmpty() }, key = row?.get("key")?.jsonPrimitive?.content, rowVersion = row?.get("rowVersion")?.jsonPrimitive?.content?.toLong()))
    }
    fun undo(id: String, target: String): JobInSnapshot = work[id]?.job ?: add(id, JobKind.Undo, Work(waiting(id, JobKind.Undo), emptyMap(), target = target))
    private fun waiting(id: String, kind: JobKind) = JobInSnapshot(id, kind, JobState.Waiting, 1, queuePosition = 0)
    private fun add(id: String, kind: JobKind, one: Work): JobInSnapshot { changed(); work[id] = one; check(one.job.kind == kind); return one.job }
    private fun set(id: String, state: JobState, receipt: ReceiptView? = null) {
        val one = work.getValue(id)
        one.job = one.job.copy(state = state, stateVersion = one.job.stateVersion + 1, queuePosition = if (state == JobState.Waiting) 0 else null, receipt = receipt)
    }

    /** The previews that a machine still has to make, by the entry and the book it was asked with: how many questions still get nothing. */
    private val undoing = mutableMapOf<Pair<String, Long>, Int>()
    /** What the shop says to one question about an undo: the word of a refusal, "" = not yet, or null = here it is. */
    fun mayUndo(target: String, head: Long, questions: () -> Int): String? {
        val job = work[target]?.job ?: return "not_saved"
        if (job.kind != JobKind.Add) return "only_an_add"
        if (job.state != JobState.Saved) return "not_saved"
        if (head != headRev) return "book_moved"
        val left = undoing.getOrPut(target to head, questions)
        undoing[target to head] = left - 1
        return if (left > 0) "" else null
    }

    /** The machine takes the next job and goes one step on. It returns the jobs that have a new state. */
    fun step(asked: End): List<JobInSnapshot> {
        if (over) return emptyList()
        val (id, one) = work.entries.firstOrNull { it.value.job.state in setOf(JobState.Waiting, JobState.Typing, JobState.Checking) } ?: return emptyList()
        changed()
        if (one.job.state == JobState.Waiting) { set(id, JobState.Typing); return listOf(one.job) }
        if (checks && one.job.state == JobState.Typing) { set(id, JobState.Checking); return listOf(one.job) }
        if (one.target != null) {
            val target = work.getValue(one.target)
            if (target.job.state != JobState.Saved) { set(id, JobState.Refused); return listOf(one.job) }
            headRev++
            val gone = rows.find { it.by == one.target }?.key
            rows.removeAll { it.by == one.target }
            set(one.target, JobState.Undone)
            set(id, JobState.Saved, receipt(id, emptyList(), null).copy(targetJobId = one.target, goneRowKey = gone, laterJobsSame = true))
            return listOf(target.job, one.job)
        }
        val row = rows.find { it.key == one.key }
        // A change says nothing about the rest of an old record, so another box beside it is no fault.
        val wanted = if (asked == End.Extra && one.key != null) End.Twice else asked
        when (if (one.key != null && row?.version != one.rowVersion) End.Refused else wanted) {
            End.Refused -> set(id, JobState.Refused)
            End.Unsure -> set(id, JobState.Unsure)
            End.SetAside -> set(id, JobState.SetAside)
            else -> {
                headRev++
                val words = if (wanted.wrong) one.send + ("name" to one.send["name"].orEmpty() + "X") else one.send
                one.right = !wanted.wrong
                if (row != null) { row.version++; row.words += words; row.by = id } else rows += Row("${nextKey++}", 1, words, id)
                val lines = one.send.toSortedMap().filterKeys { wanted != End.Missing || it != "name" }.map { (key, value) ->
                    when (wanted) {
                        // These look right in each box, so only the count of the boxes and the number of the job tell.
                        End.Twice, End.Extra, End.OtherJob -> ReceiptField(key, value, value, value)
                        End.WrongAsked -> ReceiptField(key, words[key], value, words[key])
                        else -> ReceiptField(key, value, words[key], words[key])
                    }
                } + when (wanted) {
                    End.Twice -> listOf(words["name"].let { ReceiptField("name", it, it, it) })
                    End.Extra -> listOf(ReceiptField("obs1", "X", "X", "X"))
                    else -> emptyList()
                }
                val proof = receipt(id, lines, row?.key ?: "${nextKey - 1}")
                set(id, JobState.Saved, when (wanted) { End.NoReceipt -> null; End.OtherJob -> proof.copy(jobId = java.util.UUID.nameUUIDFromBytes("another $id".encodeToByteArray()).toString()); else -> proof })
            }
        }
        return listOf(one.job)
    }
    companion object { const val FILE = "CVBCLIEN.DBF" }
    private fun receipt(id: String, lines: List<ReceiptField>, key: String?): ReceiptView {
        val kind = work.getValue(id).job.kind
        // The program picks the number of a new customer, and the database fills in the group.
        val filled = if (kind == JobKind.Add) listOf(ReceiptField("code", shown = key, found = key), ReceiptField("group", "N", "N", "N")) else emptyList()
        return ReceiptView(id, Place.Cloud, kind, headRev, "yard", FILE, changedRowKey = key, rowsBefore = 22, rowsAfter = when (kind) { JobKind.Add -> 23; JobKind.Edit -> 22; else -> 21 }, ms = 1, fields = filled + lines, hidden = emptyList())
    }
    /** The book holds exactly these words now, because of this job. */
    fun holds(id: String) = work[id]?.let { it.job.state == JobState.Saved && it.right } ?: false
}

/** A phone that can die after any write. Its storage and its calls all ask here. */
class Fuse {
    private var left: Int? = null
    var dead = false; private set
    fun light(writes: Int) { left = writes }
    fun blow() { dead = true }
    fun wrote() {
        val now = left ?: return
        left = now - 1
        if (now <= 1) dead = true
    }
}
