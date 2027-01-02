// What came out of the book goes when the right to see it goes, and what was proven stays proven when only the line is new.
// Found in the web page first. The same cases as apps/ios/Kit/Tests/KitTests/LetGoTests.swift; the ones of the form are in the app's LetGoFormTest.
package typing1994.logic

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

@OptIn(ExperimentalCoroutinesApi::class)
class LetGoTest : TwoShops() {
    /** A phone with one saved entry, as the machine told it. */
    private suspend fun TestScope.open(at: Servers): Phone {
        val phone = Phone(this, at)
        phone.line.look(); runCurrent()
        phone.line.post(entry()); runCurrent()
        at.jobs[entry().id] = saved(entry())
        phone.snapshot(1, 41, listOf(saved(entry()))); runCurrent()
        assertEquals(Say.Saved, phone.says(entry().id))
        return phone
    }
    private fun TestScope.again(phone: Phone) { phone.line.again(); runCurrent() }
    private fun Servers.isOver() { instead["door"] = { Reply(410, "{}") } }
    private val change = Mine("0f0e0d0c-0b0a-4900-8807-060504030201", JobKind.Edit, form.id, form.version, mapOf("city" to "Olinda"), mapOf("city" to "OLINDA"), EditsRow(ann.key, ann.rowVersion, ann.hash), shopId = shopA.shopId, record = ann)

    @Test fun `what the book said leaves the entries and the disk`() = runTest {
        for (how in listOf("less", "over")) {
            val at = Servers()
            val phone = open(at)
            phone.line.post(change); runCurrent()
            phone.line.hold(Held(DraftEntry(ann.values + ("name" to "Anna"), ann, shopId = shopA.shopId)))
            assertTrue("the control: it is only in memory", "RECIFE" in "${phone.now.mine}" && phone.keep.all.values.none { "RECIFE" in it })
            at.instead["read_job"] = { throw OFFLINE }
            if (how == "less") at.seesLess() else at.isOver()
            again(phone)
            assertNull(how, phone.now.receipt(entry().id))
            assertFalse("$how: ${phone.keep.all}", "RECIFE" in "${phone.now.mine}" || phone.keep.all.values.any { "RECIFE" in it })
            assertEquals("the person's own words stay", mapOf("name" to "Anna"), phone.session.held()?.draft?.values)
            // What is proven about the person's own entry is the word, with its time.
            val said = phone.now.said(entry().id)
            assertEquals(how, Say.Saved to JobState.Saved, said.status.say to said.before)
            assertNotNull(said.at)
            phone.kill()
        }
    }

    @Test fun `a row that is found has the time when it was found`() = runTest {
        val at = Servers()
        at.instead["find_records"] = { Reply(200, "[${Contract.ROW.write(ann)}]") }
        val phone = open(at)
        val found = phone.line.find("ann").single()
        assertEquals(phone.now.turn, found.turn)
        at.seesLess(); again(phone)
        assertTrue(found.turn != phone.now.turn)
        phone.kill()
    }

    @Test fun `the word of the shop after the yes`() = runTest {
        val at = Servers()
        val phone = open(at)
        fun why(word: String): suspend () -> Throwable? = {
            at.instead["request_undo"] = { Reply(409, """{"code":"PT409","details":"$word"}""") }
            runCatching { phone.line.undo(UndoPreview(java.util.UUID.randomUUID().toString(), entry().id, 41, goes(), 0, far)) }.exceptionOrNull()
        }
        for (word in listOf("no_preview", "book_moved")) assertTrue("$word: the person is asked again", why(word)() is OldPreview)
        assertTrue(why("index")() is UndoCannot)
        assertTrue("it did not work, and nothing more is said", why("a_word_from_later")() is Refusal)
        phone.kill()
    }

    @Test fun `an answer from before the end does not fill the shop again`() = runTest {
        val at = Servers()
        val phone = open(at)
        val gate = CompletableDeferred<Unit>()
        at.instead["read_job"] = { gate.await(); at.say(saved(entry())) }
        phone.does { phone.line.read(entry().id) }; runCurrent()
        at.isOver(); again(phone)
        assertEquals("the control", Link.Ended, phone.now.link)
        gate.complete(Unit); runCurrent()
        assertNull(phone.now.receipt(entry().id))
        phone.kill()
    }

    @Test fun `a question on its way keeps its number when the right changes`() = runTest {
        val at = Servers()
        val phone = open(at)
        val gate = CompletableDeferred<Unit>()
        val asked = mutableListOf<String>()
        at.instead["read_job"] = { b -> asked += at.text(b, "job_id"); if (asked.size == 1) gate.await(); at.say(saved(entry())) }
        phone.does { phone.line.read(entry().id) }; runCurrent()
        at.seesLess(); again(phone)
        assertEquals(1, asked.size)
        gate.complete(Unit); runCurrent()
        assertTrue("the first answer was for somebody who could see more", asked.size >= 2 && asked.distinct() == listOf(entry().id))
        phone.kill()
    }

