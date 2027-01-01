// The lock screen: "1994 is typing..." with the boxes that are done, from the state of the app itself.
// It runs only after a tap on Save, for at most three minutes, and ends when the entry has its answer. No customer's words are in it.
// A push of the contract (a `job` event as text) goes through the same card with `pushed` and `next`, once the server can send one.
package typing1994

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import typing1994.contract.JobState
import typing1994.logic.LockCard
import typing1994.logic.Now
import typing1994.logic.Say
import typing1994.logic.Word
import typing1994.logic.next

class LiveUpdate : Service() {
    private var follow: Job? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val id = intent?.getStringExtra(JOB)
        if (id == null || intent.action == GONE) { stop(); return START_NOT_STICKY }
        val parts = parts
        var card = LockCard(id, JobState.Waiting, 0, of = parts.line.news.value.mine.find { it.id == id }?.send?.size ?: 0)
        val type = if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE else 0
        ServiceCompat.startForeground(this, NOTE, note(this, parts, card, parts.line.news.value), type)
        parts.following = true
        // Somebody sees it there, so the shop is asked about it. The line of the app alone proves nothing.
        parts.line.noticed = id
        parts.line.rest()
        seen(this)
        follow?.cancel()
        follow = parts.scope.launch {
            parts.line.news.collect { now ->
                if (now.mine.none { it.id == id }) return@collect stop() // It was deleted.
                next(card, now)?.let { card = it }
                if (card.over) {
                    val last = note(this@LiveUpdate, parts, card, now)
                    stop()
                    // Whoever looks at the app sees the answer there.
                    if (!parts.open) show(this@LiveUpdate, last, ANSWER)
                } else show(this@LiveUpdate, note(this@LiveUpdate, parts, card, now))
            }
        }
        return START_NOT_STICKY
    }

    /** Android ends it after three minutes. The entry goes on without it. */
    override fun onTimeout(startId: Int) = stop()

    private fun stop() {
        parts.following = false
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
        follow?.cancel()
        parts.line.rest()
    }

    companion object {
        private const val CHANNEL = "entries"
        private const val NOTE = 1994
        /** A number of its own. Android takes the running note away a moment later, and would take the answer with it. */
        internal const val ANSWER = 1995
        private const val JOB = "job"
        private const val GONE = "gone"

        fun follow(context: Context, id: String) {
            try {
                ContextCompat.startForegroundService(context, Intent(context, LiveUpdate::class.java).putExtra(JOB, id))
            } catch (_: IllegalStateException) {
                // Android does not allow it from the background. The entry goes out all the same.
            }
        }

        /** What says how an entry ended. Every other word is only about the way there. */
        private val ANSWERS = setOf(Say.Saved, Say.Refused, Say.Conflict, Say.Unsure, Say.SetAside, Say.Undone, Say.Dropped)
        /** The answer on the lock screen was the newest one when it was written. Another one takes its place, and it goes with its entry. */
        internal fun renew(context: Context, parts: Parts, now: Now) {
            val there = context.getSystemService(NotificationManager::class.java).activeNotifications.find { it.id == ANSWER }?.notification ?: return
            val id = there.extras.getString(JOB) ?: return
            if (now.mine.none { it.id == id }) return seen(context)
            if (now.said(id).status.say !in ANSWERS && now.word(id) != Word.Checking(again = true)) return
            val next = note(context, parts, LockCard(id, JobState.Saved, 0), now)
            if (listOf(Notification.EXTRA_TITLE, Notification.EXTRA_TEXT).any { "${next.extras.getCharSequence(it)}" != "${there.extras.getCharSequence(it)}" }) show(context, next, ANSWER)
        }

        /** The app is open, or the next entry is on its way. The last answer has done its work. */
        fun seen(context: Context) = NotificationManagerCompat.from(context).cancel(ANSWER)

        fun clear(context: Context) {
            context.stopService(Intent(context, LiveUpdate::class.java))
            NotificationManagerCompat.from(context).cancelAll()
        }

        @SuppressLint("MissingPermission") // asked for in the line before
        internal fun show(context: Context, note: Notification, number: Int = NOTE) {
            if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
            NotificationManagerCompat.from(context).notify(number, note)
        }

        internal fun note(context: Context, parts: Parts, card: LockCard, now: Now): Notification {
            val words = parts.words
            NotificationManagerCompat.from(context).createNotificationChannel(
                NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_DEFAULT).setName(words.t(R.string.lastJobs)).setSound(null, null).setVibrationEnabled(false).build(),
            )
            val told = words.told(now, card.jobId, parts.program)
            val typing = told.say == Say.Typing
            val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java).putExtra(JOB, card.jobId), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            // A person who swipes it away does not want it back.
            val gone = PendingIntent.getService(context, 1, Intent(context, LiveUpdate::class.java).setAction(GONE), PendingIntent.FLAG_IMMUTABLE)
            return NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.note_bubble)
                .setColor(0xFF0000AA.toInt())
                .setContentTitle(told.title)
                .setContentText(if (typing && card.of > 0) words.t(R.string.boxesMatch, card.done, card.of) else told.time ?: told.more)
                .setContentIntent(open)
                .setDeleteIntent(gone)
                .setOnlyAlertOnce(true)
                .setAutoCancel(card.over)
                .addExtras(Bundle().apply { putString(JOB, card.jobId) })
                .setCategory(if (card.over) NotificationCompat.CATEGORY_STATUS else NotificationCompat.CATEGORY_PROGRESS)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .apply {
                    if (card.over) return@apply
                    setOngoing(true)
                    setRequestPromotedOngoing(true)
                    setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                    if (typing && card.of > 0) {
                        setShortCriticalText("${words.number(card.done)}/${words.number(card.of)}")
                        setStyle(NotificationCompat.ProgressStyle().setProgressSegments(List(card.of) { NotificationCompat.ProgressStyle.Segment(1) }).setProgress(card.done))
                    } else setStyle(NotificationCompat.ProgressStyle().setProgressIndeterminate(true))
                }
                .build()
        }

        /** The entry that a tap on the lock screen asks for. */
        fun asked(intent: Intent?): String? = intent?.getStringExtra(JOB)
    }
}
