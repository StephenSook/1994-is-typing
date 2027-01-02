// The Gatekeeper, and the shapes that only the machine and the checker use.
import Foundation

public struct DoorRequest: Contracted, Equatable {
  public var contract: Int, shopId: String, guestCredential: String?
  public init(contract: Int = Contract.version, shopId: String, guestCredential: String?) { (self.contract, self.shopId, self.guestCredential) = (contract, shopId, guestCredential) }
  public func check() throws {
    try Rule.positive(contract, "contract")
    try Rule.uuid(shopId, "shopId")
    try Rule.credential(guestCredential)
  }
}

public struct Door: Codable, Sendable, Equatable {
  public enum Sees: String, Codable, Sendable { case everything, no_screen }
  public var url: String, token: String, port: Int, sees: Sees, endsAt: String
}

/// 410 a shop that ended, and the same for one that is not yours or not there.
public enum DoorAnswer: Contracted, Equatable {
  public enum WaitingFor: String, Codable, Sendable { case database, machine }
  public enum Why: String, Codable, Sendable { case full, off }
  case aws(Door)
  case starting(waitingFor: WaitingFor, retryAfterSeconds: Int)
  /// A real shop: its jobs stay in line.
  case wait(retryAfterSeconds: Int)
  /// Guests only.
  case practice(reason: Why)
  /// This shop types on its own old computer.
  case old_pc
  /// The app is too old: ask the person to update.
  case old_app

  private enum Keys: CodingKey { case source, waitingFor, retryAfterSeconds, reason }

  public init(from decoder: any Decoder) throws {
    let box = try decoder.container(keyedBy: Keys.self)
    switch try box.decode(String.self, forKey: .source) {
    case "aws": self = .aws(try Door(from: decoder))
    case "starting": self = .starting(waitingFor: try box.decode(WaitingFor.self, forKey: .waitingFor), retryAfterSeconds: try box.decode(Int.self, forKey: .retryAfterSeconds))
    case "wait": self = .wait(retryAfterSeconds: try box.decode(Int.self, forKey: .retryAfterSeconds))
    case "practice": self = .practice(reason: try box.decode(Why.self, forKey: .reason))
    case "old_pc": self = .old_pc
    case "old_app": self = .old_app
    default: throw ContractError("a door we do not know")
    }
  }

  public func encode(to encoder: any Encoder) throws {
    var box = encoder.container(keyedBy: Keys.self)
    switch self {
    case .aws(let door):
      try box.encode("aws", forKey: .source)
      try door.encode(to: encoder)
    case .starting(let what, let seconds):
      try box.encode("starting", forKey: .source)
      try box.encode(what, forKey: .waitingFor)
      try box.encode(seconds, forKey: .retryAfterSeconds)
    case .wait(let seconds):
      try box.encode("wait", forKey: .source)
      try box.encode(seconds, forKey: .retryAfterSeconds)
    case .practice(let why):
      try box.encode("practice", forKey: .source)
      try box.encode(why, forKey: .reason)
    case .old_pc: try box.encode("old_pc", forKey: .source)
    case .old_app: try box.encode("old_app", forKey: .source)
    }
  }

  public func check() throws {
    switch self {
    case .aws(let door):
      try Rule.address(door.url, ["wss"], "the door")
      try Rule.text(door.token, "token")
      try need(door.port == 8080, "a door to another port")
      try Rule.time(door.endsAt, "endsAt")
    case .starting(_, let seconds), .wait(let seconds): try Rule.positive(seconds, "retryAfterSeconds")
    case .practice, .old_pc, .old_app: break
    }
  }
}

/// Goes to the Gatekeeper, not to the machine it kills.
public struct CutRequest: Contracted, Equatable {
  public enum When: String, Codable, Sendable { case now, typing, after_save_key, before_copy }
  public var shopId: String, when: When, jobId: String?, guestCredential: String?
  public func check() throws {
    try Rule.uuid(shopId, "shopId")
    if let jobId { try Rule.uuid(jobId, "jobId") }
    try Rule.credential(guestCredential)
  }
}
public struct CutAnswer: Contracted, Equatable {
  public var cutId: String
  public func check() throws { try Rule.uuid(cutId, "cutId") }
}
public struct CutStatus: Contracted, Equatable {
  public enum State: String, Codable, Sendable { case asked, stopped, starting, ready, failed }
  public var cutId: String, state: State
  public func check() throws { try Rule.uuid(cutId, "cutId") }
}
public struct WakeRequest: Contracted, Equatable {
  public var shopId: String, jobId: String?, guestCredential: String?
  public init(shopId: String, jobId: String?, guestCredential: String?) { (self.shopId, self.jobId, self.guestCredential) = (shopId, jobId, guestCredential) }
  public func check() throws {
    try Rule.uuid(shopId, "shopId")
    if let jobId { try Rule.uuid(jobId, "jobId") }
    try Rule.credential(guestCredential)
  }
}
public struct WakeAnswer: Contracted, Equatable {
  public enum State: String, Codable, Sendable { case on, starting, wait, off }
  public var state: State
  public func check() {}
}

