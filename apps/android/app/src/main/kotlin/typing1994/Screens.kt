// The quiet screens behind "More": find a record, a pasted message, my last entries, the settings.
package typing1994

import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import java.util.Locale
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import typing1994.contract.JobKind
import typing1994.logic.Found
import typing1994.logic.Link
import typing1994.logic.Now

@Composable
fun TopLine(title: String, onBack: () -> Unit, colour: Color = LocalLook.current.text) = Row(Modifier.fillMaxWidth().padding(start = 6.dp, end = 20.dp, top = 6.dp, bottom = 6.dp).defaultMinSize(minHeight = 56.dp), Arrangement.spacedBy(6.dp), Alignment.CenterVertically) {
    MarkButton(Marks.back, LocalWords.current.t(R.string.back), colour = colour, onClick = onBack)
    Say(title, Type.title, Modifier.weight(1f).semantics { heading() }, colour)
}

@Composable
private fun Screen(title: String, onBack: () -> Unit, content: @Composable ColumnScope.() -> Unit) = Column(
    Modifier.fillMaxSize().background(LocalLook.current.paper).windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)),
) {
    TopLine(title, onBack)
    Line()
    Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).footSpace()) { content() }
}

@Composable
fun FindScreen(now: Now, onBack: () -> Unit) {
    val parts = LocalParts.current
    val words = LocalWords.current
    val scope = rememberCoroutineScope()
    val focus = remember { FocusRequester() }
    val keyboard = LocalFocusManager.current
    var query by rememberSaveable { mutableStateOf("") }
    val search = remember { Search(parts.line, scope) }
    // The box that names a record: the first one that must be filled in.
    val name = (parts.phone.fields.find { it.box.required } ?: parts.phone.fields.first()).key
    val rows = search.rows
    Screen(words.t(R.string.find), onBack) {
        // The records are in the shop. Without a way there the screen says so and asks for nothing.
        if (now.link == Link.Off) return@Screen Say(words.t(R.string.notConnected), modifier = Modifier.padding(20.dp), colour = LocalLook.current.muted)
        LaunchedEffect(Unit) { focus.requestFocus() }
        Column(Modifier.padding(horizontal = 20.dp, vertical = 14.dp), Arrangement.spacedBy(14.dp)) {
            Column {
                Say(words.t(R.string.findLabel), Type.label, colour = LocalLook.current.muted)
                TextBox(query, Modifier.focusRequester(focus), words.t(R.string.findLabel), action = ImeAction.Search, onDone = { if (!search.busy) { keyboard.clearFocus(); search.look(query) } }, onChange = { query = it })
            }
            if (search.busy) Reading()
            val why = if ((search.stood || rows != null || search.trouble != null) && !now.mayShow) words.hidden(now, search.stood || rows?.isNotEmpty() == true) else null
            if (why != null) Say(why, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }, colour = LocalLook.current.muted)
            else if (rows?.isEmpty() == true) Say(words.t(R.string.findNone), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }, colour = LocalLook.current.muted)
            else search.trouble?.let { Say(words.t(sayOf(it)), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }, colour = LocalLook.current.stop) }
        }
        // The shop is over, or the rights of this person changed. What was found is not theirs to see any more.
        LaunchedEffect(now.turn, now.mayShow) { search.again() }
        rows.orEmpty().filter(now::shows).take(20).forEach { found -> GoRow(found.row.values[name] ?: found.row.key, found.row.key) { parts.phone.open(found); onBack() } }
    }
}

@Composable
fun PasteScreen(onBack: () -> Unit) {
    val parts = LocalParts.current
    val words = LocalWords.current
    val look = LocalLook.current
    val focus = remember { FocusRequester() }
    val text = rememberTextFieldState()
    LaunchedEffect(Unit) { focus.requestFocus() }
    Screen(words.t(R.string.buttonPaste), onBack) {
        Column(Modifier.padding(20.dp), Arrangement.spacedBy(12.dp)) {
            Say(words.t(R.string.pasteLabel), Type.label, colour = look.muted)
            BasicTextField(
                text, Modifier.fillMaxWidth().focusRequester(focus).semantics { contentDescription = words.t(R.string.pasteLabel) }, textStyle = Type.value.copy(color = look.text, textAlign = side()), cursorBrush = SolidColor(look.action), lineLimits = TextFieldLineLimits.MultiLine(minHeightInLines = 5),
                keyboardOptions = KeyboardOptions(autoCorrectEnabled = false),
                decorator = { inner -> Box(Modifier.fillMaxWidth().border(1.dp, look.fieldLine, RoundedCornerShape(12.dp)).padding(14.dp)) { inner() } },
            )
            MainButton(words.t(R.string.buttonFill), enabled = text.text.isNotBlank()) { parts.phone.paste(text.text.toString(), words.reader); onBack() }
        }
    }
}

