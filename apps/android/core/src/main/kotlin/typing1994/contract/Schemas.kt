// The contract of packages/contract/src/index.ts, rule by rule and in the same order.
// Both read the same examples in packages/contract/recorded. A change there must be made here too, or the test fails.
package typing1994.contract

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long

const val CONTRACT_VERSION = 1

private val count = whole(0)
private val fromOne = whole(1)
private val any = text()
private val some = text(1)
private val id = text(1, 80)
private val vals = record(fieldKey, text(max = 2000), most = 64)
/** The same by the columns of a file, or by any other name. */
private val named = record(id, text(max = 2000), most = 64)
private val hexes = record(any, hex)

private val jobState = one("waiting", "typing", "checking", "saved", "refused", "conflict", "unsure", "set_aside", "undone", "dropped")
private val role = one("owner", "staff", "guest")
private val place = one("cloud", "old_pc", "practice")

private fun JsonObject.obj(k: String) = getValue(k).jsonObject
private fun JsonObject.say(k: String) = getValue(k).jsonPrimitive.content
private fun JsonObject.num(k: String) = getValue(k).jsonPrimitive.long
private fun JsonObject.all(k: String): JsonArray = getValue(k).jsonArray

private val letterMapRule = shape(
    "table" to some, "tableSha" to sha, "proof" to one("mark", "words", "person", "none"), "evidenceId" to maybe(any),
    "order" to one("logical", "visual"), "shaped" to yesNo,
).and { m, wrong -> if (m.say("proof") != "none" && m["evidenceId"]?.jsonPrimitive?.content.isNullOrEmpty()) wrong("evidenceId", "a proven table names its evidence") }

private val textRule = shape("input" to letterMapRule, "screen" to letterMapRule, "storage" to letterMapRule, "keyboard" to any, "fontSha" to maybe(sha), "provenLetters" to any)

private val dateRule = shape(
    "order" to one("dmy", "mdy", "ymd"), "yearDigits" to number(2, 4),
    "century" to orNull(shape("from" to whole(), "evidenceId" to any)), "calendar" to one("gregory", "persian", "buddhist"),
)
private val numberRule = shape("decimal" to one(".", ","), "places" to whole(0, 8), "stored" to some)

private val boxRule = shape(
    "key" to fieldKey, "screen" to any, "at" to row(count, count, fromOne), "column" to any, "required" to yesNo, "maxBytes" to fromOne,
    "letters" to one("as_typed", "capitals"), "date" to maybe(dateRule), "number" to maybe(numberRule), "choices" to maybe(list(any, 1)),
    "mask" to maybe(any), "readBack" to one("same", "trimmed", "masked"),
)
private val fieldRule = shape("key" to fieldKey, "label" to some, "oldLabel" to any, "hint" to maybe(any), "kind" to one("text", "number", "date", "choice"), "box" to boxRule, "hiddenFor" to list(role), "fixed" to maybe(text(1, 2000)))
private val formRule = shape(
    "id" to id, "programId" to id, "version" to fromOne, "name" to some, "oldLanguage" to text(2), "text" to textRule,
    "file" to some, "rowKey" to shape("box" to maybe(fieldKey), "picked" to yesNo), "fields" to list(fieldRule, 1),
).and { form, wrong ->
    val keys = form.all("fields").map { it.jsonObject.say("key") }
    if (keys.toSet().size != keys.size) wrong("fields", "two fields have the same key")
    form.all("fields").forEachIndexed { i, f -> if (f.jsonObject.say("key") != f.jsonObject.obj("box").say("key")) wrong("fields[$i].box.key", "a field and its box need the same key") }
    val key = form.obj("rowKey")["box"]?.jsonPrimitive?.content
    val filled = if (key == null) form.obj("rowKey").getValue("picked").jsonPrimitive.boolean else form.all("fields").any { it.jsonObject.say("key") == key && "fixed" !in it.jsonObject }
    if (!filled) wrong("rowKey.box", "the key has a box that somebody fills, or the program picks it")
}

private val namedKey = one(
    "Enter", "Esc", "Tab", "BackTab", "Backspace", "Insert", "Delete", "Home", "End", "PageUp", "PageDown", "Up", "Down", "Left", "Right",
    "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "CtrlW", "CtrlEnter", "CtrlEnd",
)
private val keyRule = either(shape("key" to namedKey), shape("text" to text(1, 80)))

