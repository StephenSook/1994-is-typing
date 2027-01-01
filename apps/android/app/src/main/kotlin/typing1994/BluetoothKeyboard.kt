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
import typing1994.logic.KEYBOARD_DESCRIPTOR
import typing1994.logic.KeyConnection
import typing1994.logic.KeyRoad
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

@SuppressLint("MissingPermission") // start() is the only way in, and it looks first.
class BluetoothKeyboard(private val context: Context) : KeyRoad {
    private val said = MutableStateFlow(KeyboardState.Off)
    val state: StateFlow<KeyboardState> = said.asStateFlow()
    @Volatile private var hid: BluetoothHidDevice? = null
    private var to: BluetoothDevice? = null
    private val adapter get() = context.getSystemService(BluetoothManager::class.java)?.adapter

    private var number = 0L
    private var needsLook = false

    override val connection: KeyConnection?
        @Synchronized get() = to?.takeIf { said.value == KeyboardState.Connected }?.let { KeyConnection(number, it) }

    @Synchronized override fun send(expected: KeyConnection, report: ByteArray): Boolean {
        val device = to ?: return false
        if (expected != connection) return false
        return try {
            hid?.sendReport(device, KEYS.toInt(), report) == true
        } catch (_: SecurityException) {
            false
        }
    }

    @Synchronized override fun interrupted() {
        needsLook = true
        if (hid != null) said.value = KeyboardState.Lost
    }

    @Synchronized override fun drop(expected: KeyConnection) {
        if (expected != connection) return
        val device = to ?: return
        interrupted()
        val ending = try { hid?.disconnect(device) == true } catch (_: SecurityException) { false }
        // Only a new connection may be looked at and typed on. If the system does not end this one, the whole keyboard goes.
        if (ending) to = null else stop()
    }

    /** Capture this number before looking again. A reconnect during the look invalidates it. */
    val pendingLook: Long?
        @Synchronized get() = if (needsLook && to != null) number else null

    @Synchronized fun lookedAgain(at: Long) {
        if (pendingLook != at) return
        // A key can still be held from before the break. If it cannot be let go, nothing more is typed.
        val device = to ?: return
        val letGo = try { hid?.sendReport(device, KEYS.toInt(), NOTHING_PRESSED) == true } catch (_: SecurityException) { false }
        if (!letGo) return
        needsLook = false
        said.value = KeyboardState.Connected
    }

    @Synchronized fun start() {
        if (hid != null || said.value == KeyboardState.Starting) return
        if (Build.VERSION.SDK_INT >= 31 && context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) { said.value = KeyboardState.AskFirst; return }
        said.value = KeyboardState.Starting
        val bluetooth = adapter
        if (bluetooth == null || !bluetooth.isEnabled || !bluetooth.getProfileProxy(context, services, BluetoothProfile.HID_DEVICE)) said.value = KeyboardState.NotHere
    }

    /** The person pairs the old computer with the phone in the phone's own settings, and picks it here. */
    @Synchronized fun connect(device: BluetoothDevice): Boolean = hid?.takeIf { said.value == KeyboardState.Ready || said.value == KeyboardState.Lost }?.connect(device) == true

    @Synchronized fun stop() {
        val (service, device) = hid to to
        // First, so that what the system says about the end changes nothing here.
        if (device != null) needsLook = true
        hid = null
        to = null
        said.value = KeyboardState.Off
        if (service == null) return
        try {
            if (device != null) { service.sendReport(device, KEYS.toInt(), NOTHING_PRESSED); service.disconnect(device) }
            service.unregisterApp()
        } catch (_: SecurityException) { } // Without the permission the system ends the connection itself.
        adapter?.closeProfileProxy(BluetoothProfile.HID_DEVICE, service)
    }

    private val services = object : BluetoothProfile.ServiceListener {
        override fun onServiceConnected(profile: Int, proxy: BluetoothProfile): Unit = synchronized(this@BluetoothKeyboard) {
            if (said.value != KeyboardState.Starting) { adapter?.closeProfileProxy(profile, proxy); return@synchronized } // Stopped while it was asked for.
            val service = proxy as BluetoothHidDevice
            hid = service
            val card = BluetoothHidDeviceAppSdpSettings("1994 Is Typing", "Keyboard", "1994 Is Typing", BluetoothHidDevice.SUBCLASS1_KEYBOARD, KEYBOARD_DESCRIPTOR)
            if (!service.registerApp(card, null, null, context.mainExecutor, calls(service))) { stop(); said.value = KeyboardState.NotHere }
        }
        override fun onServiceDisconnected(profile: Int): Unit = synchronized(this@BluetoothKeyboard) {
            if (hid == null) return@synchronized
            if (to != null) needsLook = true
            hid = null
            to = null
            said.value = KeyboardState.NotHere
        }
    }

    private fun calls(service: BluetoothHidDevice) = object : BluetoothHidDevice.Callback() {
        override fun onAppStatusChanged(pluggedDevice: BluetoothDevice?, registered: Boolean): Unit = synchronized(this@BluetoothKeyboard) {
            if (hid !== service) return@synchronized
            if (!registered && to != null) {
                to = null
                interrupted()
            } else if (to == null) {
                said.value = if (registered) KeyboardState.Ready else KeyboardState.NotHere
            }
        }

        override fun onConnectionStateChanged(device: BluetoothDevice, state: Int): Unit = synchronized(this@BluetoothKeyboard) {
            if (hid !== service) return@synchronized
            if (state == BluetoothProfile.STATE_CONNECTED) {
                if (to != null) needsLook = true
                number++
                to = device
                said.value = if (needsLook) KeyboardState.Lost else KeyboardState.Connected
            } else if (device == to) {
                to = null
                interrupted()
            }
        }

        override fun onVirtualCableUnplug(device: BluetoothDevice) {
            onConnectionStateChanged(device, BluetoothProfile.STATE_DISCONNECTED)
        }

        override fun onGetReport(device: BluetoothDevice, type: Byte, id: Byte, bufferSize: Int) {
            if (hid === service) service.replyReport(device, type, id, NOTHING_PRESSED)
        }

        override fun onSetReport(device: BluetoothDevice, type: Byte, id: Byte, data: ByteArray) {
            if (hid === service) service.reportError(device, BluetoothHidDevice.ERROR_RSP_SUCCESS)
        }
    }
}
