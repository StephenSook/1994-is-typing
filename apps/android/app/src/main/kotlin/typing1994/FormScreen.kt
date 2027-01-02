// The phone's main screen: a short form, and after Save the same rows with the answer under them.
package typing1994

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties
import typing1994.contract.BoxPhase
import typing1994.contract.Field
import typing1994.contract.FieldKind
import typing1994.contract.Form
import typing1994.contract.JobState
import typing1994.logic.Checked
import typing1994.logic.Keys
import typing1994.logic.Link
import typing1994.logic.Mine
import typing1994.logic.Now
import typing1994.logic.Say
import typing1994.logic.Wrong
import typing1994.logic.checkAll
import typing1994.logic.dateTyped
import typing1994.logic.fieldsFor
import typing1994.logic.firstBoxes
import typing1994.logic.keysFor
import typing1994.logic.latinDigits
import typing1994.logic.replaceAt
import typing1994.logic.stillToCome
import typing1994.logic.twinOf
import typing1994.logic.yesOrNo

@Composable
fun FormScreen(now: Now, onGo: (Page) -> Unit) {
    val parts = LocalParts.current
    val words = LocalWords.current
    val look = LocalLook.current
    val phone = parts.phone
    val form = remember(words) { words.inWords(parts.form) }
    val fields = remember(form) { fieldsFor(form, typing1994.contract.Role.Guest) }
    val entry = phone.shown?.let { id -> now.mine.find { it.id == id } }
    val screen = now.screen
    val told = entry?.let { words.told(now, it.id, parts.program) }
    // Nobody types while the power is off, so no row is lit then.
    val lit = now.box?.takeIf { entry != null && it.first == entry.id && told?.say != Say.PowerCut }?.second
    val glass = screen != null && entry != null && now.state(entry.id) == JobState.Typing
    // The place of the old screen comes and goes only with something that the person did. So no picture pushes what a finger is on the way to.
    var place by remember(phone.shown, now.shopId) { mutableStateOf(now.awaitsScreen) }
    // A shop that was over goes on only because the person opened it again.
    LaunchedEffect(now.link == Link.Ended) { if (now.link != Link.Ended) place = now.awaitsScreen }
    val scroll = rememberScrollState()

    BoxWithConstraints(Modifier.fillMaxSize().background(look.paper)) {
        // Large letters, a phone on its side: then the answer moves with the rows, so that nothing is squeezed.
        val loose = bigLetters() || maxHeight < 480.dp
        val tall = maxHeight
        // The answer is what the person waits for, so it is always in view.
        LaunchedEffect(told?.say, entry?.id, loose) { scroll.animateScrollTo(if (loose && entry != null) Int.MAX_VALUE else 0) }
        val sides = WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal)
        val head: @Composable () -> Unit = {
            Row(Modifier.fillMaxWidth().windowInsetsPadding(sides).padding(start = 20.dp, end = if (place && !glass) 19.dp else 8.dp, top = 10.dp, bottom = 6.dp).defaultMinSize(minHeight = 56.dp), Arrangement.spacedBy(4.dp), Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Say(if ((entry?.row ?: phone.draft.row) != null) words.t(R.string.editing) else form.name, Type.title, Modifier.semantics { heading() })
                    if (now.joined) now.shopName?.let { Say(words.t(R.string.joinedShop, it), Type.label, colour = look.action) }
                    words.draft?.let { Say(it, Type.small, colour = look.muted) }
                }
                if (entry == null) MarkButton(Marks.scan, words.t(R.string.scan)) { onGo(Page.Scan) }
                if (place && !glass) SmallGlass(screen) { onGo(Page.Glass) }
            }
        }
        val written = entry?.let(phone::words).orEmpty()
        val rows: @Composable ColumnScope.() -> Unit = {
            if (entry == null) OpenForm(form, if (phone.draft.isBare) fields.filter { it.key in phone.draft.values } else fields, onGo)
            else for (f in fields) written[f.key]?.takeIf { it.isNotEmpty() }?.let { value ->
                SentRow(f, form, value, now.phases(entry.id)[f.key], if (lit == f.key) now.typed.orEmpty() else null, writtenAs(now, entry, f.key))
            }
        }
        val answer = if (entry != null && told != null) answerOf(now, entry, told, scrolls = !loose, onGo) else null
        val foot: @Composable () -> Unit = {
            Column(Modifier.fillMaxWidth()) { if (!loose && entry == null && scroll.canScrollForward) Line(); answer?.words?.invoke() ?: SaveFoot(now, form) }
        }
        Column(Modifier.fillMaxSize()) {
            // It opens when 1994 starts to type and closes when it is done.
            if (screen != null) AnimatedVisibility(glass, enter = expandVertically(), exit = shrinkVertically()) { Column(Modifier.fillMaxWidth().background(Color.Black).windowInsetsPadding(WindowInsets.statusBars)) { GlassStrip(screen, lit?.let { key -> fields.find { it.key == key }?.box?.at }, if (tall < 700.dp) 6 else 9) { onGo(Page.Glass) } } }
            if (!glass) Spacer(Modifier.windowInsetsPadding(WindowInsets.statusBars).fillMaxWidth())
            // Under a short form the words of the answer stand at the foot too, right above their buttons.
            if (loose) BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
                Column(Modifier.fillMaxWidth().verticalScroll(scroll).heightIn(min = if (answer == null) 0.dp else maxHeight), Arrangement.SpaceBetween) {
                    Column(Modifier.padding(bottom = 24.dp)) { head(); rows() }
                    foot()
                }
            }
            else {
                head()
                Line()
                Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(scroll)) { rows() }
                Box(Modifier.heightIn(max = tall * (if (answer == null) 0.72f else 0.5f))) { foot() }
            }
            answer?.buttons?.invoke()
        }
    }
}