// White space as Unicode names it. Java and Android each have a shorter list of their own.
private val spaces = (0x09..0x0D).toSet() + (0x2000..0x200A) + setOf(0x20, 0x85, 0xA0, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000)
private fun String.blank() = codePoints().allMatch { it in spaces }
private val lineRule = shape("row" to whole(0, 49), "col" to whole(0, 79), "width" to whole(1, 80), "text" to some).and { l, wrong ->
    val words = l.say("text")
    if (l.num("col") + l.num("width") > 80) wrong("width", "the question runs off the screen")
    if (words.split(' ').any { word -> word.isEmpty() || word.codePoints().anyMatch { it in spaces } }) wrong("text", "words with one space between")
    if (words.codePointCount(0, words.length) > l.num("width")) wrong("text", "the question is wider than its area")
}
/** The whole line of a question holds the words that it is known by. */
private fun Rule.named(by: String) = and { step, wrong ->
    val cue = step[by]?.jsonPrimitive?.content
    if ("line" in step && (cue == null || cue.blank() || cue !in step.obj("line").say("text"))) wrong("line", "the question must contain its cue")
}
private val keyStepRule = shape("press" to keyRule, "waitFor" to maybe(any), "line" to maybe(lineRule)).named("waitFor")
private val sideKind = one("counter", "index", "memo", "date", "header")
private val sideChangeRule = shape("file" to some, "kind" to sideKind, "column" to maybe(any), "note" to any)

private val formMapRule = shape(
    "formId" to id, "programId" to id, "version" to fromOne, "startKeys" to list(keyStepRule), "pathKeys" to list(keyStepRule), "boxes" to list(boxRule, 1),
    "endKeys" to list(keyStepRule, 1), "leaveKeys" to list(keyStepRule), "afterSaveAnswers" to list(shape("whenShown" to some, "press" to list(keyRule, 1), "line" to maybe(lineRule)).named("whenShown")),
    "expectTitle" to shape("row" to count, "col" to count, "text" to some), "screenPrint" to sha, "maskedCells" to list(row(count, count, fromOne)),
    "file" to some, "keyColumn" to some,
    "openRow" to shape("by" to one("key", "column", "last"), "column" to maybe(some), "keys" to list(keyStepRule, 1))
        .and { o, wrong -> if (o.say("by") == "column" && "column" !in o) wrong("column", "which column") },
    "sideChanges" to list(sideChangeRule), "text" to textRule, "dangerKeys" to list(shape("label" to any, "press" to keyRule)), "handFixes" to count,
)

private val fixedLayoutRule = shape(
    "recordBytes" to fromOne, "headerBytes" to count,
    "columns" to list(shape("name" to some, "at" to count, "len" to fromOne, "type" to some, "places" to maybe(count)), 1),
).and { l, wrong ->
    l.all("columns").forEachIndexed { i, c -> if (c.jsonObject.num("at") + c.jsonObject.num("len") > l.num("recordBytes")) wrong("columns[$i]", "a column runs past the end of its record") }
}
private val bookTableRule = shape("file" to some, "reader" to one("dbf", "fixed"), "keyColumn" to some, "layout" to maybe(fixedLayoutRule))
    .and { t, wrong -> if (t.say("reader") == "fixed" && "layout" !in t) wrong("layout", "a fixed-size table needs its layout") }

private val programManifestRule = shape(
    "id" to id, "version" to fromOne, "name" to some, "maker" to some, "year" to orNull(whole(1975, 2015)), "yearProof" to any, "country" to text(2, 2),
    "language" to text(2), "licence" to some, "source" to address(), "mayShare" to yesNo, "mayHost" to yesNo, "mayFilm" to yesNo,
    "start" to shape("command" to some, "dosCountry" to count, "keyboard" to any, "machine" to any, "conf" to named),
    "typing" to one("scan_code", "zero_scan_code", "space_scan_code", "screen_keys"), "fixedFiles" to record(any, sha), "bookFiles" to list(any, 1),
    "tables" to list(bookTableRule, 1), "originalSha" to sha, "cleanBookSha" to sha,
)

