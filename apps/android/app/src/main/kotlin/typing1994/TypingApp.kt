// The parts of the app and how they hang together. There is one of each for the whole process, so the open app and the work in the background share one line.
package typing1994

import android.app.Application
import android.app.LocaleManager
import android.content.Context
import androidx.compose.runtime.Composable
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.LocaleList
import android.os.SystemClock
import android.util.Log
import java.io.File
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch
import typing1994.logic.Addresses
import typing1994.logic.CUSTOMER
import typing1994.logic.Http
import typing1994.logic.Line
import typing1994.logic.OldLetters
import typing1994.logic.SCCV
import typing1994.logic.Safe
import typing1994.logic.Session
import typing1994.logic.SignIn
import typing1994.logic.Site
import typing1994.logic.Wires
import typing1994.logic.WouldLose

class TypingApp : Application() {
    val parts: Parts by lazy { Parts(this, Addresses.of(BuildConfig.BACKEND_URL, BuildConfig.BACKEND_KEY, BuildConfig.GATE_URL), site = Site.of(BuildConfig.SITE_URL)) }
    /** Set by tests only, before the first screen. */
    internal var instead: Parts? = null
}
val Context.parts: Parts get() = (applicationContext as TypingApp).let { it.instead ?: it.parts }

class Parts(private val context: Context, addresses: Addresses?, dbName: String = Db.FILE, safe: Safe = KeystoreSafe(), val site: Site? = null, net: ((CoroutineScope) -> Pair<Http, Wires>)? = null) {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    val connected = addresses != null
    val program = SCCV
    val form = CUSTOMER
    val db = Db(context.also(Db::forgetOlder), dbName)
    val letters by lazy { OldLetters(context.assets.open("letters.json").bufferedReader().readText()) }
    /** The pictures of the old letters in three sizes, 8, 12 and 16 dots wide. */
    val dots by lazy { listOf(8, 12, 16).map { Dots.read(context, "spleen-${it}x${2 * it}.png", it, 2 * it, letters.across) } }

    /** What looks for codes. A test holds a code in front of it without a camera. */
    var eye: @Composable (onText: (String) -> Unit) -> Unit = { Camera(it) }

    /** Is a screen of the app open? */
    var open = false
    /** Is the lock screen showing an entry that is still on its way? Then the line stays, although the app is hidden. */
    var following = false

    private val road = net?.invoke(scope) ?: Net(scope).let { it to it }
    val line = Line(
        addresses, Session(db, safe, System::currentTimeMillis, db::store, ::newId, form), form, program, scope, road.first, road.second, System::currentTimeMillis, ::newId,
        seen = { open || following }, letters = letters,
        // The name of the mistake is enough. Its message could hold words of the shop.
        onError = { Log.w("typing1994", it.javaClass.simpleName) },
        // Nobody can turn this clock, and it counts on while the phone sleeps.
        steady = SystemClock::elapsedRealtime, signIn = SignIn(File(context.noBackupFilesDir, "sign-in")),
    )
    val phone = PhoneModel(line, form, program, scope, onSent = ::sent)

    /** On phones before Android 13 the app keeps the choice itself. */
    var language: String?
        get() = if (Build.VERSION.SDK_INT >= 33) context.getSystemService(LocaleManager::class.java).applicationLocales.takeIf { !it.isEmpty }?.get(0)?.toLanguageTag() else db.get("language")
        set(tag) {
            if (Build.VERSION.SDK_INT >= 33) context.getSystemService(LocaleManager::class.java).applicationLocales = tag?.let { LocaleList.forLanguageTags(it) } ?: LocaleList.getEmptyLocaleList()
            else if (tag == null) db.remove("language") else db.set("language", tag)
        }
    val words get() = Words(context.inLanguage(language))

    init {
        val network = context.getSystemService(ConnectivityManager::class.java)
        line.setOnline(network.activeNetwork != null)
        network.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(at: Network) { scope.launch { line.setOnline(true) } }
            override fun onLost(at: Network) { scope.launch { line.setOnline(false) } }
        })
    }

    init {
        scope.launch { line.news.distinctUntilChanged { a, b -> a.mine == b.mine && a.entries == b.entries && a.mayShow == b.mayShow && a.link == b.link }.collect { LiveUpdate.renew(context, this@Parts, it) } }
    }

    /** Called after a tap on Save. */
    fun sent(id: String) {
        if (!connected) return
        SendLater.plan(context)
        LiveUpdate.follow(context, id)
    }

    /** The shop at the server, then everything on this phone: entries, keys, drafts, waiting work and what the lock screen shows. */
    suspend fun deleteEverything(agreed: Leaving) {
        if (Leaving(agreed.stake, phone.writing).exceeds(agreed)) throw WouldLose(agreed.stake)
        line.deleteAccount(agreed.stake) {
            SendLater.cancel(context)
            LiveUpdate.clear(context)
        }
        // Nothing waits between the empty file and this. So an app that goes out of sight cannot write the form back.
        phone.forget()
    }
}

private fun newId() = UUID.randomUUID().toString()
