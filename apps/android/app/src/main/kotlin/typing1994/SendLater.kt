// Entries that wait are sent when the network is back, also when the app is closed. The work carries no words, only the wish to look into the file.
package typing1994

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class SendLater(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    // The line lives on the main thread. The disk and the network do their work elsewhere.
    override suspend fun doWork(): Result = withContext(Dispatchers.Main) {
        try {
            if (applicationContext.parts.line.sendWaiting()) Result.success() else Result.retry()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            Result.retry()
        }
    }

    companion object {
        private const val NAME = "send"

        /** Starts from the beginning, so an old long pause does not hold up a new entry. */
        fun plan(context: Context) {
            val work = OneTimeWorkRequestBuilder<SendLater>()
                .setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED))
                .setBackoffCriteria(BackoffPolicy.LINEAR, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(NAME, ExistingWorkPolicy.REPLACE, work)
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context).run { cancelUniqueWork(NAME); pruneWork() }
        }
    }
}
