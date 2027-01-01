// The parts of the contract that this app holds in its hands. Everything passes the rules in Schemas.kt first.
package typing1994.contract

import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.Transient
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonContentPolymorphicSerializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

typealias Vals = Map<String, String>

@Serializable enum class JobState {
    @SerialName("waiting") Waiting, @SerialName("typing") Typing, @SerialName("checking") Checking, @SerialName("saved") Saved, @SerialName("refused") Refused,
    @SerialName("conflict") Conflict, @SerialName("unsure") Unsure, @SerialName("set_aside") SetAside, @SerialName("undone") Undone, @SerialName("dropped") Dropped;

    /** Nothing more happens to this job by itself. */
    val settled get() = this != Waiting && this != Typing && this != Checking
}
@Serializable enum class Role { @SerialName("owner") Owner, @SerialName("staff") Staff, @SerialName("guest") Guest }
@Serializable enum class Place { @SerialName("cloud") Cloud, @SerialName("old_pc") OldPc, @SerialName("practice") Practice }
@Serializable enum class JobKind {
    @SerialName("add") Add, @SerialName("edit") Edit, @SerialName("desk") Desk, @SerialName("undo") Undo, @SerialName("restore") Restore, @SerialName("import") Import
}

@Serializable data class LetterMap(val table: String, val tableSha: String, val proof: String, val evidenceId: String? = null, val order: String, val shaped: Boolean)
@Serializable data class TextRule(val input: LetterMap, val screen: LetterMap, val storage: LetterMap, val keyboard: String, val fontSha: String? = null, val provenLetters: String)
@Serializable enum class Calendar { @SerialName("gregory") Gregory, @SerialName("persian") Persian, @SerialName("buddhist") Buddhist }
@Serializable data class Century(val from: Int, val evidenceId: String)
@Serializable data class DateRule(val order: String, val yearDigits: Int, val century: Century?, val calendar: Calendar)
@Serializable data class NumberRule(val decimal: String, val places: Int, val stored: String)
@Serializable enum class Letters { @SerialName("as_typed") AsTyped, @SerialName("capitals") Capitals }

@Serializable data class BoxRule(
    val key: String, val screen: String, val at: List<Int>, val column: String, val required: Boolean, val maxBytes: Int, val letters: Letters,
    val date: DateRule? = null, val number: NumberRule? = null, val choices: List<String>? = null, val mask: String? = null, val readBack: String,
)
@Serializable enum class FieldKind { @SerialName("text") Text, @SerialName("number") Number, @SerialName("date") Date, @SerialName("choice") Choice }
@Serializable data class Field(
    val key: String, val label: String, val oldLabel: String, val hint: String? = null, val kind: FieldKind, val box: BoxRule, val hiddenFor: List<Role>,
    /** What the server puts into this box of every new record. Nobody is asked for it and no client sends it. */
    val fixed: String? = null,
)
/** The box that holds the key of a record. picked: the program finds the key of a new record, and no client sends it. No box: the program never shows it. */
@Serializable data class RowKey(val box: String? = null, val picked: Boolean)
@Serializable data class Form(
    val id: String, val programId: String, val version: Int, val name: String, val oldLanguage: String, val text: TextRule,
    /** The file that a save of this form changes. */
    val file: String, val rowKey: RowKey, val fields: List<Field>,
)

/** One named key, or text. */
@Serializable data class Key(val key: String? = null, val text: String? = null)

@Serializable data class Draft(val id: String, val version: Int)
@Serializable data class EditsRow(val key: String, val rowVersion: Long, val seenHash: String)

/** One job of any kind. The rules say which of the fields each kind has. */
@Serializable data class Job(
    val id: String, val deviceId: String, val shopId: String, val placeVersion: Int, val place: Place, val kind: JobKind,
    val formId: String? = null, val formVersion: Int? = null, val values: Vals? = null, val draft: Draft? = null, val editsRow: EditsRow? = null,
    val sessionId: String? = null, val targetJobId: String? = null, val previewId: String? = null, val expectedHead: Long? = null, val targetRev: Long? = null, val uploadSha: String? = null,
)

