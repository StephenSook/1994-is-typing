// May this person see now what the shop gave? docs/plan/CONTRACT.md, rules 13 to 15. The same as in
// apps/ios/Kit/Sources/Kit/Phone/Right.swift.
package typing1994.logic

/**
 * The shop's values are everything that came from the shop about a record: the records of a search, previews, receipts with their notes, the
 * old screen, and what the shop put into a box that nobody touched. They stand there only while the right to see them was confirmed a short
 * time ago. The boxes of the form and their names are not among them, and neither are the person's own words.
 *
 * They are only ever in memory. So a phone that was closed has none of them, and nothing has to be erased from a full disk.
 * All times are on the clock that nobody can set, and that goes on while the phone sleeps.
 */
data class Right(
    /** Only what began after this number confirms anything: the last no of the shop has it, or the last question of the session before. */
    private val after: Int = 0,
    private val confirmed: Long? = null,
    private val over: Boolean = false,
    /** The last word about it was a no. */
    private val refused: Boolean = false,
) {
    fun holds(now: Long) = left(now) > 0
    /** How long the values may still stand there. */
    fun left(now: Long): Long = confirmed?.let { maxOf(0, it + Times.HIDE_VALUES_AFTER - now) } ?: 0

    /**
     * A question that had its answer in time, or a line that said something. began = the number of that question or that line. at = when the
     * question went out, or when the word of the line came.
     */
    fun confirm(began: Int, at: Long) = if (over || began <= after) this else copy(confirmed = maxOf(confirmed ?: at, at), refused = false)
    /** The rights are others now. What the shop says under them confirms them. */
    fun forget() = copy(confirmed = null)
    /** When somebody has to ask for it again. At once after a no, and after other rights when no line is on its way that would say it. */
    fun asks(opening: Boolean): Long? = when {
        over -> null
        confirmed != null -> confirmed + Times.ASK_THE_RIGHT_AFTER
        else -> if (opening && !refused) null else Long.MIN_VALUE
    }
    /** The shop said no. last = the highest number that was given out until then. */
    fun refuse(last: Int) = copy(confirmed = null, after = maxOf(after, last), refused = true)
    /** The session is over, and nothing confirms anything any more. */
    fun end() = copy(confirmed = null, over = true)
}
