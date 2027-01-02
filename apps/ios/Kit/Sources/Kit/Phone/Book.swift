// What this phone knows of the entries of one shop, what it may say of them, and when it asks. The rules stand in docs/plan/CONTRACT.md, "Only
// an answer to read_job proves", and the numbers here are theirs. Nothing in here waits, sends or stores: Station does that.
// The same names as in apps/android/core/src/main/kotlin/typing1994/logic/Book.kt.
import CryptoKit
import Foundation

/// What a word outside of an answer says about one entry. Its receipt is never read (rule 1). What nobody could read is nil (rule 17).
public struct Hint: Sendable, Equatable {
  public var id: String, kind: JobKind?, state: JobState?, version: Int?, reason: String?, position: Int?, target: String?
  /// The number of the rights under which it was said. 0 = it came on the line, and that one is always of the rights of now.
  public var rights = 0
  public init(id: String, kind: JobKind?, state: JobState?, version: Int?, reason: String? = nil, position: Int? = nil, target: String? = nil) {
    (self.id, self.kind, self.state, self.version, self.reason, self.position, self.target) = (id, kind, state, version, reason, position, target)
  }
  public init(_ job: JobInSnapshot) {
    self.init(id: job.id, kind: job.kind, state: job.claim, version: job.stateVersion, reason: job.reason, position: job.queuePosition, target: job.targetJobId)
    rights = job.rights
  }
}

/// What is known of one entry and has to outlive the app. No box of the book and no reason of the shop is in it.
public struct Facts: Codable, Sendable, Equatable {
  /// Two different things under one version, or an answer whose receipt does not prove the entry (rule 11).
  public enum Doubt: String, Codable, Sendable { case torn, receipt }
  /// The highest version that was ever named. 0 = none.
  public var version = 0
  public var state: JobState?
  /// When that state was heard.
  public var at: Date?
  public var doubt: Doubt?
  /// When the question of the proof went out, for a Saved or an Undone that stands.
  public var proven: Date?
  /// A Saved or an Undone stood there and was taken away (rule 8).
  public var taken = false
  /// The shop had it once and says now that it has no such number (rule 18).
  public var gone = false
  public init(version: Int = 0, state: JobState? = nil, at: Date? = nil) { (self.version, self.state, self.at) = (version, state, at) }
}

public struct Book: Sendable, Equatable {
  /// knocking = the door is asked for a line. opening = there is one, and its first picture is on its way.
  public enum Line: Sendable { case none, knocking, opening, open }
  /// The one thing to say about an entry, before the state of the phone and of the machine is looked at.
  public enum Word: Sendable, Equatable {
    /// Nobody said anything about it yet.
    case nothing
    /// Any state but these two stands there at once.
    case state(JobState)
    /// Saved or Undone, and a line is open that would say when it changes.
    case plain(JobState)
    /// Saved or Undone at this time (rule 12).
    case timed(JobState, Date)
    /// It is said to be saved or undone, and nothing proves it yet. again = a Saved or an Undone was taken away.
    case checking(again: Bool)
    case couldNotTell
  }
  struct One: Sendable, Equatable {
    var facts = Facts(), kind: JobKind?, position: Int?
    /// Only from an answer or a word under the rights of now, and only in memory.
    var reason: String?, receipt: ReceiptView?
    /// The mark of the newest receipt that proved it under these rights.
    var print: Data?
    /// Nobody has to ask, because an open line would say when it changes.
    var plain = false
    /// Why it needs a question: its last answer was late, the last picture did not name it, the person tapped "Try again".
    var late = false, unnamed = false, tried = false
    /// Nobody asks before its end. How many questions in a row had no answer.
    var wait: Wait?, fails = 0
    /// How many answers in a row came late.
    var lates = 0
    /// When it was asked about last.
    var asked: TimeInterval
  }
  /// The end of a wait is one point in the time in which somebody may ask, and that time stands still while nobody may (rule 10). So no wait
  /// holds longer than it is, whether it began before the phone was put away, while it was away, or a moment after it came back.
  struct Wait: Sendable, Equatable {
    /// `rested` = all the rest until the wait began. Work in the background asks while the others rest, so for it the time goes on.
    var end: TimeInterval, rested: TimeInterval
  }
  struct Call: Sendable, Equatable {
    var id: String, at: TimeInterval, date: Date, late = false
    /// Its time is over. An answer that still comes is a late one.
    var over = false
    /// The app went away while it was under way, so a failure of it means nothing.
    var cut = false
  }

