// The camera: a car number, a bar code, our own label on a record, or the invitation of another shop. The reader is inside the app and needs no Google service.
package typing1994

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.lifecycle.awaitInstance
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.util.concurrent.Executors
import kotlinx.coroutines.launch
import typing1994.logic.Ask as WhichBox
import typing1994.logic.BadVin
import typing1994.logic.Fill
import typing1994.logic.Join
import typing1994.logic.NoInvitation
import typing1994.logic.Now
import typing1994.logic.OpenRecord
import typing1994.logic.Scanned
import typing1994.logic.StrayInvitation
import typing1994.logic.scanned
import typing1994.logic.typedInvitation
import zxingcpp.BarcodeReader

@Composable
fun ScanScreen(now: Now, joins: Boolean, onBack: () -> Unit) {
    val context = LocalContext.current
    val parts = LocalParts.current
    val words = LocalWords.current
    val feel = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    var allowed by remember { mutableStateOf(context.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) }
    var refused by remember { mutableStateOf(false) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed = it; refused = !it }
    LaunchedEffect(Unit) { if (!allowed) ask.launch(Manifest.permission.CAMERA) }
    // The person may have changed it in the settings of the phone.
    LifecycleResumeEffect(Unit) { allowed = context.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED; onPauseOrDispose { } }
    var found by remember { mutableStateOf<Scanned?>(null) }
    var trouble by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var typed by rememberSaveable { mutableStateOf("") }
    val form = remember(words) { words.inWords(parts.form) }

    fun take(text: String, byHand: Boolean = false) {
        val open = found
        if (busy || open != null && open !is BadVin && open !is NoInvitation) return // The person decides about the last one first.
        val next = if (byHand) typedInvitation(text) else scanned(text, form, form.fields.filter { f -> parts.phone.fields.any { it.key == f.key } }, words.reader, parts.site, joins)
        if (next == open && !byHand) return
        found = next
        trouble = null
        feel.performHapticFeedback(if (next is BadVin || next is StrayInvitation || next is NoInvitation) HapticFeedbackType.Reject else HapticFeedbackType.Confirm)
        when (next) {
            is Fill -> { parts.phone.change(next.key, next.value); onBack() }
            is OpenRecord -> {
                busy = true
                scope.launch {
                    val row = try { parts.phone.find(next.key)?.find { it.row.key == next.key && it.row.formId == next.formId } } finally { busy = false }
                    if (row != null) { parts.phone.open(row); onBack() } else { trouble = words.t(if (parts.phone.trouble != null) R.string.didNotWork else R.string.findNone); parts.phone.trouble = null; found = null }
                }
            }
            else -> Unit
        }
    }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        if (allowed) parts.eye { take(it) }
        if (allowed && found == null) Aim(Modifier.align(Alignment.Center))
        Box(Modifier.statusBarsPadding()) { TopLine(words.t(if (joins) R.string.join else R.string.scan), onBack, Color.White) }
        val panel: (@Composable () -> Unit)? = when (val f = found) {
            is WhichBox -> ({ Which(f, onRetry = { found = null }) { key -> parts.phone.change(key, f.value); onBack() } })
            is BadVin -> ({ Say(f.value, Type.value); Say(words.t(R.string.scanWrong)) })
            StrayInvitation -> ({ Say(words.t(R.string.scanInvitation)); MainButton(words.t(R.string.buttonRetry)) { found = null } })
            NoInvitation -> ({ Say(words.t(R.string.scanNoInvitation)); if (joins) ByHand(typed, { typed = it }) { take(typed, byHand = true) } })
            is Join -> ({
                Joining(now, busy, trouble, onNo = { found = null; trouble = null }) { sendLoose, told ->
                    busy = true
                    scope.launch {
                        // When more would go than stood on the screen at this tap, the new numbers stand there now.
                        try { if (parts.phone.join(f.invitation, sendLoose, told)) onBack() }
                        catch (e: kotlinx.coroutines.CancellationException) { throw e }
                        catch (_: Exception) { trouble = words.t(R.string.joinFailed) }
                        finally { busy = false }
                    }
                }
            })
            else -> if (joins) ({
                if (refused && !allowed) CameraOff()
                ByHand(typed, { typed = it }) { take(typed, byHand = true) }
            }) else if (refused && !allowed) ({
                CameraOff()
            }) else trouble?.let { t -> ({ Say(t) }) }
        }
        if (panel != null) Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().clip(RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp)).background(LocalLook.current.paper).heightIn(max = 520.dp).verticalScroll(rememberScrollState()).footSpace().padding(20.dp).semantics { liveRegion = LiveRegionMode.Polite },
            Arrangement.spacedBy(12.dp),
        ) { panel() }
    }
}

@Composable
private fun CameraOff() {
    val context = LocalContext.current
    val words = LocalWords.current
    Say(words.t(R.string.cameraOff))
    SecondButton(words.t(R.string.phoneSettings), Modifier.fillMaxWidth()) { context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))) }
}

/** The code of an invitation, for a phone that cannot scan it. */
@Composable
private fun ByHand(typed: String, onChange: (String) -> Unit, onDone: () -> Unit) {
    val words = LocalWords.current
    val go = { if (typed.isNotBlank()) onDone() }
    Column {
        Say(words.t(R.string.code), Type.label, colour = LocalLook.current.muted)
        TextBox(typed, label = words.t(R.string.code), action = ImeAction.Go, keys = KeyboardType.Ascii, onDone = go, onChange = onChange)
    }
    MainButton(words.t(R.string.buttonJoin), enabled = typed.isNotBlank(), onClick = go)
}

