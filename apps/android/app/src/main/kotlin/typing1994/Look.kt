// Look A on Android: white and quiet, one main button, the yellow of the line and the blue of 1994. The dark one is its own set of colours.
package typing1994

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.selection.LocalTextSelectionColors
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.material.ripple.createRippleModifierNode
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorProducer
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.changedToUp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.Hyphens
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import typing1994.logic.ReadFirst

@Immutable class Look(
    val paper: Color, val text: Color, val muted: Color, val line: Color, val fieldLine: Color,
    val action: Color, val main: Color, val onMain: Color,
    val ok: Color, val okSoft: Color, val warn: Color, val warnSoft: Color, val stop: Color, val stopSoft: Color,
) {
    /** These are the same by day and by night: the line between the two computers, and the old one itself. */
    val yellow = Color(0xFFFFE23D)
    val onYellow = Color(0xFF1C1E1B)
    val blue = Color(0xFF0000AA)
}

private val DAY = Look(
    paper = Color(0xFFFFFFFF), text = Color(0xFF1C1E1B), muted = Color(0xFF565B53), line = Color(0xFFDFE2DC), fieldLine = Color(0xFF7D8279),
    action = Color(0xFF0B5D4B), main = Color(0xFF0B5D4B), onMain = Color(0xFFFFFFFF),
    ok = Color(0xFF0B5D4B), okSoft = Color(0xFFE2F1EB), warn = Color(0xFF7A4A00), warnSoft = Color(0xFFFFF1D6), stop = Color(0xFF9B1C1C), stopSoft = Color(0xFFFDE8E6),
)
private val NIGHT = Look(
    paper = Color(0xFF121411), text = Color(0xFFECEEE8), muted = Color(0xFFA9AFA4), line = Color(0xFF2C302A), fieldLine = Color(0xFF7D8279),
    action = Color(0xFF86D6BD), main = Color(0xFF86D6BD), onMain = Color(0xFF06281F),
    ok = Color(0xFF86D6BD), okSoft = Color(0xFF14302A), warn = Color(0xFFF2C879), warnSoft = Color(0xFF352A12), stop = Color(0xFFFFB3AA), stopSoft = Color(0xFF3D1D1A),
)

val LocalLook = staticCompositionLocalOf { DAY }
val LocalWords = staticCompositionLocalOf<Words> { error("no words") }
val LocalParts = staticCompositionLocalOf<Parts> { error("no app") }

private fun weight(n: Int) = Font(R.font.instrument_sans, FontWeight(n), variationSettings = FontVariation.Settings(FontVariation.weight(n)))
private val SANS = FontFamily(weight(450), weight(500), weight(560), weight(640))

private fun style(size: Int, line: Int, weight: Int, spacing: Float = 0f) = TextStyle(
    fontFamily = SANS, fontWeight = FontWeight(weight), fontSize = size.sp, lineHeight = line.sp, letterSpacing = spacing.em, textDirection = TextDirection.Content,
    lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
)
object Type {
    val title = style(26, 32, 640, -0.022f)
    val answer = style(24, 28, 640, -0.02f)
    val body = style(17, 22, 450)
    val value = style(17, 22, 500)
    val label = style(15, 20, 450).copy(hyphens = Hyphens.Auto)
    val button = style(17, 22, 640)
    val small = style(13, 18, 450)
}

@Composable
fun Paper(words: Words, parts: Parts, content: @Composable () -> Unit) {
    val look = if (isSystemInDarkTheme()) NIGHT else DAY
    CompositionLocalProvider(
        LocalLook provides look, LocalWords provides words, LocalParts provides parts,
        LocalIndication provides remember(look) { Press(look.text) },
        LocalTextSelectionColors provides TextSelectionColors(look.action, look.action.copy(alpha = 0.25f)),
        content = content,
    )
}

private class Press(private val colour: Color) : androidx.compose.foundation.IndicationNodeFactory {
    override fun create(interactionSource: androidx.compose.foundation.interaction.InteractionSource) = createRippleModifierNode(
        interactionSource, bounded = true, radius = Dp.Unspecified, color = ColorProducer { colour }, rippleAlpha = { androidx.compose.material.ripple.RippleAlpha(0.16f, 0.16f, 0.08f, 0.12f) },
    )
    override fun equals(other: Any?) = other is Press && other.colour == colour
    override fun hashCode() = colour.hashCode()
}

@Composable
fun Say(text: String, style: TextStyle = Type.body, modifier: Modifier = Modifier, colour: Color = LocalLook.current.text, centred: Boolean = false, lines: Int = Int.MAX_VALUE) =
    BasicText(text, modifier, style.copy(color = colour, textAlign = if (centred) TextAlign.Center else side()), maxLines = lines, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)

/** A text stands on the side where the reader starts, also a name in Latin letters on a Hebrew screen. */
@Composable fun side() = if (LocalLayoutDirection.current == LayoutDirection.Rtl) TextAlign.Right else TextAlign.Left

// ---------- buttons ----------

private val ROUND = RoundedCornerShape(14.dp)

@Composable
fun MainButton(label: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    val look = LocalLook.current
    Box(
        modifier.fillMaxWidth().defaultMinSize(minHeight = 56.dp).clip(ROUND).background(if (enabled) look.main else look.line).startsWhen(enabled).clickable(enabled, role = Role.Button, onClick = onClick).padding(horizontal = 16.dp, vertical = 12.dp),
        Alignment.Center,
    ) { Say(label, Type.button, colour = if (enabled) look.onMain else look.muted, centred = true) }
}

