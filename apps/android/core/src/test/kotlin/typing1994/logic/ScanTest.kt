package typing1994.logic

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

class ScanTest {
    private val form = Recorded.form
    private val vinBox = form.fields.first { it.key == "address" }.let { it.copy(key = "vin", label = "VIN", box = it.box.copy(key = "vin", maxBytes = 17)) }
    private val car = form.copy(fields = form.fields + vinBox)
    private fun scan(text: String, form: Form = this.form) = scanned(text, form, form.fields)
    private val good = "1M8GDM9AXKP042788" // the worked example of 49 CFR 565.15

    @Test fun `the check digit of a car number`() {
        assertTrue(vinIsRight(good))
        assertTrue(vinIsRight("11111111111111111"))
        for (i in good.indices) if (i != 8) assertFalse("place $i", vinIsRight(good.replaceRange(i, i + 1, "3")))
        assertFalse(vinIsRight(good.dropLast(1)))
        assertFalse(vinIsRight(good.replace('M', 'O')))
    }

    @Test fun `a car number goes into its box, and a wrong one is refused`() {
        assertEquals(Fill("vin", good), scan(good, car))
        assertEquals(Fill("vin", good), scan("I$good", car))
        assertEquals(Fill("vin", good), scan(good.lowercase(), car))
        assertEquals(BadVin("1M8GDM9A0KP042788"), scan("1M8GDM9A0KP042788", car))
    }

    @Test fun `a car number without a box of its own asks`() {
        val ask = scan(good) as Ask
        assertEquals(good, ask.value)
        assertTrue(ask.fits.isNotEmpty() && ask.fits.none { it.key == "since" })
    }

    @Test fun `a code fills the one box whose pattern it fills to the end`() {
        assertEquals(Fill("phone", "40455501004"), scan("40455501004"))
        assertTrue(scan("404555") is Ask)
        val two = form.copy(fields = form.fields + form.fields.first { it.key == "phone" }.let { it.copy(key = "fax", box = it.box.copy(key = "fax")) })
        assertEquals("two boxes want it, so the person says which", listOf("phone", "fax"), (scan("40455501004", two) as Ask).fits.map { it.key }.filter { it == "phone" || it == "fax" })
    }

    @Test fun `a code that no box can take is shown and not cut`() {
        val long = "x".repeat(200)
        assertEquals(Ask(long, emptyList()), scan(long))
    }

    @Test fun `our own labels open a record or join a shop`() {
        assertEquals(OpenRecord("customer", "23"), scan("1994:record:customer:23"))
        val token = "a".repeat(24)
        val invitation = "https://example.org/join#$token"
        // A sticker on a shelf must not move the phone to another shop.
        assertEquals(StrayInvitation, scan(invitation))
        assertEquals(StrayInvitation, scan(" $invitation\n"))
        assertEquals(Join(token), scanned(invitation, CUSTOMER, CUSTOMER.fields, joins = true))
        for (other in listOf("1994:record:customer:23", "1M8GDM9AXKP042788", "4006381333931", "https://example.org/other#$token", token)) assertEquals(NoInvitation, scanned(other, CUSTOMER, CUSTOMER.fields, joins = true))
        assertTrue("never without encryption", scan("http://example.org/join#$token") is Ask)
        assertTrue(scan("https://example.org/join#short") is Ask)
    }
}
