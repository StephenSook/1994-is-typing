import Foundation

public enum Power: String, Codable, Sendable { case on, stop_asked, stopped, starting }

public struct JobInSnapshot: Contracted, Equatable {
  public var id: String, kind: JobKind, state: JobState, stateVersion: Int
  /// 0 = next.
  public var queuePosition: Int?
  public var reason: String?, receipt: ReceiptView?
  /// The receipt did not fit into the message. So nobody can tell what is in the file, and no part of the app says Saved or Undone over it.
  public var receiptTooLarge: Bool?
  /// The entry that an undo takes back, also where the receipt is not there.
  public var targetJobId: String?
  /// Nobody could read what the machine said of it last, and this names that one time. This app puts it there. It goes into no message and onto no disk.
  public var unread: UUID?
  /// The rights of this person when this was said (0 = nobody knows), and if two different things were said under one version. This app puts both there.
  public var rights = 0, torn = false
  /// The state that somebody named, when its receipt is missing, too large or damaged and `state` says that nobody can tell. This app puts it there.
  public var named: JobState?
  /// The state that the shop gave this version, whatever became of its receipt. nil = nobody could read one, or two different ones were named.
  public var claim: JobState? { torn ? nil : named ?? (unread == nil ? state : nil) }
  /// Nobody can tell which version or which state this is about.
  public var dark: Bool { unread != nil && named == nil }
  private enum CodingKeys: CodingKey { case id, kind, state, stateVersion, queuePosition, reason, receipt, receiptTooLarge, targetJobId }
  public func check() throws {
    try Rule.uuid(id, "id")
    try Rule.positive(stateVersion, "stateVersion")
    try Rule.count(queuePosition, "queuePosition")
    try receipt?.check()
    try need(receipt.map { $0.jobId == id && $0.kind == kind } ?? true, "the receipt of another job or kind")
    try Rule.reason(reason)
    // The one list of what a job carries in each state, for a picture, an answer and a message. Only an answer proves, so only JobAnswer asks for
    // the receipt of a saved job. docs/plan/CONTRACT.md, "What a state carries".
    try need(!open || receipt == nil, "nothing is decided yet, so there is no receipt")
    try need(receiptTooLarge == nil || receiptTooLarge == true && receipt == nil && !open, "it has its receipt, or the receipt was too large")
    try need((state == .waiting) == (queuePosition != nil), "a waiting job, and no other one, has its place in line")
    try need(state != .saved || reason == nil, "nothing went wrong, so there is no reason")
    if let targetJobId {
      try Rule.uuid(targetJobId, "targetJobId")
      try need(kind == .undo && receipt.map { $0.targetJobId == targetJobId } ?? true, "only an undo has a target, and it has one")
    }
  }
  /// Nothing is decided yet.
  fileprivate var open: Bool { [.waiting, .typing, .checking].contains(state) }
}

/// How every database function gives back a job: with its shop, and with the draft it was made from.
/// When two phones send one draft, both get the one job that was accepted, so its id can be the other phone's.
/// rightsVersion = the number of what this person may see and do. Nothing that was read under another one is compared.
public struct JobAnswer: Contracted, Equatable {
  public var job: JobInSnapshot, shopId: String, rightsVersion: Int, draftId: String?
  private enum Keys: CodingKey { case shopId, rightsVersion, draftId }
  public init(job: JobInSnapshot, shopId: String, rightsVersion: Int, draftId: String? = nil) { (self.job, self.shopId, self.rightsVersion, self.draftId) = (job, shopId, rightsVersion, draftId) }
  public init(from decoder: any Decoder) throws {
    let box = try decoder.container(keyedBy: Keys.self)
    shopId = try box.decode(String.self, forKey: .shopId)
    rightsVersion = try box.decode(Int.self, forKey: .rightsVersion)
    draftId = try box.decodeIfPresent(String.self, forKey: .draftId)
    job = try JobInSnapshot(from: decoder)
    job.rights = rightsVersion
  }
  public func encode(to encoder: any Encoder) throws {
    var box = encoder.container(keyedBy: Keys.self)
    try box.encode(shopId, forKey: .shopId)
    try box.encode(rightsVersion, forKey: .rightsVersion)
    try box.encodeIfPresent(draftId, forKey: .draftId)
    try job.encode(to: encoder)
  }
  public func check() throws {
    try Rule.uuid(shopId, "shopId")
    try Rule.positive(rightsVersion, "rightsVersion")
    if let draftId { try Rule.uuid(draftId, "draftId") }
    try job.check()
    try need(job.state != .saved || job.receipt != nil || job.receiptTooLarge == true, "saved needs its receipt")
  }
}

