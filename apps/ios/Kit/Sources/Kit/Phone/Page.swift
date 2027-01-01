// What the phone knows of the old computer. One rule above all: an old state never replaces a newer one.
// The same steps as apps/web/src/phone/store.ts.
import Foundation

public struct ScreenState: Sendable, Equatable {
  public var rows: Int, cols: Int, frame: Int, cells: [UInt8], colours: [UInt8], row: Int, col: Int, table: String
  public init(rows: Int, cols: Int = 80, frame: Int, cells: [UInt8], colours: [UInt8], row: Int, col: Int, table: String) {
    (self.rows, self.cols, self.frame, self.cells, self.colours, self.row, self.col, self.table) = (rows, cols, frame, cells, colours, row, col, table)
  }
}

public struct Page: Sendable, Equatable {
  public var shopId: String
  public var fence = 0, seq = 0, headRev = 0, eventNo = 0
  /// The highest versions, the torn ones and the rights of this person. Nothing that was said under other rights stands in this page.
  public private(set) var proofs: Proofs
  public var rights: Int { proofs.rights }
  public var jobs: [String: JobInSnapshot] = [:]
  /// Only version numbers, for jobs that fell out of the snapshot.
  public var omitted: [String: Int] = [:]
  /// What the machine said about jobs while a new snapshot was on its way. It is never shown, but its versions count.
  public var early: [String: JobInSnapshot] = [:]
  public var boxes: [String: [String: LiveEvent.BoxPhase]] = [:]
  /// The box the machine began last, for each job.
  public var latestBox: [String: String] = [:]
  public var keyboard: LiveEvent.Keyboard?
  public var power: Power?
  public var paused = false
  public var lineReason: String?
  /// Not for the screens of the app: they ask Station, which knows if this person may see it now.
  var screen: ScreenState?
  public var bytes: LiveEvent.Bytes?
  public var needSnapshot = true
  /// A word was lost or could not be placed, so nobody knows what it said, until the next picture. A new connection alone is no such doubt.
  public var doubt = false
  public var needFullScreen = false

  public init(shopId: String) { self.init(Proofs(shopId: shopId)) }
  /// With what was written down before the app was closed.
  init(_ proofs: Proofs) { (shopId, self.proofs, omitted) = (proofs.shopId, proofs, proofs.marks.mapValues(\.version)) }

  /// Sequence numbers restart on every connection. Job versions stay.
  public func reconnected() -> Page {
    var page = self
    (page.seq, page.needSnapshot, page.keyboard) = (0, true, nil)
    page.needFullScreen = needFullScreen || screen != nil
    return page
  }

  /// Nothing that was shown stays, because another person may be there now or this one may see less. Only the versions do, so that an older
  /// picture is not believed later.
  public func emptied(_ answers: [String: JobInSnapshot] = [:]) -> Page {
    var proofs = proofs
    for job in [jobs, early, answers].flatMap(\.values) { proofs.note(job) }
    var page = Page(proofs)
    (page.fence, page.headRev, page.eventNo) = (fence, headRev, eventNo)
    page.omitted.merge(omitted) { max($0, $1) }
    return page
  }
  /// The rights of this person went up. What was read under other rights is not compared and not kept, so the machine has to tell it all again.
  /// Only the versions stay. What was read before anybody knew the rights is from this connection too, and stays.
  public func raised(to now: Int) -> Page {
    guard now > rights else { return self }
    var page = self
    page.proofs.raise(to: now)
    page.needSnapshot = true
    if rights == 0 { return page }
    for job in [jobs, early].flatMap(\.values) { page.omitted[job.id] = max(page.omitted[job.id] ?? 0, job.stateVersion) }
    (page.jobs, page.early, page.boxes, page.latestBox) = ([:], [:], [:], [:])
    (page.screen, page.bytes, page.needFullScreen) = (nil, nil, false)
    return page
  }

  /// The shop's values go. What is known about the entries stays.
  mutating func hide() {
    needFullScreen = needFullScreen || screen != nil
    (screen, bytes) = (nil, nil)
  }
  /// The shop has no such job. So no version and no contradiction of it counts any more, and the same number can begin again at version 1.
  mutating func ended(_ id: String) {
    proofs.ended(id)
    (jobs[id], early[id], boxes[id], latestBox[id], omitted[id]) = (nil, nil, nil, nil, nil)
  }