  public let shopId: String
  /// The highest number of this person's rights that was ever named. 0 = nobody named one yet.
  public private(set) var rights: Int
  public private(set) var line = Line.none
  private(set) var right: Right
  private(set) var all: [String: One] = [:]
  /// Sent by an earlier run of the app, see wentOutBefore.
  private var before: Set<String> = []
  /// The highest version of each undo and restore that said saved. Each disturbs only once (rule 5), also after a restart.
  public private(set) var operations: [String: Int]
  private(set) var calls: [Int: Call] = [:]
  /// Every question and every line has a number, so that a no of the shop can say which of them began before it. The numbers go on in the next
  /// session, and no answer of this one counts there.
  public private(set) var order: Int
  private var lineBegan = 0
  /// Since when nobody may ask: no network, or the app is away. The waits stand still (rule 10).
  private var rests: TimeInterval?
  /// How long all the rests were that are over.
  private var rested: TimeInterval = 0

  public init(shopId: String, rights: Int = 0, operations: [String: Int] = [:], after order: Int = 0) {
    (self.shopId, self.rights, self.operations, self.order, right) = (shopId, rights, operations, order, Right(after: order))
  }
  private mutating func began() -> Int {
    order += 1
    return order
  }

  // MARK: What is said

  public func word(_ id: String) -> Word {
    guard let one = all[id] else { return .nothing }
    return Self.word(one.facts, plain: one.plain)
  }
  static func word(_ facts: Facts, plain: Bool = false) -> Word {
    if facts.doubt != nil || facts.gone { return .couldNotTell }
    guard let state = facts.state else { return facts.version == 0 && !facts.taken ? .nothing : .checking(again: facts.taken) }
    guard state.needsProof else { return .state(state) }
    guard let proven = facts.proven else { return .checking(again: facts.taken) }
    return plain ? .plain(state) : .timed(state, proven)
  }
  /// nil = nobody said anything about it yet.
  public func facts(_ id: String) -> Facts? { all[id].flatMap { $0.facts == Facts() ? nil : $0.facts } }
  public func position(_ id: String) -> Int? { all[id]?.position }
  public func reason(_ id: String) -> String? { all[id]?.reason }
  /// Whoever shows it asks first if this person may see it now.
  public func receipt(_ id: String) -> ReceiptView? { all[id].flatMap { $0.facts.proven == nil ? nil : $0.receipt } }
  /// After three in a row the entry says that the shop does not answer (rule 10).
  public func isSilent(_ id: String) -> Bool { all[id]?.fails ?? 0 >= 3 }

  // MARK: What is heard

  /// What was on the disk. What was heard since then counts more.
  public mutating func remember(_ id: String, _ kind: JobKind, _ facts: Facts?, _ now: TimeInterval) {
    guard let facts, all[id] == nil else { return }
    all[id] = One(facts: facts, kind: kind, asked: now)
  }
  /// Was it asked about or heard of in this session?
  func knows(_ id: String) -> Bool { all[id] != nil }
  /// The same from the file, which was read a moment after the shop was entered.
  public mutating func remember(rights now: Int, operations known: [String: Int]) {
    if now > rights { newRights(now) }
    operations.merge(known) { max($0, $1) }
  }

  /// The answers on their way about these are late now, and a Saved or an Undone goes (rule 6).
  private mutating func disturb(_ ids: some Sequence<String>) {
    for id in ids {
      lateNow(id)
      all[id]?.take()
    }
  }
  private mutating func lateNow(_ id: String) { for n in calls.keys where calls[n]!.id == id { calls[n]!.late = true } }
  /// A word got lost, or nobody could read one (rule 4).
  public mutating func lost() { disturb(Array(all.keys)) }
  /// The shop says that this entry is not saved any more (rule 3).
  public mutating func notSaved(_ id: String) { disturb([id]) }

