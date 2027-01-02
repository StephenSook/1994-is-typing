package typing1994

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.PredictiveBackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlin.coroutines.cancellation.CancellationException

enum class Page { Form, Scan, Join, Find, Paste, History, Settings, Language, Licences, Glass }

class MainActivity : ComponentActivity() {
    override fun attachBaseContext(base: Context) = super.attachBaseContext(base.inLanguage(base.parts.language))

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        // The picture among the last apps would show the words of a customer to whoever holds the phone.
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false)
        if (savedInstanceState == null) opened(intent)
        val words = Words(this)
        parts.phone.readAs(words.reader)
        setContent { Paper(words, parts) { Pages() } }
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); opened(intent) }
    private fun opened(intent: Intent?) { LiveUpdate.asked(intent)?.let { id -> if (parts.line.news.value.mine.any { it.id == id }) parts.phone.show(id) } }

    override fun onStart() {
        super.onStart()
        parts.open = true
        LiveUpdate.seen(this)
        // First the book of now, and only then the question what an undo would take from it.
        parts.line.look()
        parts.line.inFront(true)
    }

    override fun onStop() {
        super.onStop()
        parts.open = false
        parts.line.inFront(false)
        parts.phone.hold()
        parts.line.look()
        if (parts.connected && parts.line.news.value.unanswered > 0) SendLater.plan(this)
    }
}

@Composable
fun Pages() {
    val parts = LocalParts.current
    val now by parts.line.news.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val stack = rememberSaveable(saver = listSaver({ it.map(Page::name) }, { it.map(Page::valueOf).toMutableStateList() })) { mutableStateListOf(Page.Form) }
    val page = stack.last()
    val go: (Page) -> Unit = { stack += it }
    val back: () -> Unit = { if (stack.size > 1) stack.removeAt(stack.lastIndex) }
    // The question of the phone would stand over the old screen while it types, and over Saved. So it comes when the first saved entry is left, and only once.
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { given -> if (given) parts.phone.shown?.let { LiveUpdate.follow(context, it) } }
    LaunchedEffect(parts.phone.finished) {
        if (parts.phone.finished > 0 && Build.VERSION.SDK_INT >= 33 && parts.connected && parts.db.get(ASKED) == null && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            parts.db.set(ASKED, "1")
            ask.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    val glass = page == Page.Form && parts.phone.shown?.let { id -> now.screen != null && now.state(id) == typing1994.contract.JobState.Typing } == true
    val dark = isSystemInDarkTheme()
    val view = LocalView.current
    if (!view.isInEditMode) SideEffect {
        (context as? android.app.Activity)?.window?.let { WindowCompat.getInsetsController(it, view).isAppearanceLightStatusBars = !(dark || glass || page == Page.Scan || page == Page.Join || page == Page.Glass) }
    }

    // Back from an entry leads to the open form. The entry goes on by itself.
    BackHandler(page == Page.Form && parts.phone.shown != null) { parts.phone.another() }
    val kept = rememberSaveableStateHolder()
    val pull = remember { Animatable(0f) }
    PredictiveBackHandler(stack.size > 1) { progress ->
        try {
            progress.collect { pull.snapTo(it.progress) }
            back()
            pull.snapTo(0f)
        } catch (e: CancellationException) {
            pull.snapTo(0f)
            throw e
        }
    }
    Box(Modifier.fillMaxSize().background(LocalLook.current.paper)) {
        AnimatedContent(page, transitionSpec = { fadeIn(tween(160)) togetherWith fadeOut(tween(100)) }, label = "page") { at ->
            Box(Modifier.fillMaxSize().graphicsLayer {
                if (at != page || pull.value == 0f) return@graphicsLayer
                val s = 1f - 0.08f * pull.value
                scaleX = s; scaleY = s
                clip = true
                shape = RoundedCornerShape((28 * pull.value).dp)
            }) {
                when (at) {
                    // It stays as it was while another screen is open: the same boxes, at the same place.
                    Page.Form -> kept.SaveableStateProvider(at) { FormScreen(now, go) }
                    Page.Scan, Page.Join -> ScanScreen(now, joins = at == Page.Join) { while (stack.size > 1) stack.removeAt(stack.lastIndex) }
                    Page.Find -> FindScreen(now, back)
                    Page.Paste -> PasteScreen(back)
                    Page.History -> HistoryScreen(now, back)
                    Page.Settings -> SettingsScreen(now, go, back)
                    Page.Language -> LanguageScreen(back)
                    Page.Licences -> LicencesScreen(back)
                    Page.Glass -> GlassPage(now, back)
                }
            }
        }
    }
}

private const val ASKED = "asked_notes"
private fun <T> List<T>.toMutableStateList() = mutableStateListOf<T>().also { it.addAll(this) }