// ---------- jobs ----------

private fun jobs(place: String): Rule {
    fun body(kind: String, vararg more: Pair<String, Any>) =
        kind to shape("id" to uuid, "deviceId" to uuid, "shopId" to uuid, "placeVersion" to fromOne, "place" to one(place), "kind" to one(kind), *more)
    val typed = arrayOf("formId" to id, "formVersion" to fromOne, "values" to vals, "draft" to maybe(shape("id" to uuid, "version" to fromOne)))
    return pick(
        "kind",
        body("add", *typed),
        body("edit", *typed, "editsRow" to shape("key" to some, "rowVersion" to fromOne, "seenHash" to sha)),
        body("desk", "sessionId" to id),
        body("undo", "targetJobId" to uuid, "expectedHead" to count, "previewId" to uuid),
        body("restore", "targetRev" to count, "expectedHead" to count),
        body("import", "uploadSha" to sha, "expectedHead" to count),
    )
}
private val jobKind = one("add", "edit", "desk", "undo", "restore", "import")

// ---------- receipts ----------

private fun receipts(vararg seen: Pair<String, Any>): Rule {
    fun body(kind: String, vararg more: Pair<String, Any>) = kind to shape(*seen, "kind" to one(kind), *more)
    val typed = arrayOf(
        "file" to some, "changedRowKey" to some, "fileRowKey" to some, "screenRowKey" to some, "asked" to vals, "screenReadback" to vals, "found" to vals,
        "askedBytes" to hexes, "foundBytes" to hexes, "notSeenOnScreen" to list(any), "reopenedSame" to onlyTrue, "rowsBefore" to count, "rowsAfter" to count,
    )
    return pick(
        "kind",
        body("add", *typed, "oldRowsSame" to onlyTrue),
        body("edit", *typed, "otherRowsSame" to onlyTrue),
        body("undo", "goneRowKey" to some, "laterJobsSame" to onlyTrue),
        body("restore", "sameAsRev" to count),
        body("desk", "changedRowKeys" to list(any)),
        body("import", "changedRowKeys" to list(any), "newPlaceVersion" to whole(2)),
    ).and { r, wrong -> if (r.say("kind") == "add" || r.say("kind") == "edit") typedProblems(r, wrong) }
}

private fun typedProblems(r: JsonObject, wrong: (String, String) -> Unit) {
    if (r.say("changedRowKey") != r.say("fileRowKey") || r.say("fileRowKey") != r.say("screenRowKey")) wrong("fileRowKey", "the three row keys are not the same row")
    val asked = r.obj("asked")
    if (asked.isEmpty()) wrong("asked", "nothing was asked")
    for (part in listOf("screenReadback", "found", "askedBytes", "foundBytes")) {
        for (k in asked.keys - r.obj(part).keys) wrong("$part.$k", "a field is missing")
        for (k in r.obj(part).keys - asked.keys) wrong("$part.$k", "a field nobody asked for")
    }
    val hidden = r.all("notSeenOnScreen").map { it.jsonPrimitive.content }
    for (k in hidden) if (k !in asked) wrong("notSeenOnScreen", "a field nobody asked for")
    for (k in asked.keys) {
        fun other(part: String, than: JsonElement?) = r.obj(part)[k].let { it != null && it != than }
        if (other("screenReadback", asked[k]) && k !in hidden) wrong("screenReadback.$k", "the screen shows something else")
        if (asked.say(k) != "" && r.obj("askedBytes")[k]?.jsonPrimitive?.content == "") wrong("askedBytes.$k", "a value without its bytes")
        if (other("found", asked[k])) wrong("found.$k", "the file holds something else")
        if (other("foundBytes", r.obj("askedBytes")[k])) wrong("foundBytes.$k", "the bytes are not the same")
    }
    val want = r.num("rowsBefore") + if (r.say("kind") == "add") 1 else 0
    if (r.num("rowsAfter") != want) wrong("rowsAfter", "expected $want rows after")
}

private val draftSeen = arrayOf<Pair<String, Any>>("jobId" to uuid, "place" to place, "parentRev" to count, "sha" to sha, "ms" to count, "otherFilesChanged" to list(any))
private val receiptRule = receipts(*draftSeen, "shopId" to uuid, "rev" to fromOne)
    .and { r, wrong -> if (r.num("rev") <= r.num("parentRev")) wrong("rev", "a revision comes after its parent") }