@Composable fun Line(colour: Color = LocalLook.current.line) = Box(Modifier.fillMaxWidth().height(1.dp).background(colour))

@Composable fun Modifier.sideSpace() = windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))
/** The space that the foot of a screen keeps from the keyboard and the bar of the phone. */
@Composable fun Modifier.footSpace() = windowInsetsPadding(WindowInsets.navigationBars.union(WindowInsets.ime).union(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal)))

// ---------- the open form ----------

@Composable
private fun OpenForm(form: Form, fields: List<Field>, onGo: (Page) -> Unit) {
    val parts = LocalParts.current
    val words = LocalWords.current
    val phone = parts.phone
    val draft = phone.draft
    val checks = remember(draft, form, words) { checkAll(draft, form, fields, words.reader) }
    var open by rememberSaveable { mutableStateOf(false) }
    // They stay when what was wrong is right again: the person may still be writing there. A tap puts them away.
    var stay by rememberSaveable { mutableStateOf(false) }
    val first = remember(fields) { firstBoxes(fields) }
    // A box behind "More" that needs a fix is never hidden, and filled ones are counted on the button.
    val rest = fields - first.toSet()
    val needs = rest.any { f -> phone.ask.key == f.key || f.key in draft.unsure || !draft.values[f.key].isNullOrEmpty() && checks[f.key]?.problems?.isNotEmpty() == true }
    if (needs) SideEffect { stay = true }
    val more = open || stay || needs || draft.row != null
    val closes = open || stay && !needs
    val filled = if (more) 0 else rest.count { !draft.values[it.key].isNullOrEmpty() }
    val seen = if (more) first + rest else first
    for (f in seen) {
        val checked = checks[f.key]
        val issue = checked?.problems?.firstOrNull()
        // An empty box is only a problem after a tap on Save, and so is a date that is still being written.
        val quiet = issue != null && phone.ask.key != f.key && issue.code != Wrong.Letter && issue.code != Wrong.Length
        InputRow(
            f, form, draft.values[f.key].orEmpty(), last = f == seen.last(), unsure = f.key in draft.unsure, checked = checked?.takeIf { !quiet },
            problem = issue?.takeIf { !quiet }?.let { words.problem(it, f, parts.program) }, askedAgain = if (phone.ask.key == f.key) phone.ask.n else 0,
            onChange = { phone.change(f.key, it) }, onDone = { phone.save(words.reader) },
        )
    }
    phone.unused?.let { left ->
        Say(listOfNotNull(words.t(R.string.reviewPaste), if (left.isEmpty()) null else "${words.t(R.string.unused)}: ${left.joinToString("; ") { isolate(it) }}").joinToString(" "), Type.label,
            Modifier.padding(horizontal = 20.dp, vertical = 12.dp).semantics { liveRegion = LiveRegionMode.Polite }, LocalLook.current.muted)
    }
    Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { open = !closes; if (closes) stay = needs }.defaultMinSize(minHeight = 56.dp).padding(horizontal = 20.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
        Say(words.t(R.string.buttonMore), Type.button, colour = LocalLook.current.action)
        if (filled > 0) Say(words.number(filled), Type.button, colour = LocalLook.current.muted)
        Mark(if (closes) Marks.up else Marks.down, 14.dp, LocalLook.current.action)
    }
    if (open) {
        Line()
        for ((label, page) in listOf(R.string.buttonPaste to Page.Paste, R.string.find to Page.Find, R.string.lastJobs to Page.History, R.string.settings to Page.Settings)) GoRow(words.t(label)) { onGo(page) }
    }
}

