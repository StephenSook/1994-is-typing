package typing1994.logic

import java.io.File
import java.util.UUID
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertArrayEquals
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
        assertEquals("every box goes out, also an empty one", form.fields.associate { it.key to "" } + ("name" to "MARIA"), entry.send)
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

    @Test fun `every box that must be filled in stands first, or four when there is none`() {
        assertEquals(form.fields.filter { it.box.required }, firstBoxes(form.fields))
        assertEquals(4, firstBoxes(form.fields.map { it.copy(box = it.box.copy(required = false)) }).size)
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
        fun twinOf(letter: String) = twinOf(letter, form.fields.first { it.key == "name" }, form.text)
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
        checksOf(r).let { assertTrue(it.screenRight && it.fileRight && it.rowsRight == true) }
        assertFalse(checksOf(r.copy(fields = r.fields.map { it.copy(found = "x") })).fileRight)
        assertFalse(checksOf(r.copy(fields = r.fields.map { it.copy(shown = "x") })).screenRight)
        assertFalse(checksOf(r.copy(fields = emptyList())).screenRight)
        checksOf(r.copy(rowsAfter = null)).let { assertNull(it.rowsRight) }
        checksOf(r.copy(fields = r.fields.map { it.copy(shown = null, notSeenOnScreen = true) })).let { assertEquals("and the number that the program picked", r.fields.size, it.hidden); assertEquals(0, it.shownOf) }
    }

    /** An undo takes one row out. For a job that makes a file as it was before, no rule says what the count has to be, so nobody says that it matches. */
    @Test fun `the rows are checked by the kind of the entry`() {
        val r = Contract.RECEIPT.read(Recorded.value("shapes/receipt-view"))
        fun rows(kind: JobKind, before: Long, after: Long) = checksOf(r.copy(kind = kind, rowsBefore = before, rowsAfter = after)).rowsRight
        assertEquals(listOf(true, false, true, false), listOf(rows(JobKind.Add, 5, 6), rows(JobKind.Add, 5, 5), rows(JobKind.Edit, 5, 5), rows(JobKind.Edit, 5, 6)))
        assertEquals(listOf(true, false), listOf(rows(JobKind.Undo, 5, 4), rows(JobKind.Undo, 5, 5)))
        for (kind in JobKind.entries - JobKind.Add - JobKind.Edit - JobKind.Undo) for (after in listOf(4L, 5L)) assertNull("$kind $after", rows(kind, 5, after))
    }

    @Test fun `every old letter has a picture and an unproven table never guesses`() {
        val letters = OldLetters(File(System.getProperty("recorded")).resolve("../../../apps/web/src/look/crt/letters.json").readText())
        assertTrue(letters.names.size >= 24)
        assertEquals("\u00e3", letters.table("cp860")[0x84])
        assertNull(letters.table("nobody knows")[0x84])
        assertEquals(0, letters.picture(null))
        assertTrue(letters.picture("A") > 0)
        val screen = receive(receive(Page(Recorded.add.shopId), Recorded.snapshot), Recorded.event("screen-full")).screen!!
        assertEquals(80, letters.text(screen, 0, 0, 80).length)
    }
}

class ProgramsTest {
    private val folder = File(checkNotNull(System.getProperty("programs")) { "no programs" }, "sccv")
    private val guest = fieldsFor(CUSTOMER, Role.Guest)
    private fun save(vararg typed: Pair<String, String>) = DraftEntry(mapOf(*typed)).let { ready(it, CUSTOMER, guest, checkAll(it, CUSTOMER, guest, Reader()), "id") }