private val receiptViewRule = shape(
    "jobId" to uuid, "place" to place, "kind" to jobKind, "rev" to fromOne, "device" to text(max = 80), "file" to maybe(some), "changedRowKey" to maybe(some),
    "targetJobId" to maybe(uuid), "goneRowKey" to maybe(some), "laterJobsSame" to maybe(onlyTrue), "sameAsRev" to maybe(count), "rowsBefore" to maybe(count), "rowsAfter" to maybe(count), "ms" to count,
    "fields" to list(shape("key" to fieldKey, "asked" to maybe(any), "shown" to maybe(any), "found" to maybe(any), "notSeenOnScreen" to maybe(yesNo))),
    "restricted" to maybe(onlyTrue), "hidden" to list(fieldKey),
    "notInIndex" to maybe(list(shape("file" to some, "key" to some, "index" to some, "sameAs" to some), 1, 20)), "notInIndexMore" to maybe(fromOne),
).and { r, wrong ->
    val kind = r.say("kind")
    val typed = kind == "add" || kind == "edit"
    if ("file" !in r && (kind == "undo" || typed && r.say("place") != "old_pc")) wrong("file", "it names the file")
    if (("sameAsRev" in r) != (kind == "restore")) wrong("sameAsRev", "a restore, and nothing else, names the revision that it is equal to")
    if ("sameAsRev" in r && r.num("sameAsRev") >= r.num("rev")) wrong("sameAsRev", "a restore is equal to an older revision")
    val boxes = r.all("hidden").map { it.jsonPrimitive.content } + r.all("fields").map { it.jsonObject.say("key") }
    if (boxes.distinct().size != boxes.size) wrong("hidden", "a box is there once, or hidden once")
    if ("restricted" in r && kind != "edit") wrong("restricted", "only an edit can change a part that this person cannot see")
    val notes = r["notInIndex"]?.jsonArray.orEmpty().map { it.jsonObject }
    if (notes.isNotEmpty() && kind == "restore") wrong("notInIndex", "a restore has no note about an index")
    if (notes.any { it["key"] == it["sameAs"] || kind == "undo" && it["key"] == r["goneRowKey"] }) wrong("notInIndex", "the note names two records, and the first is in the book")
    if ("notInIndexMore" in r && notes.size != 20) wrong("notInIndexMore", "more only after a full list")
    if (notes.distinctBy { listOf(it["file"], it["key"], it["index"]) }.size != notes.size) wrong("notInIndex", "one note for a record and an index")
    if (typed && "changedRowKey" !in r && r.say("place") != "old_pc") wrong("changedRowKey", "it names the record that changed")
    if (!typed && "changedRowKey" in r) wrong("changedRowKey", "only an add or an edit changes one record")
    val undo = listOf("targetJobId", "goneRowKey", "laterJobsSame")
    if (kind != "undo") { if (undo.any { it in r }) wrong("targetJobId", "only an undo takes something back") }
    else {
        if (undo.any { it !in r }) wrong("targetJobId", "an undo names the entry, the record that is gone, and that the later ones are the same")
        if ("rowsBefore" !in r || "rowsAfter" !in r || r.num("rowsAfter") != r.num("rowsBefore") - 1) wrong("rowsAfter", "an undo leaves one row less")
    }
}
private val recordRowRule = shape("rev" to count, "formId" to id, "key" to some, "rowVersion" to fromOne, "hash" to sha, "values" to vals, "copy" to sha)

// ---------- the socket ----------