@Composable
fun SecondButton(label: String, modifier: Modifier = Modifier, enabled: Boolean = true, colour: Color = LocalLook.current.text, onClick: () -> Unit) {
    val look = LocalLook.current
    Box(
        modifier.defaultMinSize(minHeight = 56.dp).clip(ROUND).background(look.paper).border(BorderStroke(1.dp, look.fieldLine), ROUND).startsWhen(enabled).clickable(enabled, role = Role.Button, onClick = onClick).padding(horizontal = 14.dp, vertical = 12.dp),
        Alignment.Center,
    ) { Say(label, Type.button, colour = if (enabled) colour else look.muted, centred = true) }
}

/** A finger that went down while the button was off does not tap it, also when the button goes on before the finger is up. Scrolling stays as it is. */
@Composable
private fun Modifier.startsWhen(enabled: Boolean): Modifier {
    val on by rememberUpdatedState(enabled)
    return pointerInput(Unit) {
        awaitEachGesture {
            awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
            if (on) return@awaitEachGesture
            do {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                event.changes.forEach { if (it.changedToUp()) it.consume() }
            } while (event.changes.any { it.pressed })
        }
    }
}
/**
 * Could the person read this question? Every button that types something again, puts it back or deletes it waits for this. Until then it is
 * switched off, so a touch that began too early does nothing, also when the finger stays down. Another `what` is another question.
 */
@Composable
fun canRead(what: Any): Boolean {
    var ripe by remember(what) { mutableStateOf(false) }
    LaunchedEffect(what) {
        val first = ReadFirst()
        while (!first.ripe) withFrameNanos(first::drawn)
        ripe = true
    }
    return ripe
}

/** Two answers beside each other. With large letters they stand under each other. */
@Composable
fun Pair(content: @Composable (Modifier) -> Unit) {
    if (bigLetters()) androidx.compose.foundation.layout.Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) { content(Modifier.fillMaxWidth()) }
    else Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) { val scope: RowScope = this; with(scope) { content(Modifier.weight(1f)) } }
}

@Composable
fun QuietButton(label: String, modifier: Modifier = Modifier, enabled: Boolean = true, mark: ImageVector? = null, onClick: () -> Unit) {
    val look = LocalLook.current
    Row(
        // The words stand on the edge of the screen's text, and only the touch goes further.
        modifier.offset(x = (-10).dp).defaultMinSize(minHeight = 48.dp).clip(RoundedCornerShape(8.dp)).startsWhen(enabled).clickable(enabled, role = Role.Button, onClick = onClick).padding(horizontal = 10.dp, vertical = 8.dp),
        Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
    ) {
        Say(label, style(16, 22, 560), colour = if (enabled) look.action else look.muted)
        if (mark != null) Mark(mark, 14.dp, look.action)
    }
}

/** The room that the words of a quiet button take. */
@Composable fun QuietWords(label: String) = Box(Modifier.defaultMinSize(minHeight = 48.dp).padding(horizontal = 10.dp, vertical = 8.dp)) { Say(label, style(16, 22, 560)) }

@Composable
fun MarkButton(mark: ImageVector, label: String, modifier: Modifier = Modifier, colour: Color = LocalLook.current.text, onClick: () -> Unit) =
    Box(modifier.size(48.dp).clip(RoundedCornerShape(24.dp)).clickable(onClickLabel = null, role = Role.Button, onClick = onClick), Alignment.Center) { Mark(mark, 24.dp, colour, label) }

@Composable fun bigLetters(): Boolean = LocalDensity.current.fontScale > 1.4f

// ---------- small marks, drawn here ----------

@Composable
fun Mark(mark: ImageVector, size: Dp, colour: Color = LocalLook.current.text, label: String? = null) =
    Image(rememberVectorPainter(mark), label, Modifier.size(size * LocalDensity.current.fontScale.coerceIn(1f, 1.6f)), colorFilter = ColorFilter.tint(colour))

private fun mark(box: Float, width: Float, turns: Boolean = false, vararg paths: String): ImageVector =
    ImageVector.Builder(defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = box, viewportHeight = box, autoMirror = turns).apply {
        for (d in paths) addPath(addPathNodes(d), stroke = SolidColor(Color.Black), strokeLineWidth = width, strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round)
    }.build()

object Marks {
    val tick = mark(22f, 2.6f, false, "M4 11.8 8.9 16.6 18 6")
    val cross = mark(22f, 2.6f, false, "M5.5 5.5 16.5 16.5M16.5 5.5 5.5 16.5")
    val down = mark(14f, 2.2f, false, "M2.5 5 7 9.5 11.5 5")
    val up = mark(14f, 2.2f, false, "M2.5 9 7 4.5 11.5 9")
    val on = mark(14f, 2f, true, "M5 2.5 9.5 7 5 11.5")
    val back = mark(24f, 2.2f, true, "M20 12H4.5M11 5 4 12l7 7")
    val scan = mark(24f, 2.1f, false, "M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8M16 3h2.5A2.5 2.5 0 0 1 21 5.500V8M21 16v2.500A2.500 2.500 0 0 1 18.500 21H16M8 21H5.500A2.500 2.500 0 0 1 3 18.500V16M7.500 8v8M11 8v8M13.800 8v8M16.800 8v8")
    val noSignal: ImageVector = ImageVector.Builder(defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 22f, viewportHeight = 22f).apply {
        addPath(addPathNodes("M2 15h3.4v4.5H2zM7 11.4h3.4v8.100H7zM12 7.600h3.400v11.900H12zM17 3.800h3.400v15.700H17z"), fill = SolidColor(Color.Black), fillAlpha = 0.45f)
        addPath(addPathNodes("M3 1.400 21 19.400l-1.800 1.800L1.200 3.200z"), fill = SolidColor(Color.Black))
    }.build()
}