    @Test fun `the form is the program's own, byte for byte`() {
        assertArrayEquals(folder.resolve("form.json").readBytes(), sccvForm())
        assertEquals(emptyList<Issue>(), problems("Form", Contract.json.parseToJsonElement(sccvForm().decodeToString())))
        assertEquals(emptyList<Issue>(), problems("Form", Contract.json.encodeToJsonElement(Form.serializer(), CUSTOMER)))
        val manifest = Contract.json.parseToJsonElement(folder.resolve("manifest.json").readText()).jsonObject
        assertEquals(listOf(SCCV.id, SCCV.name, "${SCCV.year}", SCCV.yearProof), listOf("id", "name", "year", "yearProof").map { manifest.getValue(it).jsonPrimitive.content })
        assertEquals(1994, SCCV.proven)
        // The box that the machine fills by itself is the key of the map.
        val map = Contract.json.parseToJsonElement(folder.resolve("map.json").readText()).jsonObject
        val key = map.getValue("boxes").jsonArray.map { it.jsonObject }.filter { it.getValue("column") == map.getValue("keyColumn") }.map { it.getValue("key").jsonPrimitive.content }
        assertEquals(key, listOf(CUSTOMER.rowKey.box))
        assertTrue(CUSTOMER.rowKey.picked)
        assertEquals(1, key.size)
        assertNull(SCCV.copy(yearProof = " ").proven)
    }

    @Test fun `nobody is asked for the customer number or the buying group, and what must be filled in comes first`() {
        assertEquals(listOf("name", "address", "city", "postcode", "state", "phone", "rg", "cic", "birthday"), guest.map { it.key })
        assertEquals(listOf("name", "postcode", "state"), firstBoxes(guest).map { it.key })
        assertEquals(Keys.Numeric, keysFor(guest.first { it.key == "postcode" }))
        for (role in Role.entries) assertTrue(fieldsFor(CUSTOMER, role).none { it.key == "code" || it.key == "group" })
    }

    @Test fun `nobody sends the group or the number, and every other box goes, also an empty one`() {
        val entry = (save("name" to "Maria", "postcode" to "13010-000", "state" to "sp", "code" to "7", "group" to "S") as Go).entry
        assertEquals(allBoxes("name" to "MARIA", "postcode" to "13010000", "state" to "SP"), entry.send)
        assertEquals(CUSTOMER.fields.map { it.key }.toSet() - "code" - "group", entry.send.keys)
        assertEquals("the person did not write it", setOf("name", "postcode", "state"), entry.values.keys)
        // A changed record sends only what changed.
        val row = Contract.ROW.read(Recorded.value("shapes/record-row")).copy(values = mapOf("code" to "7", "name" to "MARIA", "group" to "S"))
        val draft = DraftEntry(row.values + ("name" to "Ana"), row)
        assertEquals(mapOf("name" to "ANA"), (ready(draft, CUSTOMER, guest, checkAll(draft, CUSTOMER, guest, Reader()), "id") as Go).entry.send)
    }

    @Test fun `a date stays the same day in the order of another language`() {
        for ((to, same) in listOf("dmy" to "04/03/1990", "mdy" to "03/04/1990", "ymd" to "1990/03/04")) assertEquals(same, dateTurned("03/04/1990", "mdy", to))
        for (half in listOf("", "03/", "03/04/", "3/4", "word")) assertEquals(half, dateTurned(half, "mdy", "dmy"))
        assertEquals("nobody knows its order", "03/04/1990", dateTurned("03/04/1990", null, "dmy"))
        val row = Contract.ROW.read(Recorded.value("shapes/record-row")).copy(values = mapOf("name" to "MARIA", "birthday" to "03/04/1990"))
        val draft = DraftEntry(asRead(row, CUSTOMER, "mdy") + ("name" to "03/04/1990"), row, order = "mdy").inOrder(CUSTOMER, "dmy")
        assertEquals("a name stays", row.values + ("name" to "03/04/1990"), draft.values)
    }

    /** A record has its dates in the order of the old program. The person reads and writes them in their own, and the same letters can be another day. */
    @Test fun `a date of a record is another one when the day is another one`() {
        val row = Contract.ROW.read(Recorded.value("shapes/record-row")).copy(values = mapOf("name" to "MARIA", "birthday" to "04/03/1990"))
        val words = asRead(row, CUSTOMER, "mdy")
        assertEquals("03/04/1990", words["birthday"])
        fun sent(birthday: String) = DraftEntry(words + ("birthday" to birthday), row, order = "mdy").let { ready(it, CUSTOMER, guest, checkAll(it, CUSTOMER, guest, Reader("mdy")), "id") }
        for (sameDay in listOf("03/04/1990", "3/4/1990")) assertEquals(sameDay, Same, sent(sameDay))
        assertEquals("the third of April", mapOf("birthday" to "03/04/90"), (sent("04/03/1990") as Go).entry.send)
    }

