import Foundation

/// dropped = it left the line before its turn, so nothing was typed.
public enum JobState: String, Codable, Sendable, CaseIterable {
  case waiting, typing, checking, saved, refused, conflict, unsure, set_aside, undone, dropped
}
public enum JobKind: String, Codable, Sendable, CaseIterable { case add, edit, desk, undo, restore, `import` }

/// One request. `place` never changes after Save: a job for AWS never types on the old computer, and the other way round.
public struct Job: Contracted, Equatable {
  public struct Draft: Codable, Sendable, Equatable { public var id: String, version: Int }
  public struct Entry: Codable, Sendable, Equatable {
    public var formId: String, formVersion: Int, values: Vals, draft: Draft?
    public init(formId: String, formVersion: Int, values: Vals, draft: Draft? = nil) {
      (self.formId, self.formVersion, self.values, self.draft) = (formId, formVersion, values, draft)
    }
  }
  public struct Row: Codable, Sendable, Equatable, Hashable {
    public var key: String, rowVersion: Int, seenHash: String
    public init(key: String, rowVersion: Int, seenHash: String) { (self.key, self.rowVersion, self.seenHash) = (key, rowVersion, seenHash) }
  }
  public enum Ask: Sendable, Equatable {
    case add(Entry), edit(Entry, Row), desk(sessionId: String), undo(targetJobId: String, expectedHead: Int, previewId: String)
    case restore(targetRev: Int, expectedHead: Int), `import`(uploadSha: String, expectedHead: Int)
  }

  public var id: String, deviceId: String, shopId: String, placeVersion: Int, place: Place, ask: Ask

  public init(id: String, deviceId: String, shopId: String, placeVersion: Int, place: Place, ask: Ask) {
    (self.id, self.deviceId, self.shopId, self.placeVersion, self.place, self.ask) = (id, deviceId, shopId, placeVersion, place, ask)
  }

  public var kind: JobKind {
    switch ask {
    case .add: .add
    case .edit: .edit
    case .desk: .desk
    case .undo: .undo
    case .restore: .restore
    case .import: .import
    }
  }

  /// The draft that the entry was made from.
  public var draftId: String? {
    switch ask {
    case .add(let entry), .edit(let entry, _): entry.draft?.id
    default: nil
    }
  }

  private enum Keys: CodingKey {
    case id, deviceId, shopId, placeVersion, place, kind, editsRow, sessionId, targetJobId, expectedHead, previewId, targetRev, uploadSha
  }

  public init(from decoder: any Decoder) throws {
    let box = try decoder.container(keyedBy: Keys.self)
    id = try box.decode(String.self, forKey: .id)
    deviceId = try box.decode(String.self, forKey: .deviceId)
    shopId = try box.decode(String.self, forKey: .shopId)
    placeVersion = try box.decode(Int.self, forKey: .placeVersion)
    place = try box.decode(Place.self, forKey: .place)
    func text(_ key: Keys) throws -> String { try box.decode(String.self, forKey: key) }
    func number(_ key: Keys) throws -> Int { try box.decode(Int.self, forKey: key) }
    ask = switch try box.decode(JobKind.self, forKey: .kind) {
    case .add: .add(try Entry(from: decoder))
    case .edit: .edit(try Entry(from: decoder), try box.decode(Row.self, forKey: .editsRow))
    case .desk: .desk(sessionId: try text(.sessionId))
    case .undo: .undo(targetJobId: try text(.targetJobId), expectedHead: try number(.expectedHead), previewId: try text(.previewId))
    case .restore: .restore(targetRev: try number(.targetRev), expectedHead: try number(.expectedHead))
    case .import: .import(uploadSha: try text(.uploadSha), expectedHead: try number(.expectedHead))
    }
  }

  public func encode(to encoder: any Encoder) throws {
    var box = encoder.container(keyedBy: Keys.self)
    try box.encode(id, forKey: .id)
    try box.encode(deviceId, forKey: .deviceId)
    try box.encode(shopId, forKey: .shopId)
    try box.encode(placeVersion, forKey: .placeVersion)
    try box.encode(place, forKey: .place)
    try box.encode(kind, forKey: .kind)
    switch ask {
    case .add(let entry): try entry.encode(to: encoder)
    case .edit(let entry, let row):
      try entry.encode(to: encoder)
      try box.encode(row, forKey: .editsRow)
    case .desk(let sessionId): try box.encode(sessionId, forKey: .sessionId)
    case .undo(let target, let head, let preview):
      try box.encode(target, forKey: .targetJobId)
      try box.encode(head, forKey: .expectedHead)
      try box.encode(preview, forKey: .previewId)
    case .restore(let rev, let head):
      try box.encode(rev, forKey: .targetRev)
      try box.encode(head, forKey: .expectedHead)
    case .import(let sha, let head):
      try box.encode(sha, forKey: .uploadSha)
      try box.encode(head, forKey: .expectedHead)
    }
  }

  public func check() throws {
    try Rule.uuid(id, "id")
    try Rule.uuid(deviceId, "deviceId")
    try Rule.uuid(shopId, "shopId")
    try Rule.positive(placeVersion, "placeVersion")
    switch ask {
    case .add(let entry): try check(entry)
    case .edit(let entry, let row):
      try check(entry)
      try need(!entry.values.isEmpty, "an edit holds at least one box")
      try Rule.text(row.key, "editsRow.key")
      try Rule.positive(row.rowVersion, "rowVersion")
      try Rule.sha(row.seenHash, "seenHash")
    case .desk(let session): try Rule.id(session, "sessionId")
    case .undo(let target, let head, let preview):
      try Rule.uuid(target, "targetJobId")
      try Rule.count(head, "expectedHead")
      try Rule.uuid(preview, "previewId")
    case .restore(let rev, let head):
      try Rule.count(rev, "targetRev")
      try Rule.count(head, "expectedHead")
    case .import(let sha, let head):
      try Rule.sha(sha, "uploadSha")
      try Rule.count(head, "expectedHead")
    }
  }
  private func check(_ entry: Entry) throws {
    try Rule.id(entry.formId, "formId")
    try Rule.positive(entry.formVersion, "formVersion")
    try Rule.values(entry.values, "values")
    if let draft = entry.draft {
      try Rule.uuid(draft.id, "draft.id")
      try Rule.positive(draft.version, "draft.version")
    }
  }
}

/// The only kind add_job() takes.
public struct CloudJob: Contracted, Equatable { public let job: Job }
/// Never leaves the browser. The app has no practice copy, it only knows that such a job is not for the cloud.
public struct PracticeJob: Contracted, Equatable { public let job: Job }
/// Typed on a real old computer by a phone. Never sent to AWS.
public struct OldPcJob: Contracted, Equatable { public let job: Job }

public protocol PlacedJob: Contracted {
  static var place: Place { get }
  var job: Job { get }
  init(unchecked job: Job)
}
extension PlacedJob {
  public init(_ job: Job) throws {
    self.init(unchecked: job)
    try check()
  }
  public init(from decoder: any Decoder) throws { self.init(unchecked: try Job(from: decoder)) }
  public func encode(to encoder: any Encoder) throws { try job.encode(to: encoder) }
  public func check() throws {
    try need(job.place == Self.place, "a job for another place")
    try job.check()
  }
}
extension CloudJob: PlacedJob { public static let place = Place.cloud; public init(unchecked job: Job) { self.job = job } }
extension PracticeJob: PlacedJob { public static let place = Place.practice; public init(unchecked job: Job) { self.job = job } }
extension OldPcJob: PlacedJob { public static let place = Place.old_pc; public init(unchecked job: Job) { self.job = job } }
