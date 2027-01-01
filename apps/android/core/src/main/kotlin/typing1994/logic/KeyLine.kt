// The line to one old computer: who may type, on which computer, and how a key is let go when something breaks.
// Every call to the system goes through Hid, so that the tests can break each one of them.
package typing1994.logic

/** What the phone's system offers. Each call can refuse, and each can throw when the permission is gone. */
interface Hid {
    fun connect(device: Any): Boolean
    fun disconnect(device: Any): Boolean
    fun send(device: Any, report: ByteArray): Boolean
    /** The phone is no keyboard any more. This ends every connection. */
    fun unregister(): Boolean
    /** Gives the service back to the system. */
    fun close()
}

enum class LineState {
    Off,
    /** The phone is a keyboard, and no computer is connected. */
    Ready,
    Connected,
    /** It was connected and broke, or a key may not have arrived. Nothing is typed until a person read the old screen. */
    Lost,
}

/**
 * Holds the one connection and the one owner of the typing.
 *
 * Only the computer that was chosen before gets anything. Another one that connects is turned away. If that happens in the
 * middle, the chosen one lets its key go and is disconnected too, and the state is Lost.
 */
class KeyLine(private val told: (LineState) -> Unit = {}) : KeyRoad {
    private var hid: Hid? = null
    private var chosen: Any? = null
    private var to: Any? = null
    private var owner: Any? = null
    private var number = 0L
    private var needsLook = false

    var state = LineState.Off
        @Synchronized get
        private set(value) {
            field = value
            told(value)
        }

    override val connection: KeyConnection?
        @Synchronized get() = to?.takeIf { state == LineState.Connected }?.let { KeyConnection(number, it) }

    /** The service is still there, also while the line waits for the computer to come back. */
    val running: Boolean
        @Synchronized get() = hid != null

    /** The phone is a keyboard now. */
    @Synchronized fun ready(service: Hid) {
        if (hid != null) return
        hid = service
        state = if (needsLook) LineState.Lost else LineState.Ready
    }

    /** The person picked this computer. It is written down first, because the answer of the system can come at once. */
    @Synchronized fun choose(device: Any): Boolean {
        val service = hid ?: return false
        if (to != null || owner != null) return false
        chosen = device
        val asked = attempt { service.connect(device) } == true
        if (!asked && to == null) chosen = null
        return asked && hid === service
    }

    /** What the system says names the service, because an old one can still speak after it was stopped. */
    @Synchronized fun connected(device: Any, service: Hid) {
        if (hid !== service) return
        if (device != chosen) {
            val gone = attempt { service.disconnect(device) } == true
            // Two computers at once: nobody knows where the last key went.
            if (to != null) breakOff()
            if (!gone) end(LineState.Lost)
            return
        }
        if (to != null) {
            // Connected twice without an end in between. Nobody knows what became of a key that was down.
            breakOff()
            return
        }
        number++
        to = device
        state = if (needsLook) LineState.Lost else LineState.Connected
    }

    @Synchronized fun disconnected(device: Any, service: Hid) {
        if (hid !== service || device != to) return
        to = null
        interrupted()
    }

    /** The system says that the phone is no keyboard any more, or a call threw. */
    @Synchronized fun gone(service: Hid? = hid) {
        if (service != null && hid === service) end(LineState.Lost)
    }

    /** Questions of the system are answered only for the chosen computer. */
    @Synchronized fun isFor(device: Any, service: Hid) = hid === service && device == chosen

    /** The person stops it, or the app goes away. */
    @Synchronized fun stop() = end(LineState.Off)

    /** True when this owner has the line, now or already before. It keeps it until `leave`. */
    @Synchronized override fun hold(by: Any): Boolean {
        if (owner == null) owner = by
        return owner === by
    }

    @Synchronized override fun leave(by: Any) {
        if (owner === by) owner = null
    }

    @Synchronized override fun send(by: Any, expected: KeyConnection, report: ByteArray): Boolean {
        val service = hid ?: return false
        if (owner !== by || expected != connection) return false
        return attempt { service.send(expected.device, report) } == true
    }

    @Synchronized override fun interrupted() {
        needsLook = true
        if (state != LineState.Off) state = LineState.Lost
    }

    @Synchronized override fun drop(expected: KeyConnection) {
        interrupted()
        // After a reconnect of the same computer the old link is gone, and the key with it.
        if (to != expected.device || number != expected.number) return
        breakOff()
    }

    /** Lets the key go and ends the connection, by the handle of the computer that had it. */
    private fun breakOff() {
        val service = hid ?: return
        val device = to ?: return
        to = null
        interrupted()
        attempt { service.send(device, NOTHING_PRESSED) }
        // Only the end of the link surely lets a key go. If the system refuses it, the whole keyboard goes.
        if (attempt { service.disconnect(device) } != true) end(LineState.Lost, device)
    }

    /** The one place that takes everything down. A step that fails does not keep the next one from being tried. */
    private fun end(last: LineState, old: Any? = to) {
        val service = hid
        // First, so that what the system says about the end changes nothing here.
        if (old != null) needsLook = true
        hid = null
        to = null
        chosen = null
        if (last == LineState.Off) owner = null
        state = last
        if (service == null) return
        if (old != null) {
            attempt { service.send(old, NOTHING_PRESSED) }
            attempt { service.disconnect(old) }
        }
        attempt { service.unregister() }
        attempt { service.close() }
    }

    /** Capture this number before looking again. A reconnect during the look makes it worthless. */
    val pendingLook: Long?
        @Synchronized get() = if (needsLook && to != null) number else null

    @Synchronized fun lookedAgain(at: Long) {
        val service = hid ?: return
        if (pendingLook != at) return
        val device = to ?: return
        // A key can still be held from before the break. If it cannot be let go, nothing more is typed.
        if (attempt { service.send(device, NOTHING_PRESSED) } != true) return
        needsLook = false
        state = LineState.Connected
    }

    /** Null when the system threw, for example because the permission was taken away. */
    private fun <T> attempt(call: () -> T): T? = try { call() } catch (_: RuntimeException) { null }
}
