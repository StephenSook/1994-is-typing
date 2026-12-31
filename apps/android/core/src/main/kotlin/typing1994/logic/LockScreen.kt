// What the lock screen says about one entry. The same card is fed by the open line now and by a push later.
package typing1994.logic

import kotlinx.serialization.SerializationException
import typing1994.contract.*

/** done and of count boxes that the old program really took. Nothing here is guessed from the time. */
data class LockCard(val jobId: String, val state: JobState, val stateVersion: Long, val done: Int = 0, val of: Int = 0, val receipt: ReceiptView? = null) {
    val over get() = state.settled
}

/** One message of the contract, as text: the same `job` and `box` events that the socket carries. */
fun pushed(text: String): LiveEvent? = try { Contract.liveEvent(Contract.json.parseToJsonElement(text)).takeIf { it is JobSaid || it is BoxSaid } } catch (_: SerializationException) { null } catch (_: NotTheContract) { null }

/** Null = nothing new. The same message twice, an older state and a word about another entry change nothing. */
fun next(card: LockCard, e: LiveEvent, entry: Mine): LockCard? = when {
    // Saved without its proof is no news yet.
    e is JobSaid && e.id == card.jobId && e.id == entry.id && e.stateVersion > card.stateVersion && !(e.state == JobState.Saved && e.job.proof(entry) == Proof.Open) -> e.job.believed(entry).let { job ->
        card.copy(state = job.state, stateVersion = job.stateVersion, receipt = job.receipt?.takeIf { job.state == JobState.Saved })
    }
    else -> null
}

/** The card from the state of the app. It never goes back either. */
fun next(card: LockCard, now: Now): LockCard? {
    val job = now.job(card.jobId) ?: return null
    if (job.stateVersion < card.stateVersion) return null
    val done = now.phases(card.jobId).values.count { it == BoxPhase.Matched || it == BoxPhase.Changed }
    return card.copy(state = job.state, stateVersion = job.stateVersion, done = maxOf(card.done, done), receipt = job.receipt?.takeIf { job.state == JobState.Saved }).takeIf { it != card }
}
