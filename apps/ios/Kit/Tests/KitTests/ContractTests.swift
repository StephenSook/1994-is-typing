import Foundation
import Testing
@testable import Kit

@Suite struct ContractTests {
  @Test(arguments: Recorded.good) func good_example_comes_back_the_same(_ example: Recorded.Example) throws {
    let read = try #require(Schemas.all[example.schema], "no Swift type for \(example.schema)")
    #expect(try JSONDecoder().decode(JSON.self, from: read(example.data)) == example.value)
  }

  @Test(arguments: Recorded.bad) func bad_example_is_refused(_ example: Recorded.Example) throws {
    let read = try #require(Schemas.all[example.schema])
    #expect(throws: (any Error).self) { try read(example.data) }
  }

  /// The number of files on the disk, so that an empty walk can never pass.
  @Test func every_file_and_every_schema_is_walked() throws {
    #expect(Recorded.good.count >= 130)
    #expect(Recorded.bad.count >= 100)
    #expect(Set(Recorded.good.map(\.schema)) == Set(Schemas.all.keys))
    let source = try String(contentsOf: Recorded.repo.appending(path: "packages/contract/src/index.ts"), encoding: .utf8)
    let list = try #require(source.firstMatch(of: /SCHEMAS = \{([^}]*)\}/)).1
    #expect(Set(list.split(whereSeparator: { ", \n".contains($0) }).map(String.init)) == Set(Schemas.all.keys))
    #expect(source.contains("CONTRACT_VERSION = \(Contract.version);"))
  }

  /// A key nobody knows, put into every object of every good example.
  @Test(arguments: Recorded.good) func unknown_key_is_refused_everywhere(_ example: Recorded.Example) throws {
    let read = try #require(Schemas.all[example.schema])
    var tried = 0
    for changed in variants(example.value, free: false) {
      tried += 1
      #expect(throws: (any Error).self) { try read(Contract.write(changed)) }
    }
    // A `null` has no place for a key.
    #expect(tried >= 1 || example.value == .null)
  }

  /// Free lists such as values take any key, so they are left alone.
  private static let free: Set<String> = ["values", "asked", "screenReadback", "found", "askedBytes", "foundBytes", "conf", "fixedFiles", "before", "after", "beforeBytes", "afterBytes"]
  private func variants(_ value: JSON, free: Bool) -> [JSON] {
    switch value {
    case .object(let o):
      var out: [JSON] = free ? [] : [.object(o.merging(["surprise": .bool(true)]) { a, _ in a })]
      for (key, inner) in o { out += variants(inner, free: Self.free.contains(key)).map { .object(o.merging([key: $0]) { _, b in b }) } }
      return out
    case .list(let list):
      return list.indices.flatMap { i in variants(list[i], free: false).map { var copy = list; copy[i] = $0; return .list(copy) } }
    default: return []
    }
  }

  /// The odd cases of packages/contract/recorded/odd.json. TypeScript, Rust and Kotlin run the same list.
  struct Odd: Decodable, Sendable, CustomTestStringConvertible {
    var name: String, schema: String, from: String, good: Bool, set: [String: JSON]?, drop: [String]?
    var testDescription: String { name }
    struct File: Decodable { var cases: [Odd] }
    static let all = try! JSONDecoder().decode(File.self, from: Data(contentsOf: Recorded.root.appending(path: "odd.json"))).cases

    private static func change(_ at: JSON?, _ path: ArraySlice<String>, _ next: JSON?) -> JSON? {
      guard let key = path.first else { return next }
      switch at {
      case .object(var box): box[key] = change(box[key], path.dropFirst(), next); return .object(box)
      case .list(var list): list[Int(key)!] = change(list[Int(key)!], path.dropFirst(), next)!; return .list(list)
      default: fatalError("no place \(path)")
      }
    }
    /// {"repeat": x, "times": n} is x written n times, at any depth.
    private static func whole(_ v: JSON) -> JSON {
      switch v {
      case .object(let box):
        if case .text(let one)? = box["repeat"], case .number(let times)? = box["times"] { return .text(String(repeating: one, count: Int(times))) }
        return .object(box.mapValues(whole))
      case .list(let list): return .list(list.map(whole))
      default: return v
      }
    }
    var value: JSON {
      var value: JSON? = Recorded.value(String(from.dropLast(5)))
      for path in drop ?? [] { value = Self.change(value, path.split(separator: ".").map(String.init)[...], nil) }
      for (path, v) in set ?? [:] { value = Self.change(value, path.split(separator: ".").map(String.init)[...], Self.whole(v)) }
      return value!
    }
  }
  @Test func the_list_of_odd_cases_is_whole() {
    #expect(Odd.all.count >= 505)
    #expect(Odd.all.allSatisfy { Schemas.all[$0.schema] != nil })
  }
  @Test(arguments: Odd.all) func every_odd_case_gets_the_answer_that_stands_in_the_file(_ odd: Odd) throws {
    let read = try #require(Schemas.all[odd.schema]), data = try Contract.write(odd.value)
    #expect(((try? read(data)) != nil) == odd.good)
  }

  /// The times that all clients share. A new one in the file has to come into this app too.
  @Test func the_times_are_those_of_the_file() throws {
    let file = Recorded.repo.appending(path: "packages/contract/clocks.json")
    #expect(try JSONDecoder().decode([String: Double].self, from: Data(contentsOf: file)) == [
      "hereEvery": Times.hereEvery, "lostAfter": Times.lostAfter, "askTheRightAfter": Times.askTheRightAfter, "hideValuesAfter": Times.hideValuesAfter,
      "questionLimit": Times.questionLimit, "pictureLimit": Times.pictureLimit, "askOpenEntriesEvery": Times.askOpenEntriesEvery,
      "firstWait": Times.firstWait, "longestWait": Times.longestWait,
    ])
    #expect((1...9).map { Times.wait(after: $0) } == [0.5, 1, 2, 4, 8, 16, 30, 30, 30])
  }

  @Test func null_is_not_the_same_as_missing() throws {
    guard case .object(var o) = Recorded.value("requests/add") else { return }
    o["draft"] = .null
    #expect(throws: (any Error).self) { try Contract.read(CloudJob.self, from: .object(o)) }
    guard case .object(var rule) = Recorded.value("shapes/date-rule") else { return }
    rule["century"] = nil
    #expect(throws: (any Error).self) { try Contract.read(DateRule.self, from: .object(rule)) }
  }

  @Test func an_accent_in_another_form_is_another_letter() throws {
    #expect("\u{e9}" == "e\u{301}") // this is why the contract never uses ==
    #expect(!same("\u{e9}", "e\u{301}"))
    guard case .object(var r) = Recorded.value("shapes/receipt-add"), case .object(var asked)? = r["asked"], case .object(var found)? = r["found"], case .object(var shown)? = r["screenReadback"] else { return }
    (asked["name"], shown["name"], found["name"]) = (.text("JOS\u{c9}"), .text("JOS\u{c9}"), .text("JOS\u{c9}"))
    (r["asked"], r["found"], r["screenReadback"]) = (.object(asked), .object(found), .object(shown))
    _ = try Contract.read(Receipt.self, from: .object(r))
    found["name"] = .text("JOSE\u{301}")
    r["found"] = .object(found)
    #expect(throws: ContractError.self) { try Contract.read(Receipt.self, from: .object(r)) }
  }
}
