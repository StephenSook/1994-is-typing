package typing1994.logic

import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/** The rules A to G of docs/spikes/android.md, "The seven promises". The same cases as apps/ios/Kit/Tests/KitTests/PromiseTests.swift. */
@OptIn(ExperimentalCoroutinesApi::class)
class PromiseTest {
    private val form = CUSTOMER
    private val shopA = Contract.GUEST.read(Recorded.value("requests/guest-shop"))
    private val shopB = shopA.copy(shopId = UUID.randomUUID().toString(), guestCredential = "b".repeat(shopA.guestCredential.length))
    private val start = Instant.parse(shopA.endsAt).toEpochMilli() - 3_600_000
    private val token = "t".repeat(24)
    private val keep = MemoryKeep()
    private val safe = object : Safe {
        override fun seal(plain: String) = plain.reversed()
        override fun open(sealed: String) = sealed.reversed()
        override fun forget() = Unit
    }
    private val wires = mutableListOf<FakeWire>()
    private val asked = mutableListOf<Pair<String, String>>()
    private val answers = mutableMapOf<String, suspend (String) -> Reply>()
    private var skip = 0L

    /** What the shop has. The machine tells the same, so whoever asks hears it again. */
    private val has = mutableMapOf<String, JobInSnapshot>()
    private var time: TestScope? = null

    private fun TestScope.line() = Line(
        Addresses("https://db.example.org", "k", "https://gate.example.org"), Session(keep, safe, { start + currentTime + skip }, keep::store, { Recorded.add.deviceId }, form), form, SCCV, backgroundScope,
        { _, url, _, body -> url.substringAfterLast('/').let { asked.askedOnceMore(it to body.orEmpty()); answers[it]?.invoke(body.orEmpty()) ?: throw OFFLINE } },
        { url, p, ears -> FakeWire(url, p, ears).also { wires += it } }, { start + currentTime + skip }, { UUID.randomUUID().toString() }, disk = StandardTestDispatcher(testScheduler),
    ).also { time = this; it.listOpen(backgroundScope) }
    private fun say(job: JobInSnapshot?) = Reply(200, if (job == null) "null" else answerOf(job, shopAsked()).toString())
    /** The shop that the last call with one named. */
    private fun shopAsked() = asked.map { it.second }.last { "\"shop_id\"" in it }.let { text(it, "shop_id") }
    private fun text(body: String, name: String) = Contract.json.parseToJsonElement(body).jsonObject.getValue(name).jsonPrimitive.content
    private fun server() {
        answers["open_guest_shop"] = { Reply(200, Contract.GUEST.write(shopA).toString()) }
        answers["join_guest_shop"] = { Reply(200, Contract.GUEST.write(shopB).toString()) }
        answers["door"] = { Reply(200, Contract.DOOR.write(Contract.DOOR.read(Recorded.value("requests/door-answer-aws")).copy(endsAt = shopA.endsAt)).toString()) }
        answers["wake"] = { Reply(200, """{"state":"on"}""") }
        answers["read_job"] = { say(has[text(it, "job_id")]) }
        for (end in listOf("end_guest_shop", "end_guest_session")) answers[end] = { Reply(200, "null") }
        answers["add_job"] = { body -> Contract.JOB.read(Contract.json.parseToJsonElement(body).jsonObject.getValue("job")).let { say(has.getOrPut(it.id) { JobInSnapshot(it.id, it.kind, JobState.Waiting, 1, queuePosition = 0) }) } }
    }
    private fun calls(name: String) = asked.filter { it.first == name }.map { it.second }
    private fun entry(name: String = "ANN", id: String = Recorded.add.id) = Mine(id, JobKind.Add, form.id, form.version, mapOf("name" to name), allBoxes("name" to name, "postcode" to "13010000", "state" to "SP"))
    private fun saved(entry: Mine = entry(), version: Long = 4): JobInSnapshot {
        return JobInSnapshot(entry.id, JobKind.Add, JobState.Saved, version, receipt = receiptFor(entry))
    }
    private fun JobInSnapshot.with(change: ReceiptView.() -> ReceiptView) = copy(receipt = receipt!!.change())
    private fun ReceiptView.box(key: String, change: ReceiptField.() -> ReceiptField) = copy(fields = fields.map { if (it.key == key) it.change() else it })
    private fun snapshot(seq: Long, vararg jobs: JobInSnapshot) {
        for (job in jobs) if ((has[job.id]?.stateVersion ?: 0) <= job.stateVersion) has[job.id] = job
        wires.last().say(Recorded.snapshot.copy(shopId = shopA.shopId, seq = seq, headRev = 41 + seq, eventNo = 100 + seq, jobs = jobs.toList()))
        time?.runCurrent()
    }
    private fun Line.says(id: String = entry().id) = news.value.said(id).status.say
    private fun TestScope.settle(ms: Long = 1) { advanceTimeBy(ms); runCurrent() }