private val power = one("on", "stop_asked", "stopped", "starting")
private val cursor = row(whole(0, 49), whole(0, 79))
/** A receipt is about the job that carries it. */
private fun ownReceipt(j: JsonObject, wrong: (String, String) -> Unit) {
    val r = j["receipt"]?.jsonObject ?: return
    if (r.say("jobId") != j.say("id") || r.say("kind") != j.say("kind")) wrong("receipt", "the receipt of another job or kind")
}
private val jobParts = arrayOf<Pair<String, Any>>(
    "id" to uuid, "kind" to jobKind, "state" to jobState, "stateVersion" to fromOne, "queuePosition" to maybe(count), "reason" to maybe(any), "receipt" to maybe(receiptViewRule), "receiptTooLarge" to maybe(onlyTrue),
)
/** Saved has its receipt, or the word that the receipt did not fit into the message. Never both. */
private fun receiptOrRoom(j: JsonObject, wrong: (String, String) -> Unit) {
    if ("receiptTooLarge" in j && ("receipt" in j || j.say("state") == "waiting")) wrong("receiptTooLarge", "it has its receipt, or the receipt was too large")
    if (j.say("state") == "saved" && "receipt" !in j && "receiptTooLarge" !in j) wrong("receipt", "saved needs its receipt")
}
private fun Rule.ofJob() = and { j, wrong ->
    receiptOrRoom(j, wrong)
    if (j.say("state") == "waiting" && "queuePosition" !in j) wrong("queuePosition", "waiting needs its place in line")
    ownReceipt(j, wrong)
}
internal val JOB_IN_SNAPSHOT = shape(*jobParts).ofJob()
private val jobAnswerRule = shape(*jobParts, "shopId" to uuid, "rightsVersion" to fromOne, "draftId" to maybe(uuid)).ofJob()

private fun event(t: String, vararg more: Pair<String, Any>) = shape("shopId" to uuid, "fence" to fromOne, "seq" to fromOne, "t" to one(t), *more)
private fun jobEvent(state: Rule, vararg more: Pair<String, Any>) =
    event("job", "id" to uuid, "kind" to jobKind, "stateVersion" to fromOne, "headRev" to count, "state" to state, *more)
private val withReceipt = arrayOf<Pair<String, Any>>("receipt" to maybe(receiptViewRule), "receiptTooLarge" to maybe(onlyTrue))
private val otherJob = jobEvent(jobState, "reason" to maybe(any), *withReceipt)
private val keyboard = arrayOf("holder" to one("person"), "until" to moment)

private val liveEventRule = pick(
    "t",
    "snapshot" to event("snapshot", "headRev" to count, "eventNo" to count, "rightsVersion" to fromOne, "power" to power, "paused" to yesNo, "jobs" to list(JOB_IN_SNAPSHOT)),
    "screen" to either(
        event("screen", "full" to onlyTrue, "frame" to fromOne, "rows" to number(25, 43, 50), "cols" to number(80), "cells" to base64, "colours" to base64, "cursor" to cursor, "table" to some),
        event("screen", "full" to onlyFalse, "frame" to fromOne, "baseFrame" to fromOne, "changed" to list(shape("row" to whole(0, 49), "cells" to base64, "colours" to base64)), "cursor" to cursor),
    ),
    "box" to event("box", "jobId" to uuid, "key" to fieldKey, "phase" to one("started", "matched", "changed", "failed")),
    "job" to pick(
        "state",
        "saved" to jobEvent(jobState, *withReceipt),
        "waiting" to jobEvent(jobState, "queuePosition" to count),
        *listOf("typing", "checking", "refused", "conflict", "unsure", "set_aside", "undone", "dropped").map { it to otherJob }.toTypedArray(),
    ),
    "record" to pick(
        "op",
        "upsert" to event("record", "op" to one("upsert"), "rev" to fromOne, "formId" to id, "key" to any, "rowVersion" to fromOne, "hash" to sha, "values" to vals),
        "delete" to event("record", "op" to one("delete"), "rev" to fromOne, "formId" to id, "key" to any, "rowVersion" to fromOne),
        // The record changed and does not fit into a message, so what a phone knew of it is old.
        "too_large" to event("record", "op" to one("too_large"), "rev" to fromOne, "formId" to id, "key" to any, "rowVersion" to fromOne),
    ),
    "bytes" to event("bytes", "file" to some, "at" to count, "hex" to hex),
    "power" to event("power", "state" to power),
    "keyboard" to either(
        event("keyboard", "holder" to one("driver"), "mine" to onlyFalse),
        event("keyboard", *keyboard, "mine" to onlyFalse),
        event("keyboard", *keyboard, "mine" to onlyTrue, "jobId" to uuid, "lease" to fromOne),
    ),
    "line" to event("line", "paused" to yesNo, "reason" to maybe(any)),
    "here" to event("here"),
).and { e, wrong ->
    val receipts = if (e.say("t") == "snapshot") e.all("jobs").mapNotNull { it.jsonObject["receipt"] } else listOfNotNull(e["receipt"])
    if ("headRev" in e) for (r in receipts) if (r.jsonObject.num("rev") > e.num("headRev")) wrong("headRev", "a receipt from after the head")
    if (e.say("t") == "job") { receiptOrRoom(e, wrong); ownReceipt(e, wrong) }
    if (e.say("t") == "screen") screenProblems(e, wrong)
}

