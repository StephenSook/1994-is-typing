package typing1994.logic

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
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

    private val site = Site.of("https://1994.example")!!
    private val token = "a".repeat(24)
    private val invitation = "https://1994.example/join#$token"
    private fun box(text: String, site: Site? = this.site) = scanned(text, CUSTOMER, CUSTOMER.fields, site = site)
    private fun join(text: String, site: Site? = this.site) = scanned(text, CUSTOMER, CUSTOMER.fields, site = site, joins = true)
    /** Links that want to look like ours. */
    private val strange = listOf(
        "https://other.example/join#$token", "https://1994.example.other.example/join#$token", "https://sub.1994.example/join#$token", "https://1994.example:8443/join#$token",
        "https://1994.example@other.example/join#$token", "https://me@1994.example/join#$token", "http://1994.example/join#$token", "http://1994.example:443/join#$token",
        "https://1994.example/join#", "https://1994.example/join", "https://1994.example/join#short", "https://1994.example/join#" + "a".repeat(201),
        "https://1994.example/join#$token%20", "https://1994.example/join#$token/x", "https://1994.example/join?a=1#$token", "https://1994.example/join/#$token", "https:///join#$token",
        "https://1994.example\\@other.example/join#$token",
    )

    @Test fun `our own labels open a record or join a shop`() {
        assertEquals(OpenRecord("customer", "23"), scan("1994:record:customer:23"))
        // A sticker on a shelf must not move the phone to another shop.
        for (ours in listOf(invitation, " $invitation\n", "HTTPS://1994.Example/join#$token", "https://1994.example:443/join#$token")) {
            assertEquals(ours, StrayInvitation, box(ours))
            assertEquals(ours, Join(token), join(ours))
        }
        for (other in listOf("1994:record:customer:23", "1M8GDM9AXKP042788", "4006381333931", "https://1994.example/other#$token", "1994:join:$token", token, "")) assertEquals(other, NoInvitation, join(other))
    }

    @Test fun `only a link to our own site over https with a whole token is an invitation`() {
        for (bad in strange) assertEquals(bad, NoInvitation, join(bad))
        // In front of a box it is no value either, whatever it opens.
        for (bad in strange.filter { ' ' !in it && '\\' !in it }) assertEquals(bad, NoInvitation, box(bad))
    }

    @Test fun `without a site in the build no link invites`() {
        for (address in listOf("", " ", "http://1994.example", "https://", "1994.example", "https://1994.example/page", "https://a@1994.example", "https://1994.example?a", "https://1994.example/#a")) assertNull(address, Site.of(address))
        for (address in listOf("https://1994.example/", " https://1994.EXAMPLE:443 ")) assertEquals(token, Site.of(address)?.token(invitation))
        assertEquals(NoInvitation, join(invitation, null))
        assertEquals(NoInvitation, box(invitation, null))
    }

    @Test fun `the page about the checks is on our own site`() {
        for ((address, page) in listOf("https://1994.example" to "https://1994.example/proof/", " https://1994.example:443/ " to "https://1994.example/proof/", "https://1994.example:8443" to "https://1994.example:8443/proof/")) assertEquals(page, Site.of(address)?.proof)
    }

    @Test fun `typed by hand it is only the token`() {
        assertEquals(Join(token), typedInvitation(" $token\n"))
        for (bad in listOf("", "short", "$token x", token + "\u0301", invitation, "1994:join:$token", "a".repeat(201))) assertEquals(bad, NoInvitation, typedInvitation(bad))
    }
}
