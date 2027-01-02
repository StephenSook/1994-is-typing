package typing1994.logic

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import typing1994.contract.*

class LockScreenTest {
    private val add = Recorded.add
    private fun push(name: String) = pushed(Recorded.value("events/$name").toString())!!
    private val entry = Mine(add.id, add.kind, checkNotNull(add.formId), checkNotNull(add.formVersion), send = allBoxes() + checkNotNull(add.values))
    /** The event of the contract, with a receipt of every box of this entry. */
    private val saved get() = pushed(Contract.EVENT.write((Recorded.event("job-saved") as JobSaid).copy(receipt = receiptFor(entry, rev = 8))).toString())!!
    private fun told(card: LockCard, e: LiveEvent) = next(card, e, entry)
    private val card = LockCard(add.id, JobState.Waiting, 1)

    @Test fun `a push of the contract moves the card`() {
        val typing = told(card, push("job-typing"))!!
        assertEquals(JobState.Typing, typing.state)
        val saved = told(typing, saved)!!
        assertNotNull(saved.receipt)
        assertEquals(true, saved.over)
    }

    @Test fun same_message_twice() = assertNull(told(told(card, push("job-typing"))!!, push("job-typing")))

    @Test fun saved_after_undone_is_ignored() {
        val undone = told(card, push("job-undone"))!!
        assertNull(told(undone, saved))
        assertNull(told(undone, push("job-typing")))
    }

    @Test fun `a word about another entry changes nothing`() = assertNull(told(card.copy(jobId = "other"), push("job-typing")))

    @Test fun `anything that is not the contract is no push`() {
        assertNull(pushed("{"))
        assertNull(pushed("""{"state":"saved"}"""))
        assertNull(pushed(Recorded.value("bad/saved-event-without-receipt").toString()))
        assertNull("a screen never comes by push", pushed(Recorded.value("events/screen-full").toString()))
    }

    @Test fun lost_message_is_repaired_on_open() {
        val page = receive(Page(add.shopId), Recorded.snapshot, 0)
        val typing = receive(page, (Recorded.event("job-typing") as JobSaid).copy(seq = 2), 1)
        val boxes = receive(typing, (Recorded.event("box-matched") as BoxSaid).copy(seq = 3), 2)
        val now = Now(Link.Open, page = boxes)
        assertEquals(LockCard(add.id, JobState.Typing, 2, done = 1), next(card, now))
        // The app's own state can be older than a push. Then the card stays.
        assertNull(next(told(card, push("job-undone"))!!, now))
    }
}