    // ---------- B: Saved needs a receipt of these exact words ----------

    @Test fun `a receipt is held against the words of this entry`() {
        val good = saved()
        assertTrue("the control", good.proves(entry()))
        val wrong = mapOf(
            "another person" to good.with { box("name") { ReceiptField("name", "BOB", "ANN", "BOB") } },
            "another person on the screen" to good.with { box("name") { copy(shown = "BOB") } },
            "another person in the file" to good.with { box("name") { copy(found = "BOB") } },
            "a hidden box that the form hides from nobody" to good.with { copy(fields = fields.filter { it.key != "name" }, hidden = listOf("name")) },
            "the box is not in it" to good.with { copy(fields = fields.filter { it.key != "name" }) },
            "nothing about the file" to good.with { box("name") { copy(found = null) } },
            "a contradiction in a box that nobody sent" to good.with { box("code") { copy(found = "8") } },
            "no receipt" to good.copy(receipt = null),
        )
        for ((why, job) in wrong) assertFalse(why, job.proves(entry()))
    }

    @Test fun `signs count in a box of words, and a pattern only where the form has one`() {
        fun state(key: String, shown: String, found: String) = saved(entry("A-B")).with { box(key) { copy(shown = shown, found = found) } }.proves(entry("A-B"))
        assertEquals(false, state("name", "AB", "A-B"))
        assertEquals(false, state("name", "A-B", "AB"))
        assertEquals("spaces at the end are what trimmed means", true, state("name", "A-B  ", "A-B"))
        assertEquals("the pattern of the box", true, state("postcode", "13010-000", "13010000"))
        assertEquals(false, state("postcode", "13010-001", "13010000"))
        assertEquals("another sign than the pattern has", false, state("postcode", "13010.000", "13010000"))
        assertEquals("the key of the record is a plain number", false, state("code", "00007", "7"))
        assertEquals(false, state("name", "A-B", "0A-B"))
    }

    @Test fun `a box that was emptied has to be empty in the file`() {
        val edit = entry().copy(kind = JobKind.Edit, send = mapOf("city" to ""), row = EditsRow("7", 1, "a".repeat(64)))
        val other = ReceiptField("code", shown = "7", found = "7")
        fun receipt(vararg fields: ReceiptField) = receiptFor(edit).copy(fields = fields.toList())
        assertTrue(agrees(receipt(other, ReceiptField("city", "", "", "")), edit))
        assertFalse(agrees(receipt(other, ReceiptField("city", "", "", "SP")), edit))
        assertFalse("it says nothing about the city", agrees(receipt(other), edit))
    }

    // ---------- F: what is lost with a shop is counted ----------

    @Test fun `the three kinds are counted apart, and all of them hold the shop`() = runTest {
        server()
        val (refused, unknown, never) = List(3) { UUID.randomUUID().toString() }
        answers["add_job"] = { body -> if (refused in body) Reply(409, """{"code":"23505"}""") else throw OFFLINE }
        val line = line()
        line.post(entry(id = refused)); settle()
        assertEquals(Say.Dropped, line.says(refused))
        assertEquals(Stake(refused = 1), line.news.value.stake)
        line.post(entry(id = unknown)); settle()
        line.post(entry(id = never)); settle()
        assertEquals(Stake(1, 1, 1), line.news.value.stake)
        for (told in listOf(Stake(1, 1, 0), Stake(1, 0, 1), Stake(0, 1, 1), Stake(3, 0, 0))) assertTrue("$told", runCatching { line.join(token, true, told) }.exceptionOrNull() is WouldLose)
        assertTrue("the invitation works once, so it was not used", calls("join_guest_shop").isEmpty())
        assertEquals(3, line.news.value.mine.size)
        line.join(token, true, Stake(1, 1, 1)); settle()
        assertEquals(shopB.shopId, line.shopId)
        assertTrue(line.news.value.mine.isEmpty())
    }

