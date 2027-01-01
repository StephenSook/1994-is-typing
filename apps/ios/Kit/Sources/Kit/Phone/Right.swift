// May this person see now what the shop gave? docs/plan/CONTRACT.md, rules 13 to 15. The same as in
// apps/android/core/src/main/kotlin/typing1994/logic/Right.kt.
import Foundation

/// The shop's values are everything that came from the shop about a record: the records of a search, previews, receipts with their notes, the
/// old screen, and what the shop put into a box that nobody touched. They stand there only while the right to see them was confirmed a short
/// time ago. The boxes of the form and their names are not among them, and neither are the person's own words.
///
/// They are only ever in memory. So a phone that was closed has none of them, and nothing has to be erased from a full disk.
struct Right: Sendable, Equatable {
  /// On the clock that nobody can set, and that goes on while the phone sleeps.
  private var confirmed: TimeInterval?
  /// Only what began after this number confirms anything: the last no of the shop has it.
  private var after = 0
  private var over = false
  /// The last word about it was a no.
  private var refused = false

  /// `after` = the highest number that was given out in the session before.
  init(after: Int = 0) { self.after = after }

  func holds(at now: TimeInterval) -> Bool { left(at: now) > 0 }
  /// How long the values may still stand there.
  func left(at now: TimeInterval) -> TimeInterval { confirmed.map { max(0, $0 + Times.hideValuesAfter - now) } ?? 0 }

  /// A question that had its answer in time, or a line that said something. `began` = the number of that question or that line. `at` = when the
  /// question went out, or when the word of the line came.
  mutating func confirm(_ began: Int, at: TimeInterval) {
    if !over, began > after { (confirmed, refused) = (max(confirmed ?? at, at), false) }
  }
  /// The rights are others now. What the shop says under them confirms them.
  mutating func forget() { confirmed = nil }
  /// When somebody has to ask for it again. At once after a no, and after other rights when no line is on its way that would say it.
  func asks(opening: Bool) -> TimeInterval? {
    if over { return nil }
    if let confirmed { return confirmed + Times.askTheRightAfter }
    return opening && !refused ? nil : 0
  }
  /// The shop said no. `last` = the highest number that was given out until then.
  mutating func refuse(_ last: Int) { (confirmed, after, refused) = (nil, max(after, last), true) }
  /// The session is over, and nothing confirms anything any more.
  mutating func end() { (confirmed, over) = (nil, true) }
}
