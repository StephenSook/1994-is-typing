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

  func holds(at now: TimeInterval) -> Bool { left(at: now) > 0 }
  /// How long the values may still stand there.
  func left(at now: TimeInterval) -> TimeInterval { confirmed.map { max(0, $0 + Times.hideValuesAfter - now) } ?? 0 }

  /// A question that had its answer in time, or a line that said something. `began` = the number of that question or that line. `at` = when the
  /// question went out, or when the word of the line came.
  mutating func confirm(_ began: Int, at: TimeInterval) {
    if !over, began > after { confirmed = max(confirmed ?? at, at) }
  }
  /// The shop said no, or the rights are others now. `last` = the highest number that was given out until then.
  mutating func refuse(_ last: Int) { (confirmed, after) = (nil, max(after, last)) }
  /// The session is over, and nothing confirms anything any more.
  mutating func end() { (confirmed, over) = (nil, true) }
}