    @Test fun `when it cannot count, nothing is deleted`() = runTest {
        server()
        val line = line()
        line.post(entry()); settle()
        keep.all["mine"] = "{"
        assertTrue(runCatching { line.join(token, true, Stake(9, 9, 9)) }.isFailure)
        assertTrue(runCatching { line.deleteAccount(Stake(9, 9, 9)) { } }.isFailure)
        assertTrue(calls("join_guest_shop").isEmpty() && calls("end_guest_shop").isEmpty() && calls("end_guest_session").isEmpty())
        assertEquals(shopA.shopId, line.shopId)
        line.look(); settle()
        assertNull("the screens see that there is no number", line().news.value.stake)
    }

    @Test fun `delete everything counts the entries that no shop has yet`() = runTest {
        val line = line()
        line.post(entry()); settle()
        assertEquals(Stake(never = 1), line.news.value.everything)
        assertTrue(runCatching { line.deleteAccount(Stake()) { } }.exceptionOrNull() is WouldLose)
        assertEquals(1, line.news.value.mine.size)
        line.deleteAccount(Stake(never = 1)) { }
        assertTrue(line.news.value.mine.isEmpty())
    }

    @Test fun `delete everything ends the session at the server, also when this phone thinks that the shop is over`() = runTest {
        for (why in listOf("the clock", "the door", "the server says so too")) for (reached in listOf(false, true)) {
            server(); keep.clear(); asked.clear(); skip = 0
            var line = line()
            line.post(entry()); settle()
            if (why == "the clock") { line.close(); skip = 7_200_000; line = line(); line.look(); settle() }
            else { answers["door"] = { Reply(410, "") }; line.again(); settle() }
            assertEquals(why, Link.Ended, line.news.value.link)
            if (why == "the server says so too") answers["end_guest_shop"] = { Reply(410, "") }
            if (!reached) answers["end_guest_shop"] = { throw OFFLINE }
            val done = runCatching { line.deleteAccount { } }
            settle()
            assertEquals(why, listOf(shopA.guestCredential), calls("end_guest_shop").map { text(it, "guest_credential") })
            assertEquals("not reached, so nothing is claimed: $why", reached, done.isSuccess)
            assertEquals(if (reached) 0 else 1, line.news.value.mine.size)
            assertEquals(!reached, "shop" in keep.all)
            if (!reached) assertEquals("it still says that the shop is over", Link.Ended, line.news.value.link)
            line.close()
        }
    }

    // ---------- D: nothing is taken that cannot be kept ----------

    @Test fun `a full phone takes no entry, and sends none that it cannot mark as sent`() = runTest {
        server()
        val line = line()
        line.look(); settle()
        keep.full = true
        assertFalse(line.post(entry()))
        assertFalse(line.hold(Held(DraftEntry(mapOf("name" to "ANN")))))
        keep.full = false
        answers["add_job"] = { throw OFFLINE }
        line.setOnline(false)
        assertTrue(line.post(entry())); settle()
        keep.full = true
        line.setOnline(true); settle(5000)
        assertTrue("after a restart nobody would know that it went out", calls("add_job").isEmpty())
    }

    // ---------- E: words stay in their shop ----------

    @Test fun `a draft that was put away never comes up in another shop`() = runTest {
        server()
        val line = line()
        line.look(); settle()
        assertTrue(line.hold(Held(DraftEntry(mapOf("name" to "ANN"), shopId = shopA.shopId))))
        assertEquals("the control", "ANN", line().held()?.draft?.values?.get("name"))
        line.join(token, true); settle()
        assertNull(line().held())
        // Also when an older file still holds one.
        line.hold(Held(DraftEntry(mapOf("name" to "ANN"), shopId = shopA.shopId)))
        assertTrue(line.held()!!.draft.isEmpty)
    }

