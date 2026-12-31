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
    private var hid: BluetoothHidDevice? = null
    private var to: BluetoothDevice? = null
    private val adapter get() = context.getSystemService(BluetoothManager::class.java)?.adapter

    override val connected get() = said.value == KeyboardState.Connected
    override fun send(report: ByteArray): Boolean {
        val device = to ?: return false
        return connected && hid?.sendReport(device, KEYS.toInt(), report) == true
    }

    fun start() {
        if (hid != null || said.value == KeyboardState.Starting) return
        if (Build.VERSION.SDK_INT >= 31 && context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) { said.value = KeyboardState.AskFirst; return }
        said.value = KeyboardState.Starting
        val bluetooth = adapter
        if (bluetooth == null || !bluetooth.isEnabled || !bluetooth.getProfileProxy(context, services, BluetoothProfile.HID_DEVICE)) said.value = KeyboardState.NotHere
    }

    /** The person pairs the old computer with the phone in the phone's own settings, and picks it here. */
    fun connect(device: BluetoothDevice): Boolean = hid?.takeIf { said.value == KeyboardState.Ready || said.value == KeyboardState.Lost }?.connect(device) == true

    fun stop() {
        val (service, device) = hid to to
        // First, so that what the system says about the end changes nothing here.
        hid = null
        to = null
        said.value = KeyboardState.Off
        if (service == null) return
        if (device != null) { service.sendReport(device, KEYS.toInt(), NOTHING_PRESSED); service.disconnect(device) }
        service.unregisterApp()
        adapter?.closeProfileProxy(BluetoothProfile.HID_DEVICE, service)
    }

    private val services = object : BluetoothProfile.ServiceListener {
        override fun onServiceConnected(profile: Int, proxy: BluetoothProfile) {
            if (said.value != KeyboardState.Starting) { adapter?.closeProfileProxy(profile, proxy); return } // Stopped while it was asked for.
            val service = proxy as BluetoothHidDevice
            hid = service
            val card = BluetoothHidDeviceAppSdpSettings("1994 Is Typing", "Keyboard", "1994 Is Typing", BluetoothHidDevice.SUBCLASS1_KEYBOARD, KEYBOARD_DESCRIPTOR)
            if (!service.registerApp(card, null, null, context.mainExecutor, calls)) { stop(); said.value = KeyboardState.NotHere }
        }
        override fun onServiceDisconnected(profile: Int) {
            if (hid == null) return
            hid = null
            to = null
            said.value = KeyboardState.NotHere
        }
    }

    private val calls = object : BluetoothHidDevice.Callback() {
        override fun onAppStatusChanged(pluggedDevice: BluetoothDevice?, registered: Boolean) {
            if (hid == null) return
            // Another app took the keyboard, or Bluetooth went off.
            said.value = if (registered) KeyboardState.Ready else if (to != null) KeyboardState.Lost else KeyboardState.NotHere
            if (!registered) to = null
        }
        override fun onConnectionStateChanged(device: BluetoothDevice, state: Int) {
            if (hid == null) return
            if (state == BluetoothProfile.STATE_CONNECTED) { to = device; said.value = KeyboardState.Connected }
            else if (device == to) { to = null; said.value = KeyboardState.Lost }
        }
        override fun onVirtualCableUnplug(device: BluetoothDevice) { if (device == to) { to = null; said.value = KeyboardState.Lost } }
        override fun onGetReport(device: BluetoothDevice, type: Byte, id: Byte, bufferSize: Int) { hid?.replyReport(device, type, id, NOTHING_PRESSED) }
        override fun onSetReport(device: BluetoothDevice, type: Byte, id: Byte, data: ByteArray) { hid?.reportError(device, BluetoothHidDevice.ERROR_RSP_SUCCESS) }
    }
}
