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
  public var screen: ScreenState?
  public var bytes: LiveEvent.Bytes?
  public var needSnapshot = true
  /// A word was lost or could not be placed, so nobody knows what it said, until the next picture. A new connection alone is no such doubt.
  public var doubt = false
  public var needFullScreen = false

  public init(shopId: String) { self.shopId = shopId }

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
    var page = Page(shopId: shopId)
    (page.fence, page.headRev, page.eventNo, page.omitted) = (fence, headRev, eventNo, omitted)
    for job in [jobs, early, answers].flatMap(\.values) { page.omitted[job.id] = max(page.omitted[job.id] ?? 0, job.stateVersion) }
    return page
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
      if s.eventNo < eventNo || s.headRev < headRev {
        (next.needSnapshot, next.doubt) = (true, true)
        return next
      }
      var omitted = self.omitted
      for job in self.jobs.values { omitted[job.id] = max(omitted[job.id] ?? 0, job.stateVersion) }
      var jobs: [String: JobInSnapshot] = [:]
      for job in s.jobs where (self.omitted[job.id] ?? 0) <= job.stateVersion {
        jobs[job.id] = Self.latest(jobs[job.id] ?? self.jobs[job.id], job)
        omitted[job.id] = nil
      }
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
        next.early[j.job.id] = Self.latest(early[j.job.id], j.job)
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
      let job = Self.latest(old, j.job)
      if job == old || j.job.stateVersion <= omitted[j.job.id] ?? 0 { return next }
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

  private static func changesOthers(_ job: JobInSnapshot) -> Bool { job.state == .saved && (job.kind == .restore || job.kind == .undo) }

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

  /// The newer of two answers about one job. Everything that shows a job goes through here.
  public static func latest(_ old: JobInSnapshot?, _ next: JobInSnapshot) -> JobInSnapshot {
    guard let old, old.stateVersion >= next.stateVersion else { return next }
    // Other jobs moving can change the place in line without changing this job's state.
    if old.stateVersion == next.stateVersion, old.state == .waiting, next.state == .waiting { return next }
    // The same word with a receipt that shows less. This person may not see the rest any more.
    if old.stateVersion == next.stateVersion, old.receipt?.hidden == false, next.receipt?.hidden == true { return next }
    return old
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
