import Foundation
import Testing
@testable import Kit

/// Timers that run only when the test says so.
@MainActor final class Timers {
  final class Timer {
    let seconds: TimeInterval, due: Date, run: @MainActor () async -> Void
    var cancelled = false, ran = false
    init(_ seconds: TimeInterval, _ due: Date, _ run: @escaping @MainActor () async -> Void) { (self.seconds, self.due, self.run) = (seconds, due, run) }
  }
  var all: [Timer] = []
  var now: Date
  init(now: Date = Date(timeIntervalSince1970: 1_800_000_000)) { self.now = now }
  var later: Later {
    { seconds, run in
      let timer = Timer(seconds, self.now + seconds, run)
      self.all.append(timer)
      return { timer.cancelled = true }
    }
  }
  /// How far somebody has put the clock on the wall forward. The time that goes by does not know it.
  var moved: TimeInterval = 0
  var clock: Clock { Clock(now: { self.now + self.moved }, steady: { self.now.timeIntervalSinceReferenceDate }, later: later) }
  /// Lets time go by. Everything that began at place `from` of the list or later and is due runs, in its order. `rest` = wait until nothing moves.
  func pass(_ seconds: TimeInterval, from: Int, rest: () async -> Void) async {
    let end = now + seconds
    await rest()
    while let next = all.dropFirst(from).filter({ !$0.cancelled && !$0.ran && $0.due <= end }).min(by: { $0.due < $1.due }) {
      now = max(now, next.due)
      next.ran = true
      await next.run()
      await rest()
    }
    now = end
  }
  func last(_ seconds: TimeInterval, _ place: SourceLocation = #_sourceLocation) -> Timer {
    if let timer = all.last(where: { $0.seconds == seconds }) { return timer }
    Issue.record("no timer of \(seconds) s, only \(all.map(\.seconds))", sourceLocation: place)
    return Timer(seconds, now) {}
  }
}

/// A server that gives the next answer from a list, and remembers what it was asked.
@MainActor final class FakeServer {
  struct Call { var path: String, body: JSON, headers: [String: String], method: String }
  var calls: [Call] = []
  var answer: @MainActor (Call) async throws -> (Data, Int) = { _ in (Data("null".utf8), 200) }
  var paths: [String] { calls.map(\.path) }
  var send: Backend.Send {
    { @MainActor request in
      let call = Call(path: request.url!.lastPathComponent, body: try JSONDecoder().decode(JSON.self, from: request.httpBody ?? Data("null".utf8)),
                      headers: request.allHTTPHeaderFields ?? [:], method: request.httpMethod ?? "")
      return try await self.take(call)
    }
  }
  private func take(_ call: Call) async throws -> (Data, Int) {
    calls.append(call)
    return try await answer(call)
  }
}

@MainActor final class FakeSocket: LiveSocket {
  var onMessage: ((String) -> Void)?
  var onClose: (() -> Void)?
  var sent: [String] = [], closed = 0
  let door: Door
  init(_ door: Door) { self.door = door }
  var onSend: (String) -> Void = { _ in }
  func send(_ text: String) throws { sent.append(text); onSend(text) }
  func close() { closed += 1 }
  func say(_ event: LiveEvent) { onMessage?(String(decoding: try! Contract.write(event), as: UTF8.self)) }
}

func json(_ value: some Encodable) -> Data { try! Contract.write(value) }
/// How every function of the database gives back a job. Nobody checks it here, so a test can also send a bad one.
func json(_ job: JobInSnapshot, rights: Int = 1, shop: String = Recorded.read(GuestShop.self, "requests/guest-shop").shopId) -> Data { json(JobAnswer(job: job, shopId: shop, rightsVersion: rights)) }
extension LiveEvent.Snapshot {
  /// The rights of this person never change in these tests. The shared stories have the ones where they do.
  init(headRev: Int, eventNo: Int, power: Power, paused: Bool, jobs: [JobInSnapshot]) { self.init(headRev: headRev, eventNo: eventNo, rightsVersion: 1, power: power, paused: paused, jobs: jobs) }
}
/// What goes out of these words: every box that a person is asked for, and the ones they left empty as "".
func allBoxes(_ words: Vals) -> Vals { Dictionary(uniqueKeysWithValues: Form.sccvCustomer.fields(for: .guest).map { ($0.key, "") }).merging(words) { $1 } }
func line(_ key: String, _ value: String) -> ReceiptView.Line { .init(key: key, asked: value, shown: value, found: value, notSeenOnScreen: nil) }
/// The boxes on the receipt of a new record: the program picked the number, and the database filled in the group.
func added(_ send: Vals, key: String) -> [ReceiptView.Line] {
  [.init(key: "code", asked: nil, shown: key, found: key, notSeenOnScreen: nil)] + send.sorted { $0.key < $1.key }.map { line($0, $1) } + [line("group", "N")]
}

/// Lets a test hold an answer back.
@MainActor final class Gate {
  private var open = false, waiting: [CheckedContinuation<Void, Never>] = []
  func wait() async { if !open { await withCheckedContinuation { waiting.append($0) } } }
  func release() {
    open = true
    for one in waiting { one.resume() }
    waiting = []
  }
}
@MainActor func until(_ what: @MainActor () async -> Bool) async {
  for _ in 0..<2000 {
    if await what() { return }
    try? await Task.sleep(for: .milliseconds(1))
  }
}
extension LiveEvent.Body {
  /// The entries that it says something about.
  var jobs: [JobInSnapshot] {
    switch self {
    case .snapshot(let shot): shot.jobs
    case .job(let event): [event.job]
    default: []
    }
  }
}
extension TypingState {
  /// As if the shop had just said this of an entry. Its receipt is the proof.
  init(_ job: JobInSnapshot, at: Date) {
    let word: Book.Word = !job.state.needsProof ? .state(job.state) : job.receipt == nil ? .checking(again: false) : .timed(job.state, at)
    self.init(id: job.id, kind: job.kind, Facts(version: job.stateVersion, state: job.state, at: at), word, position: job.queuePosition, rev: job.receipt?.rev)!
  }
}
/// What stands there for an entry, as one job. nil = nothing is known, or it is being checked.
extension Station {
  func job(_ id: String) -> JobInSnapshot? {
    let state: JobState
    switch word(id) {
    case .nothing, .checking: return nil
    case .couldNotTell: state = .unsure
    case .state(let said), .plain(let said), .timed(let said, _): state = said
    }
    var job = JobInSnapshot(id: id, kind: mine.first { $0.id == id }?.kind ?? .add, state: state, stateVersion: max(1, book.facts(id)?.version ?? 0))
    (job.queuePosition, job.reason, job.receipt) = (book.position(id), book.reason(id), book.receipt(id))
    return job
  }
  /// Asks and waits for an answer that counts. The clock of a test stands still, so a question that would have to wait is a tap on "Try again".
  func read(_ id: String) async throws { if book.all[id]?.fails ?? 0 > 0 { try await ask(id) } else { _ = try await question(id) } }
}
/// What is kept of an entry and may be said of it. Saved and Undone only over their proof.
extension Entry {
  struct Last: Equatable { var state: JobState, stateVersion: Int }
  var last: Last? {
    guard let facts else { return nil }
    let state: JobState = switch Book.word(facts) {
    case .nothing, .checking: .checking
    case .couldNotTell: .unsure
    case .state(let said), .plain(let said), .timed(let said, _): said
    }
    return Last(state: state, stateVersion: facts.version)
  }
  var proven: Date? { facts?.proven }
}