  /// An answer of the database about one job. nil = something newer was heard before. `answer` = what the database said of it last.
  /// Of an answer whose receipt nobody could read only the version and the state.
  mutating func note(_ job: JobInSnapshot) { proofs.note(job) }
  mutating func weigh(_ job: JobInSnapshot, _ answer: JobInSnapshot?) -> JobInSnapshot? {
    var old = answer
    if let said = jobs[job.id], said.stateVersion >= answer?.stateVersion ?? 0 { old = said }
    guard let now = proofs.weigh(old, job) else { return nil }
    if now.torn, jobs[job.id]?.stateVersion == now.stateVersion { jobs[job.id] = now }
    return now
  }

  /// The page after one more event. An event from before, from another shop or from an old machine changes nothing.
  public func receive(_ e: LiveEvent) -> Page {
    if e.shopId != shopId || e.fence < fence { return self }
    if e.fence == fence, e.seq <= seq { return self }
    let base = e.fence > fence ? reconnected() : self
    let gap = e.seq != base.seq + 1
    var next = base
    (next.fence, next.seq) = (e.fence, e.seq)
    next.needFullScreen = base.needFullScreen || (gap && base.screen != nil)

    if case .snapshot(let s) = e.body {
      // It was made for older rights, so it says nothing and what was known stays. A new one is asked for.
      if s.rightsVersion < rights { next.needSnapshot = true; return next }
      if s.eventNo < eventNo || s.headRev < headRev {
        (next.needSnapshot, next.doubt) = (true, true)
        return next
      }
      var was = raised(to: s.rightsVersion)
      if rights != 0, was.rights != rights { (next.screen, next.bytes, next.needFullScreen) = (nil, nil, false) }
      var omitted = was.omitted
      for job in was.jobs.values { omitted[job.id] = max(omitted[job.id] ?? 0, job.stateVersion) }
      var jobs: [String: JobInSnapshot] = [:]
      for job in s.jobs where was.omitted[job.id] ?? 0 <= job.stateVersion {
        // An older word than the one that is known takes nothing away.
        guard let now = was.proofs.weigh(jobs[job.id] ?? was.jobs[job.id], job) ?? was.jobs[job.id] else { continue }
        (jobs[job.id], omitted[job.id]) = (now, nil)
      }
      next.proofs = was.proofs
      (next.headRev, next.eventNo, next.power, next.paused, next.lineReason) = (s.headRev, s.eventNo, s.power, s.paused, nil)
      (next.boxes, next.latestBox, next.jobs, next.omitted, next.early, next.needSnapshot) = ([:], [:], jobs, omitted, [:], false)
      next.doubt = false
      return next
    }

    if base.needSnapshot || gap {
      next.needSnapshot = true
      // The first word of a new connection comes before its picture. That is no loss.
      if gap, base.seq > 0 { next.doubt = true }
      if base.screen != nil || e.isScreen { next.needFullScreen = true }
      // Nothing is said from it before the snapshot. But its version is known now, so an older snapshot cannot bring back what was before it.
      if case .job(let j) = e.body {
        next.early[j.job.id] = next.proofs.weigh(early[j.job.id], j.job) ?? early[j.job.id]
        next.omitted[j.job.id] = max(omitted[j.job.id] ?? 0, j.job.stateVersion)
      }
      // An undo names itself and not what it took back, and a record names no entry at all. After those every picture of an older book is too old.
      switch e.body {
      case .job(let j) where Self.changesOthers(j.job): next.headRev = max(headRev, j.headRev)
      case .record(let r): next.headRev = max(headRev, r.rev)
      default: break
      }
      return next
    }

    switch e.body {
    case .snapshot, .here: break
    case .full(let s):
      next.screen = ScreenState(rows: s.rows, cols: s.cols, frame: s.frame, cells: raw(s.cells), colours: raw(s.colours), row: s.cursor[0], col: s.cursor[1], table: s.table)
      next.needFullScreen = false
    case .part(let s): next.merge(s)
    case .box(let b):
      next.boxes[b.jobId, default: [:]][b.key] = b.phase
      if b.phase == .started { next.latestBox[b.jobId] = b.key }
    case .job(let j):
      let old = jobs[j.job.id]
      guard let job = next.proofs.weigh(old, j.job) else { return next }
      if job == old || j.job.stateVersion <= omitted[j.job.id] ?? 0 && !j.job.dark { return next }
      if j.job.state == .saved, j.headRev < headRev {
        (next.needSnapshot, next.doubt) = (true, true)
        next.omitted[j.job.id] = max(omitted[j.job.id] ?? 0, j.job.stateVersion)
        return next
      }
      next.jobs[j.job.id] = job
      next.headRev = max(headRev, j.headRev)
      // A restore or undo can also change jobs we have not heard about yet.
      if Self.changesOthers(j.job) { (next.needSnapshot, next.doubt) = (true, true) }
    case .power(let power): (next.power, next.needSnapshot) = (power, power != .on)
    case .keyboard(let k): next.keyboard = k
    case .line(let line): (next.paused, next.lineReason) = (line.paused, line.reason)
    case .record(let r): next.headRev = max(headRev, r.rev)
    case .bytes(let b): next.bytes = b
    }
    return next
  }

