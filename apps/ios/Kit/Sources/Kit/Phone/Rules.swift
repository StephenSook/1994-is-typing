// What a person typed, held against the rules of the old box. The same answers as apps/web/src/phone/rules.ts.
import Foundation

/// How this person writes dates and numbers.
public struct Reader: Sendable, Equatable {
  public var order: DateRule.Order?, locale: Locale, allowMinus: Bool
  public init(order: DateRule.Order? = nil, locale: Locale = Locale(identifier: "en"), allowMinus: Bool = false) {
    (self.order, self.locale, self.allowMinus) = (order, locale, allowMinus)
  }
}

public enum Problem: Sendable, Equatable {
  case required, mask, choice, date, century, number, minus, places, unsupported
  /// `at` counts letters from 0.
  case letter(at: Int, String)
  case length(bytes: Int, limit: Int)
}

public struct Checked: Sendable, Equatable {
  /// What goes to the old program, or nil when something has to be fixed first.
  public var send: String?
  /// How the old program will write it.
  public var shown: String
  public var problems: [Problem]
}

public func check(_ field: Field, _ text: TextRule, _ raw: String, _ reader: Reader = Reader()) -> Checked {
  let box = field.box
  var problems: [Problem] = []
  if raw.trimmed.isEmpty {
    if box.required { problems.append(.required) }
    return Checked(send: problems.isEmpty ? "" : nil, shown: "", problems: problems)
  }
  func capital(_ s: String) -> String { box.letters == .capitals ? s.uppercased() : s }
  var value = capital(raw), shown = value
  var formatted = false

  if field.kind == .date || field.kind == .number {
    switch field.kind == .date ? dateValue(raw, box.date, reader) : numberValue(raw, box.number, reader, box.mask) {
    case .success(let made): (value, shown, formatted) = (made.value, made.shown, true)
    case .failure(let problem): problems.append(problem.problem)
    }
  } else if let mask = box.mask, !mask.contains("X") {
    // The program prints the marks of a pattern itself. So a number may be written with its own marks or spaces.
    value = value.onlyLetters
  }
  if (field.kind == .choice || box.choices != nil) && !(box.choices ?? []).contains(where: { same($0, value) }) { problems.append(.choice) }

  let plain = [text.input, text.screen, text.storage].contains { $0.proof == .none }
  let proven = Set(text.provenLetters.unicodeScalars)
  func fits(_ c: Unicode.Scalar) -> Bool { (!plain || c.isPlain) && proven.contains(c) }
  for (at, letter) in (formatted ? value : raw).unicodeScalars.enumerated() {
    if !capital(String(letter)).unicodeScalars.allSatisfy(fits) { problems.append(.letter(at: at, String(letter))) }
  }
  // Each approved DOS table entry is one byte. The marks of a pattern are printed by the program.
  let bytes = value.unicodeScalars.count
  if bytes > box.maxBytes { problems.append(.length(bytes: bytes, limit: box.maxBytes)) }
  if let mask = box.mask {
    if let preview = field.kind == .number ? fromRight(value, mask) : masked(value, mask, formatted) {
      if field.kind != .date { shown = preview }
    } else { problems.append(.mask) }
  }
  return Checked(send: problems.isEmpty ? value : nil, shown: shown, problems: problems)
}

private struct Made { var value: String, shown: String }
private struct Wrong: Error {
  let problem: Problem
  init(_ problem: Problem) { self.problem = problem }
}

private func numberValue(_ written: String, _ rule: NumberRule?, _ reader: Reader, _ mask: String?) -> Result<Made, Wrong> {
  guard let rule, rule.stored == "dbf-N" else { return .failure(Wrong(.unsupported)) }
  // The program prints the marks of a pattern itself, so they may be written or left out.
  let raw = mask != nil && rule.places == 0 ? written.onlyLetters : written
  if raw.hasPrefix("-"), !reader.allowMinus { return .failure(Wrong(.minus)) }
  guard let match = raw.wholeMatch(of: /(-?[0-9]+)(?:([.,])([0-9]+))?/) else { return .failure(Wrong(.number)) }
  let fraction = String(match.3 ?? "")
  // Three digits after the other mark can be thousands, so the person has to say what they mean.
  if fraction.count == 3, match.2.map(String.init) != rule.decimal { return .failure(Wrong(.number)) }
  if fraction.count > rule.places { return .failure(Wrong(.places)) }
  // No way through a floating point number, also for a long balance.
  // A number in the old file has no zeros in front.
  let value = match.1.replacing(/^(-?)0+(?=[0-9])/) { $0.1 } + (rule.places > 0 ? rule.decimal + fraction.padding(toLength: rule.places, withPad: "0", startingAt: 0) : "")
  return .success(Made(value: String(value), shown: String(value)))
}