public struct GuestShop: Contracted, Equatable {
  public var shopId: String, guestCredential: String, endsAt: String
  public init(shopId: String, guestCredential: String, endsAt: String) { (self.shopId, self.guestCredential, self.endsAt) = (shopId, guestCredential, endsAt) }
  public func check() throws {
    try Rule.uuid(shopId, "shopId")
    try Rule.credential(guestCredential)
    try Rule.time(endsAt, "endsAt")
  }
}

// MARK: Readers and driver

public struct RowChange: Contracted, Equatable {
  public var file: String, rowNumber: Int, key: String
  @OrNull public var before: Vals?
  @OrNull public var after: Vals?
  @OrNull public var beforeBytes: [String: String]?
  @OrNull public var afterBytes: [String: String]?
  public func check() throws {
    try Rule.positive(rowNumber, "rowNumber")
    for v in [before, after] { if let v { try Rule.named(v, "row") } }
    for v in [beforeBytes, afterBytes] { if let v { try Rule.hexes(v, "bytes", Rule.id) } }
  }
}
public struct Diff: Contracted, Equatable {
  public struct Side: Codable, Sendable, Equatable { public var file: String, kind: SideChange.Kind, column: String?, at: Int, len: Int }
  public struct Refused: Codable, Sendable, Equatable { public var file: String, why: String }
  public var added: [RowChange], changed: [RowChange], deleted: [RowChange], side: [Side], refused: [Refused], rowsBefore: Int, rowsAfter: Int
  public func check() throws {
    for rows in [added, changed, deleted] { try rows.check() }
    for s in side {
      try Rule.count(s.at, "at")
      try Rule.count(s.len, "len")
    }
    try Rule.count(rowsBefore, "rowsBefore")
    try Rule.count(rowsAfter, "rowsAfter")
  }
}
/// What an undo would do, made on a trial copy. The person says yes to exactly this: the one record that goes, out of the book of expectedHead.
/// It stands there as the person knows it: by the keys of the form, without the boxes that this role may not see.
public struct UndoPreview: Contracted, Equatable {
  public var previewId: String, targetJobId: String, expectedHead: Int, gone: [RowChange], laterJobs: Int, endsAt: String
  public func check() throws {
    try Rule.uuid(previewId, "previewId")
    try Rule.uuid(targetJobId, "targetJobId")
    try Rule.positive(expectedHead, "expectedHead")
    try need(gone.count == 1, "an undo takes one record out")
    try gone.check()
    for row in gone {
      try Rule.text(row.file, "file")
      try Rule.text(row.key, "key")
      guard let before = row.before else { throw ContractError("the record that goes is not there") }
      try Rule.values(before, "before")
      try need(row.after == nil && row.beforeBytes == nil && row.afterBytes == nil, "nothing is left of the record, and no bytes go to a visitor")
    }
    try Rule.count(laterJobs, "laterJobs")
    try Rule.time(endsAt, "endsAt")
  }
}

/// What preview_undo gives back. Null and pending say the same: a machine makes the preview now, so ask again.
public enum PreviewAnswer: Contracted, Equatable {
  case nothing, pending, preview(UndoPreview)
  private enum Keys: CodingKey { case state }
  public init(from decoder: any Decoder) throws {
    if try decoder.singleValueContainer().decodeNil() { self = .nothing; return }
    let box = try decoder.container(keyedBy: Keys.self)
    guard box.contains(.state) else { self = .preview(try UndoPreview(from: decoder)); return }
    try need(try box.decode(String.self, forKey: .state) == "pending", "a state we do not know")
    self = .pending
  }
  public func encode(to encoder: any Encoder) throws {
    switch self {
    case .nothing:
      var box = encoder.singleValueContainer()
      try box.encodeNil()
    case .pending:
      var box = encoder.container(keyedBy: Keys.self)
      try box.encode("pending", forKey: .state)
    case .preview(let preview): try preview.encode(to: encoder)
    }
  }
  public func check() throws { if case .preview(let preview) = self { try preview.check() } }
}

