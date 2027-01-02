import Foundation
import Testing
@testable import Kit

/// The second in which a question is read before it can be answered.
struct ReadFirstTests {
  /// Draws for so long at 60 pictures a second, and says after how long it was ripe.
  private func draws(_ first: inout ReadFirst, _ now: inout TimeInterval, _ seconds: TimeInterval) -> TimeInterval? {
    let start = now
    for _ in 0..<Int((seconds * 60).rounded()) {
      now += 1.0 / 60
      first.drawn(now)
      if first.ripe { return now - start }
    }
    return nil
  }
  @Test func a_question_stands_for_a_second_first() {
    var first = ReadFirst(), now = 100.0
    #expect(draws(&first, &now, 0.99) == nil)
    let rest = draws(&first, &now, 1)
    #expect(rest != nil && rest! < 0.1)
  }
  /// The app stands still from the moment the question comes, so the first picture of it is late.
  @Test(arguments: [0.2, 1.5, 600]) func time_without_a_picture_does_not_count(_ still: TimeInterval) {
    for before in [0.0, 0.5, 0.9] {
      var first = ReadFirst(), now = 100.0
      first.drawn(now)
      #expect(draws(&first, &now, before) == nil)
      now += still
      first.drawn(now)
      #expect(!first.ripe, "a touch from that time waits for the app and arrives now")
      #expect(draws(&first, &now, 0.93 - before) == nil, "the rest of the second is still to come")
      #expect(draws(&first, &now, 0.2) != nil)
    }
  }
  /// The gap itself may fill the second. The touch that waited in it still answers nothing.
  @Test func a_gap_that_fills_the_second_is_not_enough() {
    var first = ReadFirst(), now = 100.0
    first.drawn(now)
    #expect(draws(&first, &now, 0.97) == nil)
    now += 0.2
    first.drawn(now)
    #expect(!first.ripe)
    first.drawn(now + 0.016)
    #expect(first.ripe)
  }
  @Test func a_slow_phone_comes_to_an_end_too() {
    var first = ReadFirst()
    for n in 0..<30 { first.drawn(Double(n) * 0.3) }
    #expect(first.ripe)
  }
}