    @Test fun `words that stand only in the form hold a shop whose time ran out`() = runTest {
        for (written in listOf(true, false)) {
            server(); keep.clear(); skip = 0
            line().run { look(); settle(); close() }
            skip = 7_200_000
            val line = line()
            line.inForm = { shopA.shopId.takeIf { written } }
            answers["open_guest_shop"] = { Reply(200, Contract.GUEST.write(shopB.copy(endsAt = "2099-01-01T00:00:00Z")).toString()) }
            line.look(); settle()
            assertEquals(if (written) Link.Ended else Link.Opening, line.news.value.link)
            assertEquals(if (written) shopA.shopId else shopB.shopId, line.shopId)
            line.close()
        }
    }

    @Test fun `words written after the end of a joined shop do not go into it by themselves after a restart`() = runTest {
        server()
        val line = line()
        line.join(token, false); settle()
        val door = answers.getValue("door")
        answers["door"] = { Reply(410, "") }
        line.again(); settle()
        assertEquals(Link.Ended, line.news.value.link)
        assertTrue(line.post(entry())); settle()
        line.close()
        // The clock of the phone thinks that the shop still runs, and now its door opens again too.
        answers["door"] = door
        val next = line()
        next.look(); settle()
        assertTrue(calls("add_job").isEmpty())
        wires.last().say(Recorded.snapshot.copy(shopId = shopB.shopId, seq = 1, jobs = emptyList())); settle()
        assertEquals("it stays here until the person sends it", 1, next.news.value.held)
        assertTrue(next.sendHeld(entry().id)); settle()
        assertEquals(1, calls("add_job").size)
    }

    @Test fun `a search result carries the shop where it was found`() = runTest {
        server()
        val row = Recorded.value("shapes/record-row")
        answers["find_records"] = { Reply(200, "[$row]") }
        val line = line()
        line.look(); settle()
        assertEquals(listOf(shopA.shopId), line.find("x").map { it.shopId })
        // The rights of this person go up. What was found before can hold what they may no longer see.
        fun picture(seq: Long, rights: Long) = wires.last().say(Recorded.snapshot.copy(shopId = shopA.shopId, seq = seq, rightsVersion = rights, jobs = emptyList()))
        val early = line.find("x").single()
        assertFalse("nobody has said yet that this person may see it", line.news.value.shows(early))
        picture(1, 1)
        assertFalse("nobody knew the rights when it was asked for", line.news.value.shows(early))
        val found = line.find("x").single()
        assertTrue("the control", line.news.value.shows(found))
        picture(2, 2)
        assertFalse(line.news.value.shows(found))
        assertTrue(line.news.value.shows(line.find("x").single()))
        val change = entry().copy(kind = JobKind.Edit, row = EditsRow("23", 1, "0".repeat(64)), shopId = shopA.shopId)
        line.join(token, true); settle()
        assertTrue(runCatching { line.post(change) }.isFailure)
        assertTrue(runCatching { line.keep(change) }.isFailure)
    }

    // ---------- A: the highest version that is known ----------

    @Test fun `while a new snapshot is needed Saved stands only with its time, also on the lock screen`() = runTest {
        server()
        val line = line()
        line.post(entry()); settle()
        snapshot(1, saved())
        val card = LockCard(entry().id, JobState.Typing, 3)
        assertEquals(Say.Saved, line.says())
        assertEquals("the control", JobState.Saved, next(card, line.news.value)?.state)
        line.again(); settle()
        assertTrue(line.news.value.page!!.needSnapshot)
        val said = line.news.value.said(entry().id)
        assertEquals(Say.Saved to JobState.Saved, said.status.say to said.before)
        assertNotNull("Saved from before always has its time", said.at)
        assertEquals("the lock screen reads the same words", JobState.Saved, next(card, line.news.value)?.state)
    }

    @Test fun `an entry that was undone does not come back as Saved, over a new connection and over a restart`() = runTest {
        server()
        val line = line()
        line.post(entry()); settle()
        snapshot(1, saved())
        snapshot(2, JobInSnapshot(entry().id, JobKind.Add, JobState.Undone, 5))
        assertEquals(Say.Undone, line.says())
        line.again(); settle()
        snapshot(1, saved())
        assertNotEquals(Say.Saved, line.says())
        line.close()
        val next = line()
        next.look(); settle()
        snapshot(1, saved())
        assertNotEquals(Say.Saved, next.says())
        assertNotEquals(JobState.Saved, next(LockCard(entry().id, JobState.Typing, 3), next.news.value)?.state)
        var old = 0
        answers["read_job"] = { if (++old % 2 == 0) throw OFFLINE else say(saved()) }
        assertTrue("an older answer is no answer", runCatching { next.read(entry().id) }.isFailure); settle()
        assertNotEquals("also not by an old answer of the database", Say.Saved, next.says())
    }

