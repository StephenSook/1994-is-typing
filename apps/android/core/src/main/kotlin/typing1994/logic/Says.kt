// What the phone may say about one entry. The same order as apps/web/src/phone/says.ts.
// "Saved" comes only from a receipt of the cloud for this job.
package typing1994.logic

import typing1994.contract.*

enum class Machine { Starting, Wait, Aws, OldApp }

data class Phone(
    val mode: Place = Place.Cloud, val waiting: Int = 0, val offline: Boolean = false, val databaseAsleep: Boolean = false, val machine: Machine? = null,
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
data class Status(val say: Say, val offline: Boolean = false, val waiting: Int = 0, val position: Long? = null, val line: ReceiptLine? = null)

/** The counts under "Saved". */
internal fun savedLine(r: ReceiptView): ReceiptLine {
    val (before, after) = r.rowsBefore to r.rowsAfter
    return if (r.kind == JobKind.Add && before != null && after == before + 1) ReceiptLine(r.kind, 1, before) else ReceiptLine(r.kind)
}

/**
 * What stands there for an entry of which nobody says that it is saved or undone. Those two need a proof, and Now.said says them.
 * state = the last word about it, position = its place in the line.
 */
fun says(state: JobState?, position: Int?, page: Page, phone: Phone = Phone()): Status {
    fun status(say: Say) = Status(say, phone.offline, phone.waiting)
    if (phone.mode == Place.Cloud && state?.settled != true) {
        if (phone.machine == Machine.OldApp) return status(Say.OldApp)
        if (state == null && phone.waiting > 0) return status(Say.WaitingOnPhone)
        if (phone.offline && state != JobState.Typing && state != JobState.Checking) return status(Say.Offline)
        if (phone.databaseAsleep) return status(Say.DatabaseAsleep)
        if (page.power == Power.Stopped || page.power == Power.StopAsked) return status(Say.PowerCut)
        if (phone.machine == Machine.Starting || page.power == Power.Starting) return status(Say.MachineStarting)
        if (phone.machine == Machine.Wait) return status(Say.MachineWait)
        if (state == null && page.needSnapshot) return status(Say.Refreshing)
        if (state == null || state == JobState.Waiting) {
            if (page.paused) return status(Say.LinePaused)
            if (page.keyboard?.holder == Holder.Person) return status(Say.KeyboardTaken)
        }
    }
    return when (state) {
        null -> status(if (phone.mode == Place.Practice) Say.Practice else Say.Idle)
        JobState.Waiting -> status(Say.Waiting).copy(position = (position ?: 0) + 1L)
        // Without a proof it is still looked at.
        JobState.Saved, JobState.Undone -> status(Say.Checking)
        else -> status(Say.valueOf(state.name))
    }
}
