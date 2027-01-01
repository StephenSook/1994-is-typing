// The programs this app can show before the server sends a learned form of its own.
package typing1994.logic

import typing1994.contract.*

/** The old program goes by its year, but only when its own files prove that year. */
data class Program(
    val id: String, val name: String, val year: Int?, val yearProof: String,
    /** What goes into boxes of a new record that nobody is asked for. */
    val fixed: Vals = emptyMap(),
    /** Boxes that only the machine that types can fill. The phone never sends them. */
    /** The key column of the map. No phone sends it, so a receipt shows what the machine found and nothing that was asked. */
    val byMachine: Set<String> = emptySet(),
) {
    val proven get() = year?.takeIf { yearProof.isNotBlank() }
}

/**
 * From programs/sccv/manifest.json. The number of a new customer is the next free one, and only the machine can see which one that is.
 * S for the buying group opens a second form that no map types yet, so N goes in.
 */
val SCCV = Program(
    "sccv", "S.C.C.V.", 1994, "README.md of its repo: \"originalmente em CA-Clipper Summer '87 / DOS (1994)\". 34 of its source files carry a date in 1994 at the top, such as 20/05/94 in CVMTCLI.PRG",
    fixed = mapOf("group" to "N"), byMachine = setOf("code"),
)

/** The bytes of programs/sccv/form.json, read from the running program and proven there. A test holds the two files against each other. */
internal fun sccvForm(): ByteArray = checkNotNull(Program::class.java.getResourceAsStream("/typing1994/sccv.json")) { "The app has no form" }.use { it.readBytes() }

val CUSTOMER: Form = Contract.json.decodeFromString(Form.serializer(), sccvForm().decodeToString()).let { form ->
    form.copy(fields = form.fields.map { if (it.key in SCCV.fixed || it.key in SCCV.byMachine) it.copy(hiddenFor = Role.entries) else it })
}
