// The customer form of SCCV, the program of the guest shop, until the server sends the learned form itself.
// The same choices as apps/web/src/app/programs/sccv.ts.
import Foundation

public struct Program: Sendable, Equatable {
  public var id: String, name: String, year: Int?, yearProof: String
  /// What goes into boxes of a new record that nobody is asked for.
  public var fixed: Vals = [:]
  /// The old program goes by its year, but only when its own files prove that year.
  public var provenYear: Int? { yearProof.trimmed.isEmpty ? nil : year }
  public var called: String { provenYear.map(String.init) ?? name }

  /// From programs/sccv/manifest.json.
  public static let sccv = Program(id: "sccv", name: "S.C.C.V.", year: 1994,
                                   yearProof: "README.md of its repo: \"originalmente em CA-Clipper Summer '87 / DOS (1994)\". 34 of its source files carry a date in 1994 at the top, such as 20/05/94 in CVMTCLI.PRG", fixed: ["group": "N"])
}

extension Form {
  /// programs/sccv/form.json, read from the running program and proven there. A test holds the two files against each other.
  static let sccvFile = Bundle.module.url(forResource: "sccv", withExtension: "json")
  /// Two boxes that nobody is asked for. The number of a new customer is the next free one, and only the machine that types can see it.
  /// S for the savings group opens a second form that no map types yet, so N goes in.
  private static let notAsked: Set<String> = ["code", "group"]

  public static let sccvCustomer: Form = {
    guard let file = sccvFile, let data = try? Data(contentsOf: file), var form = try? Contract.read(Form.self, from: data) else { fatalError("the app has no form") }
    for at in form.fields.indices where notAsked.contains(form.fields[at].key) { form.fields[at].hiddenFor = [.owner, .staff, .guest] }
    return form
  }()

  /// What this person may see. A guest never gets a box that the owner hides.
  public func fields(for role: Role) -> [Field] { fields.filter { !$0.hiddenFor.contains(role) } }
}

extension RecordRow {
  /// Is this still the record that the person opened, only later? Its version went on, and the first words by which the lists call it are the same.
  /// A new record under an old number starts again at version 1, and can have been changed often since. So both are asked, and a no only
  /// means that the person has to open the record again.
  func goesOn(_ before: RecordRow, _ form: Form?) -> Bool {
    guard same(key, before.key), formId == before.formId, rowVersion > before.rowVersion || rowVersion == before.rowVersion && hash == before.hash else { return false }
    guard let called = form?.fields(for: .guest).first(where: { before.values[$0.key]?.trimmed.isEmpty == false }) else { return false }
    return same(values[called.key] ?? "", before.values[called.key] ?? "")
  }
}

extension [Field] {
  /// The boxes that are seen first: four, and every box that must be filled in. The others wait behind "More".
  public var first: [Field] {
    var free = Swift.max(0, 4 - count { $0.box.required })
    return filter { field in
      if field.box.required { return true }
      free -= 1
      return free >= 0
    }
  }
}

extension Field {
  public enum Keys: Sendable { case text, digits, phone, decimal }
  /// Which keys the phone shows for a box. A pattern of digits opens the number pad.
  public var keys: Keys {
    if kind == .number { return (box.number?.places ?? 0) > 0 ? .decimal : .digits }
    if kind == .date { return .digits }
    guard let mask = box.mask, !mask.contains(where: { "AX".contains($0) }) else { return .text }
    return mask.hasPrefix("(") ? .phone : .digits
  }

  private static let yes: [String: (Character, Character)] = [
    "pt": ("S", "N"), "es": ("S", "N"), "it": ("S", "N"), "en": ("Y", "N"), "fr": ("O", "N"), "de": ("J", "N"), "nl": ("J", "N"), "pl": ("T", "N"), "cs": ("A", "N"),
  ]
  /// True or false when the two choices of a box are yes and no in the old program's language.
  public func means(_ choice: String, in form: Form) -> Bool? {
    guard let pair = Self.yes[String(form.oldLanguage.prefix(2))], let choices = box.choices, choices.count == 2,
          Set(choices.compactMap { $0.uppercased().first }) == [pair.0, pair.1] else { return nil }
    return choice.uppercased().first == pair.0
  }
}

extension Reader {
  /// Day, month and year in the order of the person's own region.
  public static func here(_ locale: Locale = .current) -> Reader {
    let pattern = DateFormatter.dateFormat(fromTemplate: "yMd", options: 0, locale: locale) ?? ""
    let order = pattern.reduce(into: "") { if "dMy".contains($1), !$0.contains($1.lowercased()) { $0 += $1.lowercased() } }
    return Reader(order: DateRule.Order(rawValue: order) ?? .dmy, locale: locale)
  }
  public func example(day: Int, month: Int, year: Int) -> String {
    (order ?? .dmy).rawValue.map { $0 == "y" ? String(year) : String(format: "%02d", $0 == "d" ? day : month) }.joined(separator: "/")
  }
}

