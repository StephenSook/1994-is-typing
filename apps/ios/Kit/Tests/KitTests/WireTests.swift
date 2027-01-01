// The one way from text to a value, and the limits of a message: docs/plan/CONTRACT.md, "Units and starting points". odd.json cannot hold these
// cases. The same ones are in packages/contract/test/wire.test.ts, in rust/tests/recorded.rs and in WireTest.kt.
import Foundation
import Testing
@testable import Kit

@Suite struct WireTests {
  private func taken(_ text: String) -> Bool { (try? Contract.json(from: Data(text.utf8))) != nil }

  @Test(arguments: ["8.0", "8e0", "8E0", "1e-333", "22.0000000000000001", "2147483647.00000001", "-0", "-0.0", "1e400"]) func a_number_is_written_with_digits_only(_ at: String) {
    #expect(!taken("{\"step\":\"start\",\"at\":\(at),\"tries\":0}"))
  }
  @Test(arguments: ["0", "8", "10", "-7", "2147483647"]) func digits_are_taken(_ at: String) { #expect(taken("{\"step\":\"start\",\"at\":\(at),\"tries\":0}")) }
  @Test func the_same_signs_in_a_text_are_letters() {
    #expect(taken(#"{"a":"8.0","b-0":"say \"1e5\", -0 \\","c":["1.5",-7,{"d":"\\\" 2.5 \""}]}"#))
  }
  @Test(arguments: [(61, 0, true), (62, 0, false), (0, 50, true), (0, 51, false), (61, 50, true)]) func a_picture_has_at_most_61_open_entries_and_50_settled_ones(_ open: Int, _ settled: Int, _ good: Bool) throws {
    var picture = Recorded.event("snapshot")
    guard case .snapshot(var all) = picture.body else { throw ContractError("no picture") }
    func one(_ start: String, _ i: Int, _ state: JobState) -> JobInSnapshot {
      JobInSnapshot(id: start + "1d8e-3f57-4c9b-8a61-" + String(repeating: "0", count: 12 - "\(i)".count) + "\(i)", kind: .add, state: state, stateVersion: 1, queuePosition: state == .waiting ? i : nil)
    }
    all.jobs = (0..<open).map { one("0c6a", $0, .waiting) } + (0..<settled).map { one("1c6a", $0, .refused) }
    picture.body = .snapshot(all)
    #expect(((try? picture.check()) != nil) == good)
  }
  @Test func a_message_has_at_most_1048576_bytes_counted_in_UTF_8() {
    func text(_ letter: String, _ bytes: Int) -> String { "\"" + String(repeating: letter, count: (bytes - 2) / letter.utf8.count) + "\"" }
    #expect([text("x", 1_048_576), text("x", 1_048_577), text("\u{e9}", 1_048_576), text("\u{e9}", 1_048_578)].map(taken) == [true, false, true, false])
  }
  @Test func one_odd_number_makes_the_whole_picture_a_lost_one() throws {
    let event = Recorded.event("snapshot"), picture = String(decoding: try Contract.write(event), as: UTF8.self), page = Page(Proofs(shopId: event.shopId))
    guard case .event = page.hear(picture) else { Issue.record("a good picture was lost"); return }
    guard case .lost = page.hear(picture.replacing(/"stateVersion":([0-9]+)/, maxReplacements: 1) { "\"stateVersion\":\($0.1).0" }) else { Issue.record("an odd number was taken"); return }
  }
}