/// Everything the machine tells a phone. seq counts per connection. A gap asks for a new snapshot. An older fence is ignored.
public struct LiveEvent: Contracted, Equatable {
  public struct Snapshot: Codable, Sendable, Equatable { public var headRev: Int, eventNo: Int, rightsVersion: Int, power: Power, paused: Bool, jobs: [JobInSnapshot] }
  public struct FullScreen: Codable, Sendable, Equatable { public var frame: Int, rows: Int, cols: Int, cells: String, colours: String, cursor: [Int], table: String }
  public struct PartScreen: Codable, Sendable, Equatable {
    public struct Row: Codable, Sendable, Equatable { public var row: Int, cells: String, colours: String }
    public var frame: Int, baseFrame: Int, changed: [Row], cursor: [Int]
  }
  public enum BoxPhase: String, Codable, Sendable { case started, matched, changed, failed }
  public struct Box: Codable, Sendable, Equatable { public var jobId: String, key: String, phase: BoxPhase }
  /// headRev beside the same fields as in a snapshot.
  public struct JobEvent: Codable, Sendable, Equatable {
    public var headRev: Int, job: JobInSnapshot
    private enum Keys: CodingKey { case headRev }
    public init(headRev: Int, job: JobInSnapshot) { (self.headRev, self.job) = (headRev, job) }
    public init(from decoder: any Decoder) throws {
      headRev = try decoder.container(keyedBy: Keys.self).decode(Int.self, forKey: .headRev)
      job = try JobInSnapshot(from: decoder)
    }
    public func encode(to encoder: any Encoder) throws {
      var box = encoder.container(keyedBy: Keys.self)
      try box.encode(headRev, forKey: .headRev)
      try job.encode(to: encoder)
    }
  }
  public struct Record: Codable, Sendable, Equatable {
    /// too_large: the record changed and does not fit into a message, so what a phone knew of it is old.
    public enum Op: String, Codable, Sendable { case upsert, delete, too_large }
    public var op: Op, rev: Int, formId: String
    /// Both are left out when not even the key fits into the message. Then every record of this form is old.
    public var key: String?, rowVersion: Int?, hash: String?, values: Vals?
  }
  public struct Bytes: Codable, Sendable, Equatable { public var file: String, at: Int, hex: String }
  public struct Keyboard: Codable, Sendable, Equatable {
    public enum Holder: String, Codable, Sendable { case driver, person }
    public var holder: Holder, mine: Bool, jobId: String?, lease: Int?, until: String?
  }
  public struct Line: Codable, Sendable, Equatable { public var paused: Bool, reason: String? }

  public enum Body: Sendable, Equatable {
    case snapshot(Snapshot), full(FullScreen), part(PartScreen), box(Box), job(JobEvent), record(Record), bytes(Bytes)
    case power(Power), keyboard(Keyboard), line(Line), here
  }

  public var shopId: String, fence: Int, seq: Int, body: Body

  private enum Kind: String, Codable { case snapshot, screen, box, job, record, bytes, power, keyboard, line, here }
  private enum Keys: CodingKey { case shopId, fence, seq, t, full, state }

  public init(shopId: String, fence: Int, seq: Int, body: Body) { (self.shopId, self.fence, self.seq, self.body) = (shopId, fence, seq, body) }

