package typing1994

import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import androidx.test.core.app.ApplicationProvider
import androidx.work.ListenableWorker.Result
import androidx.work.testing.TestListenableWorkerBuilder
import androidx.work.workDataOf
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import typing1994.contract.JobKind
import typing1994.logic.Mine

private val WHOLE = mapOf("name" to "A", "address" to "", "city" to "", "postcode" to "13010000", "state" to "SP", "phone" to "", "rg" to "", "cic" to "", "birthday" to "")

/** The work without a screen: when the shop does not answer, the phone wakes the app again by itself. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [29, 36])
class SendLaterTest {
    /** Without a network from the start. Else a slow computer lets the app get its shop first, and then the entry has already gone out. */
    @get:Rule val shop = TestShop(net = "down")
    private val context get() = ApplicationProvider.getApplicationContext<Context>()
    /** WorkManager has one of its own on old phones. */
    @Suppress("DEPRECATION") // Robolectric has no other way to the intent.
    private val alarms get() = shadowOf(context.getSystemService(AlarmManager::class.java)).scheduledAlarms.filter { shadowOf(it.operation!!).savedIntent.action == SendLater.AGAIN }

    /** The work needs the main thread of the phone, and so does this test. So the test keeps that thread going. */
    private fun work(times: Int = 0): Result {
        val worker = TestListenableWorkerBuilder<SendLater>(context, inputData = workDataOf(SendLater.TIMES to times)).build()
        var end: Result? = null
        val t = Thread { end = runBlocking { worker.doWork() } }.apply { start() }
        val until = System.nanoTime() + 15_000_000_000L
        while (end == null) { shadowOf(android.os.Looper.getMainLooper()).idle(); Thread.sleep(5); check(System.nanoTime() < until) { "The work does not end" } }
        t.join()
        return end
    }
    private fun minutes() = alarms.single().let { (it.triggerAtMs - SystemClock.elapsedRealtime()) / 60_000.0 }

    @Test fun `it wakes later and later, sends, and then is quiet`() {
        shop.parts.line.post(Mine("7f1c1f0e-3f5c-4d7a-9a43-0c5a3f1f0a01", JobKind.Add, "customer", shop.parts.form.version, mapOf("name" to "A"), WHOLE))
        for ((times, wait) in listOf(0 to 2.0, 1 to 4.0, 4 to 32.0, 9 to 60.0)) {
            assertEquals(Result.retry(), work(times))
            assertEquals(wait, minutes(), 0.1)
        }
        @Suppress("DEPRECATION") // Robolectric has no other way to the intent.
        assertEquals("the next one knows how often", 10, shadowOf(alarms.single().operation!!).savedIntent.getIntExtra(SendLater.TIMES, -1))
        shop.set("""{"net":"good"}""")
        assertEquals(Result.success(), work(1))
        assertEquals(1, shop.jobs().size)
        assertTrue(alarms.isEmpty())
    }

    @Test fun `delete takes the alarm away, and the alarm plans the work`() {
        shop.parts.line.post(Mine("7f1c1f0e-3f5c-4d7a-9a43-0c5a3f1f0a02", JobKind.Add, "customer", shop.parts.form.version, mapOf("name" to "A"), WHOLE))
        work()
        SendLater.cancel(context)
        assertTrue(alarms.isEmpty())
        AfterBoot().onReceive(context, Intent(SendLater.AGAIN))
        assertEquals(1, androidx.work.WorkManager.getInstance(context).getWorkInfosForUniqueWork("send").get().size)
    }
}