  private static func changesOthers(_ job: JobInSnapshot) -> Bool { (job.state == .saved || job.unread != nil) && (job.kind == .restore || job.kind == .undo) }

  private mutating func merge(_ part: LiveEvent.PartScreen) {
    guard var now = screen, !needFullScreen, now.frame == part.baseFrame, part.changed.allSatisfy({ $0.row < now.rows }) else {
      needFullScreen = true
      return
    }
    for change in part.changed {
      let place = change.row * now.cols..<(change.row + 1) * now.cols
      now.cells.replaceSubrange(place, with: raw(change.cells))
      now.colours.replaceSubrange(place, with: raw(change.colours))
    }
    (now.frame, now.row, now.col) = (part.frame, part.cursor[0], part.cursor[1])
    screen = now
  }

  /// One version of an entry has one content: its state, its reason and its receipt. Only the place of a waiting entry moves without a new version.
  private static func sameContent(_ a: JobInSnapshot, _ b: JobInSnapshot) -> Bool { a.state == b.state && a.reason == b.reason && a.receipt?.inOrder == b.receipt?.inOrder }
  /// What is left of an entry when two things that were said under one version speak against each other.
  static func neither(_ job: JobInSnapshot) -> JobInSnapshot { JobInSnapshot(id: job.id, kind: job.kind, state: .unsure, stateVersion: job.stateVersion, rights: job.rights, torn: true) }

  private static func differs(_ a: JobInSnapshot, _ b: JobInSnapshot) -> Bool { a.claim != nil && b.claim != nil && a.claim != b.claim }

  /// The newer of two answers about one job. Everything that is heard of a job goes through Proofs.weigh, and that one asks here. What was said under other rights is not compared.
  public static func latest(_ old: JobInSnapshot?, _ next: JobInSnapshot) -> JobInSnapshot {
    guard let old else { return next }
    if old.rights != 0, next.rights != 0, old.rights != next.rights {
      guard next.rights > old.rights, next.stateVersion >= old.stateVersion else { return old }
      // The receipt may look different under other rights. The state may not.
      return old.stateVersion == next.stateVersion && (old.torn || differs(old, next)) ? neither(next) : next
    }
    // The state belongs to its version, also when the receipt of one of the two is missing, too large or damaged.
    if old.stateVersion == next.stateVersion, differs(old, next) { return neither(next) }
    // Nobody can read what the machine says now. That counts at once, also over a newer word, and keeps the version of that one.
    if next.dark || next.unread != nil && next.stateVersion >= old.stateVersion {
      var mark = next
      mark.stateVersion = max(old.stateVersion, next.stateVersion)
      return mark
    }
    guard old.stateVersion == next.stateVersion else { return next.stateVersion > old.stateVersion ? next : old }
    // Nobody could read the old one, so this word of the same version counts.
    if old.unread != nil || old.receiptTooLarge == true { return next }
    if old.torn || next.receiptTooLarge == true { return old }
    guard sameContent(old, next) else { return neither(next) }
    // Other jobs moving can change the place in line without changing this job's state.
    return next.state == .waiting ? next : old
  }

  /// The box that the machine types into at this moment, and the job it is for.
  public var boxNow: (jobId: String, key: String)? {
    guard !needSnapshot else { return nil }
    for (job, key) in latestBox where jobs[job]?.state == .typing && boxes[job]?[key] == .started { return (job, key) }
    return nil
  }
}

/// Checked by the contract before it comes here, so the letters are always there.
private func raw(_ base64: String) -> [UInt8] { [UInt8](Data(base64Encoded: base64) ?? Data()) }

extension LiveEvent {
  var isScreen: Bool {
    switch body {
    case .full, .part: true
    default: false
    }
  }
}