private func dateValue(_ raw: String, _ rule: DateRule?, _ reader: Reader) -> Result<Made, Wrong> {
  guard let rule else { return .failure(Wrong(.unsupported)) }
  let parts = raw.split(omittingEmptySubsequences: false) { "./-".contains($0) }.map(String.init)
  let order = Array((reader.order ?? rule.order).rawValue)
  guard parts.count == 3 else { return .failure(Wrong(.date)) }
  func part(_ letter: Character) -> String { parts[order.firstIndex(of: letter)!] }
  let (d, m, y) = (part("d"), part("m"), part("y"))
  func digits(_ s: String, _ sizes: Set<Int>) -> Bool { sizes.contains(s.utf8.count) && s.utf8.allSatisfy { (48...57).contains($0) } }
  guard digits(y, [2, 4]), digits(m, [1, 2]), digits(d, [1, 2]), var year = Int(y), let month = Int(m), let day = Int(d) else { return .failure(Wrong(.date)) }
  if y.count == 2 || rule.yearDigits == 2 {
    guard let start = rule.century?.from else { return .failure(Wrong(.century)) }
    let resolved = start + ((year - start) % 100 + 100) % 100
    if y.count == 4, year != resolved { return .failure(Wrong(.century)) }
    year = resolved
  }
  guard (1...9999).contains(year) else { return .failure(Wrong(.date)) }
  let kind: Calendar.Identifier = switch rule.calendar {
  case .gregory: .gregorian
  case .persian: .persian
  case .buddhist: .buddhist
  }
  var calendar = Calendar(identifier: kind)
  calendar.timeZone = .gmt
  let asked = DateComponents(year: year, month: month, day: day)
  guard let date = calendar.date(from: asked), calendar.dateComponents([.year, .month, .day], from: date) == asked else { return .failure(Wrong(.date)) }
  let word = DateFormatter()
  word.locale = reader.locale
  word.calendar = calendar
  word.timeZone = .gmt
  word.dateFormat = "LLL"
  func two(_ s: String) -> String { s.count == 1 ? "0" + s : s }
  let long = String(repeating: "0", count: 4 - String(year).count) + String(year)
  let values: [Character: String] = ["d": two(d), "m": two(m), "y": String(long.suffix(rule.yearDigits))]
  return .success(Made(value: rule.order.rawValue.map { values[$0]! }.joined(separator: "/"), shown: "\(day) \(word.string(from: date)) \(year)"))
}

/// A number stands at the right end of its pattern.
private func fromRight(_ digits: String, _ pattern: String) -> String? {
  var left = Array(digits), shown: [Character] = []
  for slot in pattern.reversed() where !left.isEmpty { shown.append(slot == "9" || left.last == slot ? left.removeLast() : slot) }
  return left.isEmpty ? String(shown.reversed()) : nil
}

private func masked(_ value: String, _ pattern: String, _ formatted: Bool) -> String? {
  let letters = Array(value.unicodeScalars)
  var at = 0, shown = String.UnicodeScalarView(), marks = String.UnicodeScalarView()
  for slot in pattern.unicodeScalars {
    if !"9AX".unicodeScalars.contains(slot) {
      marks.append(slot)
      if formatted, at < letters.count, letters[at] == slot { at += 1 }
      continue
    }
    if at == letters.count { return String(shown) }
    let c = letters[at]
    at += 1
    if (slot == "9" && !c.isDigit) || (slot == "A" && !c.isLetter) { return nil }
    shown += marks
    shown.append(c)
    marks = String.UnicodeScalarView()
  }
  return at == letters.count ? String(shown + marks) : nil
}

extension Unicode.Scalar {
  var isDigit: Bool { ("0"..."9").contains(self) }
  var isPlain: Bool { isDigit || ("a"..."z").contains(self) || ("A"..."Z").contains(self) || self == " " }
  public var isLetter: Bool {
    switch properties.generalCategory {
    case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter: true
    default: false
    }
  }
  public var isNumber: Bool {
    switch properties.generalCategory {
    case .decimalNumber, .letterNumber, .otherNumber: true
    default: false
    }
  }
  var isMark: Bool {
    switch properties.generalCategory {
    case .nonspacingMark, .spacingMark, .enclosingMark: true
    default: false
    }
  }
}
extension String {
  /// Letters and digits, as the old pattern keeps them.
  var onlyLetters: String { String(String.UnicodeScalarView(unicodeScalars.filter { $0.isLetter || $0.isNumber })) }
  var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}
