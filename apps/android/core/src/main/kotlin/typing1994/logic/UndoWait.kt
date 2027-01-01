// The preview of an undo takes a moment, because a machine has to make it first. This asks until it is there: docs/plan/CONTRACT.md,
// under the table of who may do what. The same rules as in apps/ios/Kit/Sources/Kit/Shop/UndoWait.swift.
package typing1994.logic

import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import typing1994.contract.Form
import typing1994.contract.ReceiptView
import typing1994.contract.RowChange
import typing1994.contract.UndoPreview

/** Nobody made a preview in two minutes. Nothing was changed, and a new tap goes on with the same one. */
class UndoSlow : Exception()
/** The shop says that this entry cannot be taken back. Nothing was changed. */
class UndoCannot : Exception()
/** The preview does not stand any more: the book moved, or its time is over. Nothing went out, and the person is asked again. */
class OldPreview : Exception()

/** What the person would see of a row that goes: what they know it by, in the order of the form. A row of another file has other boxes. */
fun wordsOf(row: RowChange, keys: List<String>): List<String> = (row.after ?: row.before).orEmpty().let { all -> keys.mapNotNull { all[it] }.filter { it.isNotEmpty() }.ifEmpty { all.values.filter { it.isNotEmpty() } }.take(2) }
/** Without one row that can be seen there is nothing to say yes to. */
internal val UndoPreview.showsARow get() = gone.any { wordsOf(it, emptyList()).isNotEmpty() }
/**
 * Is it the very record of this receipt, in the same file, and does the box with the key say the same? A form without such a box has only the
 * values: each one is there, and it is the one in the file. Another record is never shown as a question, and never goes.
 */
internal fun UndoPreview.takes(receipt: ReceiptView, form: Form = CUSTOMER) = gone.size == 1 && gone.all { row ->
    val before = row.before.orEmpty()
    row.file == receipt.file && row.key == receipt.changedRowKey && form.rowKey.box.let { box ->
        if (box != null) before[box] == row.key else before.size == receipt.fields.size && receipt.fields.all { it.found != null && before[it.key] == it.found }
    }
}

/** `ask` = one question, null = not yet. `ring` = wakes the machine. What comes of the ring changes nothing here. */
internal class UndoWait(val id: String, private val scope: CoroutineScope, /** Counts on whatever somebody does to the clock on the wall. */ private val steady: () -> Long, private val ask: suspend () -> UndoPreview?, private val ring: suspend () -> Unit) {
    private val outcome = CompletableDeferred<UndoPreview?>()
    /** One question at a time. The next one waits for the answer of this one. */
    private var asked = false
    private var again: Job? = null
    /** Two minutes on the clock from the tap, also while the app is hidden. A timer of a sleeping phone comes too late, so the clock is asked too. */
    private val until = steady() + LONGEST
    private val stop = scope.launch { delay(LONGEST); fail(UndoSlow()) }
    private var front = false
    private var rung: Long? = null

    /** The preview, or null when nobody wants it any more. Whoever taps twice gets the same one. */
    suspend fun value(): UndoPreview? = outcome.await()

    /** Is the app on the screen? Without anybody who looks it asks nothing and rings nobody. */
    fun look(now: Boolean) {
        if (outcome.isCompleted || now == front) return
        front = now
        again?.cancel()
        if (front) question()
    }

    fun end(preview: UndoPreview?) { still(); outcome.complete(preview) }
    private fun fail(why: Exception) { outcome.completeExceptionally(why); still() }
    private fun still() { again?.cancel(); stop.cancel() }
    /** True when the time is over, and then it has ended. */
    private fun isLate(): Boolean { if (steady() < until) return false; fail(UndoSlow()); return true }

    private fun question() {
        if (outcome.isCompleted || !front || asked || isLate()) return
        asked = true
        scope.launch {
            var preview: UndoPreview? = null
            var why: Exception? = null
            try { preview = ask() } catch (e: CancellationException) { throw e } catch (e: Exception) { why = e } finally { asked = false }
            // What comes after the time, or while nobody looks, counts no more. Whoever comes back is asked for a new one.
            if (outcome.isCompleted || isLate() || !front) return@launch
            when {
                preview != null -> return@launch end(preview)
                why is Refusal && why.word?.isFinal == true -> return@launch fail(UndoCannot())
                // The book has moved, or the question or its answer got lost. The next one can bring it.
                why is IOException || why is Refusal && (why.word?.isFinal == false || (why.status ?: 0) >= 500) -> Unit
                why != null -> return@launch fail(why)
                rung.let { it == null || steady() - it >= RING } -> { rung = steady(); scope.launch { ring() } }
            }
            again = scope.launch { delay(NEXT); question() }
        }
    }

    companion object {
        const val NEXT = 2_000L
        const val RING = 10_000L
        const val LONGEST = 120_000L
    }
}
