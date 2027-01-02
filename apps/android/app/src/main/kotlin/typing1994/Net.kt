// The network: requests and the one socket, with OkHttp.
package typing1994

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import typing1994.logic.Ears
import typing1994.logic.Http
import typing1994.contract.LONGEST_ANSWER
import typing1994.logic.Reply
import typing1994.logic.Times
import typing1994.logic.Wire
import typing1994.logic.Wires

private val JSON = "application/json".toMediaType()

/** OkHttp sends a request again by itself when the line breaks after it went out. An entry must not go out twice before the shop was asked about it. */
private class Once(text: String) : RequestBody() {
    private val whole = text.toRequestBody(JSON)
    override fun contentType() = whole.contentType()
    override fun contentLength() = whole.contentLength()
    override fun writeTo(sink: okio.BufferedSink) = whole.writeTo(sink)
    override fun isOneShot() = true
}

/** scope runs on the main thread, and so does everything that the socket says. */
class Net(private val scope: CoroutineScope) : Http, Wires {
    // Following a redirect could carry the key of the shop to another server.
    private val client = OkHttpClient.Builder().callTimeout(Times.QUESTION_LIMIT, TimeUnit.MILLISECONDS).followRedirects(false).followSslRedirects(false).build()
    private val sockets = client.newBuilder().callTimeout(0, TimeUnit.SECONDS).readTimeout(0, TimeUnit.SECONDS).build()

    override suspend fun call(method: String, url: String, headers: Map<String, String>, body: String?): Reply = suspendCancellableCoroutine { waiting ->
        val request = Request.Builder().url(url).apply { headers.forEach { (name, value) -> header(name, value) } }.method(method, body?.let(::Once)).build()
        val call = client.newCall(request)
        waiting.invokeOnCancellation { call.cancel() }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { if (waiting.isActive) waiting.resumeWithException(e) }
            override fun onResponse(call: Call, response: Response) {
                val reply = try { response.use { r ->
                    // Only what a true answer can hold is read, so a wrong one cannot fill the memory. One letter more tells the line that it is too long.
                    val source = r.body.source()
                    if (source.request(LONGEST_ANSWER + 1L)) Reply(r.code, " ".repeat(LONGEST_ANSWER + 1)) else Reply(r.code, r.body.string(), r.header("Retry-After")?.trim()?.toLongOrNull()?.takeIf { it > 0 })
                } } catch (e: IOException) { return onFailure(call, e) }
                if (waiting.isActive) waiting.resume(reply)
            }
        })
    }

    override fun open(url: String, protocols: List<String>, ears: Ears): Wire {
        val socket = sockets.newWebSocket(Request.Builder().url(socketAddress(url)).header("Sec-WebSocket-Protocol", protocols.joinToString(", ")).build(), object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) { scope.launch { ears.message(text) } }
            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) { webSocket.close(1000, null) }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) { scope.launch { ears.gone() } }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) { scope.launch { ears.gone() } }
        })
        return object : Wire {
            override fun send(text: String) = socket.send(text)
            override fun close() { if (!socket.close(1000, null)) socket.cancel() }
        }
    }
}
