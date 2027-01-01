package typing1994.logic

import typing1994.contract.*

/** What goes out of these words: every box that a person is asked for, and the ones they left empty as "". */
fun allBoxes(vararg words: Pair<String, String>): Vals = fieldsFor(CUSTOMER, Role.Guest).associate { it.key to "" } + words

fun box(key: String, value: String) = ReceiptField(key, value, value, value)

/** The receipt that the shop gives for an entry when all of it went in. The program picked the number, and the database filled in the group. */
fun receiptFor(entry: Mine, rev: Long = 41, key: String = "7"): ReceiptView {
    val adds = entry.kind == JobKind.Add
    val own = entry.send.map { (k, v) -> box(k, v) }
    return ReceiptView(
        entry.id, Place.Cloud, entry.kind, rev, "aws", "CVBCLIEN.DBF", changedRowKey = entry.row?.key ?: key, rowsBefore = 22, rowsAfter = if (adds) 23 else 22, ms = 9000,
        fields = if (adds) listOf(ReceiptField("code", shown = key, found = key)) + own + box("group", "N") else own, hidden = emptyList(),
    )
}
