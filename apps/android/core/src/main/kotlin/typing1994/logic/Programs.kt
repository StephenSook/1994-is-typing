// The programs this app can show before the server sends a learned form of its own.
// The customer form of SCCV, the program of the guest shop. The same values as apps/web/src/app/programs/sccv.ts: every place, length,
// pattern and column was read from the running program and from its file in spike 2a.
package typing1994.logic

import typing1994.contract.*

/** The old program goes by its year, but only when its own files prove that year. */
data class Program(val id: String, val name: String, val year: Int?, val yearProof: String) {
    val proven get() = year?.takeIf { yearProof.isNotBlank() }
}

val SCCV = Program("sccv", "SCCV", 1994, "SCCV.EXE, May 1994")

private const val EVIDENCE = "docs/spikes/2a.md"
private val MAP = LetterMap(table = "cp860", tableSha = "cf961b1029250876923555e4c303325a84da68c667b8d7c20ce1a3c583678620", proof = "words", evidenceId = EVIDENCE, order = "logical", shaped = false)

private fun box(
    key: String, label: String, oldLabel: String, at: List<Int>, column: String, mask: String? = null, required: Boolean = false,
    kind: FieldKind = FieldKind.Text, choices: List<String>? = null, date: DateRule? = null,
) = Field(
    key = key, label = label, oldLabel = oldLabel, kind = kind, hiddenFor = emptyList(),
    box = BoxRule(
        key = key, screen = "customer", at = at, column = column, required = required, maxBytes = at[2], letters = Letters.Capitals,
        readBack = if (mask != null) "masked" else "trimmed", mask = mask, choices = choices, date = date,
    ),
)

val CUSTOMER = Form(
    id = "customer", programId = SCCV.id, version = 1, name = "New customer", oldLanguage = "pt",
    text = TextRule(
        input = MAP, screen = MAP, storage = MAP, keyboard = "us 860",
        provenLetters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,;:/-+*#%&()'\"!?@_=" +
            "\u00c7\u00c3\u00d5\u00c1\u00c9\u00cd\u00d3\u00da\u00c2\u00ca\u00d4\u00c0\u00dc\u00e7\u00e3\u00f5\u00e1\u00e9\u00ed\u00f3\u00fa\u00e2\u00ea\u00f4\u00e0\u00fc",
    ),
    fields = listOf(
        box("name", "Name", "Nome", listOf(9, 22, 35), "NOMCLI", required = true),
        box("address", "Address", "Endereco", listOf(10, 22, 45), "ENDCLI"),
        box("city", "City", "Cidade", listOf(11, 22, 20), "CIDCLI"),
        box("phone", "Phone", "Telefone", listOf(14, 22, 14), "TELCLI", mask = "(9999)999-9999"),
        box("postcode", "Postcode", "CEP", listOf(12, 22, 9), "CEPCLI", mask = "99999-999"),
        box("state", "State", "U.F.", listOf(13, 22, 2), "UFCLI", mask = "AA"),
        box("id", "ID card", "R.G.", listOf(15, 22, 13), "RGCLI", mask = "999.999.999-9"),
        box("tax", "Tax number", "CIC", listOf(16, 22, 15), "CICCLI", mask = "99999999999-999"),
        box("birthday", "Birthday", "Nascimento", listOf(17, 22, 8), "NASCLI", mask = "99/99/99", kind = FieldKind.Date,
            date = DateRule(order = "dmy", yearDigits = 2, century = Century(1900, EVIDENCE), calendar = Calendar.Gregory)),
        box("group", "Savings group", "Participa de Consorcio", listOf(16, 64, 1), "CONSOR", kind = FieldKind.Choice, choices = listOf("S", "N")),
    ),
)
