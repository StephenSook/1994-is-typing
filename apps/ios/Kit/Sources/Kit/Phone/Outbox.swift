// The line on this phone. One job at a time and in order. An unclear answer is read back before anything is sent again.
// The same rules as apps/web/src/phone/{outbox,delivery}.ts.
import CryptoKit
import Foundation

/// What became of one try.
public enum Outcome: Sendable {
  case answer(JobInSnapshot), failed(String), pendingRead, sendAgain, retry(any Error)
  /// Refused, but an earlier try can have arrived. So the shop is asked before this is believed.
  case doubted(String)

  private static let temporary: Set<String> = [
    "DB_UNAVAILABLE", "DATABASE_UNAVAILABLE", "DATABASE_CONNECTION_LIMIT", "DB_ASLEEP",
    "40001", "40P01", "55P03", "57014", "57P01", "57P02", "57P03", "53300",
    "ETIMEDOUT", "ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "ERR_NETWORK",
  ]

  /// The shop does not know this phone any more. That tells nothing about an entry which went out before.
  static let shopOver: Set<Int> = [401, 403, 404, 410]

  /// The meaning of an error for one job. `step` = how far the job was before this try.
  public init(_ error: any Error, step: Step) {
    if !step.maySend {
      // Only "null" says that the shop does not know the number. A 404 can also mean that the shop itself is gone, and whatever else
      // is wrong with the question is no answer about the job either.
      self = error as? Unclear == .noSuchJob ? .sendAgain : .retry(error)
      return
    }
    if error is Unclear || error is ContractError || error is DecodingError { self = .pendingRead; return }
    if step == .again, let status = (error as? ServerError)?.status, Self.shopOver.contains(status) { self = .retry(error); return }
    guard let reason = Self.permanentReason(error) else { self = .retry(error); return }
    self = step == .new ? .failed(reason) : .doubted(reason)
  }

  private static func permanentReason(_ error: any Error) -> String? {
    guard let error = error as? ServerError else { return nil }
    // 401: the sign-in ran out. The jobs wait on the phone until the person signs in again.
    if error.status >= 500 || [0, 401, 408, 429].contains(error.status) { return nil }
    if let code = error.code, !code.isEmpty { return temporary.contains(code) || code.hasPrefix("08") ? nil : code }
    return error.status >= 400 ? String(error.status) : nil
  }
}

@MainActor public final class Outbox {
  public typealias Send = @MainActor (CloudJob) async throws -> JobInSnapshot
  public typealias Read = @MainActor (_ id: String, _ shopId: String) async throws -> JobInSnapshot

  public let shopId: String
  private let storage: Storage, send: Send, read: Read, later: Later
  private let onChange: (Int, JobInSnapshot?) -> Void, onLate: (JobInSnapshot) -> Void, onError: (any Error) -> Void
  private let life: Int, now: () -> Date
  private var online: Bool, closed = false, more = false
  private var failures = 0
  private var cancel: Cancel?
  private var running: Task<Void, Never>?

  public init(_ storage: Storage, shopId: String, life: Int = 0, online: Bool = true, now: @escaping () -> Date = Date.init, later: @escaping Later = Clock.real.later, send: @escaping Send, read: @escaping Read,
              onChange: @escaping (Int, JobInSnapshot?) -> Void = { _, _ in }, onLate: @escaping (JobInSnapshot) -> Void = { _ in }, onError: @escaping (any Error) -> Void = { _ in }) {
    (self.life, self.now) = (life, now)
    (self.storage, self.shopId, self.online, self.later, self.send, self.read, self.onChange, self.onLate, self.onError) = (storage, shopId, online, later, send, read, onChange, onLate, onError)
    if online { Task { await drain() } }
  }

  public func count() async throws -> Int { try await storage.count(shop: shopId) }
  public func failed() async throws -> [Failed] { try await storage.failed(shop: shopId) }

  /// Returns when the job is on the disk. The sending goes on by itself, so a slow network never holds the screen.
  public func enqueue(_ job: CloudJob) async throws {
    try job.check()
    guard !closed else { throw Misuse.closed }
    guard job.job.shopId == shopId else { throw Misuse.wrongShop }
    try await storage.enqueue(job, life: life)
    if !closed { onChange(try await count(), nil) }
    Task { await drain() }
  }

  public func setOnline(_ value: Bool) async {
    online = value
    cancel?()
    cancel = nil
    await drain()
  }

  public func close() {
    closed = true
    cancel?()
  }

  /// Sends what waits. A second call while one runs only makes the first one look again.
  public func drain() async {
    guard online, !closed, cancel == nil else { return }
    if let running {
      more = true
      return await running.value
    }
    let work = Task {
      repeat {
        more = false
        do { try await deliver() } catch {
          // The phone could not read or write its file. Nothing else would start the line again.
          onError(error)
          failures += 1
          retryLater()
        }
      } while more && online && !closed && cancel == nil
      running = nil
    }
    running = work
    await work.value
  }

  private func deliver() async throws {
    while online, !closed, cancel == nil {
      more = false
      guard let first = try await toSend() else { return }
      let outcome = await attempt(first)
      if closed {
        // The line was opened again meanwhile. The version still counts, when the entry is still here.
        if case .answer(let answer) = outcome { onLate(answer) }
        return
      }
      let goOn = try await settle(first, outcome)
      if !goOn {
        retryLater()
        return
      }
    }
  }

  private func retryLater() {
    guard online, !closed else { return }
    cancel = later(pause) { [weak self] in
      self?.cancel = nil
      await self?.drain()
    }
  }

