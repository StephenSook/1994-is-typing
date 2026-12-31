// What the phone may say about one entry. The same order as apps/web/src/phone/says.ts.
// "Saved" comes only from a receipt of the cloud for this job.
package typing1994.logic

import typing1994.contract.*

enum class Machine { Starting, Wait, Aws, OldApp }

data class Phone(
    val mode: Place = Place.Cloud, val waiting: Int = 0, val offline: Boolean = false, val databaseAsleep: Boolean = false, val machine: Machine? = null, val storedJobId: String? = null,
)

fun fromDoor(answer: DoorAnswer): Phone = when (answer.source) {
    DoorSource.Practice -> Phone(Place.Practice)
    DoorSource.OldPc -> Phone(Place.OldPc)
    DoorSource.Starting -> Phone(machine = Machine.Starting, databaseAsleep = answer.waitingFor == "database")
    DoorSource.Wait -> Phone(machine = Machine.Wait)
    DoorSource.Aws -> Phone(machine = Machine.Aws)
    DoorSource.OldApp -> Phone(machine = Machine.OldApp)
}

enum class Say {
    Waiting, Typing, Checking, Saved, Refused, Conflict, Unsure, SetAside, Undone, Dropped,
    WaitingOnPhone, Offline, MachineStarting, MachineWait, DatabaseAsleep, PowerCut, LinePaused, KeyboardTaken, Practice, OldApp, SavedInBrowser, Refreshing, ReadBack, Idle,
}

data class ReceiptLine(val kind: JobKind, val added: Long? = null, val unchanged: Long? = null)
data class Status(val say: Say, val offline: Boolean = false, val waiting: Int = 0, val position: Int? = null, val line: ReceiptLine? = null)

private fun receiptLine(r: ReceiptView): ReceiptLine {
    val (before, after) = r.rowsBefore to r.rowsAfter
    return if (r.kind == JobKind.Add && before != null && after == before + 1) ReceiptLine(r.kind, 1, before) else ReceiptLine(r.kind)
}

fun says(page: Page, id: String, phone: Phone = Phone()): Status {
    fun status(say: Say) = Status(say, phone.offline, phone.waiting)
    val job = page.jobs[id]
    val held = job?.state == JobState.Typing || job?.state == JobState.Checking
    if (phone.mode == Place.Cloud) {
        if (phone.machine == Machine.OldApp) return status(Say.OldApp)
        if (job == null && phone.waiting > 0) return status(Say.WaitingOnPhone)
        if (phone.offline && !held) return status(Say.Offline)
        if (phone.databaseAsleep) return status(Say.DatabaseAsleep)
        if (page.power == Power.Stopped || page.power == Power.StopAsked) return status(Say.PowerCut)
        if (phone.machine == Machine.Starting || page.power == Power.Starting) return status(Say.MachineStarting)
        if (phone.machine == Machine.Wait) return status(Say.MachineWait)
        if (page.needSnapshot && !(phone.offline && job?.state == JobState.Typing)) return status(Say.Refreshing)
        if (job == null || job.state == JobState.Waiting) {
            if (page.paused) return status(Say.LinePaused)
            if (page.keyboard?.holder == Holder.Person) return status(Say.KeyboardTaken)
        }
    }
    if (job == null) return status(if (phone.mode == Place.Practice) Say.Practice else Say.Idle)
    if (job.state == JobState.Waiting) return status(Say.Waiting).copy(position = job.queuePosition!! + 1)
    if (job.state != JobState.Saved) return status(Say.valueOf(job.state.name))
    val receipt = job.receipt
    if (page.needSnapshot || receipt == null || receipt.jobId != id || receipt.place != phone.mode || receipt.kind != job.kind || receipt.rev > page.headRev) return status(Say.Refreshing)
    return when (phone.mode) {
        Place.Practice -> status(if (phone.storedJobId == id) Say.SavedInBrowser else Say.Practice)
        Place.OldPc -> status(Say.ReadBack)
        Place.Cloud -> status(Say.Saved).copy(line = receiptLine(receipt))
    }
}
