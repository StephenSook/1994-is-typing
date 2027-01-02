package typing1994.logic

/**
 * A question after which something is typed again or deleted takes no answer before it stood there long enough to be read. Only pictures that
 * were really drawn count. While the app stands still nobody can read, so a long gap between two pictures counts no more than a short one.
 */
class ReadFirst {
    private var stood = 0L
    private var last: Long? = null
    /** The question can be answered now. */
    var ripe = false
        private set

    /** One more picture with the question in it, at this time in nanoseconds of a clock that only goes forward. */
    fun drawn(at: Long) {
        // One picture later than the time was full. A touch that waited while the app stood still arrives before that picture, and it is no answer.
        if (stood >= NEED) ripe = true
        last?.let { stood += (at - it).coerceIn(0, GAP) }
        last = at
    }

    companion object {
        /** So long a question stands before it takes an answer. */
        const val NEED = 1_000_000_000L
        /** A gap between two pictures counts at most so long. A slow phone draws one in this time. */
        const val GAP = 50_000_000L
    }
}
