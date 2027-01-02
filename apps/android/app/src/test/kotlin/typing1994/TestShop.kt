package typing1994

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Looper
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import java.io.File
import java.net.HttpURLConnection
import java.net.URI
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.rules.ExternalResource
import org.robolectric.Shadows.shadowOf
import typing1994.logic.Addresses
import typing1994.logic.Site

/** The small shop of testshop/shop.py, on this computer, and an app that talks to it through the real network code. */
class TestShop(private val connected: Boolean = true, private val net: String = "good", private val site: String = "https://1994.example", private val start: String? = null, private val before: () -> Unit = {}) : ExternalResource() {
    private lateinit var server: Process
    private var port = 0
    lateinit var parts: Parts
    val safe = TestSafe()

    override fun before() {
        before.invoke()
        server = ProcessBuilder("python3", File(System.getProperty("testshop")!!, "shop.py").path, "0", "127.0.0.1").redirectErrorStream(true).start()
        port = server.inputStream.bufferedReader().readLine().substringAfter("test shop on ").toInt()
        if (net != "good") set("""{"net":"$net"}""")
        start?.let(::set)
        val app = ApplicationProvider.getApplicationContext<TypingApp>()
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        parts = Parts(app, if (connected) Addresses("http://127.0.0.1:$port", "test", "http://127.0.0.1:$port") else null, "test.db", safe, Site.of(site))
        app.instead = parts
    }

    override fun after() { server.destroy(); server.waitFor() }

    fun set(json: String): JsonObject = say("POST", json)
    fun state(): JsonObject = say("GET", null)
    fun jobs(): List<JsonObject> = state().getValue("jobs").jsonArray.map { it.jsonObject }
    /** Of the shops that are still there: which phones wrote, and the keys. */
    fun devices() = state().getValue("devices").jsonArray.map { it.jsonPrimitive.content }.distinct()
    fun credentials() = state().getValue("keys").jsonArray.map { it.jsonPrimitive.content }
    fun asked(): List<String> = state().getValue("asked").jsonArray.map { it.jsonPrimitive.content }

    private fun say(method: String, body: String?): JsonObject {
        val c = URI("http://127.0.0.1:$port/test").toURL().openConnection() as HttpURLConnection
        c.requestMethod = method
        if (body != null) { c.doOutput = true; c.outputStream.use { it.write(body.toByteArray()) } }
        return Json.parseToJsonElement(c.inputStream.bufferedReader().readText()).jsonObject
    }
}

/** Robolectric has no safe of the system. The real one is tested on a phone, in SafeTest. */
class TestSafe : typing1994.logic.Safe {
    var key: Int? = null
    private fun turn(text: String, by: Int) = text.map { (it.code xor by).toChar() }.joinToString("")
    override fun seal(plain: String) = turn(plain, key ?: 3.also { key = it })
    override fun open(sealed: String) = key?.let { turn(sealed, it) }
    override fun forget() { key = null }
}

/** Lets the real network and the pretended clock of the phone go on together until something is true. */
fun AndroidComposeTestRule<*, *>.until(what: String, seconds: Int = 15, isTrue: () -> Boolean) {
    val end = System.nanoTime() + seconds * 1_000_000_000L
    while (true) {
        shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(20))
        waitForIdle()
        if (isTrue()) return
        if (System.nanoTime() > end) throw AssertionError("Still not: $what")
        Thread.sleep(5)
    }
}

/** A picture of the whole window, in build/pictures. */
fun Activity.picture(folder: String, name: String) {
    val view = window.decorView
    val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
    view.draw(Canvas(bitmap))
    val file = File(System.getProperty("pictures")!!, "$folder/$name.png")
    file.parentFile!!.mkdirs()
    file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
}

fun AndroidComposeTestRule<*, *>.onAllNodesWithTextCount(text: String) = onAllNodes(androidx.compose.ui.test.hasText(text)).fetchSemanticsNodes().size
fun AndroidComposeTestRule<*, *>.onNodeWithContentDescriptionOf(text: String) = onNode(androidx.compose.ui.test.hasContentDescription(text) and androidx.compose.ui.test.hasClickAction())
fun kotlinx.coroutines.CoroutineScope.launchIn(work: suspend () -> Unit) { launch { work() } }
