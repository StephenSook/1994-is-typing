// Letters on the way from the phone to 1994: what to offer for one that cannot fit, and how much of a word has arrived.
import Foundation

private let twins: [String: String] = [
  "\u{142}": "l", "\u{141}": "L", "\u{f8}": "o", "\u{d8}": "O", "\u{111}": "d", "\u{110}": "D", "\u{df}": "ss", "\u{e6}": "ae", "\u{c6}": "AE",
  "\u{153}": "oe", "\u{152}": "OE", "\u{131}": "i", "\u{2019}": "'", "\u{2018}": "'", "\u{2013}": "-", "\u{2014}": "-",
]

/// A plain letter to offer in place of one that this box cannot take. The person still chooses. Only one that the box takes: not every old
/// program takes every plain letter.
public func twin(of letter: String, in field: Field, _ text: TextRule) -> String? {
  guard field.kind == .text, let twin = plainTwin(of: letter) else { return nil }
  return check(field, text, twin).problems.contains { if case .letter = $0 { true } else { false } } ? nil : twin
}
private func plainTwin(of letter: String) -> String? {
  if let twin = twins[letter] { return twin }
  let plain = letter.withoutMarks
  return !same(plain, letter) && !plain.isEmpty && plain.utf8.allSatisfy { (0x20...0x7e).contains($0) } ? plain : nil
}

public func replace(at place: Int, in value: String, by letter: String) -> String {
  var letters = Array(value.unicodeScalars)
  guard letters.indices.contains(place) else { return value }
  letters.replaceSubrange(place...place, with: letter.unicodeScalars)
  return String(String.UnicodeScalarView(letters))
}

extension String {
  var withoutMarks: String { String(String.UnicodeScalarView(decomposedStringWithCanonicalMapping.unicodeScalars.filter { !$0.isMark })) }
}

/// What the old program holds in this box up to its own cursor, or the whole box when the cursor has left it.
public func typedSoFar(_ screen: ScreenState, _ table: LetterTable, at: [Int]) -> String {
  let (row, col, length) = (at[0], at[1], at[2])
  guard row < screen.rows, col + length <= screen.cols else { return "" }
  let text = screen.cells[row * screen.cols + col..<row * screen.cols + col + length].map { table.letters[Int($0)] ?? " " }
  if screen.row == row, (col...col + length).contains(screen.col) { return text.prefix(screen.col - col).joined() }
  let end = text.lastIndex { $0 != " " && $0 != "\u{a0}" && $0 != "\0" } ?? -1
  return text[...end].joined()
}

/// The part of the phone's word that the old program does not have yet.
/// Marks that the old box prints by itself, such as "(" or "-", are not letters of the person's word.
public func stillToCome(_ mine: String, typed: String) -> String {
  let letters = Array(mine.unicodeScalars)
  func counts(_ c: Unicode.Scalar) -> Bool { c.isLetter || c.isNumber }
  func plain(_ c: Unicode.Scalar) -> String { String(c).withoutMarks.uppercased() }
  var at = 0
  for old in typed.unicodeScalars {
    if counts(old) {
      if let found = letters.indices.first(where: { $0 >= at && counts(letters[$0]) && plain(letters[$0]) == plain(old) }) { at = found + 1 }
    } else if at < letters.count, !counts(letters[at]) { at += 1 }
  }
  return String(String.UnicodeScalarView(letters[at...]))
}

// MARK: The receipt

/// Is that the same as what was asked for in this box? Letters and signs count. Only what the form itself says about the box is allowed
/// for: spaces at the end, the signs of its pattern, and zeros in front of a number.
func agrees(_ asked: String, _ other: String, _ field: Field?) -> Bool {
  if same(asked, other) { return true }
  guard let field else { return false }
  func plain(_ s: String) -> String {
    var s = field.box.readBack == .same ? s : unfilled(s)
    // An empty box shows its pattern with spaces in it, so the fill goes once more.
    if field.box.readBack == .masked, let mask = field.box.mask, !mask.isEmpty { s = unfilled(unmasked(s, mask, fromRight: field.kind == .number)) }
    guard field.kind == .number, field.box.number != nil else { return s }
    s = String(s.drop { $0 == " " })
    return String(s.replacing(/^(-?)0+(?=[0-9])/) { $0.1 })
  }
  return same(plain(asked), plain(other))
}
/// A space with a loose accent on it is no space, so this goes by scalars.
private func unfilled(_ s: String) -> String {
  var letters = s.unicodeScalars
  while letters.last == " " { letters.removeLast() }
  return String(letters)
}
/// The letters without the signs that the pattern of the box puts between them. A sign anywhere else is one of the letters.
private func unmasked(_ shown: String, _ mask: String, fromRight: Bool) -> String {
  let slots = Array(fromRight ? String(mask.reversed()) : mask), letters = Array(fromRight ? String(shown.reversed()) : shown)
  var out: [Character] = [], at = 0
  for slot in slots where at < letters.count {
    if "9AX".contains(slot) { out.append(letters[at]); at += 1 } else if letters[at] == slot { at += 1 }
  }
  out += letters[at...]
  return String(fromRight ? out.reversed() : out)
}

