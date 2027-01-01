import Foundation
import Testing
@testable import Kit

/// A blink that never ends keeps a phone awake that only waits.
@Suite struct TicksTests {
  let since = Date(timeIntervalSinceReferenceDate: 1000)

  @Test(arguments: [0.08, 0.25, 0.27]) func the_ticks_end_and_the_last_picture_stands_still(every: TimeInterval) throws {
    let ticks = Ticks(since: since, every: every), all = ticks.entries(from: since, mode: .normal)
    #expect(all.first == since)
    #expect(all.count < 400)
    #expect(all == all.sorted())
    for (i, at) in all.enumerated().dropLast() { #expect(ticks.step(at: at) == i) }
    let last = try #require(all.last)
    #expect(last.timeIntervalSince(since) <= Ticks.longest)
    #expect(ticks.step(at: last) == nil)
    #expect(ticks.step(at: last.addingTimeInterval(3600)) == nil)
  }

  @Test func a_view_that_comes_back_goes_on_and_one_that_comes_late_has_one_picture() {
    let ticks = Ticks(since: since, every: 0.25)
    #expect(ticks.entries(from: since.addingTimeInterval(10), mode: .normal).first == since.addingTimeInterval(10))
    #expect(ticks.entries(from: since.addingTimeInterval(90), mode: .normal).count == 1)
    #expect(ticks.entries(from: since, mode: .lowFrequency).count == 1)
  }
}
