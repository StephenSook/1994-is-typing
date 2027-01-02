package typing1994.logic

import java.util.UUID
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/** The tests of apps/web/test/phone/says.test.ts. */
class SaysTest {
    private val add = Recorded.add
    private val snapshot = Recorded.snapshot
    private val base get() = Both().receive(snapshot)
    private val fresh = receive(Page(add.shopId), snapshot)
    private fun job(state: JobState) = Recorded.event("job-" + if (state == JobState.SetAside) "set-aside" else state.name.lowercase()) as JobSaid
    private val saved = job(JobState.Saved)
    private val good get() = base.receive(saved.copy(seq = 2)).answer(saved.job)

    @Test fun `every recorded state has its own word`() = JobState.entries.forEach { state ->
        val status = base.receive(job(state).copy(seq = 2)).status()
        // Only an answer says that it is saved or undone.
        assertEquals(if (state.needsProof) "Checking" else state.name, status.say.name)
        assertEquals(if (state == JobState.Waiting) 3L else null, status.position)
        assertNull(status.line)
    }

    @Test fun old_refusal_stays_in_its_language() = assertEquals("CODIGO JA CADASTRADO", base.receive(job(JobState.Refused).copy(seq = 2)).book.reason(add.id))

    @Test fun offline_never_says_saved() {
        assertEquals(Status(Say.Offline, offline = true), says(JobState.Waiting, 0, fresh, Phone(offline = true)))
        assertEquals(Status(Say.Typing, offline = true), says(JobState.Typing, null, fresh, Phone(offline = true)))
        assertEquals(Status(Say.WaitingOnPhone, offline = true, waiting = 3), says(null, null, fresh, Phone(offline = true, waiting = 3)))
        // What is proven stays true, and it says when that was.
        val now = good
        assertEquals(Word.Plain(JobState.Saved), now.word)
        assertEquals(Word.Timed(JobState.Saved, now.time), now.reconnected().word)
        assertEquals(Word.Timed(JobState.Saved, now.time), good.also { it.book.offline() }.word)
    }

    private fun waiting(page: Page, phone: Phone = Phone()) = says(JobState.Waiting, 0, page, phone).say
    @Test fun database_asleep_says_waking() {
        assertEquals(Say.DatabaseAsleep, waiting(fresh, Phone(databaseAsleep = true)))
        assertEquals(Say.MachineStarting, waiting(fresh, Phone(machine = Machine.Starting)))
        assertEquals(Say.MachineWait, waiting(fresh, Phone(machine = Machine.Wait)))
    }

    @Test fun `line, power and keyboard have their own words`() {
        assertEquals(Say.PowerCut, waiting(receive(fresh, (Recorded.event("power-stopped") as PowerSaid).copy(seq = 2))))
        assertEquals(Say.LinePaused, waiting(receive(fresh, (Recorded.event("line-paused") as LineSaid).copy(seq = 2))))
        assertEquals(Say.KeyboardTaken, waiting(receive(fresh, (Recorded.event("keyboard-other") as KeyboardSaid).copy(seq = 2))))
    }

    @Test fun `only a matching place uses a receipt`() {
        for (place in Place.entries) {
            val row = saved.job.copy(receipt = saved.receipt!!.copy(place = place))
            for (mode in Place.entries) assertEquals(mode == place, row.proof(null, mode) == Proof.Good)
            // This app asks only about the shop in the cloud.
            assertEquals(place == Place.Cloud, row.proves(null))
            assertEquals(if (place == Place.Cloud) Word.Plain(JobState.Saved) else Word.CouldNotTell, base.receive(saved.copy(seq = 2)).answer(row).word)
        }
    }

    @Test fun `the receipt line comes from this job`() = JobKind.entries.forEach { kind ->
        val own = saved.receipt!!
        val receipt = when (kind) {
            JobKind.Add -> own.copy(rowsBefore = 45, rowsAfter = 46)
            // An undo has its own evidence: the entry and the record that it took back, and one row less.
            JobKind.Undo -> own.copy(kind = kind, changedRowKey = null, fields = emptyList(), targetJobId = UUID.randomUUID().toString(), goneRowKey = "23", laterJobsSame = true, rowsBefore = 46, rowsAfter = 45)
            else -> own.copy(kind = kind, rowsBefore = 45, rowsAfter = 45)
        }
        val row = saved.job.copy(kind = kind, receipt = receipt)
        assertTrue(row.proves(null))
        assertEquals(if (kind == JobKind.Add) ReceiptLine(kind, 1, 45) else ReceiptLine(kind), savedLine(receipt))
        val wrong = row.copy(receipt = receipt.copy(jobId = UUID.randomUUID().toString()))
        assertFalse(wrong.proves(null))
        assertNotEquals(Word.Plain(JobState.Saved), base.answer(wrong).word)
    }

    @Test fun `a restore makes other proofs old until the next answer`() {
        val id = UUID.randomUUID().toString()
        val now = good.receive(saved.copy(id = id, kind = JobKind.Restore, seq = 3, headRev = 9, receipt = saved.receipt!!.copy(jobId = id, kind = JobKind.Restore, rev = 9)))
        assertEquals(Word.Checking(again = true), now.word)
        assertEquals(Word.Plain(JobState.Saved), now.answer(saved.job).word)
    }

    @Test fun `omitting an undone job cannot revive a late receipt`() {
        val gone = good.receive(job(JobState.Undone).copy(seq = 3, headRev = 9))
        val omitted = gone.receive(snapshot.copy(seq = 4, jobs = emptyList(), headRev = 9)).receive(saved.copy(seq = 5, headRev = 9))
        assertEquals(Word.Checking(again = true), omitted.word)
        assertEquals(Word.Checking(again = true), omitted.answer(saved.job).word)
    }

    @Test fun `the door says one thing and the phone says the same`() {
        val want = mapOf("aws" to Say.Waiting, "starting" to Say.MachineStarting, "database" to Say.DatabaseAsleep, "wait" to Say.MachineWait, "practice" to Say.Waiting, "old-app" to Say.OldApp)
        for ((answer, say) in want) assertEquals(answer, say, waiting(fresh, fromDoor(Contract.DOOR.read(Recorded.value("requests/door-answer-$answer")))))
    }
}
