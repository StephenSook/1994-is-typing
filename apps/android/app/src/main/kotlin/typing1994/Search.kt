// What the person looks for in the shop's book. The same as apps/ios/Kit/Sources/Kit/Shop/Search.swift.
package typing1994

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import typing1994.logic.Found
import typing1994.logic.Line
import typing1994.logic.Refusal

class Search(private val line: Line, private val scope: CoroutineScope) {
    var rows by mutableStateOf<List<Found>?>(null); private set
    var trouble by mutableStateOf<Trouble?>(null); private set
    /** What was found stood there, and it went with the right to see it. */
    var stood by mutableStateOf(false); private set
    var busy by mutableStateOf(false); private set
    private var text = ""
    /** Where and under which right the last question went out. */
    private var asked: Pair<String?, Int>? = null
    /** The shop said no to this very search. Only the person asks again then. */
    private var refused = false
    private var asking: Job? = null
    /** Only the newest question may write here. */
    private var number = 0

    /** The person tapped. */
    fun look(query: String) {
        if (query.isBlank()) return
        text = query.trim()
        ask()
    }
    /**
     * The right to see changed. What was found before that is gone. It is asked for again when the right is there again, but never because of its
     * own no: that would go on without an end.
     */
    fun again() {
        val (shop, turn) = asked ?: return
        val now = line.news.value
        if (turn == now.turn) return
        takeAway()
        if (!refused && now.mayShow && shop == now.shopId) ask()
    }
    private fun takeAway() {
        if (rows?.isNotEmpty() == true) stood = true
        rows = null
    }
    private fun ask() {
        asking?.cancel()
        val mine = ++number
        asked = here()
        refused = false
        busy = true
        asking = scope.launch {
            try {
                val found = line.find(text)
                // The first search of all opens the shop on its way.
                if (mine == number) { rows = found; trouble = null; stood = false; asked = here() }
            } catch (e: Exception) {
                if (mine != number) return@launch
                takeAway()
                // Something else took the right meanwhile. That is no word about this search.
                trouble = if (e is CancellationException) null else troubleOf(e)
                refused = e is Refusal && e.isNo
                if (e is CancellationException) throw e
            } finally { if (mine == number) busy = false }
        }
    }
    private fun here() = line.news.value.let { it.shopId to it.turn }
}
