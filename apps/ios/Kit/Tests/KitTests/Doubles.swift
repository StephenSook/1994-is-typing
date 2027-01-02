import Foundation
import Testing
@testable import Kit

/// Timers that run only when the test says so.
@MainActor final class Timers {
  final class Timer {
    let seconds: TimeInterval, run: @MainActor () async -> Void
    var cancelled = false
    init(_ seconds: TimeInterval, _ run: @escaping @MainActor () async -> Void) { (self.seconds, self.run) = (seconds, run) }
  }
  var all: [Timer] = []
  var now: Date
  init(now: Date = Date(timeIntervalSince1970: 1_800_000_000)) { self.now = now }
  var later: Later {
    { seconds, run in
      let timer = Timer(seconds, run)
      self.all.append(timer)
      return { timer.cancelled = true }
    }
  }
  var clock: Clock { Clock(now: { self.now }, later: later) }
  func last(_ seconds: TimeInterval, _ place: SourceLocation = #_sourceLocation) -> Timer {
    if let timer = all.last(where: { $0.seconds == seconds }) { return timer }
    Issue.record("no timer of \(seconds) s, only \(all.map(\.seconds))", sourceLocation: place)
    return Timer(seconds) {}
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
  func send(_ text: String) throws { sent.append(text) }
  func close() { closed += 1 }
  func say(_ event: LiveEvent) { onMessage?(String(decoding: try! Contract.write(event), as: UTF8.self)) }
}

func json(_ value: some Encodable) -> Data { try! Contract.write(value) }
/// How every function of the database gives back a job. Nobody checks it here, so a test can also send a bad one.
func json(_ job: JobInSnapshot, shop: String = Recorded.read(GuestShop.self, "requests/guest-shop").shopId) -> Data { json(JobAnswer(job: job, shopId: shop, rightsVersion: 1)) }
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