private fun screenProblems(e: JsonObject, wrong: (String, String) -> Unit) {
    fun bytes(p: JsonObject, k: String) = p.say(k).let { it.length / 4 * 3 - (it.length - it.trimEnd('=').length) }
    val full = e.getValue("full").jsonPrimitive.boolean
    val want = if (full) e.num("rows").toInt() * 80 else 80
    val parts = if (full) listOf(e) else e.all("changed").map { it.jsonObject }
    if (parts.any { bytes(it, "cells") != want || bytes(it, "colours") != want }) wrong("cells", "expected $want cells and $want colours")
    if (!full && e.num("frame") <= e.num("baseFrame")) wrong("frame", "a frame comes after the one it builds on")
}

private val clientMessageRule = pick(
    "t",
    "look" to shape("t" to any),
    "need_snapshot" to shape("t" to any),
    "need_full_screen" to shape("t" to any),
    "give_keyboard" to shape("t" to any, "jobId" to uuid, "lease" to fromOne),
    "press" to shape("t" to any, "jobId" to uuid, "lease" to fromOne, "n" to fromOne, "press" to keyRule),
    "learn" to shape("t" to any, "programId" to id),
    "here" to shape("t" to any),
)

// ---------- the Gatekeeper ----------

private val credential = text(20, 200)
private val doorAnswerRule = pick(
    "source",
    "aws" to shape("source" to any, "url" to address("wss"), "token" to some, "port" to number(8080), "sees" to one("everything", "no_screen"), "endsAt" to moment),
    "starting" to shape("source" to any, "waitingFor" to one("database", "machine"), "retryAfterSeconds" to fromOne),
    "wait" to shape("source" to any, "retryAfterSeconds" to fromOne),
    "practice" to shape("source" to any, "reason" to one("full", "off")),
    "old_pc" to shape("source" to any),
    "old_app" to shape("source" to any),
)

private val rowChange = shape(
    "file" to any, "rowNumber" to fromOne, "key" to any, "before" to orNull(named), "after" to orNull(named), "beforeBytes" to orNull(hexes), "afterBytes" to orNull(hexes),
)
/** The one record that an undo takes out again, as the person knows it: by the keys of the form, without the boxes that this role may not see. */
private val goneRule = shape("file" to some, "rowNumber" to fromOne, "key" to some, "before" to vals, "after" to nothing, "beforeBytes" to nothing, "afterBytes" to nothing)
private val undoPreviewRule = shape("previewId" to uuid, "targetJobId" to uuid, "expectedHead" to fromOne, "gone" to list(goneRule, 1, 1), "laterJobs" to count, "endsAt" to moment)
private val byte = whole(0, 255)

