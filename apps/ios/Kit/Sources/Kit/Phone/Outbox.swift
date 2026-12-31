// The line on this phone. One job at a time and in order. An unclear answer is read back before anything is sent again.
// The same rules as apps/web/src/phone/{outbox,delivery}.ts.
import Foundation

/// What became of one try.
public enum Outcome: Sendable {
  case answer(JobInSnapshot), failed(String), pendingRead, sendAgain, retry(any Error)

  private static let temporary: Set<String> = [
    "DB_UNAVAILABLE", "DATABASE_UNAVAILABLE", "DATABASE_CONNECTION_LIMIT", "DB_ASLEEP",
    "40001", "40P01", "55P03", "57014", "57P01", "57P02", "57P03", "53300",
    "ETIMEDOUT", "ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "ERR_NETWORK",
  ]

  /// The meaning of an error for one job. `checking` = the job was only read back.
  public init(_ error: any Error, checking: Bool) {
    // The database keeps one job for each number, so sending it again is safe.
    if checking, error as? Unclear == .noSuchJob { self = .sendAgain; return }
    if error is Unclear || error is ContractError || error is DecodingError {
      guard checking else { self = .pendingRead; return }
      if case .answer(let why)? = error as? Unclear { self = .failed(why) } else { self = .failed("Invalid job answer") }
      return
    }
    self = Self.permanentReason(error).map(Outcome.failed) ?? .retry(error)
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
  private let onChange: (Int, JobInSnapshot?) -> Void, onError: (any Error) -> Void
  private let life: Int
  private var online: Bool, closed = false, more = false
  private var failures = 0
  private var cancel: Cancel?
  private var running: Task<Void, Never>?

  public init(_ storage: Storage, shopId: String, life: Int = 0, online: Bool = true, later: @escaping Later = Clock.real.later, send: @escaping Send, read: @escaping Read,
              onChange: @escaping (Int, JobInSnapshot?) -> Void = { _, _ in }, onError: @escaping (any Error) -> Void = { _ in }) {
    self.life = life
    (self.storage, self.shopId, self.online, self.later, self.send, self.read, self.onChange, self.onError) = (storage, shopId, online, later, send, read, onChange, onError)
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
        do { try await deliver() } catch { onError(error) }
      } while more && online && !closed && cancel == nil
      running = nil
    }
    running = work
    await work.value
  }

  private func deliver() async throws {
    while online, !closed, cancel == nil {
      more = false
      guard let first = try await storage.first(shop: shopId), online, !closed else { return }
      let outcome = await attempt(first)
      if closed { return }
      let goOn = try await settle(first, outcome)
      if !goOn {
        if online {
          cancel = later(pause) { [weak self] in
            self?.cancel = nil
            await self?.drain()
          }
        }
        return
      }
    }
  }

  /// The wait after the last failure. It grows to a minute.
  public var pause: TimeInterval { min(60, pow(2, Double(max(0, failures - 1)))) }

  private func attempt(_ waiting: Waiting) async -> Outcome {
    let job: CloudJob
    switch good(waiting) {
    case .success(let it): job = it
    case .failure(let why): return .failed(why.reason)
    }
    do { return .answer(try await waiting.checking ? read(job.job.id, shopId) : send(job)) } catch { return Outcome(error, checking: waiting.checking) }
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
      failures += 1
      try await storage.mark(waiting.place, checking: false)
      return false
    case .pendingRead:
      // Remembered across a restart. Never sent again just because a read failed.
      try await storage.mark(waiting.place, checking: true)
      return true
    case .failed(let reason):
      let id = id ?? (try? Contract.read(CloudJob.self, from: waiting.body))?.job.id
      try await storage.fail(waiting.place, id: id, reason: reason)
      failures = 0
      if !closed { onChange(try await count(), nil) }
    case .answer(let answer):
      try await storage.finish(waiting.place)
      failures = 0
      if !closed { onChange(try await count(), answer) }
    }
    return true
  }

  /// The request for one try, and its answer. For a send that the system does while the app is away. Both ways ask and read the same.
  public static func request(_ waiting: Waiting, _ job: CloudJob, _ backend: Backend) throws -> URLRequest {
    waiting.checking ? try backend.request("read_job", ["job_id": .text(job.job.id)]) : try backend.request("add_job", Backend.addArguments(job))
  }
  public nonisolated static func outcome(_ data: Data, _ status: Int, _ failure: (any Error)?, id: String, kind: JobKind, checking: Bool) -> Outcome {
    if failure != nil { return Outcome(ServerError(status: 0), checking: checking) }
    do { return .answer(try cloudAnswer(try Backend.body(data, status), id: id, kind: checking ? nil : kind)) } catch { return Outcome(error, checking: checking) }
  }

  /// The next job for a send while the app is not on the screen. A damaged one is put aside first.
  public func next() async throws -> (Waiting, CloudJob)? {
    while !closed, let first = try await storage.first(shop: shopId) {
      switch good(first) {
      case .success(let job): return (first, job)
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
