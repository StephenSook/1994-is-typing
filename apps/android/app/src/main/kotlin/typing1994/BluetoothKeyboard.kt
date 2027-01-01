// The phone as a Bluetooth keyboard for a real old computer. SWITCHED OFF: no screen of the app starts it and the shipped app asks for no
// Bluetooth permission. It goes on when the camera reads the old screen back and both were tried on real equipment. See docs/spikes/android.md.
package typing1994

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothHidDevice
import android.bluetooth.BluetoothHidDeviceAppSdpSettings
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.annotation.StringRes
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import typing1994.logic.Hid
import typing1994.logic.KEYBOARD_DESCRIPTOR
import typing1994.logic.KeyLine
import typing1994.logic.KeyRoad
import typing1994.logic.LineState
import typing1994.logic.NOTHING_PRESSED

/** The number of the report in KEYBOARD_DESCRIPTOR. */
private const val KEYS: Byte = 1

enum class KeyboardState(@param:StringRes val says: Int? = null) {
    Off, Starting,
    /** The person has not allowed Bluetooth yet. */
    AskFirst,
    /** This phone has no Bluetooth, it is off, or the maker took the keyboard out. */
    NotHere(R.string.keyboardNo),
    Ready, Connected,
    /** It was connected and is not any more. Nothing is typed until the old screen was read again. */
    Lost(R.string.keyboardLost),
}

/**
 * Only the calls to Android. Who may type, on which computer, and what happens when something breaks is in KeyLine, where the tests
 * can reach it. Every call here can throw when the person takes the permission away, so each one goes through `attempt`.
 */
@SuppressLint("MissingPermission") // start() is the only way in, and it looks first.
class BluetoothKeyboard private constructor(private val context: Context, private val said: MutableStateFlow<KeyboardState>, private val line: KeyLine) : KeyRoad by line {
    constructor(context: Context) : this(context, MutableStateFlow(KeyboardState.Off))

    private constructor(context: Context, said: MutableStateFlow<KeyboardState>) : this(context, said, KeyLine { said.value = it.shown() })

    val state: StateFlow<KeyboardState> = said.asStateFlow()
    private val adapter get() = context.getSystemService(BluetoothManager::class.java)?.adapter

    /** Capture this number before looking again. A reconnect during the look makes it worthless. */
    val pendingLook: Long? get() = line.pendingLook

    fun lookedAgain(at: Long) = line.lookedAgain(at)

    @Synchronized fun start() {
        if (line.running || said.value == KeyboardState.Starting) return
        line.stop() // That a person has to look after a break stays true.
        if (Build.VERSION.SDK_INT >= 31 && context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) { said.value = KeyboardState.AskFirst; return }
        said.value = KeyboardState.Starting
        val asked = attempt { adapter?.takeIf { it.isEnabled }?.getProfileProxy(context, services, BluetoothProfile.HID_DEVICE) }
        if (asked != true) said.value = KeyboardState.NotHere
    }

    /** The person pairs the old computer with the phone in the phone's own settings, and picks it here. */
    fun connect(device: BluetoothDevice): Boolean = line.choose(device)

    @Synchronized fun stop() {
        line.stop()
        said.value = KeyboardState.Off
    }

    private val services = object : BluetoothProfile.ServiceListener {
        override fun onServiceConnected(profile: Int, proxy: BluetoothProfile): Unit = synchronized(this@BluetoothKeyboard) {
            val service = Service(proxy as BluetoothHidDevice)
            if (said.value != KeyboardState.Starting) { attempt { service.close() }; return@synchronized } // Stopped while it was asked for.
            val card = BluetoothHidDeviceAppSdpSettings("1994 Is Typing", "Keyboard", "1994 Is Typing", BluetoothHidDevice.SUBCLASS1_KEYBOARD, KEYBOARD_DESCRIPTOR)
            if (attempt { service.hid.registerApp(card, null, null, context.mainExecutor, calls(service)) } != true) {
                attempt { service.close() }
                said.value = KeyboardState.NotHere
            }
        }

        override fun onServiceDisconnected(profile: Int): Unit = synchronized(this@BluetoothKeyboard) {
            line.gone()
            if (said.value == KeyboardState.Starting) said.value = KeyboardState.NotHere
        }
    }

    private inner class Service(val hid: BluetoothHidDevice) : Hid {
        override fun connect(device: Any) = hid.connect(device as BluetoothDevice)
        override fun disconnect(device: Any) = hid.disconnect(device as BluetoothDevice)
        override fun send(device: Any, report: ByteArray) = hid.sendReport(device as BluetoothDevice, KEYS.toInt(), report)
        override fun unregister() = hid.unregisterApp()
        override fun close() { adapter?.closeProfileProxy(BluetoothProfile.HID_DEVICE, hid) }
    }

    private fun calls(service: Service) = object : BluetoothHidDevice.Callback() {
        /** What an old service says after it was stopped does not count. */
        private var ours = false

        override fun onAppStatusChanged(pluggedDevice: BluetoothDevice?, registered: Boolean): Unit = synchronized(this@BluetoothKeyboard) {
            if (!registered) {
                if (ours) { ours = false; line.gone(service) }
            } else if (said.value == KeyboardState.Starting) {
                ours = true
                line.ready(service)
            } else if (!ours) {
                attempt { service.unregister() }
                attempt { service.close() }
            }
        }

        override fun onConnectionStateChanged(device: BluetoothDevice, state: Int) {
            if (state == BluetoothProfile.STATE_CONNECTED) line.connected(device, service)
            else if (state == BluetoothProfile.STATE_DISCONNECTED) line.disconnected(device, service)
        }

        override fun onVirtualCableUnplug(device: BluetoothDevice) = line.disconnected(device, service)

        override fun onGetReport(device: BluetoothDevice, type: Byte, id: Byte, bufferSize: Int) {
            if (line.isFor(device, service)) attempt { service.hid.replyReport(device, type, id, NOTHING_PRESSED) } ?: line.gone(service)
        }

        override fun onSetReport(device: BluetoothDevice, type: Byte, id: Byte, data: ByteArray) {
            if (line.isFor(device, service)) attempt { service.hid.reportError(device, BluetoothHidDevice.ERROR_RSP_SUCCESS) } ?: line.gone(service)
        }
    }
}

/** Null when the system threw, for example because the permission was taken away. */
private fun <T> attempt(call: () -> T): T? = try { call() } catch (_: RuntimeException) { null }

private fun LineState.shown() = when (this) {
    LineState.Off -> KeyboardState.Off
    LineState.Ready -> KeyboardState.Ready
    LineState.Connected -> KeyboardState.Connected
    LineState.Lost -> KeyboardState.Lost
}
