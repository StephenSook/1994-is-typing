package typing1994.logic

import java.util.UUID
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test
import typing1994.contract.*

/** The tests of apps/web/test/phone/says.test.ts. */
class SaysTest {
    private val add = Recorded.add
    private val snapshot = Recorded.snapshot
    private val base = receive(Page(add.shopId), snapshot, 0)
    private fun job(state: JobState) = Recorded.event("job-" + if (state == JobState.SetAside) "set-aside" else state.name.lowercase()) as JobSaid
    private fun stateFor(state: JobState) = receive(base, job(state).copy(seq = 2), 1)
    private val saved = stateFor(JobState.Saved)

    @Test fun `every recorded state has its own word`() = JobState.entries.forEach { state ->
        val status = says(stateFor(state), add.id)
        assertEquals(state.name, status.say.name)
        if (state == JobState.Waiting) assertEquals(3L, status.position)
        if (state != JobState.Saved) assertNull(status.line)
    }

    @Test fun old_refusal_stays_in_its_language() = assertEquals("CODIGO JA CADASTRADO", stateFor(JobState.Refused).jobs[add.id]?.reason)

    @Test fun offline_never_says_saved() {
        assertEquals(Status(Say.Offline, offline = true), says(saved, add.id, Phone(offline = true)))
        assertEquals(Status(Say.Typing, offline = true), says(stateFor(JobState.Typing), add.id, Phone(offline = true)))
        assertEquals(Status(Say.WaitingOnPhone, offline = true, waiting = 3), says(saved, "new", Phone(offline = true, waiting = 3)))
        assertEquals(Say.Refreshing, says(reconnect(saved), add.id).say)
    }

    @Test fun database_asleep_says_waking() {
        assertEquals(Say.DatabaseAsleep, says(base, add.id, Phone(databaseAsleep = true)).say)
        assertEquals(Say.MachineStarting, says(base, add.id, Phone(machine = Machine.Starting)).say)
        assertEquals(Say.MachineWait, says(base, add.id, Phone(machine = Machine.Wait)).say)
    }

    @Test fun `line, power and keyboard have their own words`() {
        assertEquals(Say.PowerCut, says(receive(base, (Recorded.event("power-stopped") as PowerSaid).copy(seq = 2), 1), add.id).say)
        assertEquals(Say.LinePaused, says(receive(base, (Recorded.event("line-paused") as LineSaid).copy(seq = 2), 1), add.id).say)
        assertEquals(Say.KeyboardTaken, says(receive(base, (Recorded.event("keyboard-other") as KeyboardSaid).copy(seq = 2), 1), add.id).say)
    }

    @Test fun `only a matching place uses a receipt`() {
        val row = saved.jobs.getValue(add.id)
        val success = mapOf(Place.Cloud to Say.Saved, Place.Practice to Say.SavedInBrowser, Place.OldPc to Say.ReadBack)
        for (place in Place.entries) {
            val receipt = row.receipt!!.copy(place = place)
            val page = receive(base, snapshot.copy(seq = 2, headRev = receipt.rev, jobs = listOf(row.copy(receipt = receipt))), 1)
            for (mode in Place.entries) {
                val status = says(page, add.id, Phone(mode = mode, storedJobId = add.id))
                assertEquals(if (mode == place) success[mode] else Say.Refreshing, status.say)
                if (mode != place) assertNull(status.line)
            }
            if (place == Place.Practice) assertEquals(Say.Practice, says(page, add.id, Phone(mode = place)).say)
        }
    }

    @Test fun `the receipt line comes from this job`() = JobKind.entries.forEach { kind ->
        val row = saved.jobs.getValue(add.id)
        val receipt = when (kind) {
            JobKind.Add -> row.receipt!!.copy(rowsBefore = 45, rowsAfter = 46)
            JobKind.Undo -> row.receipt!!.copy(kind = kind, changedRowKey = null, fields = emptyList(), targetJobId = UUID.randomUUID().toString(), goneRowKey = "23", laterJobsSame = true, rowsBefore = 46, rowsAfter = 45)
            else -> row.receipt!!.copy(kind = kind, rowsBefore = 45, rowsAfter = 45)
        }
        val page = receive(base, snapshot.copy(seq = 2, headRev = receipt.rev, jobs = listOf(row.copy(kind = kind, receipt = receipt))), 1)
        assertEquals(if (kind == JobKind.Add) ReceiptLine(kind, 1, 45) else ReceiptLine(kind), says(page, add.id).line)
        val wrong = receive(base, snapshot.copy(seq = 2, headRev = receipt.rev, jobs = listOf(row.copy(kind = kind, receipt = receipt.copy(jobId = UUID.randomUUID().toString())))), 1)
        assertNotEquals(Say.Saved, says(wrong, add.id).say)
    }

    @Test fun `restore invalidates other receipts until the next snapshot`() {
        val id = UUID.randomUUID().toString()
        val success = job(JobState.Saved)
        val page = receive(saved, success.copy(id = id, kind = JobKind.Restore, seq = 3, headRev = 9, receipt = success.receipt!!.copy(jobId = id, kind = JobKind.Restore, rev = 9)), 2)
        assertEquals(Say.Refreshing, says(page, add.id).say)
    }

    @Test fun `omitting an undone job cannot revive a late receipt`() {
        val undone = receive(saved, job(JobState.Undone).copy(seq = 3, headRev = 9), 2)
        val omitted = receive(undone, snapshot.copy(seq = 4, jobs = emptyList(), headRev = 9), 3)
        assertNotEquals(Say.Saved, says(receive(omitted, job(JobState.Saved).copy(seq = 5, headRev = 9), 4), add.id).say)
    }

    @Test fun `the door says one thing and the phone says the same`() {
        val want = mapOf("aws" to Say.Waiting, "starting" to Say.MachineStarting, "database" to Say.DatabaseAsleep, "wait" to Say.MachineWait, "practice" to Say.Waiting, "old-app" to Say.OldApp)
        for ((answer, say) in want) assertEquals(answer, say, says(stateFor(JobState.Waiting), add.id, fromDoor(Contract.DOOR.read(Recorded.value("requests/door-answer-$answer")))).say)
    }
}
