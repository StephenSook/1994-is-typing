// After a restart of the phone, an update of the app or an alarm of SendLater, what waits is sent without a tap.
// WorkManager has a receiver of its own, but Android writes to disk that it is switched on only some seconds later.
// A phone that went off right after Save came back with it switched off, and the entry stayed.
package typing1994

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class AfterBoot : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action !in setOf(Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED, SendLater.AGAIN)) return
        if (context.parts.connected) SendLater.plan(context, intent.getIntExtra(SendLater.TIMES, 0))
    }
}
