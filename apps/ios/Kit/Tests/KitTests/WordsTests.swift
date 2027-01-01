import Foundation
import Testing
@testable import Kit

@Suite struct WordsTests {
  nonisolated(unsafe) static let catalog: [String: [String: [String: Any]]] = {
    let file = Recorded.repo.appending(path: "apps/ios/Kit/Sources/Kit/Resources/Words.xcstrings")
    let all = try! JSONSerialization.jsonObject(with: Data(contentsOf: file)) as! [String: Any]
    return (all["strings"] as! [String: [String: Any]]).mapValues { $0["localizations"] as! [String: [String: Any]] }
  }()
  static func texts(_ unit: [String: Any]) -> [String] {
    if let one = unit["stringUnit"] as? [String: String] { return [one["value"]!] }
    let plural = (unit["variations"] as! [String: Any])["plural"] as! [String: [String: [String: String]]]
    return plural.values.map { $0["stringUnit"]!["value"]! }
  }

  @Test func every_word_is_there_in_every_language_with_the_same_slots() {
    #expect(Self.catalog.count >= 220)
    for (name, local) in Self.catalog {
      #expect(local.count == 20, "\(name) has \(local.count) languages")
      let want = Set(name.split(separator: " ").dropFirst().map(String.init))
      for (lang, unit) in local {
        for text in Self.texts(unit) {
          let has = Set(text.matches(of: /%\d\$(lld|@)/).map { "%" + $0.1 })
          // "One" may leave the number out. Every other form has all of them.
          #expect(has == want || (has.isEmpty && unit["variations"] != nil), "\(lang) \(name): \(text)")
          #expect(!text.contains("{") && !text.contains("\u{2014}"), "\(lang) \(name)")
        }
      }
    }
  }
  /// Nobody checked these languages yet. So the word that matters most also stands there in English.
  @Test func a_draft_never_says_saved_alone() {
    for name in ["saved", "refused", "unsure"] {
      for (lang, unit) in Self.catalog[name]! where lang != "en" { #expect(Self.texts(unit)[0].contains(" \u{2068}("), "\(lang) \(name)") }
    }
  }
  @Test func a_battery_is_low_from_15_percent_down_while_nobody_charges_it() {
    #expect(lowBattery(0.16, unplugged: true) == nil && lowBattery(0.15, unplugged: true) == 15 && lowBattery(0.09, unplugged: true) == 9 && lowBattery(0, unplugged: true) == 0)
    #expect(lowBattery(0.09, unplugged: false) == nil && lowBattery(-1, unplugged: true) == nil)
  }
  @Test func the_page_about_the_checks_is_on_our_own_site() {
    #expect(Site("https://1994.example")?.proof?.absoluteString == "https://1994.example/proof/" && Site("https://1994.example:8443/")?.proof?.absoluteString == "https://1994.example:8443/proof/")
    #expect(Site("")?.proof == nil && Site("http://1994.example")?.proof == nil)
  }
  @Test func numbers_and_plurals() {
    #expect(Words.added(count: 1) == "1 new row." && Words.added(count: 2) == "2 new rows.")
    #expect(Words.typingYear(year: "1994") == "\u{2068}1994\u{2069} is typing")
    #expect(Words.length(over: 3, program: "1994", limit: 35) == "Too long by 3. \u{2068}1994\u{2069} has room for 35.")
  }
  @Test func an_undo_that_is_in_the_file_never_says_saved() {
    let program = Program(id: "sccv", name: "SCCV", year: 1994, yearProof: "")
    func said(_ kind: JobKind) -> Saying { var s = Status(name: .saved, offline: false, waiting: 0); s.line = .init(kind: kind); return Words.say(Said(status: s), program) }
    #expect(said(.undo).title == Words.undone && said(.undo).more == nil)
    #expect(said(.edit).title == Words.saved)
  }
  @Test func back_online_is_only_said_offline() {
    let program = Program(id: "sccv", name: "SCCV", year: 1994, yearProof: "")
    func more(offline: Bool, _ why: Station.Link?) -> String? { Words.say(Said(status: Status(name: .waiting_on_phone, offline: offline, waiting: 2), why: why), program).more }
    #expect(more(offline: true, nil) == Words.sendLater)
    // The entry is on its way. Nothing is wrong with this phone.
    #expect(more(offline: false, nil) == nil && more(offline: false, .open) == nil)
    #expect(more(offline: false, .off) == Words.notConnected)
  }
  /// The phone writes down that it goes before it goes. Without an answer nobody knows that it went, so nothing says "Sent".
  @Test func without_an_answer_it_is_being_checked_and_in_an_ended_shop_nobody_checks_any_more() {
    func say(_ why: Station.Link?, offline: Bool = false) -> Saying { Words.say(Said(status: Status(name: .unsure, offline: offline, waiting: 0), why: why, sent: true), .sccv) }
    #expect(say(nil) == Saying(Words.checkArrived, nil))
    #expect(say(nil, offline: true) == Saying(Words.checkArrived, Words.offlineHint))
    #expect(say(.ended) == Saying(Words.unsure, Words.droppedHint))
  }
}