/** Every shape by name, as in SCHEMAS of the contract. */
val SCHEMAS: Map<String, Rule> = mapOf(
    "LetterMap" to letterMapRule, "TextRule" to textRule, "DateRule" to dateRule, "NumberRule" to numberRule, "BoxRule" to boxRule, "Field" to fieldRule, "Form" to formRule,
    "Key" to keyRule, "KeyStep" to keyStepRule, "SideChange" to sideChangeRule, "FormMap" to formMapRule, "FixedLayout" to fixedLayoutRule, "BookTable" to bookTableRule, "ProgramManifest" to programManifestRule,
    "CloudJob" to jobs("cloud"), "PracticeJob" to jobs("practice"), "OldPcJob" to jobs("old_pc"),
    "Receipt" to receiptRule, "ReceiptDraft" to receipts(*draftSeen), "ReceiptView" to receiptViewRule, "JobAnswer" to jobAnswerRule, "RecordRow" to recordRowRule, "LiveEvent" to liveEventRule, "ClientMessage" to clientMessageRule,
    "DoorRequest" to shape("contract" to fromOne, "shopId" to uuid, "guestCredential" to maybe(credential)), "DoorAnswer" to doorAnswerRule,
    "CutRequest" to shape("shopId" to uuid, "when" to one("now", "typing", "after_save_key", "before_copy"), "jobId" to maybe(uuid), "guestCredential" to maybe(credential)),
    "CutAnswer" to shape("cutId" to uuid),
    "CutStatus" to shape("cutId" to uuid, "state" to one("asked", "stopped", "starting", "ready", "failed")),
    "WakeRequest" to shape("shopId" to uuid, "jobId" to maybe(uuid), "guestCredential" to maybe(credential)),
    "WakeAnswer" to shape("state" to one("on", "starting", "wait", "off")),
    "GuestShop" to shape("shopId" to uuid, "guestCredential" to credential, "endsAt" to moment),
    "Diff" to shape(
        "added" to list(rowChange), "changed" to list(rowChange), "deleted" to list(rowChange),
        "side" to list(shape("file" to any, "kind" to sideKind, "column" to maybe(any), "at" to count, "len" to count)),
        "refused" to list(shape("file" to any, "why" to any)), "rowsBefore" to count, "rowsAfter" to count,
    ),
    // What a visitor asks of the database, before the credential is added. Every function takes the shop, and our clients always send it.
    "AddJob" to shape("shop_id" to maybe(uuid), "job" to jobs("cloud")).and { a, wrong -> if (a["shop_id"].let { it != null && it != a.obj("job")["shopId"] }) wrong("job.shopId", "the job of another shop") },
    "ReadJob" to shape("shop_id" to maybe(uuid), "job_id" to uuid),
    "FindRecords" to shape("shop_id" to maybe(uuid), "form_id" to id, "query" to text(max = 2000)),
    "KeepMine" to shape("shop_id" to maybe(uuid), "request_id" to uuid, "job_id" to uuid, "row_version" to fromOne, "seen_hash" to sha),
    "TakeKeyboard" to shape("shop_id" to maybe(uuid), "request_id" to uuid),
    "PreviewUndo" to shape("shop_id" to maybe(uuid), "target_job_id" to uuid, "expected_head" to count),
    "RequestUndo" to shape("shop_id" to maybe(uuid), "request_id" to uuid, "preview_id" to uuid),
    "RestoreCopy" to shape("shop_id" to maybe(uuid), "request_id" to uuid, "rev" to count, "expected_head" to count),
    "PauseLine" to shape("shop_id" to maybe(uuid), "reason" to any),
    "ResumeLine" to shape("shop_id" to maybe(uuid)),
    "UndoPreview" to undoPreviewRule,
    // Null and pending say the same: a machine makes the preview now, so ask again.
    "PreviewAnswer" to either(nothing, shape("state" to one("pending")), undoPreviewRule),
    "ScreenError" to pick(
        "code",
        "odd_size" to shape("code" to any, "rows" to count, "cols" to count),
        "unknown_mode" to shape("code" to any, "mode" to count),
        "too_short" to shape("code" to any, "want" to count, "got" to count),
        "unknown_letter" to shape("code" to any, "row" to count, "col" to count, "byte" to byte),
    ),
    "FileError" to shape("code" to one("missing", "cut_short", "bad_header", "unknown_type", "unknown_letter", "no_layout"), "file" to any, "at" to maybe(count), "detail" to any),
    "BadByte" to shape("at" to count, "byte" to byte),
    "BadLetter" to shape("at" to count, "letter" to some, "why" to one("not_in_table", "not_proven", "two_tables_disagree")),
    "Phase" to shape("step" to one("start", "path", "form", "fill", "review", "save", "answer", "leave", "file", "reopen", "compare", "done"), "at" to count, "tries" to count),
    "ScreenEvidence" to shape("title" to any, "boxes" to list(shape("key" to fieldKey, "shown" to any, "bytes" to hex, "hidden" to yesNo)), "raw" to list(any)),
)

fun problems(schema: String, value: JsonElement): List<Issue> = mutableListOf<Issue>().also { SCHEMAS.getValue(schema).look(value, schema, it) }