/// The checks behind Saved, from the receipt and nothing else.
public struct ReceiptChecks: Sendable, Equatable {
  public var shown: Int, seen: Int, hidden: Int, found: Int, total: Int
  /// Boxes that are right in the file, and on the screen where the screen can show them.
  public var right: Int
  /// nil when the receipt has no count of the rows, and for everything that is no entry somebody typed: no rule says how many rows an undo takes out.
  public var rowsRight: Bool?
  /// Somebody typed it. So the rows have a rule, and each box has something to show.
  public var typed: Bool
  /// Is there anything to show behind Saved?
  public var tells: Bool
  public var screenRight: Bool { shown == seen && total > 0 }
  public var fileRight: Bool { found == total && total > 0 }

  public init(_ receipt: ReceiptView, _ form: Form? = .sccvCustomer) {
    // One more row after an add, one less after an undo, and the same after a change. The old screen hides some letters. Such a box is counted apart, never as right and never as wrong.
    let visible = receipt.fields.filter { $0.notSeenOnScreen != true }
    shown = visible.count { $0.shownRight(form) }
    seen = visible.count
    hidden = receipt.fields.count - visible.count
    found = receipt.fields.count { $0.foundRight(form) }
    total = receipt.fields.count
    right = receipt.fields.count { $0.proves(form) }
    typed = receipt.kind == .add || receipt.kind == .edit
    tells = typed || total > 0
    if let before = receipt.rowsBefore, let after = receipt.rowsAfter { rowsRight = after - before == (receipt.kind == .add ? 1 : receipt.kind == .undo ? -1 : 0) }
  }
}

extension ReceiptView.Line {
  private func field(_ form: Form?) -> Field? { form?.fields.first { $0.key == key } }
  /// A number as the program counts its records: digits, no zero in front, and it fits the column.
  private func isNumber(_ text: String, _ form: Form?) -> Bool {
    text.utf8.allSatisfy { (48...57).contains($0) } && !text.isEmpty && !text.hasPrefix("0") && text.utf8.count <= field(form)?.box.maxBytes ?? 0
  }
  /// What has to stand in the box. Nobody asks for the number that the program picks, so there the file says which one it is.
  private func wanted(_ form: Form?) -> String? { asked ?? found.flatMap { form?.picks(key) == true && isNumber($0, form) ? $0 : nil } }
  func shownRight(_ form: Form?) -> Bool {
    guard let wanted = wanted(form), let shown else { return false }
    return form?.picks(key) == true ? same(shown, wanted) : Kit.agrees(wanted, shown, field(form))
  }
  /// The file holds the very same text. The marks and the zeros that the form allows are only there on the screen.
  func foundRight(_ form: Form?) -> Bool { if let wanted = wanted(form), let found { same(wanted, found) } else { false } }
  /// The box with the key names the record that changed, in the file and on the screen. Nothing may be hidden here.
  func names(_ record: String?, of kind: JobKind, _ form: Form) -> Bool {
    guard notSeenOnScreen != true, let found, let record, same(found, record) else { return false }
    guard form.rowKey.picked else {
      var box = self
      box.asked = asked ?? found
      return box.proves(form)
    }
    guard let shown, same(shown, found) else { return false }
    return asked.map { kind == .edit && same($0, found) } ?? isNumber(found, form)
  }
  /// The whole evidence for one box.
  /// Where the screen cannot show the box, `shown` may be missing, but it may never say something else.
  func proves(_ form: Form?) -> Bool { notSeenOnScreen == true ? foundRight(form) && shown == nil : allThree(form) }
  /// All three values are there and agree. Nothing is excused.
  func allThree(_ form: Form?) -> Bool { foundRight(form) && shownRight(form) }
}

extension Form {
  /// The program picks the key of a new record, so nobody is asked for this box.
  func picks(_ key: String) -> Bool { rowKey.picked && rowKey.box == key }
  /// The rules of the boxes that an entry was written for. Without them only the very same letters agree.
  static func of(_ entry: Entry) -> Form? { sccvCustomer.id == entry.formId && sccvCustomer.version == entry.formVersion ? sccvCustomer : nil }
}
