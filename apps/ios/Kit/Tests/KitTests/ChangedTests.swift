import Foundation
import Testing
@testable import Kit

/// 5,000 messages that a small change made odd (packages/contract/recorded/random.json). This app says yes and no exactly as the website and the machine do.
/// A change is a place in the example and the text that stands there from now on. Empty text takes the place out, and ~201:x is x written 201 times.
@Suite struct ChangedTests {
  private static func change(_ at: JSON, _ path: ArraySlice<String>, _ next: JSON?) -> JSON {
    guard let key = path.first else { return at }
    let last = path.count == 1
    switch at {
    case .object(var box):
      if last { box[key] = next } else if let old = box[key] { box[key] = change(old, path.dropFirst(), next) }
      return .object(box)
    case .list(var list):
      guard let n = Int(key), list.indices.contains(n) else { return at }
      if !last { list[n] = change(list[n], path.dropFirst(), next) } else if let next { list[n] = next } else { list.remove(at: n) }
      return .list(list)
    // A change that finds no place any more does nothing.
    default: return at
    }
  }
  private static func message(_ start: JSON, _ changes: [[String]]) throws -> Data {
    var all = start
    for (n, one) in changes.enumerated() { all = change(all, one[0].split(separator: ".", omittingEmptySubsequences: false).map(String.init)[...], one[1].isEmpty ? nil : .text("@\(n)@")) }
    var text = String(decoding: try Contract.write(all), as: UTF8.self)
    for (n, one) in changes.enumerated() {
      var next = one[1]
      if let many = next.wholeMatch(of: /~([0-9]+):(.+)/) { next = "\"" + String(repeating: String(many.2), count: Int(many.1)!) + "\"" }
      text = text.replacing("\"@\(n)@\"", with: next, maxReplacements: 1)
    }
    return Data(text.utf8)
  }

  /// The calendar of Apple has no year 0 and other leap years before 1582, so the phone counts by itself there.
  @Test func a_time_is_the_same_moment_in_every_year() {
    for (text, seconds) in [("1970-01-01T00:00:00Z", 0.0), ("2027-01-08T20:15:00.5Z", 1_799_439_300.5), ("0000-01-01T00:00:00Z", -62_167_219_200), ("1582-10-10T00:00:00Z", -12_219_724_800), ("9999-12-31T23:59:59Z", 253_402_300_799)] {
      #expect(moment(text)?.timeIntervalSince1970 == seconds, "\(text)")
    }
    #expect(moment("1500-02-29T00:00:00Z") == nil && moment("2028-02-29T00:00:00Z") != nil)
  }
  @Test func every_changed_message_gets_the_answer_that_stands_in_the_file() throws {
    let all = try #require(try JSONSerialization.jsonObject(with: Data(contentsOf: Recorded.root.appending(path: "random.json"))) as? [[Any]])
    let examples = Dictionary(uniqueKeysWithValues: ["events", "requests", "shapes"].flatMap { folder in Recorded.load(folder).map { ("\(folder)/\($0.name.split(separator: "/").last!).json", $0) } })
    var wrong: [String] = [], good = 0
    for one in all {
      let name = one[0] as! String, yes = (one[1] as! NSNumber).intValue == 1, changes = one[2...].map { $0 as! [String] }
      let example = try #require(examples[name]), read = try #require(Schemas.all[example.schema])
      good += yes ? 1 : 0
      if ((try? read(Self.message(example.value, changes))) != nil) != yes { wrong.append("\(name) \(example.schema) good=\(yes) \(changes)") }
    }
    #expect(wrong.isEmpty, "\(wrong.count) of them: \(wrong.prefix(20).joined(separator: "\n"))")
    #expect(all.count >= 5000 && good > 500 && all.count - good > 500)
  }
}
