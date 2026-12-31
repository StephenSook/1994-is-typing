// The parts of the contract that this app holds in its hands. Everything passes the rules in Schemas.kt first.
package typing1994.contract

import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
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
)
@Serializable data class Form(
    val id: String, val programId: String, val version: Int, val name: String, val oldLanguage: String, val text: TextRule, val fields: List<Field>,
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
@Serializable data class ReceiptView(
    val jobId: String, val place: Place, val kind: JobKind, val rev: Long, val device: String, val file: String? = null,
    val rowsBefore: Long? = null, val rowsAfter: Long? = null, val ms: Long, val fields: List<ReceiptField>, val hidden: Boolean,
)
@Serializable data class RecordRow(val rev: Long, val formId: String, val key: String, val rowVersion: Long, val hash: String, val values: Vals, val copy: String)

@Serializable enum class Power { @SerialName("on") On, @SerialName("stop_asked") StopAsked, @SerialName("stopped") Stopped, @SerialName("starting") Starting }
@Serializable enum class BoxPhase { @SerialName("started") Started, @SerialName("matched") Matched, @SerialName("changed") Changed, @SerialName("failed") Failed }
@Serializable enum class Holder { @SerialName("driver") Driver, @SerialName("person") Person }

@Serializable data class JobInSnapshot(
    val id: String, val kind: JobKind, val state: JobState, val stateVersion: Long, val queuePosition: Int? = null, val reason: String? = null, val receipt: ReceiptView? = null,
)

/** Everything the machine tells a phone. */
@Serializable(LiveEventReader::class) sealed interface LiveEvent { val shopId: String; val fence: Long; val seq: Long }

@Serializable data class Snapshot(
    override val shopId: String, override val fence: Long, override val seq: Long, val t: String, val headRev: Long, val eventNo: Long, val power: Power, val paused: Boolean, val jobs: List<JobInSnapshot>,
) : LiveEvent
@Serializable data class RowPart(val row: Int, val cells: String, val colours: String)
@Serializable data class ScreenSaid(
    override val shopId: String, override val fence: Long, override val seq: Long, val t: String, val full: Boolean, val frame: Long, val baseFrame: Long? = null, val rows: Int? = null, val cols: Int? = null,
    val cells: String? = null, val colours: String? = null, val changed: List<RowPart>? = null, val cursor: List<Int>, val table: String? = null,
) : LiveEvent
@Serializable data class BoxSaid(override val shopId: String, override val fence: Long, override val seq: Long, val t: String, val jobId: String, val key: String, val phase: BoxPhase) : LiveEvent
@Serializable data class JobSaid(
    override val shopId: String, override val fence: Long, override val seq: Long, val t: String, val id: String, val kind: JobKind, val state: JobState, val stateVersion: Long, val headRev: Long,
    val queuePosition: Int? = null, val reason: String? = null, val receipt: ReceiptView? = null,
) : LiveEvent {
    val job get() = JobInSnapshot(id, kind, state, stateVersion, queuePosition, reason, receipt)
}
@Serializable data class RecordSaid(
    override val shopId: String, override val fence: Long, override val seq: Long, val t: String, val op: String, val rev: Long, val formId: String, val key: String, val rowVersion: Long, val hash: String? = null, val values: Vals? = null,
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
    Contract.CUT_ASK, Contract.CUT, Contract.CUT_STATE, Contract.WAKE_ASK, Contract.WAKE, Contract.GUEST, Contract.PREVIEW,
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
    val PREVIEW = Shaped("UndoPreview", UndoPreview.serializer())

    fun form(value: JsonElement) = FORM.read(value)
    fun cloudJob(value: JsonElement) = JOB.read(value)
    fun liveEvent(value: JsonElement) = EVENT.read(value)
    fun rows(value: JsonElement): List<RecordRow> = value.jsonArray.map(ROW::read)

    /** Null for anything that is not a message of the contract. */
    fun liveEventOrNull(text: String): LiveEvent? = try { liveEvent(json.parseToJsonElement(text)) } catch (_: SerializationException) { null } catch (_: NotTheContract) { null }

    /** The answer of the database about one job. It has no name of its own in the contract, so it is read as the one job of a snapshot. */
    fun jobAnswer(value: JsonElement): JobInSnapshot? {
        val wrong = mutableListOf<Issue>().also { JOB_IN_SNAPSHOT.look(value, "job", it) }
        return if (wrong.isEmpty()) runCatching { json.decodeFromJsonElement(JobInSnapshot.serializer(), value) }.getOrNull() else null
    }
}
