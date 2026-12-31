package typing1994.logic

import org.junit.Assert.assertEquals
import org.junit.Test
import typing1994.contract.*
import typing1994.logic.Confidence.*

/** The tests of apps/web/test/phone/paste.test.ts. */
class PasteTest {
    private val form = Recorded.form
    private fun box(message: String, key: String, form: Form = this.form) = paste(form, message).boxes[key]
    private fun numbers(places: Int) = form.copy(fields = form.fields.map { f -> if (f.kind == FieldKind.Number) f.copy(box = f.box.copy(number = f.box.number!!.copy(places = places))) else f })

    @Test fun `fills by content even when the phone comes before the address`() = assertEquals(
        Suggestions(mapOf("name" to Suggestion("Maria Silva", Sure), "phone" to Suggestion("4045550100", Sure), "address" to Suggestion("12 Oak St", Sure)), listOf("extra words")),
        paste(form, "Maria Silva, 404 555 0100, 12 Oak St, extra words"),
    )

    @Test fun `returns missing and unsure without losing text or overwriting a box`() {
        val two = paste(form, "4045550100, 4045550101")
        assertEquals(Missing, two.boxes["name"]?.confidence)
        assertEquals("4045550100", two.boxes["phone"]?.value)
        assertEquals(listOf("4045550101"), two.unused)
        assertEquals(Suggestion("Jos\u00e9", Unsure), box("Jos\u00e9, maybe here", "name"))
        assertEquals(Suggestion("maybe here", Unsure), box("Jos\u00e9, maybe here", "address"))
    }

    @Test fun `keeps decimal commas, labels, dates and leftovers`() {
        val all = paste(form, "Cr\u00e9dito: 12,30\n3/2/27; Name: Ana, ???: unassigned")
        assertEquals(listOf("12,30", "3/2/27", "Ana"), listOf("credit", "since", "name").map { all.boxes[it]?.value })
        assertEquals(listOf("???: unassigned"), all.unused)
    }

    @Test fun `does not treat numbers next to a name as decimal fractions`() {
        val all = paste(form, "Ana,12 Oak St,404 555 0100").boxes
        assertEquals(listOf("Ana", "12 Oak St", "4045550100"), listOf("name", "address", "phone").map { all[it]?.value })
    }

    @Test fun `an empty phone pattern is not a filled phone`() = assertEquals(listOf("Phone: ()-"), paste(form, "Phone: ()-").unused)

    @Test fun `keeps a minus and does not turn it into a phone number`() = assertEquals(Suggestion("-1234567", Unsure), box("-1234567", "credit"))

    @Test fun `keeps an amount together and asks the reader`() = listOf("12,345", "1,234", "1.234", "1,234,567", "1,234.56").forEach { value ->
        assertEquals(value, Suggestions(mapOf("credit" to Suggestion(value, Unsure), "name" to Suggestion("Ana", Sure)), emptyList()), paste(numbers(3), "$value, name: Ana"))
    }

    @Test fun `keeps all eight places of a decimal comma`() = assertEquals(Suggestion("1,23456789", Sure), box("Credit: 1,23456789", "credit", numbers(8).let { f -> f.copy(fields = f.fields.filter { it.kind == FieldKind.Number }) }))
}
