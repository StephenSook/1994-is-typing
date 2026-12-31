package typing1994

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import typing1994.contract.JobState
import typing1994.logic.LockCard
import typing1994.logic.NOTHING_PRESSED

/** What only the real system of a phone can answer. Nothing here pairs, and nothing here looks outside our app. */
@RunWith(AndroidJUnit4::class)
class PhoneTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()

    @Test fun theLockScreenCardMayBeALiveUpdate() {
        assumeTrue(Build.VERSION.SDK_INT >= 36)
        val parts = context.parts
        val going = LiveUpdate.note(context, parts, LockCard("none", JobState.Typing, 2, done = 1, of = 4), parts.line.news.value)
        assertTrue("promotable", going.hasPromotableCharacteristics())
        assertTrue(going.flags and Notification.FLAG_ONGOING_EVENT != 0)
        assertFalse("the last card may go away", LiveUpdate.note(context, parts, LockCard("none", JobState.Saved, 4), parts.line.news.value).flags and Notification.FLAG_ONGOING_EVENT != 0)
        assertNotNull(context.getSystemService(NotificationManager::class.java))
    }

    /** Registers this app as a keyboard and takes that back at once. Run with -e keyboard yes on a phone that must be able to. */
    @Test fun thePhoneMayBeAKeyboard() {
        val must = InstrumentationRegistry.getArguments().getString("keyboard") == "yes"
        if (Build.VERSION.SDK_INT >= 31) instrumentation.uiAutomation.grantRuntimePermission(context.packageName, Manifest.permission.BLUETOOTH_CONNECT)
        val keyboard = BluetoothKeyboard(context)
        instrumentation.runOnMainSync { keyboard.start() }
        val end = System.currentTimeMillis() + 10_000
        while (keyboard.state.value == KeyboardState.Starting && System.currentTimeMillis() < end) Thread.sleep(50)
        val got = keyboard.state.value
        assertFalse("nothing is connected, so nothing goes out", keyboard.send(NOTHING_PRESSED))
        instrumentation.runOnMainSync { keyboard.stop() }
        assertEquals(KeyboardState.Off, keyboard.state.value)
        if (must) assertEquals(KeyboardState.Ready, got) else assertTrue("$got", got == KeyboardState.Ready || got == KeyboardState.NotHere)
    }
}