  public init(from decoder: any Decoder) throws {
    let box = try decoder.container(keyedBy: Keys.self)
    shopId = try box.decode(String.self, forKey: .shopId)
    fence = try box.decode(Int.self, forKey: .fence)
    seq = try box.decode(Int.self, forKey: .seq)
    body = switch try box.decode(Kind.self, forKey: .t) {
    case .snapshot: .snapshot(try Snapshot(from: decoder))
    case .screen: try box.decode(Bool.self, forKey: .full) ? .full(try FullScreen(from: decoder)) : .part(try PartScreen(from: decoder))
    case .box: .box(try Box(from: decoder))
    case .job: .job(try JobEvent(from: decoder))
    case .record: .record(try Record(from: decoder))
    case .bytes: .bytes(try Bytes(from: decoder))
    case .power: .power(try box.decode(Power.self, forKey: .state))
    case .keyboard: .keyboard(try Keyboard(from: decoder))
    case .line: .line(try Line(from: decoder))
    case .here: .here
    }
  }

  public func encode(to encoder: any Encoder) throws {
    var box = encoder.container(keyedBy: Keys.self)
    try box.encode(shopId, forKey: .shopId)
    try box.encode(fence, forKey: .fence)
    try box.encode(seq, forKey: .seq)
    func put(_ kind: Kind, _ value: (any Encodable)? = nil) throws {
      try box.encode(kind, forKey: .t)
      try value?.encode(to: encoder)
    }
    switch body {
    case .snapshot(let v): try put(.snapshot, v)
    case .full(let v):
      try box.encode(true, forKey: .full)
      try put(.screen, v)
    case .part(let v):
      try box.encode(false, forKey: .full)
      try put(.screen, v)
    case .box(let v): try put(.box, v)
    case .job(let v): try put(.job, v)
    case .record(let v): try put(.record, v)
    case .bytes(let v): try put(.bytes, v)
    case .power(let v):
      try box.encode(v, forKey: .state)
      try put(.power)
    case .keyboard(let v): try put(.keyboard, v)
    case .line(let v): try put(.line, v)
    case .here: try put(.here)
    }
  }

  public func check() throws {
    try Rule.uuid(shopId, "shopId")
    try Rule.positive(fence, "fence")
    try Rule.positive(seq, "seq")
    switch body {
    case .snapshot(let v):
      try Rule.count(v.headRev, "headRev")
      try Rule.count(v.eventNo, "eventNo")
      try Rule.positive(v.rightsVersion, "rightsVersion")
      try v.jobs.check()
      let open = v.jobs.count(where: \.open)
      try need(open <= 61 && v.jobs.count - open <= 50, "at most 61 open jobs and 50 settled ones")
      try need(v.jobs.allSatisfy { ($0.receipt?.rev ?? 0) <= v.headRev }, "a receipt from after the head")
    case .full(let v):
      try Rule.positive(v.frame, "frame")
      try need([25, 43, 50].contains(v.rows) && v.cols == 80, "a screen has 25, 43 or 50 rows of 80")
      try cells(v.cells, v.colours, v.rows * 80)
      try cursor(v.cursor)
      try Rule.text(v.table, "table")
    case .part(let v):
      try Rule.positive(v.baseFrame, "baseFrame")
      try need(v.frame > v.baseFrame, "a frame comes after the one it builds on")
      for row in v.changed {
        try need((0...49).contains(row.row), "row")
        try cells(row.cells, row.colours, 80)
      }
      try cursor(v.cursor)
    case .box(let v):
      try Rule.uuid(v.jobId, "jobId")
      try Rule.field(v.key, "key")
    case .job(let v):
      try Rule.count(v.headRev, "headRev")
      try v.job.check()
      try need((v.job.receipt?.rev ?? 0) <= v.headRev, "a receipt from after the head")
    case .record(let v):
      try Rule.positive(v.rev, "rev")
      try Rule.id(v.formId, "formId")
      try need((v.key == nil) == (v.rowVersion == nil) && (v.key != nil || v.op == .too_large), "which record, and which version of it")
      if let version = v.rowVersion { try Rule.positive(version, "rowVersion") }
      try need((v.hash != nil) == (v.op == .upsert) && (v.values != nil) == (v.op == .upsert), "only a record that is there has values")
      if let hash = v.hash { try Rule.sha(hash, "hash") }
      if let values = v.values { try Rule.values(values, "values") }
    case .bytes(let v):
      try Rule.text(v.file, "file")
      try Rule.count(v.at, "at")
      try Rule.hex(v.hex, "hex")
    case .keyboard(let v):
      try need((v.until != nil) == (v.holder == .person), "only a person holds the keyboard for a time")
      try need((v.jobId != nil) == v.mine && (v.lease != nil) == v.mine && (!v.mine || v.holder == .person), "only my own turn has a lease")
      if let until = v.until { try Rule.time(until, "until") }
      if let id = v.jobId { try Rule.uuid(id, "jobId") }
      if let lease = v.lease { try Rule.positive(lease, "lease") }
    case .line(let v): try Rule.reason(v.reason)
    case .power, .here: break
    }
  }