@Serializable data class ReceiptField(val key: String, val asked: String? = null, val shown: String? = null, val found: String? = null, val notSeenOnScreen: Boolean? = null)
/** The old program lists the name of `key` only once in this index, and it lists `sameAs`. A note and no proof: it never makes an entry Saved and never takes that away. */
@Serializable data class NotInIndex(val file: String, val key: String, val index: String, val sameAs: String)
/** hidden = the boxes of this entry that this person may not see. restricted = the edit changed such a box. */
@Serializable data class ReceiptView(
    val jobId: String, val place: Place, val kind: JobKind, val rev: Long, val device: String, val file: String? = null, val changedRowKey: String? = null,
    val targetJobId: String? = null, val goneRowKey: String? = null, val laterJobsSame: Boolean? = null, val sameAsRev: Long? = null,
    val rowsBefore: Long? = null, val rowsAfter: Long? = null, val ms: Long, val fields: List<ReceiptField>, val restricted: Boolean? = null, val hidden: List<String>,
    val notInIndex: List<NotInIndex>? = null, val notInIndexMore: Long? = null,
)
@Serializable data class RecordRow(val rev: Long, val formId: String, val key: String, val rowVersion: Long, val hash: String, val values: Vals, val copy: String)

@Serializable enum class Power { @SerialName("on") On, @SerialName("stop_asked") StopAsked, @SerialName("stopped") Stopped, @SerialName("starting") Starting }
@Serializable enum class BoxPhase { @SerialName("started") Started, @SerialName("matched") Matched, @SerialName("changed") Changed, @SerialName("failed") Failed }
@Serializable enum class Holder { @SerialName("driver") Driver, @SerialName("person") Person }

@Serializable data class JobInSnapshot(
    val id: String, val kind: JobKind, val state: JobState, val stateVersion: Long, val queuePosition: Int? = null, val reason: String? = null, val receipt: ReceiptView? = null,
    /** The receipt did not fit into the message. So nobody can tell what is in the file, and no part of the app says Saved or Undone over it. */
    val receiptTooLarge: Boolean? = null,
    /** The entry that an undo takes back, also where the receipt is not there. */
    val targetJobId: String? = null,
    /** Nobody could read what the machine said of it last. This app puts it there, and it goes into no message and onto no disk. */
    @Transient val unread: Boolean = false,
    /** The rights of this person when this was said, and if two different things were said under one version. This app puts both there. 0 = nobody knows. */
    @Transient val rights: Long = 0, @Transient val torn: Boolean = false,
    /** The state that somebody named, when its receipt is missing, too large or damaged and `state` says that nobody can tell. This app puts it there. */
    @Transient val named: JobState? = null,
) {
    /** The state that the shop gave this version, whatever became of its receipt. Null = nobody could read one, or two different ones were named. */
    val claim get() = if (torn) null else named ?: state.takeIf { !unread }
    /** Nobody can tell which version or which state this is about. */
    val dark get() = unread && named == null
}

/**
 * How every database function gives back a job: with its shop, and with the draft it was made from.
 * When two phones send one draft, both get the one job that was accepted, so its id can be the other phone's.
 * rightsVersion = the number of what this person may see and do. Nothing that was read under another one is compared.
 */
@Serializable data class JobAnswer(
    val shopId: String, val rightsVersion: Long, val draftId: String? = null, val id: String, val kind: JobKind, val state: JobState, val stateVersion: Long,
    val queuePosition: Int? = null, val reason: String? = null, val receipt: ReceiptView? = null, val receiptTooLarge: Boolean? = null, val targetJobId: String? = null,
) {
    val job get() = JobInSnapshot(id, kind, state, stateVersion, queuePosition, reason, receipt, receiptTooLarge, targetJobId, rights = rightsVersion)
}

/** Everything the machine tells a phone. */
@Serializable(LiveEventReader::class) sealed interface LiveEvent { val shopId: String; val fence: Long; val seq: Long }

