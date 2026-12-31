// The customer form of SCCV, the program of the guest shop, until the server sends the learned form itself.
// A copy of apps/web/src/app/programs/sccv.ts. A test holds the two against each other.
import Foundation

public struct Program: Sendable, Equatable {
  public var id: String, name: String, year: Int?, yearProof: String
  /// The old program goes by its year, but only when its own files prove that year.
  public var provenYear: Int? { yearProof.trimmed.isEmpty ? nil : year }
  public var called: String { provenYear.map(String.init) ?? name }

  /// The year stands in the program's own files, which are dated May 1994.
  public static let sccv = Program(id: "sccv", name: "SCCV", year: 1994, yearProof: "SCCV.EXE, May 1994")
}

extension Form {
  private static let sccvLetters = LetterMap(table: "cp860", tableSha: "cf961b1029250876923555e4c303325a84da68c667b8d7c20ce1a3c583678620",
                                             proof: .words, evidenceId: "docs/spikes/2a.md", order: .logical, shaped: false)

  /// Every place, length, pattern and column was read from the running program and from its file in spike 2a.
  public static let sccvCustomer: Form = {
    func box(_ key: String, _ label: String, _ oldLabel: String, _ at: [Int], _ column: String, _ kind: Field.Kind = .text,
             required: Bool = false, mask: String? = nil, date: DateRule? = nil, choices: [String]? = nil) -> Field {
      Field(key: key, label: label, oldLabel: oldLabel, hint: nil, kind: kind,
            box: BoxRule(key: key, screen: "customer", at: at, column: column, required: required, maxBytes: at[2], letters: .capitals,
                         date: date, number: nil, choices: choices, mask: mask, readBack: mask == nil ? .trimmed : .masked), hiddenFor: [])
    }
    return Form(
      id: "customer", programId: "sccv", version: 1, name: "New customer", oldLanguage: "pt",
      text: TextRule(input: sccvLetters, screen: sccvLetters, storage: sccvLetters, keyboard: "us 860", fontSha: nil,
                     provenLetters: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,;:/-+*#%&()'\"!?@_=\u{c7}\u{c3}\u{d5}\u{c1}\u{c9}\u{cd}\u{d3}\u{da}\u{c2}\u{ca}\u{d4}\u{c0}\u{dc}\u{e7}\u{e3}\u{f5}\u{e1}\u{e9}\u{ed}\u{f3}\u{fa}\u{e2}\u{ea}\u{f4}\u{e0}\u{fc}"),
      fields: [
        box("name", "Name", "Nome", [9, 22, 35], "NOMCLI", required: true),
        box("address", "Address", "Endereco", [10, 22, 45], "ENDCLI"),
        box("city", "City", "Cidade", [11, 22, 20], "CIDCLI"),
        box("phone", "Phone", "Telefone", [14, 22, 14], "TELCLI", mask: "(9999)999-9999"),
        box("postcode", "Postcode", "CEP", [12, 22, 9], "CEPCLI", mask: "99999-999"),
        box("state", "State", "U.F.", [13, 22, 2], "UFCLI", mask: "AA"),
        box("id", "ID card", "R.G.", [15, 22, 13], "RGCLI", mask: "999.999.999-9"),
        box("tax", "Tax number", "CIC", [16, 22, 15], "CICCLI", mask: "99999999999-999"),
        box("birthday", "Birthday", "Nascimento", [17, 22, 8], "NASCLI", .date, mask: "99/99/99",
            date: DateRule(order: .dmy, yearDigits: 2, century: .init(from: 1900, evidenceId: "docs/spikes/2a.md"), calendar: .gregory)),
        box("group", "Savings group", "Participa de Consorcio", [16, 64, 1], "CONSOR", .choice, choices: ["S", "N"]),
      ])
  }()

  /// What this person may see. A guest never gets a box that the owner hides.
  public func fields(for role: Role) -> [Field] { fields.filter { !$0.hiddenFor.contains(role) } }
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
    if kind == .number { return .decimal }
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
  return parts.joined(separator: "/") + (full ? "/" : "")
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
    ["name": "Sample, Maria", "address": "12 Rua do Exemplo", "city": "Campinas", "phone": "00195550101", "postcode": "13010-000", "state": "SP", "id": "111.222.333-4", "tax": "11122233344-000", "birthday": "1961-03-14"],
    ["name": "Sample, Jo\u{e3}o", "address": "8 Rua da Amostra", "city": "Curitiba", "phone": "00415550102", "postcode": "80010-000", "state": "PR", "id": "222.333.444-5", "tax": "22233344455-000", "birthday": "1958-11-02"],
    ["name": "Sample, Celina", "address": "40 Rua do Modelo", "city": "Recife", "phone": "00815550103", "postcode": "50010-000", "state": "PE", "id": "333.444.555-6", "tax": "33344455566-000", "birthday": "1970-07-21"],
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
