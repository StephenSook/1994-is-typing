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

/** AWS cuts a socket after 60 silent seconds, and counts each message as somebody being there. */
private const val HERE_EVERY = 20_000L
private const val LOST_AFTER = 45_000L
/** After a longer absence what was known is old, also when the socket still looks well. */
private const val SHORT_LOOK = 5_000L

/** AWS reads the key and the port from the list of protocols, so neither is ever in an address or a log. */
internal fun protocols(door: DoorAnswer) = listOf("lambda-microvms", "lambda-microvms.authentication.${door.token}", "lambda-microvms.port.${door.port}")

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
    private var askedFullScreen = false
    private var retry: Job? = null
    private var ask: Job? = null
    private var firstSnapshot: Job? = null
    private var here: Job? = null

    /** This person may see more or less than before, so what they were shown goes. */
    fun letGo(answers: Map<String, JobInSnapshot>) { page = page.emptied(answers) }

    private fun update(next: Page) { page = next; onPage(next) }

    private fun later(ms: Long, run: suspend () -> Unit): Job {
        val id = generation
        return scope.launch { delay(ms); if (id == generation && !closed) run() }
    }

    private fun disconnect() {
        generation++
        // The one that runs now may be one of these. It has nothing to wait for any more, so ending it is safe.
        listOf(retry, ask, firstSnapshot, here).forEach { it?.cancel() }
        retry = null; ask = null; firstSnapshot = null; here = null
        askedFullScreen = false
        val old = wire
        wire = null
        old?.close()
    }

    private fun again() {
        disconnect()
        update(reconnect(page))
        if (!closed) schedule(minOf(30_000L, 500L shl minOf(failures++, 6)))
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
        here = later(HERE_EVERY) {
            when {
                steady() - heardAt > LOST_AFTER -> again()
                !seen() || send(ClientMessage("here")) -> sayHere()
            }
        }
    }

    /** The app came back to the screen or went away from it. */
    fun looked() {
        if (closed) return
        if (!seen()) { away = away ?: steady(); return }
        val slept = away?.let { steady() - it > SHORT_LOOK } == true
        away = null
        if (resting) { failures = 0; open() } else if (page.seq > 0 && send(ClientMessage("here"))) {
            sayHere()
            // Nothing old is shown as the present until the machine has told it all again.
            if (slept) { update(page.copy(needSnapshot = true)); askSnapshot() }
        }
    }

    private fun askSnapshot() {
        if (ask != null || !send(ClientMessage("need_snapshot"))) return
        ask = later(5000) { again() }
    }

    private fun message(from: Wire, text: String) {
        val event = if (text.length > LONGEST_ANSWER) null else Contract.liveEventOrNull(text)
        if (event == null || event.shopId != shopId) { badMessages++; return }
        val next = receive(page, event)
        if (next === page) return
        heardAt = steady()
        update(next)
        if (wire !== from) return
        // A machine that goes down cannot answer. Ask the door for the next one.
        if (event is PowerSaid && event.state != Power.On) return again()
        if (next.needSnapshot) return askSnapshot()
        if (event is Snapshot) {
            failures = 0
            ask?.cancel(); firstSnapshot?.cancel()
            ask = null; firstSnapshot = null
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
        scope.launch {
            try {
                val answer = door()
                if (closed || id != generation) return@launch
                onDoor(answer)
                if (closed) return@launch
                when (answer.source) {
                    DoorSource.Practice, DoorSource.OldPc, DoorSource.OldApp -> Unit
                    DoorSource.Starting, DoorSource.Wait -> schedule(answer.retryAfterSeconds!! * 1000)
                    DoorSource.Aws -> connect(answer)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (closed || id != generation) return@launch
                again()
                onError(e)
            }
        }
    }

    private fun connect(door: DoorAnswer) {
        val endsAt = Instant.parse(door.endsAt!!).toEpochMilli()
        val remaining = endsAt - now()
        if (remaining <= 0) return again()
        lateinit var current: Wire
        current = wires.open(door.url!!, protocols(door), object : Ears {
            override fun message(text: String) {
                if (wire !== current) return
                // A phone that slept may get old messages before the timer of the new key runs.
                if (now() >= endsAt) again() else message(current, text)
            }
            override fun gone() { if (wire === current) again() }
        })
        wire = current
        schedule(remaining - minOf(30_000, remaining / 2))
        firstSnapshot = later(8000) { if (wire === current) again() }
    }

    fun close() { closed = true; disconnect() }
}