/** My last entries, each with its state as it is now. A tap opens it again. */
@Composable
fun HistoryScreen(now: Now, onBack: () -> Unit) {
    val parts = LocalParts.current
    val words = LocalWords.current
    Screen(words.t(R.string.lastJobs), onBack) {
        if (now.mine.isEmpty()) Say(words.t(R.string.nothing), modifier = Modifier.padding(20.dp), colour = LocalLook.current.muted)
        for (m in now.mine) key(m.id) {
            // Whoever sees a row sees how it stands now, so the shop is asked about it.
            DisposableEffect(m.id) { parts.line.shows(m.id, true); onDispose { parts.line.shows(m.id, false) } }
            val name = m.values.values.firstOrNull { it.isNotEmpty() } ?: words.t(if (m.kind == JobKind.Undo) R.string.buttonUndo else R.string.editing)
            GoRow(name, words.told(now, m.id, parts.program).let { it.was ?: it.title }) { parts.phone.show(m.id); onBack() }
        }
    }
}

@Composable
fun SettingsScreen(now: Now, onGo: (Page) -> Unit, onBack: () -> Unit) {
    val parts = LocalParts.current
    val words = LocalWords.current
    val look = LocalLook.current
    val scope = rememberCoroutineScope()
    var asked by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    // Null = the phone cannot count what would go. Then nothing is deleted.
    val goes = parts.phone.everything(now)
    Screen(words.t(R.string.settings), onBack) {
        GoRow(words.t(R.string.language), ownName(words.locale)) { onGo(Page.Language) }
        if (parts.connected) GoRow(words.t(R.string.join)) { onGo(Page.Join) }
        GoRow(words.t(R.string.licences)) { onGo(Page.Licences) }
        if (!asked) return@Screen GoRow(words.t(R.string.deleteAll), colour = look.stop, mark = null) { asked = true }
        val ripe = canRead(goes ?: "nothing")
        Column(Modifier.fillMaxWidth().background(look.stopSoft).padding(20.dp), Arrangement.spacedBy(12.dp)) {
            Say(words.t(R.string.deleteAsk), Type.answer, colour = look.stop)
            Say(words.t(R.string.deleteHint))
            for (line in goes?.let { words.goes(it) }.orEmpty()) Say(line)
            if (parts.phone.trouble != null || goes == null) Say(words.t(R.string.didNotWork), Type.label, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, look.stop)
            Pair { side ->
                SecondButton(words.t(R.string.buttonKeep), side, !busy) { asked = false }
                SecondButton(words.t(R.string.buttonDelete), side, !busy && goes != null && ripe, look.stop) {
                    busy = true
                    scope.launch { try { if (parts.phone.run { parts.deleteEverything(checkNotNull(goes)); true } == true) onBack() } finally { busy = false } }
                }
            }
        }
    }
}

/** The notices of the packages and the letters in this app. The build writes them. They are in English, whatever the app speaks. */
@Composable
fun LicencesScreen(onBack: () -> Unit) {
    val assets = LocalContext.current.assets
    val parts = remember { assets.open("licences.txt").bufferedReader().use { it.readText() }.split("\n\n") }
    Screen(LocalWords.current.t(R.string.licences), onBack) {
        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
            Column(Modifier.fillMaxWidth().padding(20.dp), Arrangement.spacedBy(12.dp)) { for (part in parts) Say(part, Type.label) }
        }
    }
}

/** The name of a language in that language, so that everybody finds their own. */
private fun ownName(locale: Locale) = locale.getDisplayName(locale).replaceFirstChar { it.uppercase(locale) }

@Composable
fun LanguageScreen(onBack: () -> Unit) {
    val parts = LocalParts.current
    val words = LocalWords.current
    val activity = LocalActivity.current
    Screen(words.t(R.string.language), onBack) {
        for (tag in LANGUAGES) {
            val locale = Locale.forLanguageTag(tag)
            val chosen = locale.language == words.locale.language
            Row(Modifier.fillMaxWidth().selectable(chosen, role = Role.RadioButton) { parts.language = tag; onBack(); if (android.os.Build.VERSION.SDK_INT < 33) activity?.recreate() }.defaultMinSize(minHeight = 56.dp).padding(horizontal = 20.dp, vertical = 8.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                Say(ownName(locale), if (chosen) Type.button else Type.value)
                if (chosen) Mark(Marks.tick, 22.dp, LocalLook.current.ok)
            }
            Line()
        }
    }
}
