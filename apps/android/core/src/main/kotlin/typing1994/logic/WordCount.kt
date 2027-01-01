// How many words about each entry were taken in: messages, answers and pictures. The same as in apps/ios/Kit/Sources/Kit/Phone/WordCount.swift.
package typing1994.logic

import typing1994.contract.*

/**
 * An answer can be older than a word that came before it. So whoever asks about an entry remembers this number, and when it is another one at
 * the answer, the answer says nothing at all, whatever stands in it. Only the next question counts.
 */
class WordCount {
    private var pictures = 0
    private val words = mutableMapOf<String, Int>()

    fun of(id: String) = pictures + (words[id] ?: 0)
    /** The numbers of this moment, for every entry: the shop can answer a send with the job that came first, under another number. */
    fun now(): (String) -> Int { val (then, each) = pictures to words.toMap(); return { then + (each[it] ?: 0) } }
    fun one(id: String) { words[id] = (words[id] ?: 0) + 1 }
    /** One that nobody could read can have been about any entry. */
    fun unread() { pictures++ }
    /** A picture counts for every entry, because one that it leaves out may have been taken back. */
    fun message(e: LiveEvent) = when (e) {
        is Snapshot -> pictures++
        is JobSaid -> one(e.id)
        is BoxSaid -> one(e.jobId)
        else -> Unit
    }
}