// MARK: What a visitor asks of the database, before the credential is added. Every function takes the shop, and every client of ours always
// sends it. A call without it is still good for somebody with one shop.

public struct AddJob: Contracted, Equatable {
  public var job: CloudJob, shop_id: String?
  public func check() throws {
    try job.check()
    try Rule.shop(shop_id)
    try need([.add, .edit].contains(job.job.kind), "every other kind has its own function")
    try need(shop_id.map { same($0, job.job.shopId) } ?? true, "the job of another shop")
  }
}
public struct ReadJob: Contracted, Equatable {
  public var job_id: String, shop_id: String?
  public func check() throws {
    try Rule.shop(shop_id)
    try Rule.uuid(job_id, "job_id")
  }
}
public struct FindRecords: Contracted, Equatable {
  public var form_id: String, query: String, shop_id: String?
  public func check() throws {
    try Rule.shop(shop_id)
    try Rule.id(form_id, "form_id")
    try Rule.letters(query, 0...2000, "query")
  }
}
public struct KeepMine: Contracted, Equatable {
  public var request_id: String, job_id: String, row_version: Int, seen_hash: String, shop_id: String?
  public func check() throws {
    try Rule.shop(shop_id)
    for (id, name) in [(request_id, "request_id"), (job_id, "job_id")] { try Rule.uuid(id, name) }
    try Rule.positive(row_version, "row_version")
    try Rule.sha(seen_hash, "seen_hash")
  }
}
public struct TakeKeyboard: Contracted, Equatable {
  public var request_id: String, shop_id: String?
  public func check() throws {
    try Rule.shop(shop_id)
    try Rule.uuid(request_id, "request_id")
  }
}
public struct PreviewUndo: Contracted, Equatable {
  public var target_job_id: String, expected_head: Int, shop_id: String?
  public func check() throws {
    try Rule.shop(shop_id)
    try Rule.uuid(target_job_id, "target_job_id")
    try Rule.count(expected_head, "expected_head")
  }
}
public struct RequestUndo: Contracted, Equatable {
  public var request_id: String, preview_id: String, shop_id: String?
  public func check() throws {
    try Rule.shop(shop_id)
    for (id, name) in [(request_id, "request_id"), (preview_id, "preview_id")] { try Rule.uuid(id, name) }
  }
}
public struct RestoreCopy: Contracted, Equatable {
  public var request_id: String, rev: Int, expected_head: Int, shop_id: String?
  public func check() throws {
    try Rule.shop(shop_id)
    try Rule.uuid(request_id, "request_id")
    try Rule.count(rev, "rev")
    try Rule.count(expected_head, "expected_head")
  }
}
public struct PauseLine: Contracted, Equatable {
  public var reason: String, shop_id: String?
  public func check() throws {
    try Rule.shop(shop_id)
    try Rule.reason(reason)
  }
}
public struct ResumeLine: Contracted, Equatable {
  public var shop_id: String?
  public func check() throws { try Rule.shop(shop_id) }
}