  /// The client goes to the door, and then a line opens. That disturbs nothing.
  public mutating func knocks() {
    lineBegan = began()
    line = .knocking
  }
  public mutating func lineOpens() { line = .opening }
  /// The line is gone, or the network, or the session. What is proven stays true, with its time (rule 12).
  public mutating func lineEnds() {
    defer { line = .none }
    guard line == .opening || line == .open else { return }
    for id in all.keys {
      lateNow(id)
      all[id]!.plain = false
    }
  }
  /// The network is gone. What is proven is true still, and has its time from now on. The shop can go on meanwhile, so an answer to a
  /// question from before does not bring plain Saved back.
  public mutating func offline() {
    for id in all.keys {
      lateNow(id)
      all[id]!.plain = false
    }
  }
  /// Each message of a line that brought its picture confirms the right (rule 13).
  public mutating func speaks(_ now: TimeInterval) { if line == .open { right.confirm(lineBegan, at: now) } }

  /// A picture under rights that are not lower than the known ones. What it says of the entries in `before` is from before the shop said that
  /// it has no such number, so it is no word about them, and the shop is asked (rule 18).
  public mutating func picture(_ jobs: [Hint], before: Set<String> = [], rights now: Int, _ time: TimeInterval, _ date: Date) {
    if now > rights { newRights(now) }
    // It was made for the rights of now, whatever its line was opened under.
    line = .open
    let named = Set(jobs.map(\.id))
    for id in all.keys {
      lateNow(id)
      if all[id]!.plain { all[id]!.take() }
      all[id]!.unnamed = !named.contains(id) && (all[id]!.facts.version > 0 || all[id]!.facts.taken || all[id]!.facts.gone)
    }
    for job in jobs { if before.contains(job.id) { follow(job.id, time) } else { hint(job, time, date) } }
    speaks(time)
  }
  /// One job on the line, or the answer to a call that makes a job (rules 1, 2 and 17).
  public mutating func hint(_ job: Hint, _ time: TimeInterval, _ date: Date) {
    all[job.id, default: One(asked: time)].kind = job.kind ?? all[job.id]?.kind
    if let version = job.version, let state = job.state {
      // The words of the shop are for the rights under which they were said, and two of them are compared only under the same (rule 11).
      if hear(job.id, version, state, job.rights == 0 || job.rights == rights ? job.reason : nil, date) { all[job.id]!.position = job.position }
    } else {
      // Nobody knows what it says, so what stands there proves nothing, and the shop is asked.
      disturb([job.id])
      all[job.id]!.late = true
    }
    let mayBe = job.kind.map { $0 == .undo || $0 == .restore } ?? true
    guard mayBe, job.state == nil || job.state == .saved else { return }
    guard let kind = job.kind, job.state != nil, let version = job.version else { return lost() }
    operation(job.id, kind, version, job.target)
  }
  /// A saved undo or restore, wherever it was learnt first.
  private mutating func operation(_ id: String, _ kind: JobKind, _ version: Int, _ target: String?) {
    guard version > operations[id] ?? 0 else { return }
    operations[id] = version
    let others = all.keys.filter { $0 != id }
    if kind == .undo, let target { disturb([target]) } else { disturb(others) }
  }
  /// One state under one version. False = it is from before something that was heard.
  @discardableResult private mutating func hear(_ id: String, _ version: Int, _ state: JobState, _ reason: String?, _ date: Date) -> Bool {
    var one = all[id]!
    if version < one.facts.version { return false }
    if version > one.facts.version {
      lateNow(id)
      var next = Facts(version: version, state: state, at: date)
      next.taken = state.needsProof && (one.facts.taken || one.facts.proven != nil)
      (one.facts, one.reason, one.receipt, one.print, one.plain, one.position) = (next, reason, nil, nil, false, nil)
      all[id] = one
      return true
    }
    let other = one.facts.state.map { $0 != state } ?? false, another = reason.flatMap { said in one.reason.map { $0 != said } } ?? false
    if other || another { tear(id) } else {
      if one.facts.state == nil { (one.facts.state, one.facts.at) = (state, date) }
      one.reason = one.reason ?? reason
      all[id] = one
    }
    return true
  }
  private mutating func tear(_ id: String) {
    lateNow(id)
    all[id]!.take()
    all[id]!.facts.doubt = .torn
  }