/** A line that leads to another screen. */
@Composable
fun GoRow(label: String, more: String? = null, colour: Color = LocalLook.current.text, mark: androidx.compose.ui.graphics.vector.ImageVector? = Marks.on, onClick: () -> Unit) {
    val look = LocalLook.current
    Row(Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).defaultMinSize(minHeight = 60.dp).padding(horizontal = 20.dp, vertical = 10.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Say(label, Type.value, colour = colour)
            if (more != null) Say(more, Type.label, colour = look.muted)
        }
        if (mark != null) Mark(mark, 14.dp, look.muted)
    }
    Line()
}

/** The label stands beside its box, and above it when the letters are large. old = how the old program writes it. line = the line that a box to write in stands on. */
@Composable
private fun BoxRow(
    label: String, modifier: Modifier = Modifier, ground: Color = Color.Transparent, ink: Color? = null, line: Color? = null, strong: Boolean = false,
    old: Pair<String, String>? = null, under: (@Composable ColumnScope.() -> Unit)? = null, content: @Composable () -> Unit,
) {
    val look = LocalLook.current
    val big = bigLetters()
    val beside = 104.dp
    val high = if (old == null) 58.dp else 48.dp
    // The line of a box lies on the line of its row, so that no row has two.
    val lines = Modifier.drawBehind {
        val y = size.height
        drawRect(look.line, Offset(0f, y - 1.dp.toPx()), Size(size.width, 1.dp.toPx()))
        if (line == null) return@drawBehind
        val h = (if (strong) 2.dp else 1.dp).toPx()
        val from = 20.dp.toPx() + if (big) 0f else beside.toPx()
        val wide = size.width - from - 20.dp.toPx()
        drawRect(line, Offset(if (layoutDirection == LayoutDirection.Rtl) 20.dp.toPx() else from, y - h), Size(wide, h))
    }
    Column(modifier.fillMaxWidth().background(ground).then(lines).padding(horizontal = 20.dp).padding(bottom = 1.dp)) {
        if (big) Column(Modifier.padding(vertical = 8.dp)) {
            Say(label, Type.label, colour = ink ?: look.muted)
            content()
            old?.let { (says, text) -> OldWay(says, text) }
            under?.invoke(this)
        } else {
            Row(Modifier.defaultMinSize(minHeight = high)) {
                Box(Modifier.width(beside).defaultMinSize(minHeight = high).padding(end = 8.dp, top = 6.dp, bottom = if (old == null) 6.dp else 0.dp), Alignment.CenterStart) { Say(label, Type.label, colour = ink ?: look.muted) }
                Box(Modifier.weight(1f).defaultMinSize(minHeight = high), Alignment.CenterStart) { content() }
            }
            old?.let { (says, text) ->
                Row(Modifier.padding(bottom = 8.dp).semantics(mergeDescendants = true) { }, verticalAlignment = Alignment.CenterVertically) {
                    Say(says, Type.small, Modifier.width(beside).padding(end = 8.dp), look.muted)
                    PixelText(text, look.text, Modifier.weight(1f), cell = 8)
                }
            }
            if (under != null) Column(Modifier.padding(start = beside)) { under() }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun InputRow(
    f: Field, form: Form, value: String, last: Boolean, unsure: Boolean, checked: Checked?, problem: String?, askedAgain: Int, onChange: (String) -> Unit, onDone: () -> Unit,
) {
    val look = LocalLook.current
    val words = LocalWords.current
    val old = words.name(LocalParts.current.program)
    val order = words.reader.order ?: "dmy"
    val choices = f.box.choices
    val issue = checked?.problems?.firstOrNull()
    val letter = issue?.takeIf { problem != null && it.code == Wrong.Letter }
    // Say how the old program will write it, but only when that is more than capitals.
    val other = checked?.takeIf { issue == null && value.isNotEmpty() && it.shown != value && it.shown != value.uppercase(java.util.Locale.ROOT) }?.shown
    val focus = remember { FocusRequester() }
    val here = remember { BringIntoViewRequester() }
    LaunchedEffect(askedAgain) { if (askedAgain > 0) { if (choices == null || choices.size > 3) focus.requestFocus(); here.bringIntoView() } }
    val ground by animateColorAsState(if (problem != null) look.stopSoft else if (unsure) look.warnSoft else Color.Transparent, label = "ground")

    var focused by remember { mutableStateOf(false) }
    val writes = choices == null || choices.size > 3
    val under = problem != null || f.hint != null && focused || other != null && f.kind == FieldKind.Date
    BoxRow(
        f.label, Modifier.bringIntoViewRequester(here).testTag("box-${f.key}"), ground, line = if (!writes) null else if (problem != null) look.stop else if (focused) look.action else look.fieldLine, strong = focused,
        old = if (problem == null && other != null && f.kind != FieldKind.Date) words.t(R.string.preview, old) to other else null, under = if (!under) null else ({
        when {
            problem != null -> Column(Modifier.padding(bottom = 12.dp), Arrangement.spacedBy(8.dp)) {
                Say(problem, Type.label.copy(fontWeight = Type.button.fontWeight), Modifier.semantics { liveRegion = LiveRegionMode.Polite }, look.stop)
                if (letter != null) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    twinOf(letter.letter, f, form.text)?.let { twin -> SecondButton(words.t(R.string.buttonUse, twin), Modifier.defaultMinSize(minHeight = 48.dp)) { onChange(replaceAt(value, letter.at, twin)) } }
                    SecondButton(words.t(R.string.buttonOmit), Modifier.defaultMinSize(minHeight = 48.dp)) { onChange(replaceAt(value, letter.at, "")) }
                }
            }
            // A date is shown with its month as a word, so nobody reads the day as the month.
            other != null && f.kind == FieldKind.Date -> Say(other, Type.label, Modifier.padding(bottom = 10.dp), look.muted)
            // One line of help, only while the person is in the box.
            f.hint != null && focused -> Say(f.hint.orEmpty(), Type.label, Modifier.padding(bottom = 10.dp), look.muted)
        }
    })) {
        val said = Modifier.semantics { if (problem != null) error(problem) }
        when {
            choices != null && choices.size <= 3 -> Row(said.selectableGroup().focusRequester(focus).padding(vertical = 5.dp), Arrangement.spacedBy(8.dp)) {
                for (choice in choices) {
                    val chosen = value == choice
                    val word = when (yesOrNo(choice, f, form)) { true -> words.t(R.string.yes); false -> words.t(R.string.no); null -> choice }
                    Box(
                        Modifier.defaultMinSize(minWidth = 64.dp, minHeight = 48.dp).clip(RoundedCornerShape(12.dp)).background(if (chosen) look.okSoft else Color.Transparent).border(if (chosen) 2.dp else 1.dp, if (chosen) look.action else look.fieldLine, RoundedCornerShape(12.dp))
                            // A second tap on the same one takes it back, when the box may stay empty.
                            .selectable(chosen, role = Role.RadioButton) { onChange(if (chosen && !f.box.required) "" else choice) }.padding(horizontal = 16.dp),
                        Alignment.Center,
                    ) { Say(word, if (chosen) Type.button else Type.value) }
                }
            }
            choices != null -> Picker(f.label, choices, value, said.focusRequester(focus), onChange)
            else -> TextBox(
                value, said.focusRequester(focus).onFocusChanged { focused = it.isFocused }, f.label, own = false, wrong = problem != null,
                hint = if (f.kind == FieldKind.Date) order.map { when (it) { 'd' -> "31"; 'm' -> "12"; else -> "1994" } }.joinToString("/") else null,
                keys = when (keysFor(f)) { Keys.Text -> KeyboardType.Text; Keys.Numeric -> KeyboardType.Number; Keys.Phone -> KeyboardType.Phone; Keys.Decimal -> KeyboardType.Decimal },
                last = last, onDone = onDone, onChange = onChange,
            ) { before, now -> latinDigits(now).let { if (f.kind == FieldKind.Date) dateTyped(before, it, order) else it } }
        }
    }
}

/** One line of text without a frame, on its own line or on the line of its row. fix gives back what may really stand there after a change. */
@Composable
fun TextBox(
    value: String, modifier: Modifier = Modifier, label: String, own: Boolean = true, wrong: Boolean = false, hint: String? = null, keys: KeyboardType = KeyboardType.Text, last: Boolean = false,
    action: ImeAction = if (last) ImeAction.Done else ImeAction.Next, onDone: () -> Unit, onChange: (String) -> Unit, fix: (before: String, now: String) -> String = { _, now -> now },
) {
    val look = LocalLook.current
    val focus = LocalFocusManager.current
    var focused by remember { mutableStateOf(false) }
    // Not rememberTextFieldState: Android would keep the text, and with it what the shop put there.
    val state = remember { TextFieldState(value) }
    BothWays(state, value, onChange)
    val fixed by rememberUpdatedState(fix)
    val line by animateColorAsState(if (wrong) look.stop else if (focused) look.action else look.fieldLine, label = "line")
    BasicTextField(
        state, modifier.fillMaxWidth().onFocusChanged { focused = it.isFocused }.semantics { contentDescription = label },
        inputTransformation = {
            val now = asCharSequence().toString()
            val got = fixed(originalText.toString(), now)
            if (got != now) {
                val at = if (selection.end == length) got.length else minOf(selection.end, got.length)
                replace(0, length, got)
                selection = TextRange(at)
            }
        },
        textStyle = Type.value.copy(color = look.text, textAlign = side()), cursorBrush = SolidColor(look.action), lineLimits = TextFieldLineLimits.SingleLine,
        keyboardOptions = KeyboardOptions(capitalization = if (keys == KeyboardType.Text) KeyboardCapitalization.Words else KeyboardCapitalization.None, autoCorrectEnabled = false, keyboardType = keys, imeAction = action),
        onKeyboardAction = { if (action == ImeAction.Next) focus.moveFocus(FocusDirection.Down) else onDone() },
        decorator = { inner ->
            Box(Modifier.fillMaxWidth().defaultMinSize(minHeight = if (own) 56.dp else 48.dp).drawBehind { if (!own) return@drawBehind; val h = (if (focused) 2.dp else 1.dp).toPx(); drawRect(line, Offset(0f, size.height - h), Size(size.width, h)) }, Alignment.CenterStart) {
                if (state.text.isEmpty() && hint != null) Say(hint, Type.value, colour = look.muted.copy(alpha = 0.75f))
                inner()
            }
        },
    )
}

/** Keeps a box and what the app knows the same. What the person typed always goes first, then what somebody else put there: a scan, a pasted message, a letter left out. */
@Composable
fun BothWays(state: TextFieldState, value: String, onChange: (String) -> Unit) {
    val known by rememberUpdatedState(value)
    val tell by rememberUpdatedState(onChange)
    LaunchedEffect(state) {
        var last = state.text.toString()
        snapshotFlow { state.text.toString() to known }.collect { (text, wanted) ->
            if (text != last) { last = text; if (text != wanted) tell(text) }
            else if (wanted != text) { last = wanted; state.setTextAndPlaceCursorAtEnd(wanted) }
        }
    }
}

@Composable
private fun Picker(label: String, choices: List<String>, value: String, modifier: Modifier, onChange: (String) -> Unit) {
    val look = LocalLook.current
    var open by remember { mutableStateOf(false) }
    Box(modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = 57.dp).clickable(role = Role.DropdownList) { open = true }.semantics { contentDescription = label; stateDescription = value }, Arrangement.SpaceBetween, Alignment.CenterVertically) {
            Say(value.ifEmpty { LocalWords.current.t(R.string.empty) }, Type.value, colour = if (value.isEmpty()) look.muted else look.text)
            Mark(Marks.down, 14.dp, look.muted)
        }
        if (open) Popup(onDismissRequest = { open = false }, properties = PopupProperties(focusable = true)) {
            Column(Modifier.width(240.dp).heightIn(max = 360.dp).background(look.paper, RoundedCornerShape(12.dp)).border(1.dp, look.fieldLine, RoundedCornerShape(12.dp)).verticalScroll(rememberScrollState())) {
                for (choice in listOf("") + choices) Box(Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp).selectable(choice == value, role = Role.RadioButton) { onChange(choice); open = false }.padding(horizontal = 16.dp), Alignment.CenterStart) {
                    Say(choice.ifEmpty { LocalWords.current.t(R.string.empty) }, if (choice == value) Type.button else Type.value)
                }
            }
        }
    }
}

