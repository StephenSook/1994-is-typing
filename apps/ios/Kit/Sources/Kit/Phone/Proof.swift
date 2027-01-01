// The one decision about Saved. The form, the list, the lock screen, the history and everything on the disk ask only here.
// The same questions as apps/android/core/src/main/kotlin/typing1994/logic/Proof.kt.
import Foundation

/// What the evidence behind a "saved" is worth.
enum Proof: Sendable {
  /// It is the receipt of this very entry.
  case good
  /// It speaks against the words that were sent. Nobody can say what is in the book.
  case bad
  /// There is none yet: the receipt is not there, it is about something else, or it is from after the book that this phone has seen.
  case open
}

extension JobInSnapshot {
  /// Whose job, which kind, which place, which revision, and every box. `entry` = what this phone sent, nil for a job that is not its own.
  /// `head` = the revision of the book in the picture of now, nil for what is kept and only shown with its time.
  func proof(for entry: Entry?, head: Int? = nil, place: Place = .cloud, form: Form = .sccvCustomer) -> Proof {
    guard let receipt, receipt.jobId == id, receipt.kind == kind, receipt.place == place else { return .open }
    if let entry, entry.id != id || entry.kind != kind { return .bad }
    guard receipt.agrees(with: entry, form) else { return .bad }
    if let head, receipt.rev > head { return .open }
    return .good
  }

  /// What may be believed and kept of a job. Saved without evidence that is good is an open question, and never a success.
  func believed(for entry: Entry?) -> JobInSnapshot {
    // What is said under the number of this entry, but about another kind of job, is no word about it.
    let wrong = unread == nil && entry.map { $0.kind != kind } == true
    guard wrong || state == .saved && proof(for: entry) != .good else { return self }
    var job = self
    job.state = .unsure
    return job
  }
}

/// Nobody signs in on this phone yet: everybody has the credential of a guest. Whoever brings a sign-in brings the role with the form.
private let role = Role.guest

extension ReceiptView {
  /// The same receipt with its lists in one order: the boxes by their keys, the notes by file, key and index. In which order they came says
  /// nothing.
  var inOrder: ReceiptView {
    var receipt = self
    receipt.fields.sort { $0.key < $1.key }
    receipt.hidden.sort()
    receipt.notInIndex?.sort { [$0.file, $0.key, $0.index].lexicographicallyPrecedes([$1.file, $1.key, $1.index]) }
    return receipt
  }
  /// Does it agree with itself and with the form, and with the whole entry that this phone sent? The rules stand in docs/plan/CONTRACT.md, under
  /// "The key of a record in a receipt". `today` = the form as it is now.
  func agrees(with entry: Entry?, _ today: Form = .sccvCustomer) -> Bool {
    if kind == .restore { return entry.map { one in sameAsRev.map(String.init) == one.over && sameAsRev != nil } ?? true }
    guard kind == .add || kind == .edit || kind == .undo else { return true }
    // Without the form of the entry nobody knows which file and which record it was about.
    let form = today
    guard entry.map({ $0.formId == form.id && $0.formVersion == form.version }) ?? true, let file, same(file, form.file) else { return false }
    let rows: Int? = if let rowsBefore, let rowsAfter { rowsAfter - rowsBefore } else { nil }
    if kind == .undo {
      // The record that is gone is named by its key. No box of it belongs here.
      guard let goneRowKey, rows == -1, fields.isEmpty, hidden.isEmpty else { return false }
      return entry.map { one in targetJobId == one.over && one.goneRow.map { same($0, goneRowKey) } == true } ?? true
    }
    let key = form.rowKey.box
    func right(_ line: Line) -> Bool {
      guard let box = form.fields.first(where: { $0.key == line.key }) else { return false }
      if line.key == key { return line.names(changedRowKey, of: kind, form) }
      if box.hiddenFor.contains(role) { return false }
      if kind == .add, let fixed = box.fixed { return line.asked.map { same($0, fixed) } == true && line.allThree(form) }
      return line.proves(form)
    }
    /// A box may be kept from this person only when the form keeps this very role from it, and the one that names the record never is.
    func mayHide(_ name: String) -> Bool { name != key && form.fields.contains { $0.key == name && $0.hiddenFor.contains(role) } }
    // A new record tells of every box. A change tells of one at least, or says that it is about a part that this person cannot see.
    // It says that also when it names a hidden box.
    let there = fields.map(\.key) + hidden
    guard kind == .add ? form.fields.allSatisfy({ there.contains($0.key) }) : restricted == true || hidden.isEmpty && fields.contains(where: { $0.key != key }) else { return false }
    // A box that stands there twice says two things, and nobody can tell which one is in the file.
    guard Set(there).count == there.count, rows == (kind == .add ? 1 : 0) else { return false }
    return fields.allSatisfy(right) && hidden.allSatisfy(mayHide) && (entry.map { isOf($0, form) } ?? true)
  }

  /// What this phone sent needs its whole evidence, unless the box is hidden from this person now.
  private func isOf(_ entry: Entry, _ form: Form) -> Bool {
    guard !entry.send.isEmpty else { return false }
    if entry.kind == .edit { guard let row = entry.row, let changedRowKey, same(row.key, changedRowKey) else { return false } }
    func left(_ key: String) -> Bool { !form.fields.contains { $0.key == key } }
    // A part that this person cannot see is one of the boxes that were sent. Else the receipt is about another change.
    guard restricted != true || entry.send.keys.contains(where: { hidden.contains($0) || left($0) }) else { return false }
    // It was looked at before if this box may be hidden. A box that left the form is not in the receipt of a new record, and nothing names it. In a
    // change it is a part that this person cannot see.
    guard entry.send.allSatisfy({ key, value in
      hidden.contains(key) || (entry.kind == .add || restricted == true) && left(key) || fields.contains { $0.key == key && $0.asked.map { same($0, value) } == true }
    }) else { return false }
    // A change shows what was asked for and nothing else. In a new record the key and a box with a fixed value come from the program and the
    // database, and so does an empty text, because the box was hidden from this person when the entry was taken. What the form hides today says
    // nothing about that time.
    return fields.allSatisfy { box in
      entry.send[box.key] != nil || box.key == form.rowKey.box
        || entry.kind == .add && (form.fields.first { $0.key == box.key }?.fixed != nil || box.asked == "" && box.allThree(form))
    }
  }
}
