package typing1994.logic

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import typing1994.contract.*

/** The tests of apps/web/test/phone/rules.test.ts, with the same names and the same values. */
class RulesTest {
    private val form = Recorded.form
    private fun field(key: String, change: (BoxRule) -> BoxRule = { it }) = form.fields.first { it.key == key }.let { it.copy(box = change(it.box)) }
    private val text = form.text.copy(provenLetters = form.text.provenLetters + "\u00e9\u00c9")
    private val name = field("name") { it.copy(letters = Letters.AsTyped) }
    private val credit = field("credit")
    private val date = field("since")
    private fun codes(c: Checked) = c.problems.map { it.code }

    @Test fun accent_kept() = assertEquals(Checked("JOS\u00c9", "JOS\u00c9", emptyList()), check(field("name") { it.copy(maxBytes = 4) }, text, "Jos\u00e9"))

    @Test fun accent_lost_is_named() = check(name, form.text, "Jos\u00e9").let { assertNull(it.send); assertEquals(listOf(Problem(Wrong.Letter, at = 3, letter = "\u00e9")), it.problems) }

    @Test fun letter_that_cannot_fit_is_shown() {
        val fox = "\ud83e\udd8a"
        assertEquals(listOf(fox to 0, "\u00f1" to 2, fox to 3), check(name, text, "$fox\u00e9\u00f1$fox").problems.map { it.letter to it.at })
    }

    @Test fun too_long_is_not_cut() {
        val long = "a".repeat(name.box.maxBytes + 1)
        val said = check(name, text, long)
        assertNull(said.send)
        assertEquals(long, said.shown)
        assertEquals(listOf(Problem(Wrong.Length, bytes = long.length, limit = name.box.maxBytes)), said.problems)
    }

    @Test fun empty_required() {
        assertEquals(listOf(Wrong.Required), codes(check(name, text, "   ")))
        assertEquals(Checked("", "", emptyList()), check(date, text, ""))
    }

    @Test fun capitals_shown_before_save() {
        assertEquals(Checked("MARIA", "MARIA", emptyList()), check(field("name"), text, "Maria"))
        // The small letter is proven and its capital is not. The capital is what goes in.
        assertNull(check(field("name"), text.copy(provenLetters = form.text.provenLetters + "\u00e9"), "\u00e9").send)
    }

    @Test fun unproven_table_plain_letters_only() {
        fun none(m: LetterMap) = m.copy(proof = "none")
        for (rule in listOf(text.copy(input = none(text.input)), text.copy(screen = none(text.screen)), text.copy(storage = none(text.storage)))) {
            assertEquals("Az 2", check(name, rule, "Az 2").send)
            assertEquals(listOf("\u00e9", "."), check(name, rule, "\u00e9.").problems.map { it.letter })
        }
    }

    @Test fun old_pattern_is_shown() {
        check(field("phone"), text, "4045550100").let { assertEquals("4045550100", it.send); assertEquals("(4045)550-100", it.shown) }
        val mixed = field("name") { it.copy(mask = "A9-X") }
        assertEquals("\u00c91-.", check(mixed, text, "\u00e91.").shown)
        for (bad in listOf("1A.", "AA.", "A123")) assertNull(bad, check(mixed, text, bad).send)
    }

    @Test fun `a pattern may be written with its own marks or with spaces`() {
        val postcode = field("name") { it.copy(mask = "99999-999", maxBytes = 9) }
        for (written in listOf("13010000", "13010-000", "13010 000", " 13010-000 ")) assertEquals(Checked("13010000", "13010-000", emptyList()), check(postcode, text, written))
        assertEquals(listOf(Wrong.Mask), codes(check(postcode, text, "13010-0000")))
    }

    /** SCCV keeps the postcode as a number at the right end of its pattern. */
    private val postcode = field("credit") { it.copy(mask = "99999-999", maxBytes = 8, number = NumberRule(decimal = ".", places = 0, stored = "dbf-N")) }

    @Test fun `a number with a pattern is shown as on the old screen`() {
        for (written in listOf("13010000", "13010-000", "13010 000")) assertEquals(Checked("13010000", "13010-000", emptyList()), check(postcode, text, written))
        assertNull(check(postcode, text, "13010-0000").send)
        assertEquals(Wrong.Number, codes(check(postcode, text, "13a")).first())
    }

    @Test fun `a number loses its first zeros before Save`() {
        assertEquals(Checked("1310100", "1310-100", emptyList()), check(postcode, text, "01310-100"))
        assertEquals("7,00", check(credit, text, "007").send)
        assertEquals("0,00", check(credit, text, "0").send)
    }

