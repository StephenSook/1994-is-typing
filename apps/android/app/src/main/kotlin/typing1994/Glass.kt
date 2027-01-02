// The live old screen: a small picture beside the title, a strip that follows the box being typed, and the whole screen large. It is only to look at.
package typing1994

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.rememberTransformableState
import androidx.compose.foundation.gestures.transformable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt
import typing1994.logic.Now
import typing1994.logic.OldScreen

/** The old screen beside the name of the form. Null = there is no picture now. Then its place stands there dark, so that nothing beside it moves when one comes. */
@Composable
fun SmallGlass(screen: OldScreen?, onOpen: () -> Unit) {
    if (screen == null) return Box(Modifier.size(80.dp, 56.dp), Alignment.Center) { Box(Modifier.size(78.dp, 50.dp).clip(RoundedCornerShape(3.dp)).background(Color.Black)) }
    val parts = LocalParts.current
    val image = remember(screen) { picture(screen, parts.letters, parts.dots[0]) }
    val label = LocalWords.current.t(R.string.windowProgram)
    Box(Modifier.size(80.dp, 56.dp).clip(RoundedCornerShape(6.dp)).clickable(role = Role.Button, onClick = onOpen), Alignment.Center) {
        Image(image, label, Modifier.size(78.dp, 50.dp).border(1.dp, LocalLook.current.fieldLine, RoundedCornerShape(3.dp)).clip(RoundedCornerShape(3.dp)), contentScale = ContentScale.FillBounds, filterQuality = FilterQuality.High)
    }
}

/** A window of about 46 letters on the old screen. It goes with the box, and the box has the yellow of the row below. */
@Composable
fun GlassStrip(screen: OldScreen, box: List<Int>?, rows: Int, onOpen: () -> Unit) {
    val parts = LocalParts.current
    val image = remember(screen) { picture(screen, parts.letters, parts.dots[0]) }
    val label = LocalWords.current.t(R.string.windowProgram)
    val yellow = LocalLook.current.yellow
    var last by remember { mutableStateOf(box) }
    if (box != null) last = box
    BoxWithConstraints(Modifier.fillMaxWidth().background(Color.Black).clickable(role = Role.Button, onClickLabel = label, onClick = onOpen).semantics { contentDescription = label }) {
        val times = maxOf(1, (constraints.maxWidth / 46f / 8f).roundToInt())
        val cell = 8 * times
        val seen = constraints.maxWidth / cell.toFloat()
        val inBox = last?.let { it[0] == screen.cursorRow } == true
        val left = ((if (inBox) screen.cursorCol else last?.get(1) ?: 0) - seen * 0.75f).coerceIn(0f, maxOf(0f, screen.cols - seen))
        val top = ((last?.get(0) ?: 0) - rows / 2f + 0.5f).coerceIn(0f, maxOf(0f, screen.rows - rows.toFloat()))
        val x by animateFloatAsState(left, tween(260), label = "x")
        val y by animateFloatAsState(top, tween(260), label = "y")
        Canvas(Modifier.fillMaxWidth().height(with(LocalDensity.current) { (rows * 2 * cell).toDp() }).clipToBounds()) {
            val dx = -(x * cell).roundToInt()
            val dy = -(y * 2 * cell).roundToInt()
            drawImage(image, dstOffset = IntOffset(dx, dy), dstSize = IntSize(image.width * times, image.height * times), filterQuality = FilterQuality.None)
            if (box != null) {
                val pad = 2.dp.toPx()
                drawRect(yellow, Offset(dx + box[1] * cell - pad, dy + box[0] * 2f * cell - pad), Size(box[2] * cell + 2 * pad, 2f * cell + 2 * pad), style = Stroke(2.5.dp.toPx()))
            }
        }
    }
}

/** The whole old screen. Two fingers or a double tap make it larger. */
@Composable
fun GlassPage(now: Now, onBack: () -> Unit) {
    val screen = now.screen
    val parts = LocalParts.current
    val words = LocalWords.current
    var zoom by remember { mutableFloatStateOf(1f) }
    var shift by remember { mutableStateOf(Offset.Zero) }
    Column(Modifier.fillMaxSize().background(Color.Black).safeDrawingPadding()) {
        TopLine(words.t(R.string.windowProgram), onBack, Color.White)
        if (screen == null) {
            if (!now.mayShow || !now.hasLine) words.hidden(now, stood = false)?.let { Say(it, Type.body, Modifier.padding(16.dp), Color.White) }
            return@Column
        }
        val image = remember(screen) { picture(screen, parts.letters, parts.dots[2]) }
        // What the old computer shows, line by line, for everybody who hears the screen.
        val spoken = remember(screen) { (0 until screen.rows).map { parts.letters.text(screen, it, 0, screen.cols).trim() }.filter { l -> l.any(Char::isLetterOrDigit) }.joinToString("\n") }
        BoxWithConstraints(Modifier.fillMaxSize().clipToBounds(), Alignment.Center) {
            val ratio = image.width / image.height.toFloat()
            val wide = minOf(maxWidth, maxHeight * ratio)
            val limit = with(LocalDensity.current) { Offset(wide.toPx(), (wide / ratio).toPx()) }
            fun kept(o: Offset, z: Float) = Offset(o.x.coerceIn(-limit.x * (z - 1) / 2, limit.x * (z - 1) / 2), o.y.coerceIn(-limit.y * (z - 1) / 2, limit.y * (z - 1) / 2))
            val fingers = rememberTransformableState { _, change, pan, _ -> zoom = (zoom * change).coerceIn(1f, 5f); shift = kept(shift + pan, zoom) }
            Image(
                image, spoken,
                Modifier.width(wide).height(wide / ratio).transformable(fingers)
                    .pointerInput(Unit) { detectTapGestures(onDoubleTap = { at -> if (zoom > 1f) { zoom = 1f; shift = Offset.Zero } else { zoom = 2.5f; shift = kept((Offset(size.width / 2f, size.height / 2f) - at) * 2.5f, 2.5f) } }) }
                    .graphicsLayer { scaleX = zoom; scaleY = zoom; translationX = shift.x; translationY = shift.y },
                contentScale = ContentScale.FillBounds, filterQuality = FilterQuality.Medium,
            )
        }
    }
}