public struct ScreenError: Contracted, Equatable {
  public enum Code: String, Codable, Sendable { case odd_size, unknown_mode, too_short, unknown_letter }
  public var code: Code, rows: Int?, cols: Int?, mode: Int?, want: Int?, got: Int?, row: Int?, col: Int?, byte: Int?
  public func check() throws {
    let numbers = ["rows": rows, "cols": cols, "mode": mode, "want": want, "got": got, "row": row, "col": col, "byte": byte].compactMapValues { $0 }
    let wanted: Set<String> = switch code {
    case .odd_size: ["rows", "cols"]
    case .unknown_mode: ["mode"]
    case .too_short: ["want", "got"]
    case .unknown_letter: ["row", "col", "byte"]
    }
    try need(Set(numbers.keys) == wanted, "\(code.rawValue) has other numbers")
    for (name, v) in numbers { try Rule.count(v, name) }
    for v in [row, col, byte] { try Rule.byte(v) }
  }
}
public struct FileError: Contracted, Equatable {
  public enum Code: String, Codable, Sendable { case missing, cut_short, bad_header, unknown_type, unknown_letter, no_layout }
  public var code: Code, file: String, at: Int?, detail: String
  public func check() throws { try Rule.count(at, "at") }
}
public struct BadByte: Contracted, Equatable {
  public var at: Int, byte: Int
  public func check() throws {
    try Rule.count(at, "at")
    try Rule.byte(byte)
  }
}
public struct BadLetter: Contracted, Equatable {
  public enum Why: String, Codable, Sendable { case not_in_table, not_proven, two_tables_disagree }
  public var at: Int, letter: String, why: Why
  public func check() throws {
    try Rule.count(at, "at")
    try Rule.text(letter, "letter")
  }
}
/// Where the driver is in one job.
public struct Phase: Contracted, Equatable {
  public enum Step: String, Codable, Sendable { case start, path, form, fill, review, save, answer, leave, file, reopen, compare, done }
  public var step: Step, at: Int, tries: Int
  public func check() throws {
    try Rule.count(at, "at")
    try Rule.count(tries, "tries")
  }
}
public struct ScreenEvidence: Contracted, Equatable {
  public struct Box: Codable, Sendable, Equatable { public var key: String, shown: String, bytes: String, hidden: Bool }
  public var title: String, boxes: [Box], raw: [String]
  public func check() throws {
    for box in boxes {
      try Rule.field(box.key, "key")
      try Rule.hex(box.bytes, "bytes")
    }
  }
}

/// Every schema by the name it has in the example files, so that none can be left out.
public enum Schemas {
  public static let all: [String: @Sendable (Data) throws -> Data] = [
    "LetterMap": pass(LetterMap.self), "TextRule": pass(TextRule.self), "DateRule": pass(DateRule.self), "NumberRule": pass(NumberRule.self),
    "BoxRule": pass(BoxRule.self), "Field": pass(Field.self), "Form": pass(Form.self), "Key": pass(Key.self), "KeyStep": pass(KeyStep.self),
    "SideChange": pass(SideChange.self), "FormMap": pass(FormMap.self), "FixedLayout": pass(FixedLayout.self), "BookTable": pass(BookTable.self),
    "ProgramManifest": pass(ProgramManifest.self), "CloudJob": pass(CloudJob.self), "PracticeJob": pass(PracticeJob.self), "OldPcJob": pass(OldPcJob.self),
    "Receipt": pass(Receipt.self), "ReceiptDraft": pass(ReceiptDraft.self), "ReceiptView": pass(ReceiptView.self), "JobAnswer": pass(JobAnswer.self), "RecordRow": pass(RecordRow.self),
    "LiveEvent": pass(LiveEvent.self), "ClientMessage": pass(ClientMessage.self), "DoorRequest": pass(DoorRequest.self), "DoorAnswer": pass(DoorAnswer.self),
    "CutRequest": pass(CutRequest.self), "CutAnswer": pass(CutAnswer.self), "CutStatus": pass(CutStatus.self), "WakeRequest": pass(WakeRequest.self),
    "WakeAnswer": pass(WakeAnswer.self), "GuestShop": pass(GuestShop.self), "Diff": pass(Diff.self), "UndoPreview": pass(UndoPreview.self), "PreviewAnswer": pass(PreviewAnswer.self),
    "AddJob": pass(AddJob.self), "ReadJob": pass(ReadJob.self), "FindRecords": pass(FindRecords.self), "KeepMine": pass(KeepMine.self), "RequestUndo": pass(RequestUndo.self),
    "TakeKeyboard": pass(TakeKeyboard.self), "RestoreCopy": pass(RestoreCopy.self), "PreviewUndo": pass(PreviewUndo.self), "PauseLine": pass(PauseLine.self), "ResumeLine": pass(ResumeLine.self),
    "ScreenError": pass(ScreenError.self), "FileError": pass(FileError.self), "BadByte": pass(BadByte.self), "BadLetter": pass(BadLetter.self),
    "Phase": pass(Phase.self), "ScreenEvidence": pass(ScreenEvidence.self),
  ]
  private static func pass<T: Contracted>(_ type: T.Type) -> @Sendable (Data) throws -> Data {
    { try Contract.write(try Contract.read(type, from: $0)) }
  }
}