/** "1994 writes (0019)555-0101" */
@Composable
private fun OldWay(says: String, text: String) = Column(Modifier.padding(bottom = 10.dp).semantics(mergeDescendants = true) { }) {
    Say(says, Type.small, colour = LocalLook.current.muted)
    PixelText(text, LocalLook.current.text, Modifier.padding(top = 2.dp), cell = 8)
}

/** How the old program wrote a box, when that is more than capitals. From the receipt, or else not at all. */
private fun writtenAs(now: Now, entry: Mine, key: String): String? =
    now.receipt(entry.id)?.fields?.find { it.key == key }?.shown?.trim()?.takeIf { it.isNotEmpty() && it != entry.values[key]?.uppercase(java.util.Locale.ROOT) }

/** One box after Save: closed, being typed in 1994, or typed. typed is set while the machine is in it. */
@Composable
private fun SentRow(f: Field, form: Form, value: String, phase: BoxPhase?, typed: String?, written: String?) {
    val look = LocalLook.current
    val words = LocalWords.current
    val old = words.name(LocalParts.current.program)
    val now = typed != null
    val ground by animateColorAsState(if (now) look.yellow else look.yellow.copy(alpha = 0f), label = "yellow")
    val here = remember { BringIntoViewRequester() }
    LaunchedEffect(now) { if (now) here.bringIntoView() }
    BoxRow(f.label, Modifier.bringIntoViewRequester(here).testTag("sent-${f.key}"), ground, if (now) look.onYellow else null, old = if (phase == BoxPhase.Matched && written != null) words.t(R.string.wrote, old) to written else null) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            // The old program writes from left to right, whatever the reader does.
            val turned = LocalLayoutDirection.current == LayoutDirection.Rtl
            if (typed != null) CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                Row(Modifier.weight(1f).padding(vertical = 8.dp), if (turned) Arrangement.End else Arrangement.Start, Alignment.CenterVertically) {
                    // As many old letters as fit in the row. The start slides out of view, as in any narrow box.
                    val fits = if (bigLetters()) 11 else 17
                    if (typed.isNotEmpty()) PixelText(typed.takeLast(fits), look.onYellow)
                    Box(Modifier.padding(top = 18.dp).size(12.dp, 3.dp).background(look.onYellow))
                    Say(stillToCome(value, typed), Type.value, Modifier.weight(1f, fill = false), look.onYellow.copy(alpha = 0.72f), lines = 1)
                }
            } else {
                val word = if (f.box.choices != null) yesOrNo(value, f, form)?.let { words.t(if (it) R.string.yes else R.string.no) } else null
                Say(word ?: value, Type.value, Modifier.weight(1f))
                if (phase == BoxPhase.Matched || phase == BoxPhase.Changed) Mark(Marks.tick, 22.dp, look.ok, words.t(R.string.typed))
            }
        }
    }
}