    /** The yes went out, and before its answer came this person may see less. The entry stays, and the shop is asked what became of it. */
    @Test fun `a wish on its way keeps its number when the right changes`() = runTest {
        val at = Servers()
        val phone = open(at)
        val gate = CompletableDeferred<Unit>()
        var number = ""
        val asked = mutableListOf<String>()
        fun job(version: Long) = at.say(JobInSnapshot(number, JobKind.Undo, JobState.Waiting, version, queuePosition = 0))
        at.instead["request_undo"] = { b -> number = at.text(b, "request_id"); gate.await(); job(1) }
        at.instead["read_job"] = { b -> asked += at.text(b, "job_id"); job(2) }
        phone.does { phone.line.undo(UndoPreview(java.util.UUID.randomUUID().toString(), entry().id, 41, goes(), 0, far)) }; runCurrent()
        assertTrue("the control", number.isNotEmpty())
        at.seesLess(); again(phone)
        asked.clear()
        gate.complete(Unit); runCurrent()
        assertTrue(number in asked)
        assertEquals(entry().id, phone.now.mine.first { it.id == number }.over)
        phone.kill()
    }

    /** The phone may have no room to write that it has to go. What it holds in its memory goes all the same. */
    @Test fun `the memory lets go also when the disk is full`() = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        phone.line.look(); runCurrent(); phone.snapshot(1, 41); runCurrent()
        phone.line.post(change); runCurrent()
        phone.snapshot(2, 41, listOf(JobInSnapshot(change.id, JobKind.Edit, JobState.Waiting, 1, queuePosition = 0))); runCurrent()
        assertEquals("the control", "RECIFE", phone.now.mine.first { it.id == change.id }.record?.values?.get("city"))
        phone.keep.full = true
        at.seesLess(); again(phone)
        assertEquals(emptyMap<String, String>(), phone.now.mine.first { it.id == change.id }.record?.values)
        phone.keep.full = false
        phone.kill()
    }

    /** The entry with its record in the line, and a draft of the same record. */
    private fun TestScope.holdsTheBook(at: Servers): Phone {
        val phone = Phone(this, at)
        phone.line.look(); runCurrent(); phone.snapshot(1, 41)
        phone.line.post(change); runCurrent()
        phone.snapshot(2, 41, listOf(JobInSnapshot(change.id, JobKind.Edit, JobState.Waiting, 1, queuePosition = 0))); runCurrent()
        assertTrue(phone.line.hold(Held(DraftEntry(ann.values + ("name" to "Anna"), ann, shopId = shopA.shopId), change.id)))
        return phone
    }
    private fun Phone.showsTheBook() = listOf(now.mine, line.held()).any { "RECIFE" in "$it" }

    /** What came out of the book is never written, so a full disk and a new start have nothing that would have to go. */
    @Test fun `nothing of the book is on the disk or comes back with the next start`() = runTest {
        for (how in listOf("less", "over")) {
            val at = Servers()
            val phone = holdsTheBook(at)
            assertTrue("the control", phone.showsTheBook())
            phone.keep.full = true
            if (how == "less") at.seesLess() else at.isOver()
            again(phone)
            assertFalse(how, phone.showsTheBook())
            // The line comes back, and the phone is still full.
            at.instead -= "door"
            again(phone)
            assertFalse("$how, the line is back", phone.showsTheBook())
            val next = Phone(this, at, phone.stop())
            next.line.look(); runCurrent()
            assertFalse("$how, the app started again", next.showsTheBook())
            assertEquals("the person's own words stay", mapOf("name" to "Anna"), next.line.held()?.draft?.values)
            assertEquals(mapOf("city" to "Olinda"), next.now.mine.first { it.id == change.id }.values)
            for (one in phone.stops + phone.stop() + next.stop()) assertFalse(how, one.keep.values.any { "RECIFE" in it })
            phone.kill(); next.kill()
        }
    }

    /** The shop is asked about the first try, and while it answers this person may see less. */
    @Test fun `a record that was read before a wait is not written after the right is gone`() = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        phone.line.look(); runCurrent()
        phone.line.post(change); runCurrent()
        phone.snapshot(1, 41, listOf(JobInSnapshot(change.id, JobKind.Edit, JobState.Conflict, 3))); runCurrent()
        val seen = ann.copy(rowVersion = 4, hash = "b".repeat(64), values = ann.values + ("city" to "NATAL"))
        at.instead["keep_mine"] = { throw OFFLINE }
        assertTrue(runCatching { phone.line.keepMine(change.asOf(phone.line), seen) }.isFailure)
        assertTrue("the control", "NATAL" in "${phone.now.mine}")
        val gate = CompletableDeferred<Unit>()
        at.instead["read_job"] = { gate.await(); Reply(200, "null") }
        phone.does { phone.line.keepMine(change.asOf(phone.line), seen) }; runCurrent()
        at.seesLess(); again(phone)
        gate.complete(Unit); runCurrent()
        for (word in listOf("NATAL", "RECIFE")) assertFalse(word, word in "${phone.now.mine}" || phone.keep.all.values.any { word in it })
        phone.kill()
    }

    @Test fun `saved stays saved while only the line is new`() = runTest {
        val at = Servers()
        val phone = open(at)
        assertNotNull(phone.now.said(entry().id).status.line)
        phone.line.setOnline(false); runCurrent()
        phone.now.said(entry().id).let { assertEquals(Say.Saved to true, it.status.say to it.status.offline) }
        phone.line.setOnline(true); again(phone)
        phone.now.said(entry().id).let { assertEquals(Say.Saved to JobState.Saved, it.status.say to it.before) }
        // Now the machine lists everything and not this one. That is a word of the shop, so it is asked about again.
        at.instead["read_job"] = { throw OFFLINE }
        val asked = at.asked.count { it == "read_job" }
        phone.snapshot(1, 42); runCurrent()
        phone.now.said(entry().id).let { assertEquals("what was proven was true at its time", Say.Saved to JobState.Saved, it.status.say to it.before) }
        assertTrue(at.asked.count { it == "read_job" } > asked)
        phone.kill()
    }

    @Test fun `a lost word is no new line`() = runTest {
        val at = Servers()
        val phone = open(at)
        at.instead["read_job"] = { throw OFFLINE }
        phone.wires.last().say(LineSaid(shopA.shopId, Recorded.snapshot.fence, 9, "line", false, null)); runCurrent()
        assertEquals("what was lost can have been about this one", Say.Refreshing, phone.says(entry().id))
        again(phone)
        assertEquals("and a new connection does not bring it back", Say.Refreshing, phone.says(entry().id))
        phone.kill()
    }

    @Test fun `keep mine sends the version that stood on the screen`() = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        phone.line.look(); runCurrent()
        phone.line.post(change); runCurrent()
        phone.snapshot(1, 41, listOf(JobInSnapshot(change.id, JobKind.Edit, JobState.Conflict, 3))); runCurrent()
        var now = ann.copy(rowVersion = 4, hash = "b".repeat(64), values = ann.values + ("city" to "NATAL"))
        val sent = mutableListOf<String>()
        at.instead["find_records"] = { Reply(200, "[${Contract.ROW.write(now)}]") }
        at.instead["keep_mine"] = { b -> sent += b; at.say(JobInSnapshot(at.text(b, "request_id"), JobKind.Edit, JobState.Waiting, 1, queuePosition = 0)) }
        val seen = phone.line.theirs(change)
        assertTrue("to look sends nothing", sent.isEmpty())
        // A third person is faster than the yes.
        now = now.copy(rowVersion = 5, hash = "c".repeat(64), values = now.values + ("city" to "BELEM"))
        val kept = phone.line.keepMine(change.asOf(phone.line), seen)
        assertTrue(sent.single().let { seen.hash in it && now.hash !in it })
        assertEquals(4L, phone.now.mine.first { it.id == kept }.record?.rowVersion)
        phone.kill()
    }

    /**
     * The shop took "Keep mine" and forgot it. The tap is the yes, because the person sees both versions then. So nothing else sends it again,
     * and what goes is the version of the second look.
     */
    @Test fun `a forgotten keep mine goes again only with a tap`() = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        phone.line.look(); runCurrent()
        phone.line.post(change); runCurrent()
        val conflict = listOf(JobInSnapshot(change.id, JobKind.Edit, JobState.Conflict, 3))
        phone.snapshot(1, 41, conflict); runCurrent()
        var now = ann.copy(rowVersion = 4, hash = "b".repeat(64), values = ann.values + ("city" to "NATAL"))
        val sent = mutableListOf<String>()
        at.instead["find_records"] = { Reply(200, "[${Contract.ROW.write(now)}]") }
        at.instead["keep_mine"] = { b -> sent += b; at.say(JobInSnapshot(at.text(b, "request_id"), JobKind.Edit, JobState.Waiting, 1, queuePosition = 0)) }
        val kept = phone.line.keepMine(change.asOf(phone.line), phone.line.theirs(change))
        phone.snapshot(2, 41, conflict); runCurrent()
        assertTrue("the control: the shop does not know it", phone.now.isForgotten(kept))
        val adds = at.asked.count { it == "add_job" }
        for (seq in 3L..5L) {
            phone.snapshot(seq, 41, conflict); runCurrent()
            phone.line.setOnline(false); runCurrent()
            phone.line.setOnline(true); again(phone)
            phone.line.sendWaiting(); runCurrent()
        }
        assertEquals("nothing goes by itself", 1 to adds, sent.size to at.asked.count { it == "add_job" })
        now = now.copy(rowVersion = 5, hash = "c".repeat(64), values = now.values + ("city" to "BELEM"))
        val seen = phone.line.theirs(change)
        assertEquals("to look sends nothing", 1, sent.size)
        assertEquals("the same number", kept, phone.line.keepMine(change.asOf(phone.line), seen))
        assertEquals(listOf(kept, seen.hash, "5"), listOf("request_id", "seen_hash", "row_version").map { at.text(sent.last(), it) })
        assertEquals(2, sent.size)
        phone.kill()
    }
}
