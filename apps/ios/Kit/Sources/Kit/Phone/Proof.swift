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
  func proof(for entry: Entry?, head: Int? = nil, place: Place = .cloud) -> Proof {
    guard let receipt, receipt.jobId == id, receipt.kind == kind, receipt.place == place else { return .open }
    if let entry, entry.id != id || entry.kind != kind { return .bad }
    guard receipt.agrees(with: entry) else { return .bad }
    if let head, receipt.rev > head { return .open }
    return .good
  }

  /// What may be believed and kept of a job. Saved without evidence that is good is an open question, and never a success.
  func believed(for entry: Entry?) -> JobInSnapshot {
    // "Undone" under the number of this entry, but about another kind of job, is no word about it.
    let wrong = state == .undone && entry.map { $0.kind != kind } == true
    guard wrong || state == .saved && proof(for: entry) != .good else { return self }
    var job = self
    job.state = .unsure
    return job
  }
}

extension ReceiptView {
  /// Does it agree with itself, and with the whole entry that this phone sent? The rules stand in docs/plan/CONTRACT.md, under
  /// "The key of a record in a receipt".
  func agrees(with entry: Entry?) -> Bool {
    if kind == .undo { return entry.map(takesBack) ?? true }
    guard kind == .add || kind == .edit else { return true }
    let form = entry.map(Form.of) ?? .sccvCustomer
    if ReceiptChecks(self, form).rowsRight == false { return false }
    // A box that stands there twice says two things, and nobody can tell which one is in the file.
    guard Set(fields.map(\.key)).count == fields.count else { return false }
    let key = form?.rowKey.box
    if kind == .add, let form, let key, form.rowKey.picked, !fields.contains(where: { $0.key == key }) { return false }
    // For this role some boxes can be taken out. What is left must not speak against itself, and a box that was sent is never one of them.
    guard hidden || !fields.isEmpty, fields.allSatisfy({ box in
      if let form, box.key == key { box.names(changedRowKey, of: kind, form) } else { hidden ? !box.contradicts(form) : box.proves(form) }
    }) else { return false }
    return entry.map { isOf($0, form) } ?? true
  }

  private func isOf(_ entry: Entry, _ form: Form?) -> Bool {
    // Without the form of the entry nobody knows which file and which record it was about.
    guard let form, let file, same(file, form.file), !entry.send.isEmpty, let changedRowKey else { return false }
    func holds(_ key: String, _ value: String) -> Bool { fields.contains { $0.key == key && $0.asked.map { same($0, value) } == true && $0.proves(form) } }
    func isHidden(_ key: String) -> Bool { hidden && fields.allSatisfy { $0.key != key || ($0.asked == nil && $0.shown == nil && $0.found == nil) } }
    guard entry.send.allSatisfy(holds) else { return false }
    if entry.kind == .edit { return entry.row.map { same($0.key, changedRowKey) } ?? false }
    if let box = form.rowKey.box, !form.rowKey.picked, entry.send[box].map({ same($0, changedRowKey) }) != true { return false }
    // In a new record the database fills the boxes with a fixed value, and any other box was filled by nobody that we know of.
    return form.fields.allSatisfy { box in box.fixed.map { holds(box.key, $0) } ?? true || isHidden(box.key) }
      && fields.allSatisfy { box in entry.send[box.key] != nil || form.fields.first { $0.key == box.key }?.fixed != nil || form.picks(box.key) || isHidden(box.key) }
  }

  /// Undone is said of this wish only when the right entry and the right record are gone, and one row less is there.
  private func takesBack(_ entry: Entry) -> Bool {
    guard let form = Form.of(entry), let file, same(file, form.file), let targetJobId, targetJobId == entry.over, let goneRowKey, let gone = entry.goneRow, same(goneRowKey, gone),
          let rowsBefore, let rowsAfter else { return false }
    return rowsAfter == rowsBefore - 1
  }
}
