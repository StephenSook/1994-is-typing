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

  /// The web counts exactly only up to here, in both directions. Every number of the contract is a whole one.
  static let largest = 9_007_199_254_740_991
  /// False when any number in this value is beyond that.
  var countable: Bool {
    switch self {
    case .number(let v): abs(v) <= Double(Self.largest)
    case .list(let v): v.allSatisfy(\.countable)
    case .object(let v): v.values.allSatisfy(\.countable)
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

  /// Reads one message. A key we do not know, a null where a key should be missing, or a broken rule is refused.
  public static func read<T: Contracted>(_ type: T.Type, from data: Data) throws -> T {
    let decoder = JSONDecoder()
    let value = try decoder.decode(T.self, from: data)
    let given = try decoder.decode(JSON.self, from: data)
    guard given.countable else { throw ContractError("\(T.self): a number that not every side can count to") }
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
  static func id(_ v: String, _ name: String) throws { try need((1...80).contains(v.utf16.count), "\(name): 1 to 80 letters") }
  static func text(_ v: String, _ name: String) throws { try need(!v.isEmpty, "\(name) is empty") }
  static func count(_ v: Int?, _ name: String) throws { if let v { try need((0...JSON.largest).contains(v), "\(name) is under 0 or too large") } }
  static func positive(_ v: Int, _ name: String) throws { try need((1...JSON.largest).contains(v), "\(name) is under 1 or too large") }
  static func byte(_ v: Int) throws { try need((0...255).contains(v), "not a byte") }

  static func uuid(_ v: String, _ name: String) throws {
    let zero = v.allSatisfy { $0 == "0" || $0 == "-" }, full = v.lowercased().allSatisfy { $0 == "f" || $0 == "-" }
    let parts = v.split(separator: "-", omittingEmptySubsequences: false)
    let shaped = parts.map(\.count) == [8, 4, 4, 4, 12] && parts.joined().utf8.allSatisfy { isHex($0, capitals: true) }
    let versioned = shaped && "12345678".contains(parts[2].first!) && "89abAB".contains(parts[3].first!)
    try need(shaped && (versioned || zero || full), "\(name) is not a uuid")
  }
  static func shop(_ v: String?) throws { if let v { try uuid(v, "shop_id") } }
  static func sha(_ v: String, _ name: String) throws { try need(v.utf8.count == 64 && v.utf8.allSatisfy { isHex($0) }, "\(name) is not a sha-256 in lower-case hex") }
  static func hex(_ v: String, _ name: String) throws { try need(v.utf8.count % 2 == 0 && v.utf8.allSatisfy { isHex($0) }, "\(name) is not lower-case hex") }
  static func hexes(_ v: [String: String], _ name: String) throws { for (k, x) in v { try hex(x, "\(name).\(k)") } }
  static func values(_ v: Vals, _ name: String) throws {
    try need(v.count <= 64, "\(name): too many fields")
    for (key, value) in v {
      try id(key, name)
      try need(value.utf16.count <= 2000, "\(name).\(key) is too long")
    }
  }
  static func credential(_ v: String?) throws { if let v { try need((20...200).contains(v.utf16.count), "the credential has the wrong length") } }
  static func time(_ v: String, _ name: String) throws { try need(moment(v) != nil, "\(name) is not a time in UTC") }

  private static func isHex(_ c: UInt8, capitals: Bool = false) -> Bool {
    (48...57).contains(c) || (97...102).contains(c) || (capitals && (65...70).contains(c))
  }
}

/// "2027-01-08T20:15:00Z", with up to 9 decimals of a second. Always UTC, and only a day and a time that exist. The same on Android.
public func moment(_ text: String) -> Date? {
  guard let parts = text.wholeMatch(of: /([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(\.[0-9]{1,9})?Z/)?.output else { return nil }
  var utc = Calendar(identifier: .gregorian)
  utc.timeZone = .gmt
  let day = DateComponents(calendar: utc, year: Int(parts.1), month: Int(parts.2), day: Int(parts.3), hour: Int(parts.4), minute: Int(parts.5), second: Int(parts.6))
  guard day.isValidDate, let whole = day.date else { return nil }
  return whole.addingTimeInterval(parts.7.flatMap { Double("0" + $0) } ?? 0)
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