    @Test fun `what a full phone heard is written down as soon as there is room, and never an older one`() = runTest {
        server()
        val line = line()
        line.post(entry()); settle()
        snapshot(1, saved())
        keep.full = true
        snapshot(2, JobInSnapshot(entry().id, JobKind.Add, JobState.Undone, 5))
        keep.full = false
        snapshot(3, saved())
        line.close()
        val next = line()
        next.look(); settle()
        snapshot(1, saved())
        assertNotEquals(Say.Saved, next.says())
    }

    @Test fun `what a full phone heard is written down with the next picture, also when that one leaves the entry out or knows less`() = runTest {
        server()
        for (less in listOf(false, true)) {
            val line = line()
            val one = entry(id = if (less) "0f0e0d0c-0b0a-4900-8807-060504030201" else entry().id)
            line.look(); settle()
            line.post(one); settle()
            snapshot(1, JobInSnapshot(one.id, JobKind.Add, JobState.Waiting, 1, queuePosition = 0))
            keep.full = true
            snapshot(2, JobInSnapshot(one.id, JobKind.Add, JobState.Typing, 2))
            keep.full = false
            if (less) snapshot(3, JobInSnapshot(one.id, JobKind.Add, JobState.Waiting, 1, queuePosition = 0)) else snapshot(3)
            line.close()
            assertEquals("knows less: $less", 2L, line().news.value.mine.first { it.id == one.id }.last?.version)
        }
    }

    /** Its receipt is gone by then, and the word was weighed with it already. Weighed once more it would be "could not tell". */
    @Test fun `a Saved that a full phone heard is written down as Saved`() = runTest {
        server()
        val line = line()
        line.look(); settle()
        line.post(entry()); settle()
        keep.full = true
        snapshot(1, saved())
        keep.full = false
        snapshot(2)
        line.close()
        assertEquals(JobState.Saved, line().news.value.mine.first { it.id == entry().id }.last?.state)
    }

    // ---------- C: asked before it is sent again ----------

    @Test fun `after a stop in the middle of a send the phone asks first, and always under the same number`() = runTest {
        server()
        val hold = CompletableDeferred<Unit>()
        answers["add_job"] = { hold.await(); throw OFFLINE }
        val line = line()
        line.post(entry()); settle()
        assertEquals("it went out, and nobody knows", Stake(unknown = 1), line.news.value.stake)
        line.close(); hold.complete(Unit); settle()
        asked.clear()
        server()
        val next = line()
        next.look(); settle()
        assertEquals("read_job", asked.map { it.first }.first { it == "read_job" || it == "add_job" })
        settle(1500)
        // The shop has no such number, but the app that was closed can have heard another thing. So the person says if it goes.
        assertEquals(listOf<String>(), calls("add_job"))
        assertTrue(next.news.value.isForgotten(entry().id))
        next.sendAgain(entry().id); settle(1500)
        assertEquals(listOf(entry().id), calls("add_job").map { Contract.JOB.read(Contract.json.parseToJsonElement(it).jsonObject.getValue("job")).id })
        assertEquals(Stake(), next.news.value.stake)
    }

    @Test fun `a refusal after a try that got lost is final only when the shop does not know the number`() = runTest {
        for (there in listOf(true, false)) {
            keep.clear(); keep.lines.clear(); server()
            var sends = 0
            answers["add_job"] = { if (sends++ == 0) throw OFFLINE else Reply(409, "{}") }
            val line = line()
            line.post(entry()); settle(600)
            answers["read_job"] = { throw OFFLINE }
            settle(3000)
            assertEquals(2, sends)
            assertEquals("nobody knows yet", Say.Unsure, line.says())
            assertEquals(Stake(unknown = 1), line.news.value.stake)
            answers["read_job"] = { say(if (there) saved() else null) }
            settle(60_000)
            assertEquals(if (there) Stake() else Stake(refused = 1), line.news.value.stake)
            assertEquals(!there, line.says() == Say.Dropped)
            assertEquals(2, sends)
            line.close()
        }
    }