    @Test fun `each box that the program needs asks for itself`() {
        val whole = arrayOf("name" to "Maria", "postcode" to "13010000", "state" to "SP")
        for ((key, _) in whole) assertEquals(Fix(key), save(*whole.filter { it.first != key }.toTypedArray()))
        for ((key, _) in whole) assertEquals(Fix(key), save(*whole.map { if (it.first == key) key to "  " else it }.toTypedArray()))
        val entry = (save(*whole) as Go).entry
        assertNull(missing(entry, CUSTOMER))
        for ((key, _) in whole) {
            assertEquals(key, missing(entry.copy(send = entry.send - key), CUSTOMER))
            assertEquals(key, missing(entry.copy(send = entry.send + (key to " ")), CUSTOMER))
        }
        val edit = entry.copy(kind = JobKind.Edit, send = mapOf("city" to ""))
        assertNull("a change sends only some boxes", missing(edit, CUSTOMER))
        assertEquals("state", missing(edit.copy(send = mapOf("state" to "")), CUSTOMER))
    }

    /** One whole save that was recorded from the real program. What a person writes here is what that program took. */
    @Test fun `the phone sends what the real program took, all but the number that the machine finds`() {
        val events = Recorded.value("flows/sccv-add-customer").jsonArray.map(Contract::liveEvent)
        val receipt = events.filterIsInstance<JobSaid>().last().job.receipt!!
        // Nobody sent the number of the customer. The machine found it, and the receipt shows it.
        assertEquals(listOf(Triple("code", "23", "23")), receipt.fields.filter { it.asked == null }.map { Triple(it.key, it.shown, it.found) })
        checksOf(receipt).let { assertTrue(it.screenRight == true && it.fileRight == true && it.rowsRight == true) }
        val asked = receipt.fields.associate { it.key to it.asked.orEmpty() }
        assertEquals(CUSTOMER.fields.map { it.key }.toSet(), asked.keys)
        assertEquals(asked - "code" - "group", (save(*guest.map { it.key to asked.getValue(it.key) }.toTypedArray()) as Go).entry.send)
        for (f in guest.filter { it.kind != FieldKind.Date }) assertEquals(f.key, receipt.fields.first { it.key == f.key }.shown?.trim(), check(f, CUSTOMER.text, asked.getValue(f.key)).shown)
        assertEquals(events.filterIsInstance<BoxSaid>().map { it.key }.distinct(), CUSTOMER.fields.map { it.key })
    }

    /** The button may not offer what the next check then refuses. */
    @Test fun `every letter that is offered is taken by that box, in all five programs`() {
        val programs = java.io.File(checkNotNull(System.getProperty("stories")), "../../../programs")
        for (name in listOf("sccv", "alankar", "dhpos", "fluxo", "camera3")) {
            val one = Contract.json.decodeFromString(Form.serializer(), java.io.File(programs, "$name/form.json").readText())
            var offered = 0
            for (field in one.fields) for (code in 0x80..0x2fff) {
                val letter = String(Character.toChars(code))
                val twin = twinOf(letter, field, one.text) ?: continue
                offered++
                assertTrue("$name ${field.key} $letter $twin", check(field, one.text, replaceAt("A${letter}B", 1, twin)).problems.none { it.code == Wrong.Letter })
            }
            assertTrue(name, offered > 100)
            // The plain apostrophe is not in the table of every program.
            val box = one.fields.first { it.kind == FieldKind.Text }
            assertEquals(name, "'".takeIf { it in one.text.provenLetters }, twinOf("\u2019", box, one.text))
        }
    }
}