  /// Other rights. What was read before may hold what this person may see no more (rule 14). The versions, the states and two different
  /// contents stay.
  public mutating func newRights(_ now: Int) {
    let first = rights == 0
    rights = max(rights, now)
    // The first number that anybody names says nothing about what was before it.
    if first { return }
    right.forget()
    for id in all.keys {
      lateNow(id)
      if all[id]!.plain { all[id]!.take() }
      (all[id]!.reason, all[id]!.receipt, all[id]!.print) = (nil, nil, nil)
      if all[id]!.facts.doubt == .receipt { (all[id]!.facts.doubt, all[id]!.facts.taken) = (nil, true) }
    }
  }
  /// A no to a question about the shop. Only what begins after it confirms anything (rule 15).
  public mutating func refused() { right.refuse(order) }
  /// The session is over. Nobody can be asked any more, and no answer counts.
  public mutating func ends() {
    lineEnds()
    calls = [:]
    right.end()
  }

  // MARK: Asking

  /// The question goes out now. Gives its number.
  public mutating func ask(_ id: String, _ time: TimeInterval, _ date: Date) -> Int {
    let number = began()
    calls[number] = Call(id: id, at: time, date: date)
    all[id, default: One(asked: time)].asked = time
    return number
  }
  /// What an answer of read_job meant.
  public enum Meaning: Sendable, Equatable {
    /// It belongs to another session, or nobody waits for it any more.
    case nothing
    /// It came in its time and nothing disturbed it.
    case good
    case late
    /// The shop has no such job, and that counts. knew = it had it once.
    case unknown(knew: Bool)
    /// It brought higher rights, so the line is given up and everything is read again.
    case otherRights
  }
  /// `job` = nil: the shop has no such number. `proves` = its receipt proves the entry, or it needs none.
  public mutating func answer(_ number: Int, _ job: JobInSnapshot?, proves: Bool, _ time: TimeInterval) -> Meaning {
    guard let call = calls.removeValue(forKey: number) else { return .nothing }
    let id = call.id
    if all[id] == nil {
      // The person sent it again meanwhile, and nobody heard of it since then.
      guard job != nil else { return .nothing }
      all[id] = One(asked: time)
    }
    guard let job else {
      if call.late || call.over || isOver(call, time) {
        cameLate(id, time)
        return .late
      }
      let knew = all[id]!.facts.version > 0 || all[id]!.facts.gone || before.contains(id)
      all[id]!.answered(time)
      // What was asked before this says nothing about the entry any more.
      dropCalls(id)
      if knew {
        var facts = all[id]!.facts
        // Whether it may have been typed is known still, and nothing else.
        (facts.version, facts.at, facts.proven, facts.taken, facts.gone) = (0, call.date, nil, false, true)
        (all[id]!.facts, all[id]!.plain, all[id]!.reason, all[id]!.receipt, all[id]!.print, all[id]!.position) = (facts, false, nil, nil, nil, nil)
      }
      return .unknown(knew: knew)
    }
    let raises = rights > 0 && job.rights > rights, known = all[id]!.facts.version
    if job.rights > rights { newRights(job.rights) }
    let inTime = !call.over && !isOver(call, time)
    let late = call.late || !inTime || raises || job.stateVersion < known || job.rights < rights
    // Only a receipt under the rights of now is compared with another one.
    let whole = job.rights == rights, state = job.claim
    all[id]!.kind = job.kind
    if hear(id, job.stateVersion, state, whole ? job.reason : nil, call.date) {
      if !late { all[id]!.position = job.queuePosition }
      if whole, proves, let receipt = job.receipt {
        let print = receipt.print
        if let old = all[id]!.print, old != print { tear(id) } else { all[id]!.print = print }
      }
    }
    if state == .saved, job.kind == .undo || job.kind == .restore { operation(id, job.kind, job.stateVersion, job.targetJobId ?? job.receipt?.targetJobId) }
    if whole, inTime { right.confirm(number, at: call.at) }
    if late {
      cameLate(id, time)
      return raises ? .otherRights : .late
    }
    let tried = all[id]!.tried
    all[id]!.answered(time)
    guard state.needsProof, all[id]!.facts.doubt != .torn else { return .good }
    if !proves { (all[id]!.facts.doubt, all[id]!.facts.proven, all[id]!.plain, all[id]!.receipt) = (.receipt, nil, false, nil) } else if all[id]!.facts.doubt == nil || tried {
      (all[id]!.facts.doubt, all[id]!.facts.proven, all[id]!.facts.taken) = (nil, call.date, false)
      (all[id]!.plain, all[id]!.receipt) = (line == .open && rests == nil, job.receipt)
    }
    return .good
  }
  /// The first late answer is asked again at once. After the second one in a row the next question waits, or a shop that stays behind is
  /// asked without end.
  private mutating func cameLate(_ id: String, _ time: TimeInterval) {
    if all[id]!.lates > 0 {
      let next = wait(time, Times.wait(after: all[id]!.lates))
      if next.end > all[id]!.wait?.end ?? -.infinity { all[id]!.wait = next }
    }
    all[id]!.lates += 1
    all[id]!.late = true
  }
  private func isOver(_ call: Call, _ time: TimeInterval) -> Bool { time - call.at >= Times.questionLimit }
  /// Is this question of this session, and can its answer still say something?
  func waits(_ number: Int) -> Bool { calls[number] != nil }
  /// No answer came: a broken call, one that says nothing, a server without time, or a no. `after` = the shop said how long to wait.
  /// False = it was given up before, or it was cut off and counts as never asked.
  public mutating func fails(_ number: Int, _ time: TimeInterval, after seconds: TimeInterval = 0) -> Bool {
    guard let call = calls.removeValue(forKey: number), !call.over, !call.cut else { return false }
    fail(call.id, time, seconds)
    return true
  }
  private mutating func fail(_ id: String, _ time: TimeInterval, _ seconds: TimeInterval = 0) {
    all[id]!.fails += 1
    all[id]!.late = true
    all[id]!.wait = wait(time, max(seconds, Times.wait(after: all[id]!.fails)))
  }
  private func wait(_ time: TimeInterval, _ seconds: TimeInterval) -> Wait {
    let all = rested + (rests.map { time - $0 } ?? 0)
    return Wait(end: time - all + seconds, rested: all)
  }
  /// An entry that went out and has no answer. It is followed under its own number (rule 2).
  public mutating func follow(_ id: String, _ time: TimeInterval) { all[id, default: One(asked: time)].late = true }
  /// The person tapped "Try again", so nothing waits any more.
  public mutating func tryAgain(_ id: String, _ time: TimeInterval) {
    guard all[id] != nil else { return follow(id, time) }
    (all[id]!.tried, all[id]!.wait, all[id]!.fails, all[id]!.lates) = (true, nil, 0, 0)
  }
  /// The person says that an entry which the shop forgot goes once more, under its number. Its versions begin at 1 again, so nothing that was
  /// heard before counts. What was asked since the shop said that it has no such number can be true, so its answer counts as a late one (rule 18).
  public mutating func forgets(_ id: String) {
    before.remove(id)
    for n in calls.keys where calls[n]!.id == id { calls[n]!.over = true }
    all[id] = nil
  }
  /// The answer to something from before the shop said that it has no such number. It says nothing about the state and proves nothing. But the
  /// shop once had the entry, so as long as it has not taken it again, the entry is a forgotten one and the person is asked (rule 18).
  /// The shop can have taken that one after it said so. So each such answer after a "no such number" is a reason for one question.
  public mutating func had(_ id: String, _ time: TimeInterval, _ date: Date) {
    var one = all[id] ?? One(asked: time)
    guard one.facts.version == 0 else { return }
    if !one.facts.gone { (one.facts.gone, one.facts.at) = (true, date) }
    one.unnamed = true
    all[id] = one
  }
  /// An earlier run of the app sent it. That one can have heard that the shop has it and lost the word, because the phone was full when it was
  /// closed. So when the shop has no such number, the person is asked (rule 18).
  public mutating func wentOutBefore(_ id: String) { before.insert(id) }
  private mutating func dropCalls(_ id: String) { for n in calls.keys where calls[n]!.id == id { calls[n] = nil } }
  /// Gives up every question whose time is over, and names their entries.
  public mutating func giveUp(_ time: TimeInterval) -> [String] {
    let over = calls.filter { !$1.over && isOver($1, time) }.keys.sorted()
    for n in over { calls[n]!.over = true }
    let ids = over.filter { !calls[$0]!.cut }.map { calls[$0]!.id }
    for id in ids { fail(id, time) }
    return ids
  }
  /// May anybody be asked now? Without a network and with the app away nobody is, and the waits stand still.
  public mutating func rests(_ now: Bool, _ time: TimeInterval) {
    if now {
      guard rests == nil else { return }
      rests = time
      for n in calls.keys { calls[n]!.cut = true }
    } else if let since = rests {
      (rests, rested) = (nil, rested + time - since)
      // A question that was cut off counts as never asked.
      for n in calls.keys where calls[n]!.cut && isOver(calls[n]!, time) { calls[n]!.over = true }
    }
  }

