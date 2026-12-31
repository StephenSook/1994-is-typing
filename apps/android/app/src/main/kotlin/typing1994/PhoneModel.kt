// What the person is doing now: the open form, or one entry with its answer. The same rules as apps/web/src/app/usePhone.ts.
package typing1994

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import typing1994.contract.Contract
import typing1994.contract.EditsRow
import typing1994.contract.RecordRow
import typing1994.contract.Role
import typing1994.contract.UndoPreview
import typing1994.logic.Confidence
import typing1994.logic.DraftEntry
import typing1994.logic.Fix
import typing1994.logic.Go
import typing1994.logic.JobNumbers
import typing1994.logic.Line
import typing1994.logic.Link
import typing1994.logic.Mine
import typing1994.logic.Reader
import typing1994.logic.Same
import typing1994.logic.checkAll
import typing1994.logic.fieldsFor
import typing1994.logic.missing
import typing1994.logic.paste
import typing1994.logic.ready

enum class Trouble { Full, Failed }
/** The box that needs the person after a tap on Save. n changes with each tap, so the keyboard goes there again. */
data class Ask(val key: String? = null, val same: Boolean = false, val n: Int = 0)

class PhoneModel(private val parts: Parts) {
    @Serializable private data class Held(val draft: DraftEntry, val shown: String? = null)

    val line: Line get() = parts.line
    val fields = fieldsFor(parts.form, Role.Guest)
    var draft by mutableStateOf(DraftEntry()); private set
    /** The entry on the screen. Null = the open form. */
    var shown by mutableStateOf<String?>(null); private set
    var ask by mutableStateOf(Ask()); private set
    var trouble by mutableStateOf<Trouble?>(null)
    /** What a pasted message had that fits no box. */
    var unused by mutableStateOf<List<String>?>(null); private set
    private val numbers = JobNumbers { java.util.UUID.randomUUID().toString() }

    init {
        // What was being written when Android ended the app.
        parts.db.get(HELD)?.let { runCatching { Contract.json.decodeFromString(Held.serializer(), it) }.getOrNull() }?.let { held ->
            // A record of another shop means nothing in this one.
            if (held.draft.row == null || held.draft.shopId == line.shopId) draft = held.draft
            shown = held.shown?.takeIf { id -> line.news.value.mine.any { it.id == id } }
        }
    }

    /** The app goes out of sight and may be ended any time. */
    fun hold() { if (draft.isEmpty && shown == null) parts.db.remove(HELD) else parts.db.set(HELD, json(Held(draft, shown))) }
    private fun json(held: Held) = Contract.json.encodeToString(Held.serializer(), held)

    fun forget() { fresh(); ask = Ask() }

    private fun launch(work: suspend (Line) -> Unit) = parts.scope.launch { run(work) }
    /** Something that needs the old computer. When it fails the app says so, once, in words. */
    suspend fun <T> run(work: suspend (Line) -> T): T? {
        trouble = null
        return try { work(line) } catch (e: CancellationException) { throw e } catch (_: Exception) { trouble = Trouble.Failed; null }
    }

    fun change(key: String, value: String) {
        draft = draft.copy(values = draft.values + (key to value), unsure = draft.unsure - key)
        if (ask.key == key || ask.same) ask = Ask(n = ask.n)
    }

    /** True when an entry went out. */
    fun save(reader: Reader): Boolean {
        // The shop of this record ended while it was open. Its change is never typed into another shop.
        if (draft.row != null && draft.shopId != line.shopId) { fresh(); trouble = Trouble.Failed; return false }
        return saved(reader)
    }

    private fun saved(reader: Reader): Boolean = when (val next = ready(draft, parts.form, fields, checkAll(draft, parts.form, fields, reader), numbers.save(), parts.program.fixed)) {
        is Go -> post(next.entry)
        is Fix -> { ask = Ask(key = next.key, n = ask.n + 1); false }
        Same -> { ask = Ask(same = true, n = ask.n + 1); false }
    }

    /** False when a box that the old program needs is empty. Then the entry stands in the form again, with that box asking. */
    private fun post(entry: Mine, again: Boolean = false): Boolean {
        missing(entry, parts.form, parts.program)?.let { key ->
            if (again) changeIt(entry)
            ask = Ask(key = key, n = ask.n + 1)
            return false
        }
        // The entry and the empty form are one step on the disk. So after a restart the entry is shown, and never a second draft of it.
        if (!line.post(entry, mapOf(HELD to json(Held(DraftEntry(), entry.id))))) { trouble = Trouble.Full; return false }
        fresh()
        shown = entry.id
        parts.sent(entry.id)
        return true
    }

    private fun fresh(next: DraftEntry = DraftEntry()) {
        numbers.start()
        draft = next
        shown = null
        trouble = null
        unused = null
        ask = Ask(n = ask.n)
    }

    fun another() = fresh()
    fun open(row: RecordRow) = fresh(DraftEntry(row.values, row, shopId = line.shopId))

    fun show(id: String) {
        shown = id
        trouble = null
        if (line.news.value.job(id) == null && line.news.value.link !in setOf(Link.Off, Link.Ended)) launch { it.read(id) }
    }

    /**
     * The words go back into the form. A change stays a change of the same record as the person saw it, so the old program can still tell
     * when somebody else changed it in the meantime.
     */
    fun changeIt(entry: Mine) {
        if (!entry.mayChange) return
        val row: EditsRow = entry.row ?: return fresh(DraftEntry(entry.values))
        fun open(record: RecordRow) = fresh(DraftEntry(record.values + entry.values, record, shopId = entry.shopId))
        entry.record?.let { return open(it) }
        launch { l -> open(checkNotNull(l.find(row.key).find { it.key == row.key }).copy(rowVersion = row.rowVersion, hash = row.seenHash)) }
    }

    /** Asks about an entry that nobody knows about, with the number that it always had. */
    fun ask(entry: Mine) { launch { it.ask(entry.id) } }
    fun sendHeld(entry: Mine) { trouble = if (line.sendHeld(entry.id)) null else Trouble.Failed; if (trouble == null) parts.sent(entry.id) }
    fun throwAway(entry: Mine) { line.throwAway(entry.id); fresh() }

    fun tryAgain(entry: Mine) { if (!entry.mayChange) return; numbers.start(); post(entry.copy(id = numbers.save(), noted = null, taken = false), again = true) }
    fun keepMine(entry: Mine) { launch { l -> shown = l.keepMine(entry) } }
    fun note(entry: Mine, noted: String) = line.note(entry, noted)
    suspend fun previewUndo(id: String): UndoPreview? = run { it.previewUndo(id) }
    suspend fun undo(preview: UndoPreview): String? = run { it.undo(preview) }
    suspend fun find(query: String): List<RecordRow>? = run { it.find(query) }

    fun paste(message: String, reader: Reader) {
        val found = paste(parts.form.copy(fields = fields), message, reader)
        val filled = found.boxes.filterValues { it.value.isNotEmpty() }
        draft = draft.copy(values = draft.values + filled.mapValues { it.value.value }, unsure = filled.filterValues { it.confidence != Confidence.Sure }.keys)
        unused = found.unused
    }

    private companion object { const val HELD = "held" }
}
