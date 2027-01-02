package typing1994.contract

import java.time.Instant
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

data class Issue(val path: String, val message: String)

/** One rule of the contract. It says everything that is wrong, with the place. */
fun interface Rule {
    fun look(value: JsonElement, path: String, wrong: MutableList<Issue>)
}

internal class Maybe(val rule: Rule)

private fun rule(message: String, fits: (JsonElement) -> Boolean) = Rule { v, path, wrong -> if (!fits(v)) wrong += Issue(path, message) }

private val JsonElement.text: String? get() = (this as? JsonPrimitive)?.takeIf { it.isString }?.content
/** The one way that this app reads a number: a whole one, written with digits only, that every side can hold. */
private val DIGITS = Regex("0|-?[1-9][0-9]*")
internal val JsonElement.whole: Long?
    get() = (this as? JsonPrimitive)?.takeIf { !it.isString && DIGITS.matches(it.content) }?.content?.toLongOrNull()?.takeIf { it in -MOST..MOST }
internal const val MOST = 2147483647L // every side can hold this one. A number beyond it is refused, also as a counter, a version or a revision

/** No true answer is longer, in bytes of UTF-8. Everything longer is thrown away unread, by whoever gets it first. */
const val LONGEST_ANSWER = 1 shl 20
internal fun fits(text: String): Boolean {
    var bytes = 0
    for (c in text) {
        bytes += when { c < '\u0080' -> 1; c < '\u0800' || c.isSurrogate() -> 2; else -> 3 }
        if (bytes > LONGEST_ANSWER) return false
    }
    return true
}
/** One half of a letter outside the first 65,536 stands for nothing, and the machine cannot hold it. `__proto__` is a name that the website refuses everywhere. */
private fun half(text: String): Boolean {
    var i = 0
    while (i < text.length) {
        val pair = text[i].isHighSurrogate() && i + 1 < text.length && text[i + 1].isLowSurrogate()
        if (text[i].isSurrogate() && !pair) return true
        i += if (pair) 2 else 1
    }
    return false
}
internal fun hasHalfLetter(v: JsonElement): Boolean = when (v) {
    is JsonObject -> v.any { (key, one) -> key == "__proto__" || half(key) || hasHalfLetter(one) }
    is JsonArray -> v.any(::hasHalfLetter)
    is JsonPrimitive -> v.isString && half(v.content)
}
/** Good JSON has a point or an exponent after a digit, or a minus before a zero, only in a number like 8.0, 8e0 or -0. The same signs in a text are letters. */
internal fun hasOddNumber(text: String): Boolean {
    var inText = false
    var before = ' '
    var i = 0
    while (i < text.length) {
        val c = text[i]
        if (inText) { if (c == '\\') i++ else if (c == '"') inText = false }
        else if (c == '"') inText = true
        else if (before in '0'..'9' && c in ".eE" || before == '-' && c == '0') return true
        before = c
        i++
    }
    return false
}

/** One letter is one Unicode code point, as the database counts them. */
internal fun text(min: Int = 0, max: Int = Int.MAX_VALUE) = rule("text of $min to $max letters") { v -> v.text?.let { it.codePointCount(0, it.length) in min..max } == true }
internal fun whole(min: Long = -MOST, max: Long = MOST) = rule("a whole number from $min to $max") { v -> v.whole?.let { it in min..max } == true }
internal val yesNo = rule("true or false") { v -> v is JsonPrimitive && !v.isString && v.booleanOrNull != null }
internal val nothing = rule("null") { it is JsonNull }
internal val onlyTrue = rule("only true") { v -> v is JsonPrimitive && !v.isString && v.booleanOrNull == true }
internal val onlyFalse = rule("only false") { v -> v is JsonPrimitive && !v.isString && v.booleanOrNull == false }
internal fun one(vararg names: String) = rule("one of ${names.joinToString()}") { it.text in names }
internal fun number(vararg numbers: Long) = rule("one of ${numbers.joinToString()}") { it.whole in numbers.toList() }