  private var running: [Call] { calls.values.filter { !$0.over } }
  /// Since when this entry needs a question. nil = it needs none (rule 9).
  private func needs(_ one: One, _ time: TimeInterval) -> TimeInterval? {
    if one.facts.doubt != nil || one.facts.gone { return one.unnamed || one.tried ? time : nil }
    if one.late || one.unnamed || one.tried { return time }
    guard let state = one.facts.state else { return nil }
    if state.needsProof { return one.facts.proven == nil || !one.plain && line == .open ? time : nil }
    return !state.isSettled && line != .open ? one.asked + Times.askOpenEntriesEvery : nil
  }
  /// The entry to ask about now, or the moment when somebody has to look again. `seen` = the entries on the screen and in notices, the open
  /// one first. `must` = entries that went out without an answer: those are asked about also when nobody looks.
  public func next(_ seen: [String], must: [String], _ time: TimeInterval) -> (id: String?, later: TimeInterval?) {
    let going = running
    var later = going.map { $0.at + Times.questionLimit }
    guard going.count < 3 else { return (nil, later.min()) }
    func due(_ one: One, _ at: TimeInterval) -> TimeInterval { one.wait.map { max(at, $0.end + max(rested, $0.rested)) } ?? at }
    for (ids, always) in [(must, true), (rests == nil ? seen : [], false)] {
      for id in ids where !going.contains(where: { $0.id == id }) {
        guard let one = all[id] else {
          if always { return (id, nil) }
          continue
        }
        guard let at = always ? time : needs(one, time) else { continue }
        if due(one, at) <= time { return (id, nil) }
        later.append(due(one, at))
      }
    }
    // The right to see is asked about with one entry that the shop has (rule 13). One that waits for the picture of a new line is not impatient.
    guard rests == nil, going.isEmpty, let at = right.asks(opening: line == .knocking || line == .opening) else { return (nil, later.min()) }
    let who = seen.compactMap { id in all[id].flatMap { $0.facts.version > 0 ? (id, due($0, max(at, 0))) : nil } }
    if let free = who.first(where: { $0.1 <= time }) { return (free.0, nil) }
    later += who.map(\.1)
    return (nil, later.min())
  }
}

private extension Book.One {
  /// A Saved or an Undone that stood there does not stand there any more.
  mutating func take() {
    if facts.state?.needsProof == true, facts.proven != nil { facts.taken = true }
    (facts.proven, plain, receipt) = (nil, false, nil)
  }
  /// An answer came in its time, so nothing is owed any more.
  mutating func answered(_ time: TimeInterval) { (late, unnamed, tried, wait, fails, lates, asked) = (false, false, false, nil, 0, 0, time) }
}
extension JobState {
  /// Only these two are believed over an answer alone.
  var needsProof: Bool { self == .saved || self == .undone }
}
extension ReceiptView {
  /// One number for the whole receipt, whatever the order of its lists.
  var print: Data { Data(SHA256.hash(data: (try? Contract.write(inOrder)) ?? Data())) }
}
