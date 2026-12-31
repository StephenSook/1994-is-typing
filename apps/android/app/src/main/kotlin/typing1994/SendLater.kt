// Entries that wait are sent when the network is back, also when the app is closed. The work carries no words, only the wish to look into the file.
package typing1994

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class SendLater(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    // The line lives on the main thread. The disk and the network do their work elsewhere.
    override suspend fun doWork(): Result = withContext(Dispatchers.Main) {
        try {
            if (applicationContext.parts.line.sendWaiting()) Result.success().also { quiet(applicationContext) } else later()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            later()
        }
    }

    /**
     * Android keeps a lone work that failed once back until other apps have work too. On a Pixel 10 that was more than half an hour.
     * So the phone wakes this app itself, after 2, 4, 8 minutes and so on, and at most once an hour.
     */
    private fun later(): Result {
        val times = inputData.getInt(TIMES, 0)
        alarm(applicationContext, times + 1)?.let {
            applicationContext.getSystemService(AlarmManager::class.java).setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + minOf(60L, 2L shl minOf(times, 5)) * 60_000, it)
        }
        return Result.retry()
    }

    companion object {
        private const val NAME = "send"
        internal const val TIMES = "times"
        internal const val AGAIN = "typing1994.AGAIN"

        private fun alarm(context: Context, times: Int, flag: Int = PendingIntent.FLAG_UPDATE_CURRENT): PendingIntent? =
            PendingIntent.getBroadcast(context, 0, Intent(context, AfterBoot::class.java).setAction(AGAIN).putExtra(TIMES, times), flag or PendingIntent.FLAG_IMMUTABLE)

        private fun quiet(context: Context) { alarm(context, 0, PendingIntent.FLAG_NO_CREATE)?.let { context.getSystemService(AlarmManager::class.java).cancel(it); it.cancel() } }

        /** Starts from the beginning, so an old long pause does not hold up a new entry. */
        fun plan(context: Context, times: Int = 0) {
            val work = OneTimeWorkRequestBuilder<SendLater>()
                .setInputData(workDataOf(TIMES to times))
                .setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED))
                .setBackoffCriteria(BackoffPolicy.LINEAR, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(NAME, ExistingWorkPolicy.REPLACE, work)
        }

        fun cancel(context: Context) {
            quiet(context)
            WorkManager.getInstance(context).run { cancelUniqueWork(NAME); pruneWork() }
        }
    }
}
