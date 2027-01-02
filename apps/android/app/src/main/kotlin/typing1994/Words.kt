// The app's words in the reader's language, and what is said about an entry. The same rules as apps/web/src/words.
package typing1994

import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.os.LocaleList
import androidx.annotation.PluralsRes
import androidx.annotation.StringRes
import java.text.DateFormatSymbols
import java.text.NumberFormat
import java.text.DateFormat
import java.time.Instant
import java.time.ZoneId
import java.util.Date
import java.util.Locale
import typing1994.contract.Calendar
import typing1994.contract.Field
import typing1994.contract.Form
import typing1994.contract.JobKind
import typing1994.contract.JobState
import typing1994.logic.Link
import typing1994.logic.MonthWord
import typing1994.logic.Now
import typing1994.logic.Problem
import typing1994.logic.Program
import typing1994.logic.Reader
import typing1994.logic.Said
import typing1994.logic.Say
import typing1994.logic.Status
import typing1994.logic.Wrong

val LANGUAGES = listOf("en", "pt-BR", "es", "fr", "de", "it", "nl", "pl", "cs", "hu", "tr", "el", "ru", "uk", "bg", "sr", "he", "ar", "fa", "hi")

/** title and more are what a person reads. say is what the app decides with. */
data class Told(val say: Say, val title: String, val more: String? = null, val status: Status, val ended: Boolean, val asks: Boolean = false, /** The last thing a shop that is over said, with its time. */ val was: String? = null,
    /** That the phone has no line now, when the word above it was proven before. */ val line: String? = null, /** When it was proven, for a place that nobody writes again when it changes. */ val time: String? = null, /** The shop did not answer three times in a row. */ val silent: Boolean = false, /** Its shop is over for this phone. */ val over: Boolean = false)

class Words(private val context: Context) {
    val locale: Locale = context.resources.configuration.locales[0]
    private val numbers = NumberFormat.getIntegerInstance(locale)
    private val years = NumberFormat.getIntegerInstance(locale).apply { isGroupingUsed = false }
    /** "Draft translation" when nobody who speaks this language has read the words yet. */
    val draft: String? = context.getString(R.string.draft).ifEmpty { null }

    fun number(n: Number): String = numbers.format(n)
    /** Numbers in the reader's digits. Words of the shop are kept apart, so that they cannot turn the sentence around. */
    private fun parts(values: Array<out Any>) = Array<Any>(values.size) { i -> values[i].let { if (it is Number) number(it) else isolate(it.toString()) } }
    fun t(@StringRes id: Int, vararg values: Any): String = if (values.isEmpty()) context.getString(id) else context.getString(id, *parts(values))
    fun n(@PluralsRes id: Int, count: Long): String = context.resources.getQuantityString(id, count.coerceAtMost(Int.MAX_VALUE.toLong()).toInt(), number(count))

    /** The old program is called by its year. A proven year reads as a year and has no thousands mark. */
    fun name(program: Program): String = program.proven?.toString() ?: program.name
    fun typing(program: Program): String = program.proven?.let { context.getString(R.string.typingYear, years.format(it)) } ?: t(R.string.typing)

    /** Day, month and year in the order of the reader's own country. */
    val reader: Reader = run {
        val pattern = android.text.format.DateFormat.getBestDateTimePattern(regional(), "yMd")
        val order = pattern.filter { it in "yMd" }.map { it.lowercaseChar() }.distinct().joinToString("")
        Reader(order = if (order == "mdy" || order == "ymd") order else "dmy", locale = locale, months = MonthWord { calendar, _, month, l ->
            if (calendar == Calendar.Persian) "%02d".format(Locale.ROOT, month) else DateFormatSymbols.getInstance(l).shortMonths[month - 1]
        })
    }

    /** "en" alone does not tell the country, so the phone's own full setting is used when it fits. */
    private fun regional(): Locale {
        val phone = LocaleList.getDefault().let { list -> (0 until list.size()).map(list::get) }
        return if (locale.country.isEmpty()) phone.find { it.language == locale.language && it.country.isNotEmpty() } ?: locale else locale
    }

    /** The same form with its labels in the reader's language. A box without a common word keeps the label that was learned with it. The hints were learned in English, so only a reader of English gets them. */
    fun inWords(form: Form): Form = form.copy(
        name = if (form.id == "customer") t(R.string.formCustomer) else form.name,
        fields = form.fields.map { f -> (FIELDS[f.key]?.let { f.copy(label = t(it)) } ?: f).let { if (locale.language == "en") it else it.copy(hint = null) } },
    )

