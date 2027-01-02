package typing1994.logic

import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/**
 * The promises to the person: no entry is lost, sent twice, sent to another shop, or shown with another person's answer.
 * The phone can stop after every single write. The world below keeps a copy of the file at each of these moments, and starts a phone from it.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class TrustTest : TwoShops() {
    // ---------- 1: the same number never carries other words ----------

    @Test fun `when one of the two writes finds no room, nothing is kept and nothing goes out`() = runTest {
        for (name in listOf("mine", "waiting")) {
            val at = Servers()
            val phone = Phone(this, at)
            phone.line.look(); runCurrent()
            phone.keep.fullFor = setOf(name)
            assertFalse("$name: the person hears that it is not kept", phone.line.post(entry()))
            settle()
            assertTrue("$name: ${at.given}", at.given.isEmpty())
            assertTrue(name, phone.session.waiting().isEmpty() && phone.session.mine().isEmpty())
            assertEquals(0, phone.now.unanswered)
            phone.kill()
        }
    }

    // ---------- 2 and 3: "No" keeps the entry on this phone ----------

    @Test fun `after a No the entry stays on this phone, unsent, also after a restart`() = runTest {
        val at = Servers().apply { instead["open_guest_shop"] = { throw OFFLINE } }
        val phone = Phone(this, at)
        phone.line.post(entry()); runCurrent()
        phone.line.join(token, sendLoose = false); settle()
        assertEquals(listOf(entry().id), phone.now.mine.map { it.id })
        assertEquals(entry().send, phone.now.mine.single().send)
        phone.kill()
        val next = Phone(this, at, phone.stops.last())
        next.line.look(); settle()
        assertEquals(listOf(entry().id), next.now.mine.map { it.id })
        assertTrue(at.given.isEmpty())
        next.kill()
    }

    @Test fun `stopped after any write of a join, a No is never forgotten`() = runTest {
        val at = Servers().apply { instead["open_guest_shop"] = { throw OFFLINE } }
        val phone = Phone(this, at)
        phone.line.post(entry()); runCurrent()
        phone.stops.clear()
        phone.line.join(token, sendLoose = false); settle()
        phone.kill()
        assertTrue(phone.stops.isNotEmpty())
        for ((n, stop) in phone.stops.withIndex()) {
            val later = Servers()
            val next = Phone(this, later, stop)
            next.line.look(); settle()
            assertFalse("write $n: it went to the shop of somebody else", shopB.shopId in later.shopsOf(entry().id))
            assertEquals("write $n: it is still here", listOf(entry().id), next.now.mine.map { it.id })
            next.kill()
        }
    }

    // ---------- 6: one entry, one shop ----------

    @Test fun `an entry that was once on its way to a shop never goes to the next one`() = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        phone.line.post(entry()); settle(500)
        assertEquals(listOf(shopA.shopId), at.shopsOf(entry().id))
        phone.kill()
        for ((n, stop) in phone.stops.withIndex()) {
            val later = Servers().apply { opens = shopB.copy(endsAt = far) }
            val next = Phone(this, later, stop, shift = 7_200_000)
            next.line.look(); settle(500)
            if (next.now.link == Link.Ended) { next.line.openAnother(next.now.stake!!, takesDraft = false); settle(500) }
            val before = stop.given.filter { it.second.id == entry().id }.map { it.first }
            if (before.isNotEmpty()) assertEquals("write $n", emptyList<String>(), later.shopsOf(entry().id))
            // The last write before the send must already name the shop.
            if (stop.lines[shopA.shopId]?.count() == 1) assertEquals("write $n: it stood in the line of shop A", emptyList<String>(), later.shopsOf(entry().id))
            next.kill()
        }
    }

    // ---------- 7: a line of before sends nothing any more ----------

    @Test fun `after a join nothing more is sent to the shop of before, also not after a pause or by the work in the background`() = runTest {
        val at = Servers().apply { instead["add_job"] = { throw OFFLINE } }
        val phone = Phone(this, at)
        phone.line.look(); runCurrent()
        phone.line.post(entry()); settle(1500)
        assertTrue(at.given.isNotEmpty())
        val background = phone.does { phone.line.sendWaiting() }
        phone.line.join(token, sendLoose = true, losing = phone.now.stake!!); runCurrent()
        val sent = at.given.size
        settle(); background.join()
        phone.does { phone.line.sendWaiting() }; settle()
        assertEquals(sent, at.given.size)
        phone.kill()
    }

    // ---------- 8: an unknown outcome is unknown ----------

    @Test fun `an answer that nobody can read twice is could not tell, and it is asked again with the same number`() = runTest {
        val at = Servers()
        at.instead["add_job"] = { b -> at.jobs[entry().id] = saved(entry()); Reply(200, "{") }
        at.instead["read_job"] = { Reply(200, """{"id":"${UUID.randomUUID()}"}""") }
        val phone = Phone(this, at)
        phone.line.look(); runCurrent(); phone.snapshot()
        phone.line.post(entry()); settle(500)
        assertEquals(Say.Unsure, phone.says(entry().id))
        at.instead.clear()
        settle(5000)
        assertEquals("one send, then only questions", 1, at.given.size)
        assertEquals(Say.Saved, phone.says(entry().id))
        assertEquals(0, phone.now.unanswered)
        phone.kill()
    }

    @Test fun `a refusal to answer the question says nothing about the entry`() = runTest {
        val at = Servers()
        at.instead["add_job"] = { b -> at.jobs[entry().id] = saved(entry()); Reply(200, "{") }
        at.instead["read_job"] = { Reply(400, """{"code":"22000"}""") }
        val phone = Phone(this, at)
        phone.line.look(); runCurrent(); phone.snapshot()
        phone.line.post(entry()); settle(500)
        assertNotEquals(Say.Dropped, phone.says(entry().id))
        at.instead.clear(); settle(5000)
        assertEquals(Say.Saved, phone.says(entry().id))
        phone.kill()
    }

    @Test fun `an entry that the shop had taken is not called not typed in when the shop ends`() = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        phone.line.look(); runCurrent(); phone.snapshot()
        phone.line.post(entry()); settle(500)
        at.instead["door"] = { Reply(410, "{}") }
        phone.wires.last().ears.gone(); settle()
        assertEquals(Link.Ended, phone.now.link)
        assertEquals(Say.Unsure, phone.says(entry().id))
        phone.kill()
    }

    // ---------- 9: an answer older than what is known ----------

    @Test fun `a late answer about an entry that the snapshot no longer lists brings no old state back`() = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        phone.line.look(); runCurrent()
        phone.line.post(entry()); runCurrent()
        phone.snapshot(1, 41, listOf(saved(entry(), 4)))
        val hold = CompletableDeferred<Unit>()
        var times = 0
        at.instead["read_job"] = { if (times++ == 0) { hold.await(); at.say(saved(entry(), 4)) } else at.say(JobInSnapshot(entry().id, JobKind.Add, JobState.Undone, 5)) }
        val read = phone.does { phone.line.ask(entry().id) }
        runCurrent()
        phone.wires.last().say(JobSaid(shopA.shopId, Recorded.snapshot.fence, 2, "job", id = entry().id, kind = JobKind.Add, state = JobState.Undone, stateVersion = 5, headRev = 41))
        phone.snapshot(3, 41, emptyList())
        hold.complete(Unit); runCurrent(); read.join()
        assertNotEquals(Say.Saved, phone.says(entry().id))
        phone.kill()
    }

    @Test fun `an answer that was asked before the book changed is asked again`() = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        phone.line.look(); runCurrent()
        phone.line.post(entry()); runCurrent()
        phone.snapshot(1, 41)
        val hold = CompletableDeferred<Unit>()
        var times = 0
        at.instead["read_job"] = { if (times++ == 0) { hold.await(); at.say(saved(entry(), 4)) } else at.say(JobInSnapshot(entry().id, JobKind.Add, JobState.Undone, 5)) }
        val read = phone.does { phone.line.read(entry().id) }
        runCurrent()
        phone.snapshot(2, 42)
        hold.complete(Unit); runCurrent(); read.join()
        assertEquals(Say.Undone, phone.says(entry().id))
        phone.kill()
    }

    @Test fun `an answer older than a picture leaves only its version when the second question gets lost`() = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        phone.line.look(); runCurrent()
        phone.line.post(entry()); runCurrent()
        phone.snapshot(1, 41)
        val hold = CompletableDeferred<Unit>()
        var times = 0
        at.instead["read_job"] = { if (times++ == 0) { hold.await(); at.say(saved(entry(), 4)) } else throw java.io.IOException("lost") }
        val read = phone.does { try { phone.line.read(entry().id) } catch (_: Exception) { } }
        runCurrent()
        phone.snapshot(2, 42)
        hold.complete(Unit); runCurrent(); read.join()
        assertTrue(times >= 2)
        assertNotEquals("it may be about the time before", Say.Saved, phone.says(entry().id))
        assertTrue(phone.line.news.value.mine.single().let { it.facts?.version == 4L && it.facts.proven == null })
        phone.kill()
    }

    // ---------- the number of a deleted customer goes to the next one ----------

    /** A change of Ann came too late for the record, and the person keeps their own words. True = the shop was asked for it. */
    private suspend fun TestScope.keeps(now: RecordRow): Boolean {
        val at = Servers()
        at.instead["find_records"] = { Reply(200, "[${Contract.ROW.write(now)}]") }
        at.instead["keep_mine"] = { b -> at.say(JobInSnapshot(at.text(b, "request_id"), JobKind.Edit, JobState.Waiting, 1, queuePosition = 0)) }
        val phone = Phone(this, at)
        phone.line.look(); runCurrent(); phone.snapshot(1, 41)
        val mine = Mine(Recorded.add.id, JobKind.Edit, form.id, form.version, mapOf("city" to "Olinda"), mapOf("city" to "OLINDA"), EditsRow(ann.key, ann.rowVersion, ann.hash), shopId = shopA.shopId, record = ann)
        phone.line.post(mine); runCurrent()
        phone.snapshot(2, 41, listOf(JobInSnapshot(mine.id, JobKind.Edit, JobState.Conflict, 3)))
        phone.does { phone.line.keep(phone.now.mine.first { it.id == mine.id }) }.join()
        phone.kill()
        return "keep_mine" in at.asked
    }
    @Test fun `keep mine goes over the same customer as it is now, and never over another one with the same number`() = runTest {
        val other = "b".repeat(64)
        assertTrue("the control", keeps(ann.copy(rowVersion = 4, hash = other, values = ann.values + ("city" to "NATAL"))))
        for (version in listOf(1L, 9L)) assertFalse("version $version", keeps(ann.copy(rowVersion = version, hash = other, values = ann.values + ("name" to "BOB"))))
        assertFalse("another Ann", keeps(ann.copy(rowVersion = 1, hash = other)))
    }

    // ---------- the shop does not know a saved entry any more ----------

    @Test fun `a saved entry that the shop forgets is could not tell until the machine says it again`() = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        phone.line.look(); runCurrent()
        phone.line.post(entry()); runCurrent()
        phone.snapshot(1, 41, listOf(saved(entry())))
        assertEquals("the control", Say.Saved, phone.says(entry().id))
        at.jobs.clear()
        phone.does { phone.line.read(entry().id) }.join()
        assertEquals(Say.Unsure, phone.says(entry().id))
        assertTrue(phone.now.said(entry().id).asks && !phone.now.surelyOver(entry().id) && phone.now.job(entry().id)?.state != JobState.Saved)
        // The same question once more, and its answer takes its time.
        val hold = CompletableDeferred<Unit>()
        at.instead["read_job"] = { hold.await(); at.say(null) }
        val read = phone.does { phone.line.read(entry().id) }
        runCurrent()
        assertEquals("asking is no answer", Say.Unsure, phone.says(entry().id))
        hold.complete(Unit); read.join()
        assertEquals(Say.Unsure, phone.says(entry().id))
        at.instead -= "read_job"
        phone.snapshot(2, 41, listOf(saved(entry(), 5)))
        assertEquals("the machine says it again, after the question", Say.Saved, phone.says(entry().id))
        phone.kill()
    }

    // ---------- out of sight ----------

    @Test fun `nobody who looks rings nobody, and a new look goes on`() = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        phone.looks = false
        phone.line.join(token, sendLoose = false); settle()
        assertFalse("${at.asked}", "wake" in at.asked || "door" in at.asked)
        phone.looks = true
        phone.line.look(); runCurrent()
        assertTrue("${at.asked}", "wake" in at.asked && "door" in at.asked)
        // No computer is free. The app is hidden before it asks again.
        val busy = Contract.DOOR.write(Contract.DOOR.read(Recorded.value("requests/door-answer-practice")).copy(reason = "full")).toString()
        at.instead["door"] = { Reply(503, busy) }
        phone.line.again(); runCurrent()
        assertEquals("the control", Link.Busy, phone.now.link)
        phone.looks = false
        phone.line.look(); runCurrent()
        val asked = at.asked.size
        settle()
        assertEquals("${at.asked.drop(asked)}", asked, at.asked.size)
        phone.looks = true
        phone.line.look(); runCurrent()
        assertTrue(at.asked.size > asked)
        phone.kill()
    }

    // ---------- 11: Saved only with evidence that agrees ----------

    @Test fun `saved is shown only when the receipt holds the words of this entry`() = runTest {
        val good = saved(entry())
        fun with(change: ReceiptView.() -> ReceiptView) = good.copy(receipt = good.receipt!!.change())
        fun ReceiptView.name(change: ReceiptField.() -> ReceiptField) = copy(fields = fields.map { if (it.key == "name") it.change() else it })
        val wrong = mapOf(
            "the file holds something else" to with { name { copy(found = "MARTA") } },
            "the file was not read" to with { name { copy(found = null) } },
            "the screen showed something else" to with { name { copy(shown = "MARTA") } },
            "the words of another person" to with { name { ReceiptField("name", "JOSE", "JOSE", "JOSE") } },
            "a box of this entry is not in it" to with { copy(fields = fields.filter { it.key != "name" }) },
            "no box but the key" to with { copy(fields = fields.filter { it.key == "code" }) },
        )
        val phone = Phone(this, Servers())
        phone.line.look(); runCurrent()
        phone.line.post(entry()); runCurrent()
        var seq = 0L
        for ((why, job) in wrong) {
            phone.snapshot(++seq, 41 + seq, listOf(job.copy(stateVersion = 3 + seq)))
            assertNotEquals(why, Say.Saved, phone.says(entry().id))
            assertNotEquals("$why: also the lock screen", JobState.Saved, next(LockCard(entry().id, JobState.Waiting, 0), phone.now)?.state)
        }
        phone.snapshot(++seq, 41 + seq, listOf(good.copy(stateVersion = 3 + seq)))
        assertEquals("the control", Say.Saved, phone.says(entry().id))
        phone.kill()
    }

    // ---------- what the review did not list ----------

    @Test fun `a held entry goes only when the person sends it, with the same number, and goes away only when the person throws it away`() = runTest {
        for (send in listOf(true, false)) {
            val at = Servers().apply { instead["open_guest_shop"] = { throw OFFLINE } }
            val phone = Phone(this, at)
            phone.line.post(entry()); runCurrent()
            phone.line.join(token, sendLoose = false); settle(500)
            assertEquals(Say.WaitingOnPhone, phone.says(entry().id))
            assertEquals(1, phone.now.held)
            assertEquals("the next invitation does not ask about it again", 0, phone.now.loose)
            assertTrue("the work in the background is done", phone.line.sendWaiting())
            if (send) assertTrue(phone.line.sendHeld(entry().id)) else phone.line.throwAway(entry().id)
            settle(500)
            assertEquals(if (send) listOf(shopB.shopId) else emptyList(), at.shopsOf(entry().id))
            assertEquals(if (send) listOf(entry().id) else emptyList(), phone.now.mine.map { it.id })
            assertEquals(0, phone.now.held)
            phone.kill()
        }
    }

    @Test fun `stopped after any write from Save to the answer, the entry is there once, with its words, and is typed once`() = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        phone.line.hold(Held(DraftEntry(mapOf("name" to "Maria")))); phone.line.post(entry()); settle(500)
        phone.kill()
        assertTrue("${phone.stops.size}", phone.stops.size > 5)
        for ((n, stop) in phone.stops.withIndex()) {
            if ("waiting" !in stop.keep) continue
            assertEquals("write $n: the draft is cleared in the same step", Contract.json.encodeToString(Held.serializer(), Held(shown = entry().id)), stop.keep["held"])
            // The servers remember what they were given before the phone stopped.
            val later = Servers().also { l -> stop.given.forEach { (_, j) -> l.jobs[j.id] = JobInSnapshot(j.id, j.kind, JobState.Waiting, 1, queuePosition = 0) } }
            val next = Phone(this, later, stop)
            // Long enough to ask the shop about it first, and then to send it.
            val step = next.lines.values.firstNotNullOfOrNull { it.steps()[entry().id] }
            next.line.look(); settle(5000)
            // One that was on its way, and that the shop does not have, goes only after the person's yes. One that never went out goes by itself.
            val asks = next.line.news.value.isForgotten(entry().id)
            assertEquals("write $n, $step", step?.maySend == false && entry().id !in stop.given.map { it.second.id }, asks)
            if (asks) { assertEquals(listOf<String>(), later.shopsOf(entry().id)); next.line.sendAgain(entry().id); settle(5000) }
            assertEquals("write $n", listOf(entry().id), next.now.mine.map { it.id })
            assertEquals("write $n", 0, next.now.unanswered)
            assertEquals("write $n: always the same words", 1, (stop.given + later.given).map { it.second }.distinct().size)
            assertEquals("write $n: one job", setOf(entry().id), later.jobs.keys)
            next.kill()
        }
    }

    @Test fun `the same number with other words is refused and changes nothing`() = runTest {
        val phone = Phone(this, Servers().apply { instead["open_guest_shop"] = { throw OFFLINE } })
        phone.line.post(entry()); runCurrent()
        assertTrue("a second tap is the same entry", phone.line.post(entry()))
        assertTrue(runCatching { phone.line.post(entry(name = "Jose")) }.isFailure)
        assertEquals(listOf(entry().send), phone.session.waiting().map { it.send })
        assertEquals(listOf(entry().send), phone.session.mine().map { it.send })
        phone.kill()
    }

    @Test fun `an entry that no shop has yet is not pushed out of the list by newer ones`() = runTest {
        val phone = Phone(this, Servers().apply { instead["open_guest_shop"] = { throw OFFLINE } })
        val all = List(20) { entry(UUID.randomUUID().toString(), "Maria $it") }
        all.forEach { phone.line.post(it) }
        assertEquals(all.map { it.id }.toSet(), phone.session.mine().map { it.id }.toSet())
        phone.kill()
    }

    @Test fun `a change of a record never goes to another shop`() = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        phone.line.look(); settle(500)
        val change = entry().copy(kind = JobKind.Edit, row = EditsRow("7", 3, "a".repeat(64)), shopId = shopA.shopId)
        phone.line.join(token, sendLoose = false); settle(500)
        assertTrue(runCatching { phone.line.post(change) }.isFailure)
        settle(500)
        assertTrue(at.given.isEmpty())
        phone.kill()
    }

    @Test fun `a join that would lose more than the person was told is not made`() = runTest {
        val at = Servers().apply { instead["add_job"] = { throw OFFLINE } }
        val phone = Phone(this, at)
        phone.line.look(); settle(500)
        val slow = CompletableDeferred<Unit>()
        at.instead["join_guest_shop"] = { slow.await(); Reply(200, Contract.GUEST.write(shopB).toString()) }
        val join = phone.does { phone.line.join(token, sendLoose = true, losing = Stake()) }
        runCurrent()
        phone.line.post(entry()); settle(500)
        slow.complete(Unit); settle(500); join.join()
        assertEquals(shopA.shopId, phone.session.last()?.shopId)
        assertEquals(listOf(entry().id), phone.now.mine.map { it.id })
        at.instead.clear(); settle()
        assertEquals(listOf(shopA.shopId), at.shopsOf(entry().id))
        phone.kill()
    }

    @Test fun `a second tap on Undo or on Keep mine after a lost answer uses the same number`() = runTest {
        val at = Servers()
        val phone = Phone(this, at)
        phone.line.look(); settle(500); phone.snapshot(); phone.line.post(entry()); settle(500); phone.snapshot(2, 41, listOf(saved(entry())))
        val asked = mutableListOf<String>()
        at.instead["request_undo"] = { b -> asked += at.text(b, "request_id"); throw OFFLINE }
        val preview = UndoPreview(UUID.randomUUID().toString(), entry().id, 41, goes(), 0, far)
        repeat(2) { assertTrue(runCatching { phone.line.undo(preview) }.isFailure) }
        assertEquals(2, asked.size); assertEquals(1, asked.distinct().size)
        asked.clear()
        val change = entry().copy(kind = JobKind.Edit, row = EditsRow("7", 3, "a".repeat(64)), record = THERE.copy(key = "7", rowVersion = 3, hash = "a".repeat(64), values = mapOf("name" to "X")), shopId = shopA.shopId)
        at.instead["find_records"] = { Reply(200, """[{"rev":41,"formId":"${form.id}","key":"7","rowVersion":4,"hash":"${"b".repeat(64)}","values":{"name":"X"},"copy":"${"c".repeat(64)}"}]""") }
        at.instead["keep_mine"] = { b -> asked += at.text(b, "request_id"); throw OFFLINE }
        repeat(2) { assertTrue(runCatching { phone.line.keep(change) }.isFailure) }
        assertEquals(2, asked.size); assertEquals(1, asked.distinct().size)
        phone.kill()
    }

    @Test fun `the line that closes while the disk is read sends nothing`() = runTest {
        val sent = mutableListOf<Job>()
        lateinit var box: Outbox
        val real = MemoryLines()
        val store = object : LineStore by real { override fun first(besides: Set<Long>) = real.first(besides).also { if (it != null) box.close() } }
        box = Outbox(Delivery(shopA.shopId, { sent += it; throw OFFLINE }, { _, _ -> throw OFFLINE }), store, backgroundScope, true, StandardTestDispatcher(testScheduler))
        box.enqueue(bodyOf(entry(), shopA.shopId, Recorded.add.deviceId))
        assertTrue(sent.isEmpty())
    }

    @Test fun `a refusal after a lost answer does not say not typed in when only the shop is gone`() = runTest {
        // A 403 is a no of a shop that is there. Then its null to the number is the truth, and the entry is not in.
        for (status in listOf(401, 404, 410)) {
            val at = Servers()
            var times = 0
            at.instead["add_job"] = { if (times++ == 0) throw OFFLINE else Reply(status, "{}") }
            val phone = Phone(this, at)
            phone.line.look(); runCurrent()
            phone.line.post(entry()); settle(5000)
            assertTrue(times > 1)
            assertNotEquals("$status", Say.Dropped, phone.says(entry().id))
            phone.kill()
        }
    }

    // ---------- delete everything ----------

    @Test fun `delete everything works whatever is stored and whatever the shop says about itself`() = runTest {
        val far = Contract.json.encodeToString(GuestShop.serializer(), shopA.copy(guestCredential = checkNotNull(safe.seal(shopA.guestCredential))))
        val broken = listOf("", "{", "null", "[]", "7", "\"x\"", "[{}]")
        val times = listOf("2027-01-08T20:15Z", "2027-01-08T20:15:00.0000000000Z", "never", "")
        val stored = listOf("shop", "waiting", "mine", "joined", "device", "held").flatMap { name -> broken.map { mapOf("shop" to far, name to it) } } +
            times.map { mapOf("shop" to far.replace(shopA.endsAt, it)) } + listOf(emptyMap(), mapOf("shop" to far))
        for (all in stored) for (end in listOf(Reply(200, "null"), Reply(410, "{}"), Reply(401, "{}"))) {
            val phone = Phone(this, Servers().apply { instead["end_guest_shop"] = { end } }, Stop(all, emptyMap(), emptyList()))
            var gone = false
            phone.line.deleteAccount { gone = true }
            assertTrue("$all", gone && phone.keep.all.isEmpty())
            phone.kill()
        }
    }

    @Test fun `with a stored time that nobody can read the shop is over, and Save still keeps the entry`() = runTest {
        for (time in listOf("2027-01-08T20:15Z", "2027-01-08T20:15:00.0000000000Z", "never")) {
            val stored = Contract.json.encodeToString(GuestShop.serializer(), shopA.copy(guestCredential = checkNotNull(safe.seal(shopA.guestCredential)), endsAt = time))
            val phone = Phone(this, Servers(), Stop(mapOf("shop" to stored), emptyMap(), emptyList()))
            assertNull(phone.session.shop())
            assertTrue(phone.line.post(entry()))
            assertEquals(1, phone.session.waiting().size)
            phone.kill()
        }
    }

    @Test fun `an answer that is too long to be true tells nothing, and the entry stays`() = runTest {
        val at = Servers()
        at.instead["add_job"] = { b -> at.jobs[entry().id] = saved(entry()); Reply(200, " ".repeat(2_000_000) + "null") }
        val phone = Phone(this, at)
        phone.line.look(); runCurrent(); phone.snapshot()
        phone.line.post(entry()); settle(5000)
        assertEquals(1, at.given.size)
        assertEquals(Say.Saved, phone.says(entry().id))
        val before = phone.now.page
        phone.wires.last().ears.message(" ".repeat(2_000_000) + Contract.EVENT.write(Recorded.snapshot.copy(shopId = shopA.shopId, seq = 2, headRev = 41)).toString())
        assertFalse(before!!.needSnapshot)
        assertEquals("nothing of it is believed, and nobody knows what it said, so a new picture is asked for", before.copy(needSnapshot = true), phone.now.page)
        phone.kill()
    }

    // ---------- 14: no digit goes away in silence ----------

    @Test fun `a digit too many in a date is not dropped`() {
        assertEquals("14/03/19619", dateTyped("", "140319619", "dmy"))
        assertEquals("14/03/19619", dateTyped("14/03/1961", "14/03/19619", "dmy"))
        val birthday = form.fields.first().let { it.copy(kind = FieldKind.Date, box = it.box.copy(mask = null, date = DateRule("dmy", 2, Century(1920, "test"), Calendar.Gregory))) }
        assertTrue(check(birthday, form.text, dateTyped("", "140319619", "dmy"), Reader(order = "dmy")).problems.isNotEmpty())
        assertTrue("the control", check(birthday, form.text, dateTyped("", "14031961", "dmy"), Reader(order = "dmy")).problems.isEmpty())
    }

    /** With these the person has something to do still, so newer entries do not push them out of the list. */
    @Test fun `only what is surely saved or undone leaves the list`() {
        val keep = MemoryKeep()
        val session = Session(keep, safe, { start }, keep::store, { UUID.randomUUID().toString() }, form)
        session.enter(shopA)
        fun put(name: String, facts: Facts?) = entry(UUID.randomUUID().toString(), name).copy(shopId = shopA.shopId).also { session.keep(it); facts?.let { f -> session.keep(it.id, f) } }.id
        val open = JobState.entries.filter { !it.needsProof }.map { put("open $it", Facts(2, it, 1)) } +
            put("not proven", Facts(4, JobState.Saved, 1)) + put("torn", Facts(4, JobState.Saved, 1, doubt = Facts.Doubt.Torn, proven = 1)) + put("nobody knows", null)
        val done = listOf(JobState.Saved, JobState.Undone).map { put("done $it", Facts(4, it, 1, proven = 1)) }
        assertEquals("the control", open.size + 2, session.mine().size)
        val newer = (1..12).map { put("new $it", Facts(4, JobState.Saved, 1, proven = 1)) }
        val left = session.mine().map { it.id }
        assertEquals(emptyList<String>(), open - left.toSet())
        assertEquals(emptyList<String>(), done.filter { it in left })
        assertEquals(emptyList<String>(), newer - left.toSet())
    }

    /** The system starts the app to send, before the phone knows of a network. The person opens the app while that process still lives. */
    @Test fun `a shop that the work in the background opened gets its line when somebody looks`() = runTest {
        val at = Servers()
        val before = Phone(this, at).also { it.line.look(); runCurrent(); it.snapshot() }
        val stop = before.stop(); before.kill()
        val phone = Phone(this, at, stop)
        phone.looks = false
        phone.line.setOnline(false)
        phone.does { phone.line.sendWaiting() }; settle(5_000)
        assertEquals("the control: nobody looks, so there is no line", 0, phone.wires.size)
        phone.looks = true; phone.line.setOnline(true); phone.line.look(); settle(1_000)
        val lines = phone.wires.size
        phone.kill()
        assertEquals(1, lines)
    }
}