/** A code that no box asks for clearly. The person says where it goes, and an entry in the box is never written over in silence. */
@Composable
private fun Which(ask: WhichBox, onRetry: () -> Unit, onBox: (String) -> Unit) {
    val words = LocalWords.current
    val draft = LocalParts.current.phone.draft
    Say(ask.value, Type.value)
    if (ask.fits.isEmpty()) {
        Say(words.t(R.string.scanNone))
        return MainButton(words.t(R.string.buttonRetry), onClick = onRetry)
    }
    Say(words.t(R.string.scanWhich), Type.button)
    Column(Modifier.fillMaxWidth()) { for (f in ask.fits) GoRow(f.label, draft.values[f.key]?.ifEmpty { null }) { onBox(f.key) } }
    SecondButton(words.t(R.string.buttonRetry), Modifier.fillMaxWidth(), onClick = onRetry)
}

@Composable
private fun Joining(now: Now, busy: Boolean, trouble: String?, onNo: () -> Unit, onYes: (sendLoose: Boolean, told: Leaving) -> Unit) {
    val words = LocalWords.current
    val look = LocalLook.current
    val loose = now.loose
    val goes = LocalParts.current.phone.leaving(now)
    var send by remember { mutableStateOf<Boolean?>(null) }
    Say(words.t(R.string.joinAsk), Type.answer)
    now.shopName?.let { Say(words.t(R.string.joinHint, it)) }
    Say(words.t(R.string.joinNew))
    Say(words.t(R.string.joinNameless))
    for (line in goes?.let { words.goes(it) }.orEmpty()) Say(line, colour = look.warn)
    if (loose > 0) {
        Say(words.t(R.string.looseAsk, loose))
        Pair { side ->
            for ((value, label) in listOf(true to R.string.yes, false to R.string.no)) Box(
                side.heightIn(min = 48.dp).clip(RoundedCornerShape(12.dp)).background(if (send == value) look.okSoft else look.line).selectableGroup().selectable(send == value, role = Role.RadioButton) { send = value }.padding(12.dp), Alignment.Center,
            ) { Say(words.t(label), if (send == value) Type.button else Type.value) }
        }
    }
    if (busy) Reading()
    // Null = the phone cannot count what would go. Then nobody goes anywhere.
    (trouble ?: words.t(R.string.didNotWork).takeIf { goes == null })?.let { Say(it, colour = look.stop) }
    MainButton(words.t(R.string.buttonJoin), enabled = !busy && goes != null && (loose == 0 || send != null)) { goes?.let { onYes(send == true, it) } }
    SecondButton(words.t(R.string.back), Modifier.fillMaxWidth(), !busy, onClick = onNo)
}

/** Four corners that say where to hold the code. */
@Composable
private fun Aim(modifier: Modifier) = Canvas(modifier.fillMaxWidth(0.8f).heightIn(min = 180.dp, max = 180.dp)) {
    val long = 26.dp.toPx()
    val wide = 4.dp.toPx()
    for (x in listOf(0f, size.width)) for (y in listOf(0f, size.height)) {
        drawLine(Color.White, Offset(x, y), Offset(if (x == 0f) long else x - long, y), wide, StrokeCap.Square)
        drawLine(Color.White, Offset(x, y), Offset(x, if (y == 0f) long else y - long), wide, StrokeCap.Square)
    }
}

@Composable
internal fun Camera(onText: (String) -> Unit) {
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val told by rememberUpdatedState(onText)
    val view = remember { PreviewView(context) }
    val worker = remember { Executors.newSingleThreadExecutor() }
    DisposableEffect(Unit) { onDispose { worker.shutdown() } }
    LaunchedEffect(owner) {
        val cameras = ProcessCameraProvider.awaitInstance(context)
        val camera = if (cameras.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA)) CameraSelector.DEFAULT_BACK_CAMERA else return@LaunchedEffect
        val reader = codeReader()
        val pictures = ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
        pictures.setAnalyzer(worker) { image ->
            val text = image.use { reader.read(it) }.firstOrNull()?.text
            if (!text.isNullOrBlank()) view.post { told(text) }
        }
        cameras.unbindAll()
        cameras.bindToLifecycle(owner, camera, Preview.Builder().build().also { it.surfaceProvider = view.surfaceProvider }, pictures)
        try { kotlinx.coroutines.awaitCancellation() } finally { cameras.unbindAll() }
    }
    AndroidView({ view }, Modifier.fillMaxSize())
}

/** The kinds of codes on car doors, on shelves and on our own labels. Fewer kinds read faster and wrong less often. */
internal fun codeReader() = BarcodeReader(
    BarcodeReader.Options(
        formats = setOf(BarcodeReader.Format.CODE_39, BarcodeReader.Format.CODE_128, BarcodeReader.Format.EAN_13, BarcodeReader.Format.EAN_8, BarcodeReader.Format.UPC_A, BarcodeReader.Format.UPC_E, BarcodeReader.Format.ITF, BarcodeReader.Format.DATA_MATRIX, BarcodeReader.Format.QR_CODE),
        tryHarder = true, tryRotate = true, tryInvert = true, tryDownscale = true,
    ),
)
