package typing1994

import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import typing1994.contract.JobState
import typing1994.logic.LockCard

/** What only the real system of a phone can answer. Nothing here looks outside our app. */
@RunWith(AndroidJUnit4::class)
class PhoneTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()

    @Test fun theLockScreenCardMayBeALiveUpdate() {
        assumeTrue(Build.VERSION.SDK_INT >= 36)
        val parts = context.parts
        val going = LiveUpdate.note(context, parts, LockCard("none", JobState.Typing, 2, done = 1, of = 4), parts.line.news.value)
        assertTrue("promotable", going.hasPromotableCharacteristics())
        assertTrue(going.flags and Notification.FLAG_ONGOING_EVENT != 0)
        assertFalse("the last card may go away", LiveUpdate.note(context, parts, LockCard("none", JobState.Saved, 4), parts.line.news.value).flags and Notification.FLAG_ONGOING_EVENT != 0)
        assertNotNull(context.getSystemService(NotificationManager::class.java))
    }
}
