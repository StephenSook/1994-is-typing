// The one book of what this phone heard about the entries of one shop. Every answer goes through it before anything of it is shown or kept:
// a picture, a word of the machine and an answer of the database. The same names as in
// apps/android/core/src/main/kotlin/typing1994/logic/Proofs.kt.
import Foundation

public struct Proofs: Sendable, Equatable {
  /// What is known of the last word about one entry. It is kept as one piece, in memory and on the disk. No box of the book is in it.
  public struct Mark: Codable, Sendable, Equatable {
    /// The highest version that was ever named. Nothing below it counts.
    public var version: Int
    /// The rights of this person when it was said. 0 = nobody knows.
    public var rights = 0
    /// Two different things were said under that version. Nobody can tell until a higher one comes, also under other rights.
    public var torn = false
    /// What the shop called it. nil = nobody could read it.
    public var state: JobState?
  }
  public let shopId: String
  /// The highest number of this person's rights that was ever named. Nothing that was said under a lower one counts. 0 = nobody named one yet.
  public private(set) var rights = 0
  public private(set) var marks: [String: Mark] = [:]

  public init(shopId: String, rights: Int = 0, marks: [String: Mark] = [:]) { (self.shopId, self.rights, self.marks) = (shopId, rights, marks) }

  public func version(_ id: String) -> Int { marks[id]?.version ?? 0 }

  /// Higher rights. Every mark stays, because no version moves with them. Only the receipts that were read before may not be compared any more.
  mutating func raise(to now: Int) { rights = max(rights, now) }
  mutating func ended(_ id: String) { marks[id] = nil }
  mutating func note(_ job: JobInSnapshot) { _ = weigh(nil, job) }
  /// What counts of `old` and `next`, and it is written down. nil = `next` is from before something that was heard already.
  mutating func weigh(_ old: JobInSnapshot?, _ next: JobInSnapshot) -> JobInSnapshot? {
    var next = next
    if next.rights == 0 { next.rights = rights }
    guard next.rights >= rights, let mark = Self.weigh(marks[next.id], next) else { return nil }
    var job = Page.latest(old, next)
    if job.torn || mark.torn && job.unread == nil { job = Page.neither(job) }
    marks[next.id] = mark
    if job.torn { marks[next.id]?.torn = true }
    return job
  }
  /// A late word can take Saved away, but it can never give it. Does this one know of something that `known` does not hold? Nothing of it is kept.
  static func speaksAgainst(_ known: Mark, _ late: JobInSnapshot) -> Bool {
    if late.stateVersion != known.version { return late.stateVersion > known.version }
    guard let said = late.claim, let state = known.state else { return false }
    return said != state
  }
  /// The mark after one more word. A state belongs to its version whatever the rights are, so two different ones under one version tear it.
  static func weigh(_ old: Mark?, _ next: JobInSnapshot) -> Mark? {
    let said = next.claim
    guard let old, old.version >= next.stateVersion else { return Mark(version: next.stateVersion, rights: next.rights, torn: next.torn, state: said) }
    if !next.dark, old.version > next.stateVersion || next.rights != 0 && next.rights < old.rights { return nil }
    let differs = said.flatMap { said in old.state.map { $0 != said } } ?? false
    return Mark(version: old.version, rights: max(old.rights, next.rights), torn: old.torn || next.torn || differs, state: old.state ?? said)
  }
}