/// A number pad has no slash. So the app puts it in while the person types, and never when they take letters away.
public func dateTyped(before: String, now: String, order: DateRule.Order) -> String {
  if now.count < before.count || now.contains(where: { !("0"..."9").contains($0) && $0 != "/" }) { return now }
  let sizes = order.rawValue.map { $0 == "y" ? 4 : 2 }
  let given = now.split(separator: "/", omittingEmptySubsequences: false)
  if given.count > 1, given.prefix(2).enumerated().contains(where: { $1.count < sizes[$0] }) { return now }
  var digits = Substring(now.filter { $0 != "/" }), parts: [Substring] = []
  for size in sizes where !digits.isEmpty {
    parts.append(digits.prefix(size))
    digits = digits.dropFirst(size)
  }
  let full = !parts.isEmpty && parts.count < 3 && parts.last!.count == sizes[parts.count - 1]
  // A digit too many stays where the person put it. The rule for the box says what is wrong.
  return parts.joined(separator: "/") + digits + (full ? "/" : "")
}

/// The same day in the order of another language. What is not a whole date yet stays as it is, and the check of the box speaks about it.
public func dateTurned(_ text: String, from old: DateRule.Order?, to new: DateRule.Order?) -> String {
  guard let old, let new, old != new else { return text }
  let parts = text.trimmed.split(separator: /[^0-9]+/, omittingEmptySubsequences: false)
  guard parts.count == 3, !parts.contains(where: \.isEmpty) else { return text }
  let of = Dictionary(uniqueKeysWithValues: zip(old.rawValue, parts))
  return new.rawValue.map { String(of[$0]!) }.joined(separator: "/")
}

/// The boxes of a record as this person reads them: every date in the order of their language, and not in the one of the old program.
func asRead(_ record: RecordRow, _ form: Form, for order: DateRule.Order?) -> Vals {
  var words = record.values
  for field in form.fields where field.kind == .date { words[field.key] = words[field.key].map { dateTurned($0, from: field.box.date?.order, to: order) } }
  return words
}
/// Is this another word than the one in the record? Two dates are the same when they are the same day, however they are written.
func differs(_ typed: String, _ field: Field, of record: RecordRow, _ form: Form, _ reader: Reader) -> Bool {
  if same(typed, asRead(record, form, for: reader.order)[field.key] ?? "") { return false }
  guard field.kind == .date, let now = check(field, form.text, typed, reader).send, !now.isEmpty else { return true }
  return check(field, form.text, record.values[field.key] ?? "", Reader(order: field.box.date?.order, locale: reader.locale)).send != now
}

/// Digits of any script as 0 to 9. A Persian or an Arabic keyboard has its own, and the old program does not know them.
public func latinDigits(_ text: String) -> String {
  String(String.UnicodeScalarView(text.unicodeScalars.map { c in
    guard c.properties.numericType == .decimal, let n = c.properties.numericValue else { return c }
    return Unicode.Scalar(UInt8(48 + Int(n)))
  }))
}

/// Invented people for "Use an example". Every name starts with "Sample", every phone number is a 555 number.
/// They are typed for real, as any other entry.
public enum Example {
  private static let people: [Vals] = [
    ["name": "Sample, Maria", "address": "12 Rua do Exemplo", "city": "Campinas", "phone": "00195550101", "postcode": "13010-000", "state": "SP", "rg": "111.222.333-4", "cic": "11122233344-000", "birthday": "1961-03-14"],
    ["name": "Sample, Jo\u{e3}o", "address": "8 Rua da Amostra", "city": "Curitiba", "phone": "00415550102", "postcode": "80010-000", "state": "PR", "rg": "222.333.444-5", "cic": "22233344455-000", "birthday": "1958-11-02"],
    ["name": "Sample, Celina", "address": "40 Rua do Modelo", "city": "Recife", "phone": "00815550103", "postcode": "50010-000", "state": "PE", "rg": "333.444.555-6", "cic": "33344455566-000", "birthday": "1970-07-21"],
  ]

  /// One whole example for any learned form. A person who does not fit a box gives way to a plain word that does.
  public static func values(_ form: Form, _ fields: [Field], turn: Int, _ reader: Reader) -> Vals {
    let person = people[turn % people.count]
    func ordered(_ iso: String) -> String {
      let p = iso.split(separator: "-").compactMap { Int($0) }
      return reader.example(day: p[2], month: p[1], year: p[0])
    }
    var out: Vals = [:]
    for field in fields {
      let own = person[field.key].map { field.kind == .date ? ordered($0) : $0 }
      let plain: String = if let choices = field.box.choices { choices.last! }
        else if field.kind == .date { ordered("1994-05-16") }
        else if field.kind == .number { "10" }
        else if let mask = field.box.mask { String(mask.filter { "9AX".contains($0) }.map { $0 == "9" ? "5" : "S" }) }
        else { String("Sample".prefix(field.box.maxBytes)) }
      out[field.key] = [own, plain].compactMap { $0 }.first { check(field, form.text, $0, reader).problems.isEmpty }
    }
    return out
  }
}
