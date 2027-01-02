import Foundation

/// Any JSON value. Used to see that nothing in a message was dropped on the way in.
public enum JSON: Codable, Equatable, Sendable {
  case null, bool(Bool), number(Double), text(String), list([JSON]), object([String: JSON])

  public init(from decoder: any Decoder) throws {
    let box = try decoder.singleValueContainer()
    if box.decodeNil() { self = .null }
    else if let v = try? box.decode(Bool.self) { self = .bool(v) }
    else if let v = try? box.decode(Double.self) { self = .number(v) }
    else if let v = try? box.decode(String.self) { self = .text(v) }
    else if let v = try? box.decode([JSON].self) { self = .list(v) }
    else { self = .object(try box.decode([String: JSON].self)) }
  }

  public func encode(to encoder: any Encoder) throws {
    var box = encoder.singleValueContainer()
    switch self {
    case .null: try box.encodeNil()
    case .bool(let v): try box.encode(v)
    case .number(let v): try box.encode(v)
    case .text(let v): try box.encode(v)
    case .list(let v): try box.encode(v)
    case .object(let v): try box.encode(v)
    }
  }

  /// Every side can hold this one. Every number of the contract is a whole one, and none is beyond it, in both directions.
  static let largest = 2_147_483_647
  /// False when any number in this value is beyond that, or when a name is one that JavaScript loses without a word.
  var isForAll: Bool {
    switch self {
    case .number(let v): abs(v) <= Double(Self.largest)
    case .list(let v): v.allSatisfy(\.isForAll)
    case .object(let v): v["__proto__"] == nil && v.values.allSatisfy(\.isForAll)
    case .null, .bool, .text: true
    }
  }

  /// Letter for letter. Swift calls "é" and "e" with a loose accent equal, the shop's file does not.
  public static func == (a: JSON, b: JSON) -> Bool {
    switch (a, b) {
    case (.null, .null): true
    case (.bool(let x), .bool(let y)): x == y
    case (.number(let x), .number(let y)): x == y
    case (.text(let x), .text(let y)): same(x, y)
    case (.list(let x), .list(let y)): x == y
    case (.object(let x), .object(let y)): x == y
    default: false
    }
  }
}

/// The same letters in the same form. A plain == treats two ways to write one accent as equal.
public func same(_ a: String, _ b: String) -> Bool { a.utf8.elementsEqual(b.utf8) }

/// Why a message is not what the contract allows. It names the place, never the value, because a value can be private.
public struct ContractError: Error, Equatable, CustomStringConvertible {
  public let description: String
  init(_ text: String) { description = text }
}

/// A type of the contract. `check` holds the rules that a Swift type alone cannot hold.
public protocol Contracted: Codable, Sendable {
  func check() throws
}

public enum Contract {
  /// Goes up with every change that an installed app cannot read.
  public static let version = 1

  /// No true message is longer, in bytes. Everything longer is thrown away unread, by whoever gets it first.
  public static let longest = 1 << 20

  /// The one way from the text of a message to a value. It throws on a message that is too large, and on a number that is not written with
  /// digits only. It looks at the text itself, because a decoder does not show that 8 was written as 8.0.
  static func json(from data: Data) throws -> JSON {
    guard data.count <= longest else { throw ContractError("the message is too large") }
    let value = try JSONDecoder().decode(JSON.self, from: data)
    guard !hasOddNumber(data) else { throw ContractError("a number with more than digits") }
    return value
  }
  /// Good JSON has a point or an exponent after a digit, or a minus before a zero, only in a number like 8.0, 8e0 or -0. The same signs in a
  /// text are letters.
  private static func hasOddNumber(_ data: Data) -> Bool {
    var inText = false, skip = false, before = UInt8(ascii: " ")
    for c in data {
      if skip { skip = false; continue }
      if inText { if c == UInt8(ascii: "\\") { skip = true } else if c == UInt8(ascii: "\"") { inText = false } }
      else if c == UInt8(ascii: "\"") { inText = true }
      else if (48...57).contains(before) && (c == UInt8(ascii: ".") || c | 32 == UInt8(ascii: "e")) || before == UInt8(ascii: "-") && c == 48 { return true }
      before = c
    }
    return false
  }