    @Test fun `small letters need only their capitals proven`() {
        val capitals = text.copy(provenLetters = "AB\u00c9 ")
        assertEquals(Checked("AB \u00c9", "AB \u00c9", emptyList()), check(field("name"), capitals, "ab \u00e9"))
        assertEquals(listOf(Problem(Wrong.Letter, at = 2, letter = "c")), check(field("name"), capitals, "abc").problems)
        assertEquals(2, check(name, capitals, "ab").problems.size)
    }

    @Test fun minus_refused() {
        assertEquals(listOf(Wrong.Minus), codes(check(credit, text, "-5")))
        assertEquals("-5,00", check(credit, text, "-5", Reader(allowMinus = true)).send)
    }

    @Test fun `rejects a possible thousands mark`() {
        for ((decimal, other) in listOf("." to ",", "," to ".")) {
            val box = field("credit") { it.copy(number = it.number!!.copy(decimal = decimal, places = 3)) }
            assertEquals("1${decimal}234", check(box, text, "1${decimal}234").send)
            assertEquals("1${decimal}230", check(box, text, "1${other}23").send)
            assertEquals(listOf(Wrong.Number), codes(check(box, text, "1${other}234")))
        }
    }

    @Test fun `decimal places are exact and unknown storage fails closed`() {
        assertEquals("12,30", check(credit, text, "12.3").send)
        assertEquals("0,01", check(credit, text, "0,01").shown)
        for (bad in listOf("1,234", "12e5", "1,2.3", "10000000")) assertNull(bad, check(credit, text, bad).send)
        assertEquals(listOf(Wrong.Unsupported), codes(check(field("credit") { it.copy(number = it.number!!.copy(stored = "?")) }, text, "5")))
    }

    @Test fun wrong_date() {
        for (bad in listOf("29/2/27", "0/12/20", "1/13/24", "01/01/1979", "1/1/2080")) assertNull(bad, check(date, text, bad).send)
        assertEquals("29 Feb 2000", check(date, text, "29/2/00").shown)
    }

    @Test fun `reader order, century window and old date are distinct`() {
        check(date, text, "2/3/2027", Reader("mdy")).let { assertEquals("03/02/27", it.send); assertEquals("3 Feb 2027", it.shown) }
        assertEquals("3 Feb 1980", check(date, text, "80-02-03", Reader("ymd")).shown)
        assertEquals("3 Feb 2079", check(date, text, "3/2/79").shown)
        val unknown = field("since") { it.copy(date = it.date!!.copy(century = null)) }
        assertEquals(listOf(Wrong.Century), codes(check(unknown, text, "3/2/27")))
        assertNull(check(unknown, text, "3/2/2027").send)
        assertEquals("03/02/2027", check(field("since") { it.copy(date = it.date!!.copy(century = null, yearDigits = 4), maxBytes = 10) }, text, "3/2/2027").send)
    }

    @Test fun `choice is checked after capitals`() {
        val choice = field("name") { it.copy(choices = listOf("Y", "N")) }.copy(kind = FieldKind.Choice)
        assertEquals("Y", check(choice, text, "y").send)
        assertNull(check(choice, text, "x").send)
    }

    @Test fun `retains closing literals and does not invent a separator after a partial group`() {
        assertEquals("(12)", check(field("name") { it.copy(mask = "(99)") }, text, "12").shown)
        assertEquals("(4045)550", check(field("phone"), text, "4045550").shown)
    }

    @Test fun `checks calendar dates in the calendar of the box`() {
        fun calendar(c: Calendar) = field("since") { it.copy(date = it.date!!.copy(calendar = c, yearDigits = 4, century = null), maxBytes = 10) }
        assertEquals("29 Feb 2567", check(calendar(Calendar.Buddhist), text, "29/2/2567").shown)
        assertEquals("31/06/1403", check(calendar(Calendar.Persian), text, "31/6/1403").send)
        assertNull(check(calendar(Calendar.Persian), text, "31/7/1403").send)
        assertEquals("30/12/1403", check(calendar(Calendar.Persian), text, "30/12/1403").send) // 1403 was a leap year
        assertNull(check(calendar(Calendar.Persian), text, "30/12/1404").send)
    }

    @Test fun `bad structured input still names each unsupported letter`() = assertTrue(Problem(Wrong.Letter, at = 2, letter = "\u00f1") in check(credit, text, "12\u00f1").problems)

    @Test fun `matches structured values to their own mask without doubling the punctuation`() {
        check(field("since") { it.copy(mask = "99/99/99") }, text, "3/2/27").let { assertEquals("3 Feb 2027", it.shown); assertEquals("03/02/27", it.send) }
        check(field("credit") { it.copy(mask = "99,99") }, text, "12.3").let { assertEquals("12,30", it.shown); assertEquals("12,30", it.send) }
    }
}