  /// The first in line. When it may go out, the disk says "sent" before it does: from then on nobody can know whether the shop has it.
  private func toSend() async throws -> Waiting? {
    guard let first = try await storage.first(shop: shopId), online, !closed else { return nil }
    guard first.step.maySend else { return first }
    try await storage.mark(first.place, .sent)
    if online, !closed {
      onChange(try await count(), nil) // From now on it counts as one that went out.
      if online, !closed { return first }
    }
    // A closed line leaves it as it is: a new line of the same shop may have sent it already.
    if closed { return nil }
    // The network went away while the disk was busy. It did not go out after all.
    try await storage.mark(first.place, first.step)
    if !closed { onChange(try await count(), nil) }
    return nil
  }

  /// The wait after the last failure. It grows to a minute.
  public var pause: TimeInterval { min(60, pow(2, Double(max(0, failures - 1)))) }

  private func attempt(_ waiting: Waiting) async -> Outcome {
    let job: CloudJob
    switch good(waiting) {
    case .success(let it): job = it
    case .failure(let why): return .failed(why.reason)
    }
    do { return .answer(try await waiting.step.maySend ? send(job) : read(job.job.id, shopId)) } catch { return Outcome(error, step: waiting.step) }
  }

  struct Damaged: Error { let reason: String }
  private func good(_ waiting: Waiting) -> Result<CloudJob, Damaged> {
    guard let job = try? Contract.read(CloudJob.self, from: waiting.body) else { return .failure(Damaged(reason: "Invalid job")) }
    return job.job.shopId == shopId ? .success(job) : .failure(Damaged(reason: "Wrong shop"))
  }

  /// Writes down what a try meant. True = the next job may go. Every way to send ends here, also the one in the background.
  /// `id` is needed when the body is not at hand.
  @discardableResult public func settle(_ waiting: Waiting, _ outcome: Outcome, id: String? = nil) async throws -> Bool {
    switch outcome {
    case .retry(let error):
      failures += 1
      onError(error)
      return false
    case .sendAgain:
      // The shop does not know the number. Refused before and still unknown: now the refusal counts.
      if let reason = try await storage.refusal(waiting.place) { return try await settle(waiting, .failed(reason), id: id) }
      failures += 1
      try await storage.mark(waiting.place, .again)
      if !closed { onChange(try await count(), nil) }
      return false
    case .doubted(let reason):
      try await storage.doubt(waiting.place, reason: reason)
      if !closed { onChange(try await count(), nil) }
    case .pendingRead:
      // Remembered across a restart. Never sent again just because a read failed.
      try await storage.mark(waiting.place, .ask)
      if !closed { onChange(try await count(), nil) }
      return true
    case .failed(let reason):
      let id = id ?? (try? Contract.read(CloudJob.self, from: waiting.body))?.job.id
      try await storage.fail(waiting.place, id: id, reason: reason)
      failures = 0
      if !closed { onChange(try await count(), nil) }
    case .answer(let answer):
      try await storage.finish(waiting.place, answer, at: now())
      failures = 0
      if !closed { onChange(try await count(), answer) }
    }
    return true
  }

  /// The request for one try, and its answer. For a send that the system does while the app is away. Both ways ask and read the same.
  public static func request(_ waiting: Waiting, _ job: CloudJob, _ backend: Backend) throws -> URLRequest {
    waiting.step.maySend ? try backend.request("add_job", Backend.addArguments(job)) : try backend.request("read_job", ["job_id": .text(job.job.id)])
  }
  public nonisolated static func outcome(_ data: Data, _ status: Int, _ failure: (any Error)?, id: String, shopId: String, kind: JobKind, draftId: String? = nil, step: Step) -> Outcome {
    if failure != nil { return Outcome(ServerError(status: 0), step: step) }
    do { return .answer(try cloudAnswer(try Backend.body(data, status), id: id, shopId: shopId, kind: step.maySend ? kind : nil, draftId: step.maySend ? draftId : nil)) } catch { return Outcome(error, step: step) }
  }

  /// The next job for a send while the app is not on the screen. A damaged one is put aside first.
  /// The system can repeat such a send by itself, so a refusal of it is never the last word.
  public func next() async throws -> (Waiting, CloudJob)? {
    while !closed, let first = try await storage.first(shop: shopId) {
      switch good(first) {
      case .success(let job):
        if first.step.maySend {
          try await storage.mark(first.place, .sent)
          if !closed { onChange(try await count(), nil) }
        }
        return closed ? nil : (Waiting(place: first.place, body: first.body, step: first.step.maySend ? .again : .ask), job)
      case .failure(let why): try await settle(first, .failed(why.reason))
      }
    }
    return nil
  }
}

/// One number for one intent. A second tap on Save keeps the number, and only a new intent gets a new one.
@MainActor public final class JobNumbers {
  private let next: () -> String
  private var current: String?
  public init(next: @escaping () -> String = newNumber) { self.next = next }
  public func save() -> String {
    if current == nil { current = next() }
    return current!
  }
  public func start() { current = next() }
}
public func newNumber() -> String { UUID().uuidString.lowercased() }
/// The same number each time for the same wish, so that a second tap after a lost answer asks for the same thing.
func number(for wish: String...) -> String {
  var b = Array(SHA256.hash(data: Data(wish.map { "\($0.utf8.count):\($0)" }.joined().utf8)).prefix(16))
  (b[6], b[8]) = (b[6] & 0x0f | 0x80, b[8] & 0x3f | 0x80)
  return UUID(uuid: (b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15])).uuidString.lowercased()
}