  /// Reads one message. A key we do not know, a null where a key should be missing, or a broken rule is refused.
  public static func read<T: Contracted>(_ type: T.Type, from data: Data) throws -> T {
    let decoder = JSONDecoder()
    let given = try json(from: data)
    let value = try decoder.decode(T.self, from: data)
    guard given.isForAll else { throw ContractError("\(T.self): a number that not every side can count to, or a name that not every side can hold") }
    guard given == (try decoder.decode(JSON.self, from: write(value))) else { throw ContractError("\(T.self): a key or value we do not know") }
    try value.check()
    return value
  }

  public static func read<T: Contracted>(_ type: T.Type, from json: JSON) throws -> T { try read(type, from: write(json)) }

  /// Keys in order, so that the same value always gives the same bytes.
  public static func write(_ value: some Encodable) throws -> Data {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
    return try encoder.encode(value)
  }
}

extension Array: Contracted where Element: Contracted {
  public func check() throws { for item in self { try item.check() } }
}

// MARK: Rules

func need(_ rule: Bool, _ why: @autoclosure () -> String) throws {
  if !rule { throw ContractError(why()) }
}

enum Rule {
  /// One letter is one Unicode code point, as the database counts them.
  static func letters(_ v: String, _ range: ClosedRange<Int>, _ name: String) throws { try need(range.contains(v.unicodeScalars.count), "\(name): \(range.lowerBound) to \(range.upperBound) letters") }
  static func id(_ v: String, _ name: String) throws { try letters(v, 1...80, name) }
  /// The key of a field. Plain letters, so that every language finds the same two keys equal. A column of a file is no such key.
  static func field(_ v: String, _ name: String) throws {
    let letters = v.utf8
    let good = (1...80).contains(letters.count) && (97...122).contains(letters.first!) && letters.allSatisfy { (97...122).contains($0) || (65...90).contains($0) || (48...57).contains($0) || $0 == UInt8(ascii: "_") }
    try need(good, "\(name) is not a key of a field")
  }
  /// The name of a file or of a folder as DOS writes it, in capitals. One name only, never a path, and no device of DOS, also not with an ending.
  static func dosName(_ v: String, _ name: String) throws {
    let parts = v.utf8.split(separator: UInt8(ascii: "."), maxSplits: 1, omittingEmptySubsequences: false)
    let good = zip(parts, [8, 3]).allSatisfy { part, most in
      (1...most).contains(part.count) && part.allSatisfy { (65...90).contains($0) || (48...57).contains($0) || "_$~!#%&@^{}()'-".utf8.contains($0) }
    }
    let base = parts[0], numbered = base.count == 4 && (49...57).contains(base.last!)
    let device = ["CON", "PRN", "AUX", "NUL", "CLOCK$"].contains { base.elementsEqual($0.utf8) } || numbered && ["COM", "LPT"].contains { base.starts(with: $0.utf8) }
    try need(good && !device, "\(name) is not a DOS name in capitals")
  }
  static func text(_ v: String, _ name: String) throws { try need(!v.isEmpty, "\(name) is empty") }
  static func count(_ v: Int?, _ name: String) throws { if let v { try need((0...JSON.largest).contains(v), "\(name) is under 0 or too large") } }
  static func positive(_ v: Int, _ name: String) throws { try need((1...JSON.largest).contains(v), "\(name) is under 1 or too large") }
  static func byte(_ v: Int?) throws { if let v { try need((0...255).contains(v), "not a byte") } }
  /// Plain signs without a space after the scheme, and nothing else is looked at. So every side reads the same addresses.
  static func address(_ v: String, _ schemes: [String], _ name: String) throws {
    let rest = schemes.lazy.compactMap { v.utf8.starts(with: ($0 + "://").utf8) ? v.utf8.dropFirst($0.utf8.count + 3) : nil }.first
    let first = rest?.first.map { (48...57).contains($0) || (65...90).contains($0) || (97...122).contains($0) } ?? false
    try need(first && rest!.allSatisfy { (33...126).contains($0) }, "\(name) is not an address")
  }

