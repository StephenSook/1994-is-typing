package typing1994.logic

import java.io.File
import java.util.UUID
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

class EntryTest {
    private val form = Recorded.form
    private val row = Contract.ROW.read(Recorded.value("shapes/record-row"))
    private fun checks(d: DraftEntry) = checkAll(d, form, form.fields, Reader())
    private fun go(d: DraftEntry) = ready(d, form, form.fields, checks(d), "id")

    @Test fun `a new entry sends the words as the old program takes them and keeps the person's own`() {
        val entry = (go(DraftEntry(mapOf("name" to "Maria", "address" to ""))) as Go).entry
        assertEquals(mapOf("name" to "Maria"), entry.values)
        assertEquals(mapOf("name" to "MARIA"), entry.send)
        assertEquals(JobKind.Add, entry.kind)
        val job = bodyOf(entry.copy(id = Recorded.add.id), Recorded.add.shopId, Recorded.add.deviceId)
        assertEquals(emptyList<Issue>(), problems("CloudJob", Contract.JOB.write(job)))
    }

    @Test fun `an empty required box asks for itself`() = assertEquals(Fix("name"), go(DraftEntry(mapOf("phone" to "4045550100"))))

    @Test fun `a changed record sends only what changed, with the version that the person saw`() {
        assertEquals(Same, go(DraftEntry(row.values, row)))
        val entry = (go(DraftEntry(row.values + ("phone" to ""), row)) as Go).entry
        assertEquals(mapOf("phone" to ""), entry.send)
        assertEquals(EditsRow(row.key, row.rowVersion, row.hash), entry.row)
        assertEquals(JobKind.Edit, entry.kind)
    }

    @Test fun `one intent has one number`() {
        val numbers = JobNumbers { UUID.randomUUID().toString() }
        val first = numbers.save()
        assertEquals(first, numbers.save())
        assertFalse(first == numbers.start())
    }

    @Test fun `four boxes first, and every one that must be filled in`() {
        val must = form.fields.map { it.copy(box = it.box.copy(required = true)) }
        assertEquals(4, firstBoxes(form.fields).size)
        assertEquals(must, firstBoxes(must))
    }

    @Test fun `the slash of a date comes by itself and goes away again`() {
        assertEquals("03/", dateTyped("0", "03", "dmy"))
        assertEquals("03/02/1994", dateTyped("03/02/199", "03/02/1994", "dmy"))
        assertEquals("1994/", dateTyped("199", "1994", "ymd"))
        assertEquals("03", dateTyped("03/", "03", "dmy"))
        assertEquals("3/2/27", dateTyped("3/2/2", "3/2/27", "dmy"))
        assertEquals("3-2", dateTyped("3-", "3-2", "dmy"))
    }

    @Test fun `digits of every script become the ones of 1994`() = assertEquals("1403 199 abc", latinDigits("\u06f1\u06f4\u06f0\u06f3 \u0661\u0669\u0669 abc"))

    @Test fun `yes and no only when the two choices are those words`() {
        val group = form.fields.first().let { it.copy(kind = FieldKind.Choice, box = it.box.copy(choices = listOf("S", "N"))) }
        assertEquals(true, yesOrNo("S", group, form))
        assertEquals(false, yesOrNo("N", group, form))
        assertNull(yesOrNo("S", group, form.copy(oldLanguage = "de")))
        assertNull(yesOrNo("S", group.copy(box = group.box.copy(choices = listOf("S", "N", "X"))), form))
    }

    @Test fun `offers a plain letter only when there is one`() {
        assertEquals("l", twinOf("\u0142")); assertEquals("o", twinOf("\u0151")); assertEquals("ss", twinOf("\u00df"))
        assertNull(twinOf("\u05d0")); assertNull(twinOf("a")); assertNull(twinOf("\ud83e\udd8a"))
        assertEquals("a\u00e9b", replaceAt("a\ud83e\udd8ab", 1, "\u00e9"))
    }

    @Test fun `the word crosses letter by letter`() {
        assertEquals("ria", stillToCome("Maria", "MA"))
        assertEquals("o", stillToCome("Jo\u00e3o", "JOA"))
        assertEquals("0100", stillToCome("4045550100", "(4045)55"))
        assertEquals("", stillToCome("Maria", "MARIA"))
    }

    @Test fun `the four checks come from the receipt and say when one is wrong`() {
        val r = Contract.RECEIPT.read(Recorded.value("shapes/receipt-view"))
        checksOf(r).let { assertTrue(it.screenRight && it.fileRight && it.rowsRight); assertEquals(1L, it.added) }
        assertFalse(checksOf(r.copy(fields = r.fields.map { it.copy(found = "x") })).fileRight)
        assertFalse(checksOf(r.copy(fields = r.fields.map { it.copy(shown = "x") })).screenRight)
        assertFalse(checksOf(r.copy(fields = emptyList())).screenRight)
        checksOf(r.copy(rowsAfter = null)).let { assertNull(it.added); assertFalse(it.rowsRight) }
        checksOf(r.copy(fields = r.fields.map { it.copy(shown = null, notSeenOnScreen = true) })).let { assertEquals(2, it.hidden); assertEquals(0, it.shownOf) }
    }

    @Test fun `every old letter has a picture and an unproven table never guesses`() {
        val letters = OldLetters(File(System.getProperty("recorded")).resolve("../../../apps/web/src/look/crt/letters.json").readText())
        assertTrue(letters.names.size >= 24)
        assertEquals("\u00e3", letters.table("cp860")[0x84])
        assertNull(letters.table("nobody knows")[0x84])
        assertEquals(0, letters.picture(null))
        assertTrue(letters.picture("A") > 0)
        val screen = receive(receive(Page(Recorded.add.shopId), Recorded.snapshot, 0), Recorded.event("screen-full"), 1).screen!!
        assertEquals(80, letters.text(screen, 0, 0, 80).length)
    }
}

class ProgramsTest {
    @Test fun `the form of the guest shop keeps to the contract`() {
        assertEquals(emptyList<Issue>(), problems("Form", Contract.json.encodeToJsonElement(Form.serializer(), CUSTOMER)))
        assertEquals(10, CUSTOMER.fields.size)
        assertEquals(1994, SCCV.proven)
        assertNull(SCCV.copy(yearProof = " ").proven)
        val typed = mapOf("name" to "Sample, Maria", "phone" to "00195550101", "tax" to "11122233344000", "birthday" to "3/2/61", "group" to "s")
        val checks = checkAll(DraftEntry(typed), CUSTOMER, CUSTOMER.fields, Reader())
        assertTrue(checks.values.all { it.problems.isEmpty() })
        assertEquals("(0019)555-0101", checks["phone"]?.shown)
        assertEquals("03/02/61", checks["birthday"]?.send)
    }
}
