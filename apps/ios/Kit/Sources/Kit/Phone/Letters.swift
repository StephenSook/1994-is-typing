// Letters on the way from the phone to 1994: what to offer for one that cannot fit, and how much of a word has arrived.
import Foundation

private let twins: [String: String] = [
  "\u{142}": "l", "\u{141}": "L", "\u{f8}": "o", "\u{d8}": "O", "\u{111}": "d", "\u{110}": "D", "\u{df}": "ss", "\u{e6}": "ae", "\u{c6}": "AE",
  "\u{153}": "oe", "\u{152}": "OE", "\u{131}": "i", "\u{2019}": "'", "\u{2018}": "'", "\u{2013}": "-", "\u{2014}": "-",
]

/// A plain letter to offer in place of one that the old program does not have. The person still chooses.
public func twin(of letter: String) -> String? {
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

/// The checks behind Saved, from the receipt and nothing else.
public struct ReceiptChecks: Sendable, Equatable {
  public var shown: Int, seen: Int, hidden: Int, found: Int, total: Int
  /// nil when the receipt has no count of the rows.
  public var rowsRight: Bool?
  public var screenRight: Bool { shown == seen && total > 0 }
  public var fileRight: Bool { found == total && total > 0 }

  public init(_ receipt: ReceiptView) {
    // The old screen hides some letters. Such a box is counted apart, never as right and never as wrong.
    let visible = receipt.fields.filter { $0.notSeenOnScreen != true }
    shown = visible.count(where: \.shownRight)
    seen = visible.count
    hidden = receipt.fields.count - visible.count
    found = receipt.fields.count(where: \.foundRight)
    total = receipt.fields.count
    if let before = receipt.rowsBefore, let after = receipt.rowsAfter { rowsRight = after - before == (receipt.kind == .add ? 1 : 0) }
  }
}

extension ReceiptView.Line {
  /// On the old screen the box has its own signs between the letters, so only letters and digits count.
  var shownRight: Bool {
    func letters(_ s: String) -> String { String(String.UnicodeScalarView(s.unicodeScalars.filter { $0.isLetter || $0.isNumber })) }
    guard let asked, let shown else { return false }
    return same(letters(asked), letters(shown))
  }
  var foundRight: Bool { if let asked, let found { same(asked, found) } else { false } }
}

extension ReceiptView {
  /// Does the evidence agree with itself, and with the entry that this phone sent? Boxes that the machine filled by itself may stand there too.
  func agrees(with entry: Entry?) -> Bool {
    guard kind == .add || kind == .edit else { return true }
    if ReceiptChecks(self).rowsRight == false { return false }
    // For this role some boxes were taken out. What is left must not speak against it.
    if hidden { return fields.allSatisfy { $0.asked == nil || $0.found == nil || $0.foundRight } }
    guard !fields.isEmpty, fields.allSatisfy({ $0.foundRight && ($0.notSeenOnScreen == true || $0.shownRight) }) else { return false }
    guard let entry else { return true }
    return entry.kind == kind && entry.send.allSatisfy { key, value in fields.contains { $0.key == key && $0.asked.map { same($0, value) } == true } }
  }
}

extension JobInSnapshot {
  /// What may be believed of a job. Saved without evidence that agrees is an open question, and never a success.
  func believed(for entry: Entry?) -> JobInSnapshot {
    guard state == .saved, let receipt, !receipt.agrees(with: entry) else { return self }
    var job = self
    job.state = .unsure
    return job
  }
}