    fun problem(issue: Problem, field: Field, program: Program): String {
        val old = name(program)
        return when (issue.code) {
            Wrong.Required -> t(R.string.required, field.label)
            Wrong.Letter -> t(R.string.letter, old, issue.letter)
            Wrong.Length -> t(R.string.length, old, issue.bytes - issue.limit, issue.limit)
            Wrong.Mask -> t(R.string.mask, field.box.mask.orEmpty().replace('9', '0'))
            Wrong.Choice -> t(R.string.choice)
            Wrong.Date -> t(R.string.date)
            Wrong.Century -> t(R.string.century)
            Wrong.Number -> t(R.string.number)
            Wrong.Minus -> t(R.string.minus)
            Wrong.Places -> t(R.string.places)
            Wrong.Unsupported -> t(R.string.unsupported)
        }
    }

    private fun savedLine(status: Status): String? = status.line?.let { line ->
        val text = t(when (line.kind) {
            JobKind.Add -> R.string.add; JobKind.Edit -> R.string.edit; JobKind.Desk -> R.string.desk
            JobKind.Undo -> R.string.undo; JobKind.Restore, JobKind.Import -> R.string.restore
        })
        val (added, unchanged) = line.added to line.unchanged
        if (line.kind != JobKind.Add || added == null || unchanged == null) text else "$text ${n(R.plurals.added, added)} ${n(R.plurals.unchanged, unchanged)}"
    }

    private fun title(state: JobState, program: Program): String = when (state) {
        JobState.Waiting -> t(R.string.waiting); JobState.Typing -> typing(program); JobState.Checking -> t(R.string.checking); JobState.Saved -> t(R.string.saved)
        JobState.Refused -> t(R.string.refused); JobState.Conflict -> t(R.string.conflict); JobState.Unsure -> t(R.string.unsure); JobState.SetAside -> t(R.string.set_aside)
        JobState.Undone -> t(R.string.undone); JobState.Dropped -> t(R.string.dropped)
    }

    /** What goes away with a shop, one line for each kind, because each means something else to the person. */
    fun goes(all: Leaving, draft: Boolean = true): List<String> = buildList {
        if (all.stake.never > 0) add(t(R.string.leaveUnsent, all.stake.never))
        if (all.stake.unknown > 0) add(t(R.string.goesUnknown, all.stake.unknown))
        if (all.stake.refused > 0) add(t(R.string.goesRefused, all.stake.refused))
        if (draft && all.writing != Writing.Nothing) add(t(R.string.goesDraft))
    }

