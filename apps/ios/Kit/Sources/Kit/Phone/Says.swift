// The one thing the phone says about an entry. The same order of questions as apps/web/src/phone/says.ts.
import Foundation

public struct PhoneState: Sendable, Equatable {
  public enum Machine: Sendable, Equatable { case starting, wait, aws, old_app }
  public var mode = Place.cloud
  public var waiting = 0
  public var offline = false
  public var databaseAsleep = false
  public var machine: Machine?
  public init(mode: Place = .cloud, waiting: Int = 0, offline: Bool = false, databaseAsleep: Bool = false, machine: Machine? = nil) {
    (self.mode, self.waiting, self.offline, self.databaseAsleep, self.machine) = (mode, waiting, offline, databaseAsleep, machine)
  }

  /// What the door's answer means for the words on the phone.
  public init(door: DoorAnswer) {
    switch door {
    case .practice: self.init(mode: .practice)
    case .old_pc: self.init(mode: .old_pc)
    case .starting(let what, _): self.init(databaseAsleep: what == .database, machine: .starting)
    case .aws: self.init(machine: .aws)
    case .wait: self.init(machine: .wait)
    case .old_app: self.init(machine: .old_app)
    }
  }
}

public struct Status: Sendable, Equatable {
  public enum Name: String, Sendable, CaseIterable {
    case waiting, typing, checking, saved, refused, conflict, unsure, set_aside, undone, dropped
    case waiting_on_phone, offline, machine_starting, machine_wait, database_asleep, power_cut, line_paused, keyboard_taken
    case practice, old_app, refreshing, read_back, idle
  }
  public struct Line: Sendable, Equatable { public var kind: JobKind, added: Int? = nil, unchanged: Int? = nil }
  public var name: Name, offline: Bool, waiting: Int
  /// Place in the line. 1 = next.
  public var position: Int?
  /// The words under "Saved", with the counts of that receipt. Only ever set together with `saved`.
  public var line: Line?
}

public func says(_ page: Page, _ id: String, _ phone: PhoneState = PhoneState()) -> Status {
  func status(_ name: Status.Name) -> Status { Status(name: name, offline: phone.offline, waiting: phone.waiting) }
  let job = page.jobs[id]
  if phone.mode == .cloud {
    if phone.machine == .old_app { return status(.old_app) }
    if job == nil, phone.waiting > 0 { return status(.waiting_on_phone) }
    if phone.offline, job?.state != .typing, job?.state != .checking { return status(.offline) }
    if phone.databaseAsleep { return status(.database_asleep) }
    if page.power == .stopped || page.power == .stop_asked { return status(.power_cut) }
    if phone.machine == .starting || page.power == .starting { return status(.machine_starting) }
    if phone.machine == .wait { return status(.machine_wait) }
    if page.needSnapshot, !(phone.offline && job?.state == .typing) { return status(.refreshing) }
    if job == nil || job?.state == .waiting {
      if page.paused { return status(.line_paused) }
      if page.keyboard?.holder == .person { return status(.keyboard_taken) }
    }
  }
  guard let job else { return status(phone.mode == .practice ? .practice : .idle) }
  switch job.state {
  case .waiting:
    var said = status(.waiting)
    said.position = (job.queuePosition ?? 0) + 1
    return said
  case .saved: break
  case .typing: return status(.typing)
  case .checking: return status(.checking)
  case .refused: return status(.refused)
  case .conflict: return status(.conflict)
  case .unsure: return status(.unsure)
  case .set_aside: return status(.set_aside)
  case .undone: return status(.undone)
  case .dropped: return status(.dropped)
  }
  guard !page.needSnapshot, let receipt = job.receipt, receipt.jobId == id, receipt.place == phone.mode, receipt.kind == job.kind, receipt.rev <= page.headRev else { return status(.refreshing) }
  switch phone.mode {
  // The app has no practice copy, so it can never have stored one. It never says saved for it.
  case .practice: return status(.practice)
  case .old_pc: return status(.read_back)
  case .cloud:
    var said = status(.saved)
    if receipt.kind == .add, let before = receipt.rowsBefore, receipt.rowsAfter == before + 1 { said.line = .init(kind: .add, added: 1, unchanged: before) }
    else { said.line = .init(kind: receipt.kind) }
    return said
  }
}
