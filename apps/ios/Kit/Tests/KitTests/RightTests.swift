// Until when the shop's values may stand there: docs/plan/CONTRACT.md, rules 13 to 15. The same cases as in
// apps/android/core/src/test/kotlin/typing1994/logic/RightTest.kt.
import Foundation
import Testing
@testable import Kit

@Suite struct RightTests {
  @Test func it_lasts_thirty_seconds_from_the_question() {
    var right = Right()
    #expect(!right.holds(at: 0), "nobody has said it yet")
    right.confirm(1, at: 100)
    #expect(right.holds(at: 129.9) && right.left(at: 110) == 20 && !right.holds(at: 130))
    right.confirm(2, at: 120)
    right.confirm(3, at: 105)
    #expect(right.holds(at: 149.9) && !right.holds(at: 150), "an answer that was asked for earlier takes nothing away")
  }
  @Test func after_a_no_only_a_later_question_counts() {
    var right = Right()
    right.confirm(1, at: 100)
    right.refuse(3)
    #expect(!right.holds(at: 100))
    right.confirm(2, at: 101)
    right.confirm(3, at: 101)
    #expect(!right.holds(at: 101), "both went out before the no")
    right.confirm(4, at: 101)
    #expect(right.holds(at: 101))
  }
  @Test func after_the_end_nothing_counts() {
    var right = Right()
    right.confirm(1, at: 100)
    right.end()
    right.confirm(9, at: 101)
    #expect(!right.holds(at: 101))
  }
}