    /** Of another day with its date, because the time alone would be read as the one of today. */
    private fun clock(at: Long): String {
        fun day(at: Long) = Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault()).toLocalDate()
        val format = if (day(at) == day(System.currentTimeMillis())) DateFormat.getTimeInstance(DateFormat.SHORT, regional()) else DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT, regional())
        return format.format(Date(at))
    }
    /**
     * Why the shop's values do not stand there. After a no of the shop the line is not lost, and nobody reads that it is. Only somebody who saw
     * an entry or a record there ([stood]) reads that it is gone.
     */
    fun hidden(now: Now, stood: Boolean): String? = if (!now.saysNo || now.phone.offline) t(R.string.lostLine) else if (stood) t(R.string.noDetails) else null
    /** Why there is no line to the old computer now. */
    private fun why(link: Link, now: Now, stood: Boolean): String? = when (link) {
        Link.Off -> t(R.string.notConnected); Link.Busy -> t(R.string.full); Link.Closed -> t(R.string.off); Link.Lost -> hidden(now, stood)
        else -> null
    }

    fun told(now: Now, id: String, program: Program): Told {
        val said: Said = now.said(id)
        val s = said.status
        val title: String
        var more: String? = null
        when (s.say) {
            // "Saved" over an entry that was just taken back reads as the opposite.
            Say.Saved -> if (said.kind == JobKind.Undo) title = t(R.string.undone) else if (said.kind == JobKind.Restore) title = t(R.string.restore) else { title = t(R.string.saved); more = savedLine(s) }
            Say.WaitingOnPhone -> {
                title = t(R.string.waiting_on_phone, s.waiting)
                more = if (s.offline) t(R.string.sendLater) else why(said.link, now, stood = false)
            }
            Say.Waiting -> { title = t(R.string.waiting); more = s.position?.let { if (it == 1L) t(R.string.next) else n(R.plurals.queue, it - 1) } }
            Say.Typing -> { title = typing(program); more = t(R.string.putDown) }
            Say.Checking -> title = t(R.string.checking)
            Say.Refused -> title = t(R.string.refused)
            Say.Conflict -> { title = t(R.string.conflict); more = t(R.string.conflictHint) }
            // The phone writes down that it goes before it goes. So without an answer nobody knows that it went, and "Sent" would be a guess.
            Say.Unsure -> if (said.sent && !said.ended) {
                title = t(R.string.checkArrived)
                more = if (s.offline) t(R.string.offlineHint) else null
            } else { title = t(R.string.unsure); more = if (said.ended) t(R.string.droppedHint) else if (said.asks || said.over) null else t(R.string.unsureHint) }
            Say.SetAside -> { title = t(R.string.set_aside); more = if (said.ended) t(R.string.droppedHint) else if (said.over) null else t(R.string.setAsideHint) }
            Say.Undone -> title = t(R.string.undone)
            Say.Dropped -> { title = t(R.string.dropped); more = if (said.ended) t(R.string.droppedHint) else null }
            Say.Offline -> { title = t(R.string.offline); more = t(R.string.offlineHint) }
            Say.MachineStarting -> { title = t(R.string.machine_starting); more = t(R.string.safe) }
            Say.MachineWait -> { title = if (said.link == Link.Closed) t(R.string.off) else t(R.string.machine_wait); more = t(R.string.safe) }
            Say.DatabaseAsleep -> { title = t(R.string.database_asleep); more = t(R.string.moment) }
            Say.PowerCut -> { title = t(R.string.power_cut); more = t(R.string.checkingEntry) }
            Say.LinePaused -> { title = t(R.string.line_paused); more = t(R.string.waits) }
            Say.KeyboardTaken -> { title = t(R.string.keyboard_taken); more = t(R.string.waits) }
            Say.OldApp -> title = t(R.string.old_app)
            Say.ReadBack -> title = t(R.string.read_back)
            // This app has no practice copy, so these two can only come from a mistake. "Checking again" promises nothing.
            Say.Refreshing, Say.Practice, Say.SavedInBrowser -> title = t(if (said.ended) R.string.droppedHint else R.string.refreshing)
            Say.Idle -> title = t(R.string.idle)
        }
        // Nobody can be asked any more. So this is what was known, with its time.
        val was = said.before?.let { state -> (if (state == JobState.Saved && said.kind == JobKind.Undo) t(R.string.undone) else if (state == JobState.Saved && said.kind == JobKind.Restore) t(R.string.restore) else title(state, program)) + said.at?.let { ", " + clock(it) }.orEmpty() }
        // What was proven keeps its word, with its time. That the phone has no line now is another fact, and it has its own words.
        val proven = s.say == Say.Saved || s.say == Say.Undone
        val line = if (!proven || said.before == null && !s.offline) null else if (s.offline) t(R.string.offline) else if (said.ended) t(R.string.droppedHint) else why(said.link, now, stood = true) ?: t(R.string.refreshing)
        val time = if (proven) said.at?.let(::clock) else null
        return Told(s.say, title, if (said.silent) t(R.string.noAnswer) else time.takeIf { said.before != null } ?: more ?: was, s, said.ended, said.asks, was, line, time, said.silent, said.over)
    }

    private companion object {
        val FIELDS = mapOf(
            "name" to R.string.fieldName, "address" to R.string.fieldAddress, "city" to R.string.fieldCity, "phone" to R.string.fieldPhone, "postcode" to R.string.fieldPostcode,
            "state" to R.string.fieldState, "code" to R.string.fieldCode, "rg" to R.string.fieldId, "cic" to R.string.fieldTax, "birthday" to R.string.fieldBirthday, "group" to R.string.fieldGroup,
        )
    }
}

private val TURNS = Regex("[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]")
/** For the eye only. A turn mark inside the words must not end the isolation early. */
fun isolate(value: String): String = "\u2068" + value.replace(TURNS, "") + "\u2069"

/** This context in the language that the person chose in the app. Newer phones keep the choice themselves. */
fun Context.inLanguage(tag: String?): Context =
    if (tag == null || Build.VERSION.SDK_INT >= 33) this else createConfigurationContext(Configuration(resources.configuration).apply { setLocales(LocaleList(Locale.forLanguageTag(tag))) })