  /// Lower case, with a version from 1 to 8 and the usual variant. The same pattern as on every other side.
  static func shop(_ v: String?) throws { if let v { try uuid(v, "shop_id") } }
  static func uuid(_ v: String, _ name: String) throws {
    let good = v.utf8.count == 36 && v.utf8.enumerated().allSatisfy { at, c in
      switch at {
      case 8, 13, 18, 23: c == UInt8(ascii: "-")
      case 14: (UInt8(ascii: "1")...UInt8(ascii: "8")).contains(c)
      case 19: "89ab".utf8.contains(c)
      default: isHex(c)
      }
    }
    try need(good, "\(name) is not a uuid")
  }
  static func sha(_ v: String, _ name: String) throws { try need(v.utf8.count == 64 && v.utf8.allSatisfy { isHex($0) }, "\(name) is not a sha-256 in lower-case hex") }
  static func hex(_ v: String, _ name: String) throws { try need(v.utf8.count % 2 == 0 && v.utf8.allSatisfy { isHex($0) }, "\(name) is not lower-case hex") }
  static func hexes(_ v: [String: String], _ name: String, _ key: (String, String) throws -> Void) throws { for (k, x) in v { try key(k, name); try hex(x, "\(name).\(k)") } }
  static func values(_ v: Vals, _ name: String) throws {
    for key in v.keys { try field(key, name) }
    try named(v, name)
  }
  /// The same by the columns of a file, or by any other name.
  static func named(_ v: Vals, _ name: String) throws {
    try need(v.count <= 64, "\(name): too many of them")
    for (key, value) in v {
      try id(key, name)
      try letters(value, 0...2000, "\(name).\(key)")
    }
  }
  /// Words of the machine for a person, never more than one short line.
  static func reason(_ v: String?) throws { if let v { try letters(v, 0...200, "reason") } }
  static func credential(_ v: String?) throws { if let v { try letters(v, 20...200, "the credential") } }
  static func time(_ v: String, _ name: String) throws { try need(moment(v) != nil, "\(name) is not a time in UTC") }

  private static func isHex(_ c: UInt8) -> Bool { (48...57).contains(c) || (97...102).contains(c) }
}

/// "2027-01-08T20:15:00Z", with up to 9 decimals of a second. Always UTC, and only a day and a time that exist. The same on Android.
public func moment(_ text: String) -> Date? {
  guard let parts = text.wholeMatch(of: /([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(\.[0-9]{1,9})?Z/)?.output else { return nil }
  var utc = Calendar(identifier: .gregorian)
  utc.timeZone = .gmt
  // The calendar of Apple has no year 0 and other leap years before 1582. Every 400 years are alike and have 146,097 days, so a year from 2000 on stands in.
  guard let year = Int(parts.1) else { return nil }
  let day = DateComponents(calendar: utc, year: 2000 + year % 400, month: Int(parts.2), day: Int(parts.3), hour: Int(parts.4), minute: Int(parts.5), second: Int(parts.6))
  guard day.isValidDate, let whole = day.date else { return nil }
  return whole.addingTimeInterval(Double(year / 400 - 5) * 146_097 * 86_400 + (parts.7.flatMap { Double("0" + $0) } ?? 0))
}

/// A key that must be there and may hold null. A missing key is refused.
@propertyWrapper
public struct OrNull<Value: Codable & Sendable>: Codable, Sendable {
  public var wrappedValue: Value?
  public init(wrappedValue: Value?) { self.wrappedValue = wrappedValue }
  public init(from decoder: any Decoder) throws {
    let box = try decoder.singleValueContainer()
    wrappedValue = box.decodeNil() ? nil : try box.decode(Value.self)
  }
  public func encode(to encoder: any Encoder) throws {
    var box = encoder.singleValueContainer()
    if let wrappedValue { try box.encode(wrappedValue) } else { try box.encodeNil() }
  }
}
extension OrNull: Equatable where Value: Equatable {}
