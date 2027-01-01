package typing1994.contract

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** The same example files that TypeScript and Rust read. */
object Recorded {
    class Example(val file: File, val schema: String, val value: JsonElement)

    private val root = File(checkNotNull(System.getProperty("recorded")) { "no recorded examples" })

    fun folder(name: String): List<Example> = root.resolve(name).listFiles { f -> f.extension == "json" }.orEmpty().sorted().map(::read)

    fun value(path: String): JsonElement = read(root.resolve("$path.json")).value

    private fun read(file: File): Example {
        val all = Json.parseToJsonElement(file.readText()).jsonObject
        return Example(file, all.getValue("schema").jsonPrimitive.content, all.getValue("value"))
    }

    fun event(name: String): LiveEvent = Contract.liveEvent(value("events/$name"))
    val form: Form get() = Contract.form(value("shapes/form"))
    val add: Job get() = Contract.cloudJob(value("requests/add"))
    val snapshot: Snapshot get() = event("snapshot") as Snapshot
}

fun JsonElement.with(name: String, value: JsonElement) = JsonObject(jsonObject + (name to value))

/** How every function of the database gives back a job. The rules of the contract are not asked here, so a test can also send a bad one. */
fun answerOf(job: JobInSnapshot, shopId: String = Recorded.add.shopId): JsonObject =
    JsonObject(Contract.json.encodeToJsonElement(JobInSnapshot.serializer(), job).jsonObject + mapOf("shopId" to JsonPrimitive(shopId), "rightsVersion" to JsonPrimitive(1)))
