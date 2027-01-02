package typing1994.logic

import typing1994.contract.*

/** The page and what is known of the entries, fed like the app feeds them. */
class Both(val page: Page = Page(Recorded.add.shopId), val book: Book = Book(Recorded.add.shopId)) {
    var time = 100L; private set
    private val id = Recorded.add.id
    fun receive(e: LiveEvent): Both {
        time++
        if (book.wire == Book.Wire.None) { book.knocks(); book.lineOpens() }
        val (next, told) = page.hear(e)
        for (one in told) when (one) {
            Told.Lost -> book.lost()
            Told.OldRights -> Unit
            Told.Job -> book.hint(Hint((e as JobSaid).job), time, time)
            is Told.Picture -> book.picture((e as Snapshot).jobs.map(::Hint), one.rights, time, time)
        }
        return Both(next, book).also { it.time = time }
    }
    /** The shop is asked about it and says this, in time. */
    fun answer(job: JobInSnapshot?): Both {
        val said = job?.copy(rights = book.rights)
        book.answer(book.ask(job?.id ?: id, time, time), said, said?.proves(null) == true, time)
        return this
    }
    fun reconnected(): Both { book.lineEnds(); return Both(reconnect(page), book).also { it.time = time } }
    val word get() = book.word(id)
    /** What the phone says of an entry that is not saved and not undone. */
    fun status(phone: Phone = Phone()) = says(book.facts(id)?.state, book.position(id), page, phone)
}
