/// How many words about each entry were taken in: messages, answers and pictures. The same as in
/// apps/android/core/src/main/kotlin/typing1994/logic/WordCount.kt.
///
/// An answer can be older than a word that came before it. So whoever asks about an entry remembers this number, and when it is another one
/// at the answer, the answer says nothing at all, whatever stands in it. Only the next question counts.
@MainActor public final class WordCount {
  private var pictures = 0, words: [String: Int] = [:]
  public init() {}

  func of(_ id: String) -> Int { pictures + words[id, default: 0] }
  /// The numbers of this moment, for every entry: the shop can answer a send with the job that came first, under another number.
  func now() -> (String) -> Int { { [pictures, words] in pictures + words[$0, default: 0] } }
  func one(_ id: String) { words[id, default: 0] += 1 }
  /// One that nobody could read can have been about any entry.
  func unread() { pictures += 1 }
  /// A picture counts for every entry, because one that it leaves out may have been taken back.
  func message(_ event: LiveEvent) {
    switch event.body {
    case .snapshot: pictures += 1
    case .job(let said): one(said.job.id)
    case .box(let said): one(said.jobId)
    default: break
    }
  }
}
