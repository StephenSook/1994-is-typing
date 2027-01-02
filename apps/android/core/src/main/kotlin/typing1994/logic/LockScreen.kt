// What the lock screen says about one entry. The same card is fed by the open line now and by a push later.
package typing1994.logic

import kotlinx.serialization.SerializationException
import typing1994.contract.*

/** done and of count boxes that the old program really took. Nothing here is guessed from the time. */
data class LockCard(val jobId: String, val state: JobState, val stateVersion: Long, val done: Int = 0, val of: Int = 0) {
    val over get() = state.settled
}

/** One message of the contract, as text: the same `job` and `box` events that the socket carries. */
fun pushed(text: String): LiveEvent? = try { Contract.liveEvent(Contract.fromText(text)).takeIf { it is JobSaid || it is BoxSaid } } catch (_: SerializationException) { null } catch (_: NotTheContract) { null }

/**
 * Null = nothing new. The same message twice, an older state and a word about another entry change nothing. A push proves nothing, so what needs
 * a proof is still being checked until the app has an answer.
 */
fun next(card: LockCard, e: LiveEvent): LockCard? =
    if (e is JobSaid && e.id == card.jobId && e.stateVersion > card.stateVersion) card.copy(state = if (e.state.needsProof) JobState.Checking else e.state, stateVersion = e.stateVersion) else null

/** The card from the state of the app. It never goes back to an older state either. The same version can come with less than before, when its proof is gone. */
fun next(card: LockCard, now: Now): LockCard? {
    val state = when (now.word(card.jobId)) {
        Word.Nothing -> return null
        is Word.Checking -> JobState.Checking
        Word.CouldNotTell -> JobState.Unsure
        else -> checkNotNull(now.state(card.jobId))
    }
    val version = now.mine.find { it.id == card.jobId }?.facts?.version ?: now.entries.facts(card.jobId)?.version ?: 0
    if (version < card.stateVersion && state != JobState.Unsure) return null
    val done = now.phases(card.jobId).values.count { it == BoxPhase.Matched || it == BoxPhase.Changed }
    return card.copy(state = state, stateVersion = maxOf(version, card.stateVersion), done = maxOf(card.done, done)).takeIf { it != card }
}
