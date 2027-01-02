package typing1994.contract

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * 5,000 messages that a small change made odd (packages/contract/recorded/random.json). This app says yes and no exactly as the website and the machine do.
 * A change is a place in the example and the text that stands there from now on. Empty text takes the place out, and ~201:x is x written 201 times.
 */
class ChangedTest {
    private val many = Regex("~([0-9]+):(.+)")

    /** A change that finds no place any more does nothing. */
    private fun change(at: JsonElement, path: List<String>, next: JsonElement?): JsonElement {
        val key = path.first()
        val last = path.size == 1
        return when (at) {
            is JsonObject -> when {
                last -> JsonObject(if (next == null) at - key else at + (key to next))
                key in at -> JsonObject(at + (key to change(at.getValue(key), path.drop(1), next)))
                else -> at
            }
            is JsonArray -> {
                val n = key.toIntOrNull()?.takeIf { it in at.indices } ?: return at
                JsonArray(at.toMutableList().apply { if (!last) set(n, change(get(n), path.drop(1), next)) else if (next != null) set(n, next) else removeAt(n) })
            }
            else -> at
        }
    }
    private fun message(start: JsonElement, changes: List<Pair<String, String>>): String {
        val all = changes.foldIndexed(start) { n, v, (path, text) -> change(v, path.split("."), if (text.isEmpty()) null else JsonPrimitive("@$n@")) }
        return changes.foldIndexed(all.toString()) { n, out, (_, text) ->
            val next = many.matchEntire(text)?.let { "\"" + it.groupValues[2].repeat(it.groupValues[1].toInt()) + "\"" } ?: text
            out.replaceFirst("\"@$n@\"", next)
        }
    }

    @Test fun `every changed message gets the answer that stands in the file`() {
        val all = Json.parseToJsonElement(File(System.getProperty("recorded"), "random.json").readText()).jsonArray.map { it.jsonArray }
        val examples = listOf("events", "requests", "shapes").flatMap { folder -> Recorded.folder(folder).map { "$folder/${it.file.name}" to it } }.toMap()
        var good = 0
        val wrong = mutableListOf<String>()
        val here = all.filter { examples.getValue(it[0].jsonPrimitive.content).schema in SCHEMAS }
        for (one in here) {
            val name = one[0].jsonPrimitive.content
            val yes = one[1].jsonPrimitive.int == 1
            val changes = one.drop(2).map { it.jsonArray[0].jsonPrimitive.content to it.jsonArray[1].jsonPrimitive.content }
            val example = examples.getValue(name)
            if (yes) good++
            val said = runCatching { problems(example.schema, Contract.fromText(message(example.value, changes))).isEmpty() }.getOrDefault(false)
            if (said != yes) wrong += "$name ${example.schema} good=$yes $changes"
        }
        assertEquals("${wrong.size} of them", "", wrong.take(20).joinToString("\n"))
        assertTrue("${all.size} in the file, ${here.size} here, $good good", all.size >= 5000 && here.size >= 2000 && good > 300 && here.size - good > 300)
    }
}