// ---------- the foot of the open form ----------

@Composable
private fun SaveFoot(now: Now, form: Form) {
    val words = LocalWords.current
    val phone = LocalParts.current.phone
    val feel = LocalHapticFeedback.current
    Column(Modifier.fillMaxWidth().footSpace().padding(start = 20.dp, end = 20.dp, bottom = 12.dp), Arrangement.spacedBy(8.dp)) {
        // The line comes and goes by itself. Its place stays, so that the last boxes do not slip when it goes.
        var kept by remember { mutableIntStateOf(0) }
        var filled by remember { mutableStateOf(false) }
        val byItself = phone.trouble == null && !phone.doubt && !phone.ask.same && phone.whyNot(now) != WhyNot.Over
        Box(Modifier.fillMaxWidth().padding(top = if (filled || kept > 0) 8.dp else 0.dp).heightIn(min = with(LocalDensity.current) { kept.toDp() }), Alignment.BottomCenter) {
            Column(Modifier.fillMaxWidth().onSizeChanged { filled = it.height > 0; if (byItself) kept = maxOf(kept, it.height) }, horizontalAlignment = Alignment.CenterHorizontally) { NoteLine(now, form) }
        }
        MainButton(words.t(R.string.buttonSave)) {
            feel.performHapticFeedback(if (phone.save(words.reader)) HapticFeedbackType.Confirm else HapticFeedbackType.Reject)
        }
    }
}
