// Which words belong to which state. The same choices as apps/web/src/words/phone.ts and app/usePhone.ts.
import Foundation

public struct Saying: Sendable, Equatable {
  public var title: String
  public var more: String?
  init(_ title: String, _ more: String? = nil) { (self.title, self.more) = (title, more) }
}

extension Words {
  /// The name of this place. It is the same in every language.
  public static let brand = "1994 Is Typing"

  public static func typing(_ program: Program) -> String { program.provenYear.map { typingYear(year: String($0)) } ?? typing }

  /// One state alone, for a list or for the lock screen.
  /// What was known about an entry, for a list. An undo that was saved has taken something back.
  public static func title(_ known: Said.Known, _ program: Program) -> String { known.state == .saved && known.kind == .undo ? undone : known.state == .saved && known.kind == .restore ? restore : title(known.state, program) }
  public static func title(_ state: JobState, _ program: Program) -> String {
    switch state {
    case .waiting: waiting
    case .typing: typing(program)
    case .checking: checking
    case .saved: saved
    case .refused: refused
    case .conflict: conflict
    case .unsure: unsure
    case .set_aside: set_aside
    case .undone: undone
    case .dropped: dropped
    }
  }

  public static func say(_ said: Said, _ program: Program) -> Saying {
    var saying = what(said, program)
    if said.silent { saying.more = noAnswer }
    return saying
  }
  private static func what(_ said: Said, _ program: Program) -> Saying {
    let status = said.status
    switch status.name {
    // "Saved" over an entry that was just taken back reads as the opposite.
    case .saved where status.line?.kind == .undo || said.known?.kind == .undo: return Saying(undone)
    case .saved where status.line?.kind == .restore || said.known?.kind == .restore: return Saying(restore)
    case .saved: return Saying(saved, status.line.map(savedLine))
    case .waiting_on_phone: return Saying(waiting_on_phone(count: status.waiting), said.why.flatMap(why) ?? (status.offline ? sendLater : nil))
    case .waiting: return Saying(waiting, status.position == 1 ? next : status.position.map { queue(count: $0 - 1) })
    case .typing: return Saying(typing(program), putDown)
    case .checking: return Saying(checking)
    case .refused: return Saying(refused)
    case .undone: return Saying(undone)
    // The phone writes down that it goes before it goes. So without an answer nobody knows that it went, and "Sent" would be a guess.
    case .unsure where said.sent: return said.why == .ended ? Saying(unsure, droppedHint) : Saying(checkArrived, status.offline ? offlineHint : nil)
    // Nobody can look at the screen of a shop that is over, and nothing goes on there.
    case .unsure: return Saying(unsure, said.why == .ended ? droppedHint : said.over ? nil : unsureHint)
    case .conflict: return Saying(conflict, conflictHint)
    case .set_aside: return Saying(set_aside, said.why == .ended ? droppedHint : said.over ? nil : setAsideHint)
    case .dropped: return Saying(dropped, said.why == .ended ? droppedHint : nil)
    case .offline: return Saying(offline, offlineHint)
    case .practice: return Saying(practice)
    case .machine_starting: return Saying(machine_starting, safe)
    case .machine_wait: return Saying(said.why == .closed ? off : machine_wait, safe)
    case .database_asleep: return Saying(database_asleep, moment)
    case .power_cut: return Saying(power_cut, checkingEntry)
    case .line_paused: return Saying(line_paused, waits)
    case .keyboard_taken: return Saying(keyboard_taken, waits)
    case .old_app: return Saying(updateApp, safe)
    // Nobody checks any more when the shop is over.
    case .refreshing: return Saying(said.why == .ended ? droppedHint : refreshing)
    case .read_back: return Saying(read_back)
    case .idle: return Saying(idle)
    }
  }

  /// Why the line itself does not go on. After a no of the shop the line is not lost, and nobody reads that it is.
  @MainActor public static func why(_ station: Station, stood: Bool) -> String? { station.link == .lost ? hidden(station, stood: stood) : why(station.link) }
  /// Why the shop's values do not stand there. After a no only somebody who saw an entry or a record there (`stood`) reads that it is gone.
  @MainActor public static func hidden(_ station: Station, stood: Bool) -> String? { !station.saysNo || station.phone.offline ? lostLine : stood ? noDetails : nil }
  static func why(_ link: Station.Link) -> String? {
    switch link {
    case .off: notConnected
    case .busy: full
    case .closed: off
    case .lost: lostLine
    case .ended: droppedHint
    case .old: updateApp
    case .resting, .opening, .open: nil
    }
  }

  private static func savedLine(_ line: Status.Line) -> String {
    let text = switch line.kind {
    case .add: add
    case .edit: edit
    case .desk: desk
    case .undo: undo
    case .restore: restore
    case .import: `import`
    }
    guard line.kind == .add, let new = line.added, let old = line.unchanged else { return text }
    return [text, added(count: new), unchanged(count: old)].joined(separator: " ")
  }

  public static func say(_ problem: Problem, _ field: Field, _ program: Program) -> String {
    switch problem {
    case .required: required(label: label(field))
    case .letter(_, let letter): self.letter(program: program.called, letter: letter)
    case .length(let bytes, let limit): length(over: bytes - limit, program: program.called, limit: limit)
    // The pattern as an example: 0 for a number, A for a letter.
    case .mask: mask(pattern: (field.box.mask ?? "").replacing("9", with: "0"))
    case .choice: choice
    case .date: date
    case .century: century
    case .number: number
    case .minus: minus
    case .places: places
    case .unsupported: unsupported
    }
  }

  /// Common boxes have a word in every language. Any other box keeps the label that was learned with it.
  public static func label(_ field: Field) -> String {
    switch field.key {
    case "name": fieldName
    case "address": fieldAddress
    case "city": fieldCity
    case "phone": fieldPhone
    case "postcode": fieldPostcode
    case "state": fieldState
    case "code": fieldCode
    case "rg": fieldId
    case "cic": fieldTax
    case "birthday": fieldBirthday
    case "group": fieldGroup
    default: field.label
    }
  }
  public static func name(_ form: Form) -> String { form.id == "customer" ? formCustomer : form.name }
}
