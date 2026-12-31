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
import java.net.ServerSocket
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

/** The small shop of testshop/shop.py, on this computer, and an app that talks to it through the real network code. */
class TestShop(private val connected: Boolean = true, private val before: () -> Unit = {}) : ExternalResource() {
    private lateinit var server: Process
    private val port = ServerSocket(0).use { it.localPort }
    lateinit var parts: Parts

    override fun before() {
        before.invoke()
        server = ProcessBuilder("python3", File(System.getProperty("testshop")!!, "shop.py").path, "$port", "127.0.0.1").redirectErrorStream(true).start()
        check(server.inputStream.bufferedReader().readLine().startsWith("test shop on"))
        val app = ApplicationProvider.getApplicationContext<TypingApp>()
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        parts = Parts(app, if (connected) Addresses("http://127.0.0.1:$port", "test", "http://127.0.0.1:$port") else null, "test.db")
        app.instead = parts
    }

    override fun after() { server.destroy(); server.waitFor() }

    fun set(json: String): JsonObject = say("POST", json)
    fun state(): JsonObject = say("GET", null)
    fun jobs(): List<JsonObject> = state().getValue("jobs").jsonArray.map { it.jsonObject }
    fun asked(): List<String> = state().getValue("asked").jsonArray.map { it.jsonPrimitive.content }

    private fun say(method: String, body: String?): JsonObject {
        val c = URI("http://127.0.0.1:$port/test").toURL().openConnection() as HttpURLConnection
        c.requestMethod = method
        if (body != null) { c.doOutput = true; c.outputStream.use { it.write(body.toByteArray()) } }
        return Json.parseToJsonElement(c.inputStream.bufferedReader().readText()).jsonObject
    }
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
