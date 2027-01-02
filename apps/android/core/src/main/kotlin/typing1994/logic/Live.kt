// The one line to the machine. The same behaviour as apps/web/src/phone/live.ts.
package typing1994.logic

import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import typing1994.contract.*

/** An open socket. False from send = it did not go out. */
interface Wire { fun send(text: String): Boolean; fun close() }
interface Ears { fun message(text: String); fun gone() }
/** Opens a socket. Its ears must be called on the same thread as everything else here. */
fun interface Wires { fun open(url: String, protocols: List<String>, ears: Ears): Wire }

/** After a longer absence what was known is old, also when the socket still looks well. */
private const val SHORT_LOOK = 5_000L

/** AWS reads the key and the port from the list of protocols, so neither is ever in an address or a log. */
internal fun protocols(door: DoorAnswer) = listOf("lambda-microvms", "lambda-microvms.authentication.${door.token}", "lambda-microvms.port.${door.port}")

/** What the live line means for the entries, in the order in which it happened. */
sealed interface LineWord {
    /** The door is asked. There is a line now. It is gone, or there will be none. */
    data object Knocks : LineWord
    data object Opens : LineWord
    data object Ends : LineWord
    /** A new picture was asked for. The first one of a line comes without that. */
    data object Asks : LineWord
    /** A word never came, or nobody could read it. */
    data object Lost : LineWord
    data class Picture(val jobs: List<Hint>, val rights: Long) : LineWord
    data class Job(val job: Hint) : LineWord
    /** Any message that counts, also one that changes nothing. */
    data object Speaks : LineWord
}

