// The times that all three apps share, in milliseconds: packages/contract/clocks.json has them in seconds. A test compares each one with that file.
package typing1994.logic

object Times {
    /** AWS cuts a socket after 60 silent seconds, and counts each message as somebody being there. */
    const val HERE_EVERY = 10_000L
    /** A line on which nothing came for so long is given up. */
    const val LOST_AFTER = 25_000L
    /** So long after the right to see was confirmed last the phone asks for it again. */
    const val ASK_THE_RIGHT_AFTER = 15_000L
    /** So long after that the shop's values are hidden. */
    const val HIDE_VALUES_AFTER = 30_000L
    /** A question or a send without an answer is given up. */
    const val QUESTION_LIMIT = 25_000L
    /** A line without the picture that it owes is given up. */
    const val PICTURE_LIMIT = 8_000L
    /** Without a line an entry that the shop works on is asked about so often. */
    const val ASK_OPEN_ENTRIES_EVERY = 25_000L
    const val FIRST_WAIT = 500L
    const val LONGEST_WAIT = 30_000L

    /** The wait after so many tries in a row without an answer. Twice as long each time. */
    fun waitAfter(failures: Int) = minOf(LONGEST_WAIT, FIRST_WAIT shl (failures.coerceIn(1, 10) - 1))
}