    @Test fun `a wish with a lost answer is asked about before it goes again`() = runTest {
        server()
        val line = line()
        line.post(entry()); settle()
        snapshot(1, saved())
        var number = ""
        var tries = 0
        answers["request_undo"] = { body -> number = text(body, "request_id"); tries++; throw OFFLINE }
        answers["read_job"] = { body -> say(if (text(body, "job_id") == number) JobInSnapshot(number, JobKind.Undo, JobState.Waiting, 1, queuePosition = 0) else null) }
        fun preview() = UndoPreview(UUID.randomUUID().toString(), entry().id, 42, goes(), 0, shopA.endsAt)
        assertTrue(runCatching { line.undo(preview()) }.isFailure)
        assertEquals(Say.Unsure, line.says(number))
        assertEquals(Stake(unknown = 1), line.news.value.stake)
        // Another preview has another number, and still it is the same wish.
        val first = number
        assertEquals(first, line.undo(preview()))
        assertEquals(1, tries)
        assertEquals(Stake(), line.news.value.stake)
    }

    @Test fun `a wish that the shop never got makes room in the same write as the next one`() {
        val session = Session(keep, safe, { start }, keep::store, { "x" }, form)
        fun wish(id: String) = entry(id = id).copy(kind = JobKind.Undo, over = "o")
        session.remember(wish("1")); session.remember(wish("2"))
        assertEquals(listOf("2"), session.mine().map { it.id })
        session.keep("2", Facts(1, JobState.Waiting, 1))
        session.remember(wish("3"))
        assertEquals("one that the shop has stays", listOf("3", "2"), session.mine().map { it.id })
    }

    // ---------- C: old wishes and late answers ----------

    @Test fun `one wish is one job, also with two taps and after it was done`() = runTest {
        server()
        val row = Recorded.value("shapes/record-row")
        val line = line()
        line.post(entry()); settle()
        snapshot(1, saved())
        val numbers = mutableListOf<String>()
        fun takes(kind: JobKind): suspend (String) -> Reply = { body ->
            val id = text(body, "request_id")
            numbers += id
            delay(100)
            // The shop has it from now on. One that it did not know any more would go once more (rule 18).
            say(JobInSnapshot(id, kind, JobState.Waiting, 1, queuePosition = 0).also { has[id] = it })
        }
        answers["request_undo"] = takes(JobKind.Undo)
        answers["keep_mine"] = takes(JobKind.Edit)
        answers["find_records"] = { Reply(200, "[$row]") }
        fun preview() = UndoPreview(UUID.randomUUID().toString(), entry().id, 42, goes(), 0, shopA.endsAt)
        val made = mutableListOf<String>()
        repeat(2) { backgroundScope.launch { made += line.undo(preview()) } }
        settle(1000)
        assertEquals("two taps at once", listOf(1, 1, 2), listOf(numbers.size, made.distinct().size, made.size))
        assertEquals("one more while it waits", made[0], line.undo(preview()))
        assertEquals(1, numbers.size)

        numbers.clear()
        val change = entry().copy(kind = JobKind.Edit, row = THERE.let { EditsRow(it.key, it.rowVersion, it.hash) }, record = THERE, shopId = shopA.shopId)
        val kept = line.keep(change)
        fun kept(state: JobState, version: Long) = JobInSnapshot(kept, JobKind.Edit, state, version).also { has[kept] = it }
        snapshot(2, kept(JobState.Typing, 3))
        assertEquals("the shop has it already", kept, line.keep(change))
        assertEquals(1, numbers.size)
        // The shop said no to it, so this is a new wish.
        snapshot(3, kept(JobState.Conflict, 5))
        answers["find_records"] = { Reply(200, "[" + row.toString().replace("\"rowVersion\":1", "\"rowVersion\":2") + "]") }
        assertTrue(kept != line.keep(change))
        assertEquals(2, numbers.size)
    }

    @Test fun `a late failure of the door does not open a shop that is over`() = runTest {
        server()
        val line = line()
        line.post(entry()); settle()
        var asks = 0
        answers["door"] = { if (++asks == 1) { delay(5000); throw OFFLINE } else Reply(410, "") }
        line.again(); settle()
        line.again(); settle()
        assertEquals("the control", Link.Ended, line.news.value.link)
        settle(10_000)
        assertEquals(Link.Ended, line.news.value.link)
    }