class Live(
    /** What this phone knows already, also from before a new connection or a restart. Nothing older comes back with this one. */
    known: Page,
    private val scope: CoroutineScope,
    private val door: suspend () -> DoorAnswer,
    private val wires: Wires,
    private val now: () -> Long,
    /** Is the app on the screen? A hidden app says nothing and does not come back by itself, so the machine may sleep. */
    private val seen: () -> Boolean = { true },
    private val onPage: (Page) -> Unit = {},
    private val onDoor: (DoorAnswer) -> Unit = {},
    private val onError: (Exception) -> Unit = {},
    /** Counts on whatever somebody does to the clock on the wall. */
    private val steady: () -> Long = now,
    private val onWord: (LineWord) -> Unit = {},
) {
    private val shopId = known.shopId
    var page = known; private set
    var badMessages = 0; private set
    private var wire: Wire? = null
    private var closed = false
    private var failures = 0
    private var generation = 0
    private var resting = false
    /** Since when nobody looks. */
    private var away: Long? = null
    /** When the machine last said a word. */
    private var heardAt = 0L
    /** Since when this line owes a picture: its first one, or one that the phone asked for. */
    private var owedSince: Long? = null
    private var askedFullScreen = false
    private var retry: Job? = null
    private var ask: Job? = null
    private var firstSnapshot: Job? = null
    private var here: Job? = null

    /** Set while the door is asked. */
    private var knocking = false

    fun hide() { page = page.hidden() }
    /**
     * The shop said no to something else, so this line counts no more, and neither does one that the door is asked about now. The next one
     * begins with its own question at the door.
     */
    fun giveUp() { if (wire != null || knocking) again() }
    /** Somebody named higher rights before this line did. A picture under lower ones counts no more. */
    fun raise(to: Long) { page = page.raised(to) }

    private fun update(next: Page) { page = next; onPage(next) }

    private fun later(ms: Long, run: suspend () -> Unit): Job {
        val id = generation
        return scope.launch { delay(ms); if (id == generation && !closed) run() }
    }

    private fun disconnect() {
        generation++
        if (wire != null || knocking) onWord(LineWord.Ends)
        knocking = false
        // The one that runs now may be one of these. It has nothing to wait for any more, so ending it is safe.
        listOf(retry, ask, firstSnapshot, here).forEach { it?.cancel() }
        retry = null; ask = null; firstSnapshot = null; here = null; owedSince = null
        askedFullScreen = false
        val old = wire
        wire = null
        old?.close()
    }

    private fun again() {
        disconnect()
        update(reconnect(page))
        if (!closed) schedule(Times.waitAfter(++failures))
    }

    private fun schedule(ms: Long) { retry = later(ms) { open() } }

    fun send(message: ClientMessage): Boolean {
        val to = wire ?: return false
        if (to.send(Contract.MESSAGE.write(message).toString())) return true
        again()
        return false
    }

    private fun sayHere() {
        here?.cancel()
        // The silence can be over its limit before the next turn to speak.
        here = later((Times.LOST_AFTER - (steady() - heardAt)).coerceIn(0, Times.HERE_EVERY)) {
            when {
                steady() - heardAt >= Times.LOST_AFTER -> again()
                !seen() || send(ClientMessage("here")) -> sayHere()
            }
        }
    }

    /** Nothing came for so long, or the picture that it owes, that this line counts as gone, also when the timer that looks for that slept with the phone. */
    private val isSilent get() = wire != null &&
        (firstSnapshot == null && steady() - heardAt >= Times.LOST_AFTER || owedSince?.let { steady() - it >= Times.PICTURE_LIMIT } == true)

    /** The app came back to the screen or went away from it. */
    fun looked() {
        if (closed) return
        if (!seen()) { away = away ?: steady(); return }
        val slept = away?.let { steady() - it > SHORT_LOOK } == true
        away = null
        if (resting || isSilent) { failures = 0; open() } else if (page.seq > 0 && send(ClientMessage("here"))) {
            sayHere()
            // Nothing old is shown as the present until the machine has told it all again.
            if (slept) { update(page.copy(needSnapshot = true)); askSnapshot() }
        }
    }

    private fun askSnapshot() {
        if (ask != null || !send(ClientMessage("need_snapshot"))) return
        onWord(LineWord.Asks)
        owedSince = steady()
        ask = later(Times.PICTURE_LIMIT) { again() }
    }

    private fun message(from: Wire, text: String) {
        val heard = hear(text, page)
        if (heard !is Event || !heard.whole) badMessages++
        if (heard is Lost) {
            // What it said can be anything, so nothing good is said any more until the machine has told it all again.
            onWord(LineWord.Lost)
            update(page.copy(needSnapshot = true))
            if (wire === from) askSnapshot()
        }
        val (event, jobs) = heard as? Event ?: return
        val (next, told) = page.hear(event)
        if (next === page) return
        heardAt = steady()
        for (one in told) when (one) {
            Told.Lost -> onWord(LineWord.Lost)
            // The machine behind it knows nothing newer.
            Told.OldRights -> return again()
            Told.Job -> jobs.forEach { onWord(LineWord.Job(it)) }
            is Told.Picture -> onWord(LineWord.Picture(jobs, one.rights))
        }
        onWord(LineWord.Speaks)
        update(next)
        if (wire !== from) return
        // A machine that goes down cannot answer. Ask the door for the next one.
        if (event is PowerSaid && event.state != Power.On) return again()
        if (next.needSnapshot) return askSnapshot()
        if (event is Snapshot) {
            failures = 0
            ask?.cancel(); firstSnapshot?.cancel()
            ask = null; firstSnapshot = null; owedSince = null
            sayHere()
        }
        if (!next.needFullScreen) askedFullScreen = false
        else if (!askedFullScreen) askedFullScreen = send(ClientMessage("need_full_screen"))
    }

    fun open() {
        disconnect()
        val id = generation
        if (page.seq > 0) update(reconnect(page))
        resting = !seen()
        if (resting) return
        knocking = true
        onWord(LineWord.Knocks)
        scope.launch {
            try {
                val answer = door()
                if (closed || id != generation) return@launch
                knocking = false
                onDoor(answer)
                if (closed || id != generation) return@launch
                when (answer.source) {
                    DoorSource.Practice, DoorSource.OldPc, DoorSource.OldApp -> onWord(LineWord.Ends)
                    DoorSource.Starting, DoorSource.Wait -> { onWord(LineWord.Ends); schedule(answer.retryAfterSeconds!! * 1000) }
                    DoorSource.Aws -> connect(answer)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (closed || id != generation) return@launch
                // The door answered, and nobody can use what it said.
                if (!knocking) onWord(LineWord.Ends)
                again()
                onError(e)
            }
        }
    }

    private fun connect(door: DoorAnswer) {
        val endsAt = Instant.parse(door.endsAt!!).toEpochMilli()
        val remaining = endsAt - now()
        if (remaining <= 0) { onWord(LineWord.Ends); return again() }
        lateinit var current: Wire
        current = wires.open(door.url!!, protocols(door), object : Ears {
            override fun message(text: String) {
                if (wire !== current) return
                // A phone that slept may get old messages before the timer of the new key runs.
                if (now() >= endsAt || isSilent) again() else message(current, text)
            }
            override fun gone() { if (wire === current) again() }
        })
        wire = current
        owedSince = steady()
        onWord(LineWord.Opens)
        schedule(remaining - minOf(30_000, remaining / 2))
        firstSnapshot = later(Times.PICTURE_LIMIT) { if (wire === current) again() }
    }

    fun close() { closed = true; disconnect() }
}
