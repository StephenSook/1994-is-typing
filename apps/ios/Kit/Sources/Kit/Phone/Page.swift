// What the phone knows of the old computer. One rule above all: an old state never replaces a newer one.
// The same steps as apps/web/src/phone/store.ts.
import Foundation

public struct ScreenState: Sendable, Equatable {
  public var rows: Int, cols: Int, frame: Int, cells: [UInt8], colours: [UInt8], row: Int, col: Int, table: String
  public init(rows: Int, cols: Int = 80, frame: Int, cells: [UInt8], colours: [UInt8], row: Int, col: Int, table: String) {
    (self.rows, self.cols, self.frame, self.cells, self.colours, self.row, self.col, self.table) = (rows, cols, frame, cells, colours, row, col, table)
  }
}

/// What the live line said, apart from what the entries are: those are in Book.
public struct Page: Sendable, Equatable {
  public var shopId: String
  public var fence = 0, seq = 0, headRev = 0, eventNo = 0
  /// The highest number of this person's rights that was ever named.
  public var rights = 0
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
  public var needFullScreen = false

  public init(shopId: String, rights: Int = 0) { (self.shopId, self.rights) = (shopId, rights) }

  /// What one event means for the entries.
  enum Told: Equatable {
    /// A word before this one never came.
    case lost
    case picture(rights: Int)
    /// A picture that was made for lower rights than the known ones. Its line is given up.
    case oldRights
    case job
  }

  /// Sequence numbers restart on every connection. And what the one before said last is not what stands on the old screen now, so the new one
  /// brings the whole screen again.
  public func reconnected() -> Page {
    var page = self
    page.hide()
    (page.seq, page.needSnapshot, page.keyboard) = (0, true, nil)
    return page
  }
  /// This person's rights are others now, so nothing that was shown stays. What was read before anybody knew the rights is from this connection.
  public func raised(to now: Int) -> Page {
    guard now > rights else { return self }
    var page = self
    (page.rights, page.needSnapshot) = (now, true)
    if rights == 0 { return page }
    (page.boxes, page.latestBox, page.screen, page.bytes, page.needFullScreen) = ([:], [:], nil, nil, false)
    return page
  }
  /// The shop's values go. What is known about the entries stays.
  mutating func hide() {
    needFullScreen = needFullScreen || screen != nil
    (screen, bytes) = (nil, nil)
  }

  /// The session is over, and the machine types for this phone no more.
  mutating func quiet() { (boxes, latestBox, keyboard, needSnapshot) = ([:], [:], nil, true) }

  public func receive(_ e: LiveEvent) -> Page { hear(e).0 }
  /// The page after one more event, and what it says about the entries. An event from before, from another shop or from an old machine changes
  /// nothing.
  func hear(_ e: LiveEvent) -> (Page, [Told]) {
    if e.shopId != shopId || e.fence < fence { return (self, []) }
    if e.fence == fence, e.seq <= seq { return (self, []) }
    let base = e.fence > fence ? reconnected() : self
    let gap = e.seq != base.seq + 1
    // The first word of a new connection can come before its picture. That is no loss.
    var next = base, told: [Told] = gap && base.seq > 0 ? [.lost] : []
    (next.fence, next.seq) = (e.fence, e.seq)
    next.needFullScreen = base.needFullScreen || (gap && base.screen != nil)

    if case .snapshot(let s) = e.body {
      if s.rightsVersion < rights { return (next, told + [.oldRights]) }
      // It was made before something that was heard already. So it says nothing, and a new one is asked for.
      if s.eventNo < eventNo || s.headRev < headRev {
        if told.isEmpty, !base.needSnapshot { told = [.lost] }
        next.needSnapshot = true
        return (next, told)
      }
      if s.rightsVersion > rights { next = next.raised(to: s.rightsVersion) }
      (next.headRev, next.eventNo, next.power, next.paused, next.lineReason) = (s.headRev, s.eventNo, s.power, s.paused, nil)
      (next.boxes, next.latestBox, next.needSnapshot) = ([:], [:], false)
      return (next, told + [.picture(rights: s.rightsVersion)])
    }
    if case .job(let j) = e.body {
      told.append(.job)
      // In a gap only what changes other entries makes every older picture too old.
      if !(base.needSnapshot || gap) || j.job.kind == .undo || j.job.kind == .restore { next.headRev = max(headRev, j.headRev) }
    }
    if case .record(let r) = e.body { next.headRev = max(headRev, r.rev) }

    if base.needSnapshot || gap {
      next.needSnapshot = true
      if base.screen != nil || e.isScreen { next.needFullScreen = true }
      return (next, told)
    }
    switch e.body {
    case .snapshot, .here, .job, .record: break
    case .full(let s):
      next.screen = ScreenState(rows: s.rows, cols: s.cols, frame: s.frame, cells: raw(s.cells), colours: raw(s.colours), row: s.cursor[0], col: s.cursor[1], table: s.table)
      next.needFullScreen = false
    case .part(let s): next.merge(s)
    case .box(let b):
      next.boxes[b.jobId, default: [:]][b.key] = b.phase
      if b.phase == .started { next.latestBox[b.jobId] = b.key }
    case .power(let power): (next.power, next.needSnapshot) = (power, power != .on)
    case .keyboard(let k): next.keyboard = k
    case .line(let line): (next.paused, next.lineReason) = (line.paused, line.reason)
    case .bytes(let b): next.bytes = b
    }
    return (next, told)
  }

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
