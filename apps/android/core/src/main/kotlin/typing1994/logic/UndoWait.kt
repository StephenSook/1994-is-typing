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
import typing1994.contract.UndoPreview

/** Nobody made a preview in two minutes. Nothing was changed, and a new tap goes on with the same one. */
class UndoSlow : Exception()
/** The shop says that this entry cannot be taken back. Nothing was changed. */
class UndoCannot : Exception()

/** `ask` = one question, null = not yet. `ring` = wakes the machine. What comes of the ring changes nothing here. */
internal class UndoWait(val id: String, private val scope: CoroutineScope, private val now: () -> Long, private val ask: suspend () -> UndoPreview?, private val ring: suspend () -> Unit) {
    private val outcome = CompletableDeferred<UndoPreview?>()
    /** One question at a time. The next one waits for the answer of this one. */
    private var asked = false
    private var again: Job? = null
    private var stop: Job? = null
    /** The time that counts: only while the person can see the app. */
    private var spent = 0L
    private var since: Long? = null
    private var rung: Long? = null
    private val used get() = spent + (since?.let { maxOf(0, now() - it) } ?: 0)

    /** The preview, or null when nobody wants it any more. Whoever taps twice gets the same one. */
    suspend fun value(): UndoPreview? = outcome.await()

    /** Is the app on the screen? Without anybody who looks it asks nothing, and the two minutes stand still. */
    fun look(front: Boolean) {
        if (outcome.isCompleted || front == (since != null)) return
        if (front) {
            since = now()
            stop = scope.launch { delay(LONGEST - spent); fail(UndoSlow()) }
            question()
        } else {
            spent = used
            since = null
            still()
        }
    }

    fun end(preview: UndoPreview?) { still(); outcome.complete(preview) }
    private fun fail(why: Exception) { outcome.completeExceptionally(why); still() }
    private fun still() { again?.cancel(); stop?.cancel() }

    private fun question() {
        if (outcome.isCompleted || since == null || asked) return
        if (used >= LONGEST) return fail(UndoSlow())
        asked = true
        scope.launch {
            var preview: UndoPreview? = null
            var why: Exception? = null
            try { preview = ask() } catch (e: CancellationException) { throw e } catch (e: Exception) { why = e } finally { asked = false }
            if (outcome.isCompleted) return@launch
            when {
                preview != null -> return@launch end(preview)
                why is Refusal && why.word?.isFinal == true -> return@launch fail(UndoCannot())
                // The book has moved, or the question or its answer got lost. The next one can bring it.
                why is IOException || why is Refusal && (why.word == Refusal.Word.BookMoved || (why.status ?: 0) >= 500) -> Unit
                why != null -> return@launch fail(why)
                rung.let { it == null || now() - it >= RING } -> { rung = now(); scope.launch { ring() } }
            }
            if (since != null) again = scope.launch { delay(NEXT); question() }
        }
    }

    companion object {
        const val NEXT = 2_000L
        const val RING = 10_000L
        const val LONGEST = 120_000L
    }
}