/** Lower case, with a version from 1 to 8 and the usual variant. The same pattern as on every other side. */
private val UUID = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")
internal fun isUuid(text: String) = UUID.matches(text)
internal val uuid = rule("a lower-case uuid") { v -> v.text?.let(::isUuid) == true }
/** The key of a field. Plain letters, so that every language finds the same two keys equal. A column of a file is no such key. */
private val FIELD = Regex("[a-z][A-Za-z0-9_]{0,79}")
internal val fieldKey = rule("a key of a field") { v -> v.text?.let(FIELD::matches) == true }
/** The name of a file or of a folder as DOS writes it, in capitals. One name only, never a path, and no device of DOS, also not with an ending. */
private const val DOS_SIGN = "[A-Z0-9_\\$~!#%\\&@\\^\\{\\}()'\\-]"
private val DOS_NAME = Regex("(?!(CON|PRN|AUX|NUL|CLOCK\\$|(COM|LPT)[1-9])(\\.|$))$DOS_SIGN{1,8}(\\.$DOS_SIGN{1,3})?")
internal val dosName = rule("a DOS name in capitals") { v -> v.text?.let(DOS_NAME::matches) == true }
private fun isHex(c: Char) = c in '0'..'9' || c in 'a'..'f'
internal val sha = rule("a sha-256 in lower-case hex") { v -> v.text?.let { it.length == 64 && it.all(::isHex) } == true }
internal val hex = rule("bytes as lower-case hex") { v -> v.text?.let { it.length % 2 == 0 && it.all(::isHex) } == true }
internal val base64 = rule("base64") { v -> v.text?.let { s -> s.length % 4 == 0 && s.trimEnd('=').let { b -> s.length - b.length <= 2 && b.all { c -> c in 'a'..'z' || c in 'A'..'Z' || c in '0'..'9' || c == '+' || c == '/' } } } == true }

/** With its seconds, and at most 9 decimals of them. */
private val TIME = Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z")
internal val moment = rule("a moment in world time") { v ->
    v.text?.let { TIME.matches(it) && runCatching { Instant.parse(it) }.isSuccess } == true
}
/** Plain signs without a space after the scheme, and nothing else is looked at. So every side reads the same addresses. */
internal fun address(scheme: String): Rule {
    val plain = Regex("$scheme://[A-Za-z0-9][!-~]*")
    return rule("an address") { v -> v.text?.let(plain::matches) == true }
}

internal fun maybe(rule: Rule) = Maybe(rule)
internal fun orNull(rule: Rule) = Rule { v, path, wrong -> if (v !is JsonNull) rule.look(v, path, wrong) }

/** An object with exactly these keys. One key more is refused. */
internal fun shape(vararg parts: Pair<String, Any>): Rule = Shape(parts.toMap())

internal class Shape(val parts: Map<String, Any>) : Rule {
    override fun look(value: JsonElement, path: String, wrong: MutableList<Issue>) {
        if (value !is JsonObject) { wrong += Issue(path, "an object"); return }
        for (key in value.keys) if (key !in parts) wrong += Issue("$path.$key", "a key that nobody knows")
        for ((key, part) in parts) {
            val rule = if (part is Maybe) part.rule else part as Rule
            val found = value[key]
            if (found != null) rule.look(found, "$path.$key", wrong) else if (part !is Maybe) wrong += Issue("$path.$key", "missing")
        }
    }
}

internal fun list(rule: Rule, min: Int = 0, max: Int = Int.MAX_VALUE) = Rule { v, path, wrong ->
    if (v !is JsonArray) wrong += Issue(path, "a list")
    else {
        if (v.size !in min..max) wrong += Issue(path, "from $min to $max")
        v.forEachIndexed { i, e -> rule.look(e, "$path[$i]", wrong) }
    }
}

internal fun row(vararg rules: Rule) = Rule { v, path, wrong ->
    if (v !is JsonArray || v.size != rules.size) wrong += Issue(path, "a list of ${rules.size}")
    else rules.forEachIndexed { i, r -> r.look(v[i], "$path[$i]", wrong) }
}

internal fun record(key: Rule, value: Rule, most: Int = Int.MAX_VALUE) = Rule { v, path, wrong ->
    if (v !is JsonObject) wrong += Issue(path, "an object")
    else {
        if (v.size > most) wrong += Issue(path, "too many fields")
        for ((k, e) in v) {
            // JavaScript loses such a key and says nothing.
            if (k == "__proto__") wrong += Issue("$path.$k", "no name for anything")
            key.look(JsonPrimitive(k), "$path.$k", wrong)
            value.look(e, "$path.$k", wrong)
        }
    }
}

/** The key `by` says which of the shapes it is. */
internal fun pick(by: String, vararg shapes: Pair<String, Rule>): Rule {
    val all = shapes.toMap()
    return Rule { v, path, wrong ->
        val found = (v as? JsonObject)?.get(by)?.text?.let(all::get)
        if (found == null) wrong += Issue("$path.$by", "one of ${all.keys.joinToString()}") else found.look(v, path, wrong)
    }
}

internal fun either(vararg rules: Rule) = Rule { v, path, wrong ->
    if (rules.none { r -> mutableListOf<Issue>().also { r.look(v, path, it) }.isEmpty() }) wrong += Issue(path, "none of the ${rules.size} shapes")
}

/** A check over the whole value. It runs only when every part of it is right, so it may trust them. */
internal fun Rule.and(check: (JsonObject, (String, String) -> Unit) -> Unit) = Rule { v, path, wrong ->
    val before = wrong.size
    look(v, path, wrong)
    if (wrong.size == before) check(v as JsonObject) { at, message -> wrong += Issue("$path.$at", message) }
}