@Serializable data class Snapshot(
    override val shopId: String, override val fence: Long, override val seq: Long, val t: String, val headRev: Long, val eventNo: Long, val rightsVersion: Long, val power: Power, val paused: Boolean, val jobs: List<JobInSnapshot>,
) : LiveEvent
@Serializable data class RowPart(val row: Int, val cells: String, val colours: String)
@Serializable data class ScreenSaid(
    override val shopId: String, override val fence: Long, override val seq: Long, val t: String, val full: Boolean, val frame: Long, val baseFrame: Long? = null, val rows: Int? = null, val cols: Int? = null,
    val cells: String? = null, val colours: String? = null, val changed: List<RowPart>? = null, val cursor: List<Int>, val table: String? = null,
) : LiveEvent
@Serializable data class BoxSaid(override val shopId: String, override val fence: Long, override val seq: Long, val t: String, val jobId: String, val key: String, val phase: BoxPhase) : LiveEvent
@Serializable data class JobSaid(
    override val shopId: String, override val fence: Long, override val seq: Long, val t: String, val id: String, val kind: JobKind, val state: JobState, val stateVersion: Long, val headRev: Long,
    val queuePosition: Int? = null, val reason: String? = null, val receipt: ReceiptView? = null, val receiptTooLarge: Boolean? = null, val targetJobId: String? = null,
    @Transient val unread: Boolean = false,
    /** Of an entry that could only be read in part. */
    @Transient val named: JobState? = null, @Transient val torn: Boolean = false,
) : LiveEvent {
    val job get() = JobInSnapshot(id, kind, state, stateVersion, queuePosition, reason, receipt, receiptTooLarge, targetJobId, unread, torn = torn, named = named)
}
@Serializable data class RecordSaid(
    override val shopId: String, override val fence: Long, override val seq: Long, val t: String, val op: String, val rev: Long, val formId: String,
    /** Left out when not even the key fits into the message. Then every record of this form is old. */
    val key: String? = null, val rowVersion: Long? = null, val hash: String? = null, val values: Vals? = null,
) : LiveEvent
@Serializable data class BytesSaid(override val shopId: String, override val fence: Long, override val seq: Long, val t: String, val file: String, val at: Long, val hex: String) : LiveEvent
@Serializable data class PowerSaid(override val shopId: String, override val fence: Long, override val seq: Long, val t: String, val state: Power) : LiveEvent
@Serializable data class KeyboardSaid(
    override val shopId: String, override val fence: Long, override val seq: Long, val t: String, val holder: Holder, val mine: Boolean, val jobId: String? = null, val lease: Long? = null, val until: String? = null,
) : LiveEvent
@Serializable data class LineSaid(override val shopId: String, override val fence: Long, override val seq: Long, val t: String, val paused: Boolean, val reason: String? = null) : LiveEvent
@Serializable data class HereSaid(override val shopId: String, override val fence: Long, override val seq: Long, val t: String) : LiveEvent

internal object LiveEventReader : JsonContentPolymorphicSerializer<LiveEvent>(LiveEvent::class) {
    override fun selectDeserializer(element: JsonElement): DeserializationStrategy<LiveEvent> = when (val t = element.jsonObject["t"]?.jsonPrimitive?.content) {
        "snapshot" -> Snapshot.serializer()
        "screen" -> ScreenSaid.serializer()
        "box" -> BoxSaid.serializer()
        "job" -> JobSaid.serializer()
        "record" -> RecordSaid.serializer()
        "bytes" -> BytesSaid.serializer()
        "power" -> PowerSaid.serializer()
        "keyboard" -> KeyboardSaid.serializer()
        "line" -> LineSaid.serializer()
        "here" -> HereSaid.serializer()
        else -> throw SerializationException("no such event: $t")
    }
}

@Serializable data class ClientMessage(val t: String, val jobId: String? = null, val lease: Long? = null, val n: Long? = null, val press: Key? = null, val programId: String? = null)

@Serializable data class DoorRequest(val contract: Int, val shopId: String, val guestCredential: String? = null)
@Serializable enum class DoorSource {
    @SerialName("aws") Aws, @SerialName("starting") Starting, @SerialName("wait") Wait, @SerialName("practice") Practice, @SerialName("old_pc") OldPc, @SerialName("old_app") OldApp
}
@Serializable data class DoorAnswer(
    val source: DoorSource, val url: String? = null, val token: String? = null, val port: Int? = null, val sees: String? = null, val endsAt: String? = null,
    val waitingFor: String? = null, val retryAfterSeconds: Long? = null, val reason: String? = null,
) {
    /** The key of the machine must not reach a log by accident. */
    override fun toString() = "DoorAnswer($source)"
}
@Serializable data class CutRequest(val shopId: String, val `when`: String, val jobId: String? = null, val guestCredential: String? = null)
@Serializable data class CutAnswer(val cutId: String)
@Serializable data class CutStatus(val cutId: String, val state: String)
@Serializable data class WakeRequest(val shopId: String, val jobId: String? = null, val guestCredential: String? = null)
@Serializable data class WakeAnswer(val state: String)
@Serializable data class GuestShop(val shopId: String, val guestCredential: String, val endsAt: String) {
    override fun toString() = "GuestShop($shopId)"
}
@Serializable data class RowChange(val file: String, val rowNumber: Long, val key: String, val before: Vals?, val after: Vals?, val beforeBytes: Vals?, val afterBytes: Vals?)
@Serializable data class UndoPreview(val previewId: String, val targetJobId: String, val expectedHead: Long, val gone: List<RowChange>, val laterJobs: Int, val endsAt: String)