    @Test fun `an answer from the shop before does not bring it back`() = runTest {
        server()
        val line = line()
        line.post(entry()); settle()
        snapshot(1, saved())
        val door = answers.getValue("door")
        answers["door"] = { delay(5000); Reply(404, "") }
        line.again(); settle()
        answers["door"] = door
        line.join(token, sendLoose = false); settle()
        assertEquals(shopB.shopId, line.shopId)
        settle(10_000)
        assertEquals(shopB.shopId, line.shopId)
        assertTrue("that was about the shop before", line.news.value.link != Link.Ended)
    }

    @Test fun `a late answer beats an old no`() = runTest {
        server()
        answers["add_job"] = { Reply(400, """{"code":"22000"}""") }
        val line = line()
        line.post(entry()); settle()
        assertEquals("the control", Say.Dropped, line.says())
        snapshot(1, saved())
        assertEquals(Say.Saved, line.says())
        assertEquals(Stake(), line.news.value.stake)
    }

    @Test fun `a kept change that never arrived stays with its words`() = runTest {
        server()
        answers["find_records"] = { Reply(200, "[${Recorded.value("shapes/record-row")}]") }
        answers["keep_mine"] = { throw OFFLINE }
        val line = line()
        line.post(entry()); settle(); snapshot(1)
        assertTrue(runCatching { line.keep(entry().copy(kind = JobKind.Edit, row = THERE.let { EditsRow(it.key, it.rowVersion, it.hash) }, record = THERE, shopId = shopA.shopId)) }.isFailure)
        val kept = line.news.value.mine.first { it.kind == JobKind.Edit }
        assertEquals(Say.Unsure to entry().send, line.says(kept.id) to kept.send)
        assertTrue("the shop does not know it, and the app says so", runCatching { line.ask(kept.id) }.isFailure)
        assertTrue(line.news.value.mine.any { it.id == kept.id })
        // The next try gets a clear no. The first change still stands there with its words, and the call says that it failed.
        answers["keep_mine"] = { Reply(400, """{"code":"22000"}""") }
        assertTrue(runCatching { line.keep(entry().copy(kind = JobKind.Edit, row = THERE.let { EditsRow(it.key, it.rowVersion, it.hash) }, record = THERE, shopId = shopA.shopId)) }.isFailure)
        assertEquals(entry().send, line.news.value.mine.first { it.id == entry().id }.send)
    }

    /** The first version of a new book is 0, and it counts like every other one. */
    @Test fun `an answer from book version 0 does not say saved in a later book`() = runTest {
        server()
        val line = line()
        line.post(entry()); settle()
        fun book(seq: Long, head: Long) = wires.last().say(Recorded.snapshot.copy(shopId = shopA.shopId, seq = seq, headRev = head, eventNo = 100 + seq, jobs = emptyList()))
        book(1, 0)
        answers["read_job"] = { say(saved().with { copy(rev = 1) }) }
        line.read(entry().id)
        assertEquals("the control: the answer is known", JobState.Saved, line.news.value.job(entry().id)?.state)
        assertEquals("its receipt is from after the book that this phone knows, and that says nothing about it", Say.Saved, line.says())
        answers["read_job"] = { throw OFFLINE }
        book(2, 2); settle()
        assertTrue("the book went on, and this entry can have been taken back in it", line.says() != Say.Saved)
    }

    // ---------- G: digits ----------

    @Test fun `a digit of any script is the right digit, or it stays as it was`() {
        var seen = 0
        for (code in 0x80..0x10ffff) {
            if (code in 0xd800..0xdfff) continue
            val text = String(Character.toChars(code))
            if (Character.getType(code) == Character.DECIMAL_DIGIT_NUMBER.toInt()) { seen++; assertEquals("%x".format(code), "${Character.getNumericValue(code)}", latinDigits(text)) } else assertEquals("%x".format(code), text, latinDigits(text))
        }
        assertTrue("the control: $seen", seen > 600)
        assertEquals("13010-000", latinDigits("\uD835\uDFD9\uD835\uDFDB\uD835\uDFD8\uD835\uDFD9\uD835\uDFD8-\uD835\uDFD8\uD835\uDFD8\uD835\uDFD8"))
    }
}
