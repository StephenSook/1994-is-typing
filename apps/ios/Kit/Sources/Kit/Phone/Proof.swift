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
    guard state == .saved, proof(for: entry) != .good else { return self }
    var job = self
    job.state = .unsure
    return job
  }
}

extension ReceiptView {
  /// Do its boxes agree with themselves, and with the entry that this phone sent? Boxes that the machine filled by itself may stand there too.
  func agrees(with entry: Entry?) -> Bool {
    guard kind == .add || kind == .edit else { return true }
    let form = entry.map(Form.of) ?? .sccvCustomer
    if ReceiptChecks(self, form).rowsRight == false { return false }
    // A box that stands there twice says two things, and nobody can tell which one is in the file.
    guard Set(fields.map(\.key)).count == fields.count else { return false }
    // For this role some boxes can be taken out. What is left must not speak against itself, and a box that was sent is never one of them.
    guard hidden || !fields.isEmpty, fields.allSatisfy({ hidden ? !$0.contradicts(form) : $0.proves(form) }) else { return false }
    guard let entry else { return true }
    guard !entry.send.isEmpty, entry.send.allSatisfy({ key, value in fields.contains { $0.key == key && $0.asked.map { same($0, value) } == true && $0.proves(form) } }) else { return false }
    // In a new record a box that the person saw and left empty stays empty.
    return entry.kind != .add || !fields.contains { entry.send[$0.key] == nil && !$0.isEmpty(form) && $0.isThePersons(form) }
  }
}

private extension ReceiptView.Line {
  func isEmpty(_ form: Form?) -> Bool { [asked, shown, found].compactMap { $0 }.allSatisfy { Kit.agrees("", $0, form?.fields.first { $0.key == key }) } }
  /// A box that the form does not show to this role is filled by the machine. One that the form does not have at all is not.
  func isThePersons(_ form: Form?) -> Bool { form?.fields.first { $0.key == key }?.hiddenFor.contains(.guest) != true }
}