/** The words of the other side did not keep to the contract. The message names the place and never the value. */
class NotTheContract(schema: String, issues: List<Issue>) : Exception("$schema: " + issues.take(3).joinToString { "${it.path} ${it.message}" })

/** A shape of the contract with the type that this app reads it into. */
class Shaped<T>(val name: String, private val type: KSerializer<T>) {
    fun read(value: JsonElement): T {
        val wrong = problems(name, value)
        if (wrong.isNotEmpty()) throw NotTheContract(name, wrong)
        // A number that is too large for this app is not readable either.
        return try { Contract.json.decodeFromJsonElement(type, value) } catch (e: SerializationException) { throw NotTheContract(name, listOf(Issue(name, e.javaClass.simpleName))) }
    }
    fun write(value: T): JsonElement {
        val out = Contract.json.encodeToJsonElement(type, value)
        val wrong = problems(name, out)
        if (wrong.isNotEmpty()) throw NotTheContract(name, wrong)
        return out
    }
    fun roundTrip(value: JsonElement): JsonElement = write(read(value))
}

val TYPES: Map<String, Shaped<*>> = listOf(
    Contract.LETTER_MAP, Contract.TEXT_RULE, Contract.FORM, Contract.KEY, Contract.JOB, Contract.RECEIPT, Contract.ROW, Contract.EVENT, Contract.MESSAGE, Contract.DOOR_ASK, Contract.DOOR,
    Contract.CUT_ASK, Contract.CUT, Contract.CUT_STATE, Contract.WAKE_ASK, Contract.WAKE, Contract.GUEST, Contract.PREVIEW, Contract.ANSWER,
).associateBy { it.name }

object Contract {
    val json = Json { ignoreUnknownKeys = false; encodeDefaults = false; explicitNulls = true }

    val LETTER_MAP = Shaped("LetterMap", LetterMap.serializer())
    val TEXT_RULE = Shaped("TextRule", TextRule.serializer())
    val FORM = Shaped("Form", Form.serializer())
    val KEY = Shaped("Key", Key.serializer())
    val JOB = Shaped("CloudJob", Job.serializer())
    val RECEIPT = Shaped("ReceiptView", ReceiptView.serializer())
    val ROW = Shaped("RecordRow", RecordRow.serializer())
    val EVENT = Shaped("LiveEvent", LiveEvent.serializer())
    val MESSAGE = Shaped("ClientMessage", ClientMessage.serializer())
    val DOOR_ASK = Shaped("DoorRequest", DoorRequest.serializer())
    val DOOR = Shaped("DoorAnswer", DoorAnswer.serializer())
    val CUT_ASK = Shaped("CutRequest", CutRequest.serializer())
    val CUT = Shaped("CutAnswer", CutAnswer.serializer())
    val CUT_STATE = Shaped("CutStatus", CutStatus.serializer())
    val WAKE_ASK = Shaped("WakeRequest", WakeRequest.serializer())
    val WAKE = Shaped("WakeAnswer", WakeAnswer.serializer())
    val GUEST = Shaped("GuestShop", GuestShop.serializer())
    val ANSWER = Shaped("JobAnswer", JobAnswer.serializer())
    val PREVIEW = Shaped("UndoPreview", UndoPreview.serializer())

    fun form(value: JsonElement) = FORM.read(value)
    fun cloudJob(value: JsonElement) = JOB.read(value)
    /**
     * The one way from the text of a message to a value. It throws on a message that is too large, and on a number that is not written with
     * digits only. It looks at the text itself, because 8.0 in one entry of a picture makes the whole message wrong on every other side too.
     */
    fun fromText(text: String): JsonElement {
        if (!fits(text)) throw SerializationException("The message is too large")
        val value = json.parseToJsonElement(text)
        if (hasOddNumber(text)) throw SerializationException("A number with more than digits")
        if (hasHalfLetter(value)) throw SerializationException("A half letter, or a name that no side takes")
        return value
    }
    fun liveEvent(value: JsonElement) = EVENT.read(value)
    fun rows(value: JsonElement): List<RecordRow> = value.jsonArray.map(ROW::read)

    /** The answer of the database about one job. Null for anything else. */
    fun jobAnswer(value: JsonElement): JobAnswer? = try { ANSWER.read(value) } catch (_: NotTheContract) { null }
}