  /// One letter and one colour byte for each cell.
  private func cells(_ letters: String, _ colours: String, _ want: Int) throws {
    try need(Data(base64Encoded: letters)?.count == want && Data(base64Encoded: colours)?.count == want, "expected \(want) cells and \(want) colours")
  }
  private func cursor(_ at: [Int]) throws { try need(at.count == 2 && (0...49).contains(at[0]) && (0...79).contains(at[1]), "cursor") }
}

public enum ClientMessage: Contracted, Equatable {
  /// A job is waiting, or the keyboard was asked for in the database.
  case look
  /// After a gap in seq.
  case need_snapshot
  case need_full_screen
  case give_keyboard(jobId: String, lease: Int)
  /// n counts the presses of this lease, so a repeated message types once.
  case press(jobId: String, lease: Int, n: Int, press: Key)
  case learn(programId: String)
  /// Every 10 s while the app is on the screen. AWS cuts a silent socket after 60 s.
  case here

  private enum Keys: CodingKey { case t, jobId, lease, n, press, programId }

  public init(from decoder: any Decoder) throws {
    let box = try decoder.container(keyedBy: Keys.self)
    switch try box.decode(String.self, forKey: .t) {
    case "look": self = .look
    case "need_snapshot": self = .need_snapshot
    case "need_full_screen": self = .need_full_screen
    case "here": self = .here
    case "learn": self = .learn(programId: try box.decode(String.self, forKey: .programId))
    case "give_keyboard": self = .give_keyboard(jobId: try box.decode(String.self, forKey: .jobId), lease: try box.decode(Int.self, forKey: .lease))
    case "press":
      self = .press(jobId: try box.decode(String.self, forKey: .jobId), lease: try box.decode(Int.self, forKey: .lease),
                    n: try box.decode(Int.self, forKey: .n), press: try box.decode(Key.self, forKey: .press))
    default: throw ContractError("a message we do not know")
    }
  }

  public func encode(to encoder: any Encoder) throws {
    var box = encoder.container(keyedBy: Keys.self)
    switch self {
    case .look: try box.encode("look", forKey: .t)
    case .need_snapshot: try box.encode("need_snapshot", forKey: .t)
    case .need_full_screen: try box.encode("need_full_screen", forKey: .t)
    case .here: try box.encode("here", forKey: .t)
    case .learn(let program):
      try box.encode("learn", forKey: .t)
      try box.encode(program, forKey: .programId)
    case .give_keyboard(let job, let lease):
      try box.encode("give_keyboard", forKey: .t)
      try box.encode(job, forKey: .jobId)
      try box.encode(lease, forKey: .lease)
    case .press(let job, let lease, let n, let press):
      try box.encode("press", forKey: .t)
      try box.encode(job, forKey: .jobId)
      try box.encode(lease, forKey: .lease)
      try box.encode(n, forKey: .n)
      try box.encode(press, forKey: .press)
    }
  }

  public func check() throws {
    switch self {
    case .learn(let program): try Rule.id(program, "programId")
    case .give_keyboard(let job, let lease):
      try Rule.uuid(job, "jobId")
      try Rule.positive(lease, "lease")
    case .press(let job, let lease, let n, let press):
      try Rule.uuid(job, "jobId")
      try Rule.positive(lease, "lease")
      try Rule.positive(n, "n")
      try press.check()
    default: break
    }
  }
}
