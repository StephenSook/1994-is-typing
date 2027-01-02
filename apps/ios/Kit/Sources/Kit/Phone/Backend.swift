// The shop's database and the Gatekeeper, as apps/web/src/phone/{backend,answer}.ts speaks to them.
// The guest's key goes in a body or a header, never in an address.
import Foundation

public struct Addresses: Sendable, Equatable {
  public var url: URL, key: String, gate: URL
  public init?(url: String?, key: String?, gate: String?) {
    func trim(_ s: String?) -> String { (s ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
    func address(_ s: String?) -> URL? { URL(string: trim(s)).flatMap { $0.host()?.isEmpty == false ? $0 : nil } }
    // Without all three there is no old computer to talk to, and the app says so.
    guard let url = address(url), let gate = address(gate), !trim(key).isEmpty else { return nil }
    (self.url, self.key, self.gate) = (url, trim(key), gate)
  }
}

/// A bad reply does not tell us whether the database accepted the job.
public enum Unclear: Error, Equatable { case answer(String), noSuchJob
  /// Nobody can tell what the receipt said, but the state and its version could be read, and those are kept.
  case damaged(JobInSnapshot)
}
/// Refused by a server, or no server reached (status 0). Never holds the server's own text, because that can be private.
public struct ServerError: Error, Equatable {
  /// Why the shop does not take an entry back, in the `details` of its answer.
  public enum Word: String, Sendable {
    case only_an_add, not_saved, changed_later, cannot_rebuild, index, preview_too_large
    /// The preview does not stand any more, and a new one can.
    case book_moved, no_preview
    /// Another question brings no other answer. A word that this app does not know is none of these: then it did not work, and nothing more is said.
    var isFinal: Bool { self != .book_moved && self != .no_preview }
  }
  /// To a search: more records match than one answer holds, or the one that matches is too large. This is about what was typed, never about
  /// the right to see.
  public enum TooMuch: String, Sendable { case search_too_wide, answer_too_large }
  public var tooMuch: TooMuch?
  public var status: Int, code: String?, word: Word?
  /// Does it say that this person may not see the book now? For a question about the book, not for a wish.
  var isNo: Bool { Outcome.isNo(status) && tooMuch == nil }
  /// So many seconds the shop wants to be left alone.
  public var after: TimeInterval = 0
  public init(status: Int, code: String? = nil, word: Word? = nil, after: TimeInterval = 0) { (self.status, self.code, self.word, self.after) = (status, code, word, after) }
}
public enum Misuse: Error, Equatable { case noShop, wrongShop, wrongForm, wrongAnswer, anotherShop, sameNumberOtherBody, closed, unread, oldPreview, anotherRecord, noRecord }

/// Reads what the database said about one job, and believes it only when it is about this job in this shop.
/// Only a draft can be known under another number: when two phones send it, both get the one job that was accepted first.
public func cloudAnswer(_ data: Data, id: String, shopId: String, kind: JobKind? = nil, draftId: String? = nil) throws -> JobInSnapshot {
  if String(decoding: data, as: UTF8.self).trimmed == "null" { throw Unclear.noSuchJob }
  var named: JobState?
  let whole = try? Contract.read(JobAnswer.self, from: data)
  guard let answer = whole ?? withoutReceipt(data, &named) else { throw Unclear.answer("Wrong job answer") }
  var job = answer.job
  let same = job.id == id ? draftId == nil || answer.draftId == nil || answer.draftId == draftId : draftId != nil && answer.draftId == draftId
  guard same, answer.shopId == shopId, kind == nil || job.kind == kind else { throw Unclear.answer("Wrong job answer") }
  if whole == nil || job.receipt.map({ $0.place != .cloud }) == true {
    (job.named, job.state, job.receipt, job.reason) = (named ?? job.state, .unsure, nil, nil)
    throw Unclear.damaged(job)
  }
  // The receipt did not fit into the answer, so nobody can tell what is in the file.
  if job.receiptTooLarge == true { (job.named, job.state) = (job.state, .unsure) }
  return job
}
/// A damaged answer without its receipt, its reason and its place, which can be what is wrong with it. `named` = the state that stands in it.
private func withoutReceipt(_ data: Data, _ named: inout JobState?) -> JobAnswer? {
  guard case .object(var said)? = try? Contract.json(from: data), case .text(let word)? = said["state"], let state = JobState(rawValue: word) else { return nil }
  for key in ["receipt", "reason", "queuePosition"] { said[key] = nil }
  said["state"] = .text("unsure")
  named = state
  return try? Contract.read(JobAnswer.self, from: .object(said))
}

public typealias Later = @MainActor (_ seconds: TimeInterval, _ run: @escaping @MainActor () async -> Void) -> Cancel
public typealias Cancel = @MainActor () -> Void

public struct Clock {
  /// What the clock on the wall says. Anybody can set it, so it is only for times that a person or the server names.
  public var now: @MainActor () -> Date, later: Later
  /// Seconds that really went by, also while the phone slept. Nobody can set them back.
  public var steady: @MainActor () -> TimeInterval
  public init(now: @escaping @MainActor () -> Date, steady: (@MainActor () -> TimeInterval)? = nil, later: @escaping Later) {
    (self.now, self.later) = (now, later)
    self.steady = steady ?? { now().timeIntervalSinceReferenceDate }
  }
  @MainActor public static let real = Clock(now: { Date() }, steady: { TimeInterval(clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)) / 1e9 }) { seconds, run in
    let wait = Task { @MainActor in try? await Task.sleep(for: .seconds(seconds)) }
    // The work is not in the task that waits: putting the timer away stops the wait, never work that has begun, even when that work does it.
    Task { @MainActor in
      await wait.value
      if !wait.isCancelled { await run() }
    }
    return { wait.cancel() }
  }
}

@MainActor public final class Backend {
  public typealias Send = @Sendable (URLRequest) async throws -> (Data, Int)

  private let addresses: Addresses, send: Send, later: Later
  let signIn: SignIn?
  public private(set) var session: DoorRequest?
  public var onWakeError: (any Error) -> Void = { _ in }
  private var wakes: [String: Task<WakeAnswer, any Error>] = [:], retries: [String: Cancel] = [:]
  private var generation = 0, opening = 0

  public init(_ addresses: Addresses, session: DoorRequest? = nil, later: @escaping Later = Clock.real.later, signIn: SignIn? = nil, send: @escaping Send = Backend.network) {
    (self.addresses, self.session, self.later, self.signIn, self.send) = (addresses, session, later, signIn, send)
  }

  /// No cookies, no cache, no following to another address. An answer that does not end is cut off, one byte over the limit.
  public static let network: Send = {
    let config = URLSessionConfiguration.ephemeral
    config.requestCachePolicy = .reloadIgnoringLocalCacheData
    // Station gives up after 25 seconds by itself. What comes a little later is heard all the same, because it can speak against a Saved.
    config.timeoutIntervalForRequest = 2 * Times.questionLimit
    let session = URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    return { request in
      let (bytes, response) = try await session.bytes(for: request)
      var data = Data()
      for try await byte in bytes {
        data.append(byte)
        if data.count > Contract.longest { bytes.task.cancel(); break }
      }
      let http = response as? HTTPURLResponse, status = http?.statusCode ?? 0
      // The one question that is asked again and again by itself waits as long as the shop says.
      if status >= 400, request.url?.lastPathComponent == "read_job", let after = http?.value(forHTTPHeaderField: "Retry-After").flatMap(TimeInterval.init), after > 0 { throw ServerError(status: status, after: after) }
      return (data, status)
    }
  }()

  // MARK: The database

  func request(_ name: String, _ args: [String: JSON]) throws -> URLRequest {
    var args = args
    // Every question names its shop. Only somebody who asks for a new one has none yet.
    if name != "open_guest_shop" {
      guard let session else { throw Misuse.noShop }
      args["shop_id"] = .text(session.shopId)
      if let guest = session.guestCredential { args["guest_credential"] = .text(guest) }
    }
    var request = try bare(name, args)
    if name != "open_guest_shop" { sign(&request) }
    return request
  }
  /// Read anew for each call, because the person can sign out at any time. A guest has a credential, and needs no number.
  private func sign(_ request: inout URLRequest) {
    guard let session, session.guestCredential == nil, let number = signIn?.number else { return }
    request.setValue(number, forHTTPHeaderField: SignIn.header)
  }

  private func bare(_ name: String, _ args: [String: JSON]) throws -> URLRequest {
    var request = URLRequest(url: addresses.url.appending(path: "rest/rpc/" + name))
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue(addresses.key, forHTTPHeaderField: "apikey")
    request.httpBody = try Contract.write(args)
    return request
  }

  /// The body of a good answer. A refusal keeps its status, its code and a word that we know, and nothing else.
  /// One that is too long is not read at all, so it says nothing: neither yes nor no.
  nonisolated static func body(_ data: Data, _ status: Int) throws -> Data {
    guard data.count <= Contract.longest else { throw Unclear.answer("Too long") }
    if (200..<300).contains(status) { return data }
    struct Code: Decodable { var code: String? }
    struct Details: Decodable { var details: String? }
    // Each by itself, so that details of another kind take nothing away from the code.
    let read = JSONDecoder(), word = (try? read.decode(Details.self, from: data))?.details
    var error = ServerError(status: status, code: (try? read.decode(Code.self, from: data))?.code, word: status == 409 ? word.flatMap(ServerError.Word.init) : nil)
    if status == 422 { error.tooMuch = word.flatMap(ServerError.TooMuch.init) }
    throw error
  }

  private func call(_ name: String, _ args: [String: JSON]) async throws -> Data {
    let request = try request(name, args)
    let (data, status) = try await reach(request)
    return try Self.body(data, status)
  }

  private func reach(_ request: URLRequest) async throws -> (Data, Int) {
    do { return try await send(request) } catch let error as ServerError { throw error } catch { throw ServerError(status: 0) }
  }

  private func job(_ name: String, _ args: [String: JSON], _ id: String, _ kind: JobKind? = nil, draftId: String? = nil) async throws -> JobInSnapshot {
    guard let shopId = session?.shopId else { throw Misuse.noShop }
    let now = generation
    let answer = try cloudAnswer(try await call(name, args), id: id, shopId: shopId, kind: kind, draftId: draftId)
    // A failed wake must not put an accepted job back on the phone. A job whose first answer
    // was lost is only seen here by reading it back, and it needs the machine just as much.
    if now == generation, answer.state == .waiting { wakeQuietly(id) }
    return answer
  }

  public func openGuestShop() async throws -> GuestShop {
    opening += 1
    let attempt = opening
    let guest = try Contract.read(GuestShop.self, from: try await call("open_guest_shop", [:]))
    guard attempt == opening else {
      await end(guest)
      throw Misuse.anotherShop
    }
    enter(guest)
    return guest
  }

  public func enter(_ guest: GuestShop) {
    stopWakes()
    opening += 1
    session = DoorRequest(shopId: guest.shopId, guestCredential: guest.guestCredential)
  }

  /// Holds no key any more. A shop that is still being opened is not entered when it comes.
  public func leave() {
    stopWakes()
    opening += 1
    session = nil
  }

  /// Ends a session that this phone got and will not use. It runs out by itself when the server cannot be reached.
  public func end(_ guest: GuestShop) async {
    guard let request = try? bare("end_guest_session", ["shop_id": .text(guest.shopId), "guest_credential": .text(guest.guestCredential)]) else { return }
    _ = try? await reach(request)
  }

  /// Proposed name and answer: the credential of a shop that somebody invited this phone to.
  public func join(_ invitation: String) async throws -> GuestShop {
    let (data, status) = try await reach(bare("join_guest_shop", ["invitation": .text(invitation)]))
    return try Contract.read(GuestShop.self, from: Self.body(data, status))
  }

  /// The phone that opened the shop closes it now, with every phone and invitation in it. A phone that joined only leaves, and the shop
  /// goes on. It needs only the key, also when this phone is in no shop any more.
  public func endGuest(_ guest: GuestShop, joined: Bool) async throws {
    let (data, status) = try await reach(bare(joined ? "end_guest_session" : "end_guest_shop", ["shop_id": .text(guest.shopId), "guest_credential": .text(guest.guestCredential)]))
    _ = try Self.body(data, status)
  }

  public nonisolated static func addArguments(_ job: CloudJob) throws -> [String: JSON] {
    ["job": try JSONDecoder().decode(JSON.self, from: Contract.write(job))]
  }
  public func addJob(_ job: CloudJob) async throws -> JobInSnapshot {
    try job.check()
    guard job.job.shopId == session?.shopId else { throw Misuse.wrongShop }
    return try await self.job("add_job", Self.addArguments(job), job.job.id, job.job.kind, draftId: job.job.draftId)
  }
  public func readJob(_ id: String, shopId: String? = nil, kind: JobKind? = nil) async throws -> JobInSnapshot {
    guard let session, shopId == nil || shopId == session.shopId else { throw Misuse.wrongShop }
    return try await job("read_job", ["job_id": .text(id)], id, kind)
  }
  public func findRecords(_ formId: String, _ query: String) async throws -> [RecordRow] {
    let rows = try Contract.read([RecordRow].self, from: try await call("find_records", ["form_id": .text(formId), "query": .text(query)]))
    guard rows.allSatisfy({ $0.formId == formId }) else { throw Misuse.wrongForm }
    return rows
  }
  public func keepMine(_ id: String, over previous: String, rowVersion: Int, seenHash: String) async throws -> JobInSnapshot {
    try await job("keep_mine", ["request_id": .text(id), "job_id": .text(previous), "row_version": .number(Double(rowVersion)), "seen_hash": .text(seenHash)], id, .edit)
  }
  /// One question. Nil = the shop has asked a machine for it, and there is none yet.
  public func previewUndo(_ target: String, head: Int) async throws -> UndoPreview? {
    let said = try Contract.read(PreviewAnswer.self, from: try await call("preview_undo", ["target_job_id": .text(target), "expected_head": .number(Double(head))]))
    guard case .preview(let answer) = said else { return nil }
    guard answer.expectedHead == head, answer.targetJobId == target else { throw Misuse.wrongAnswer }
    return answer
  }
  public func requestUndo(_ id: String, previewId: String) async throws -> JobInSnapshot {
    try await job("request_undo", ["request_id": .text(id), "preview_id": .text(previewId)], id, .undo)
  }

  // MARK: The Gatekeeper

  private func gate(_ path: String, _ body: some Encodable) async throws -> (Data, Int) {
    var request = URLRequest(url: addresses.gate.appending(path: path))
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = try Contract.write(body)
    sign(&request)
    let (data, status) = try await reach(request)
    guard data.count <= Contract.longest else { throw Unclear.answer("Too long") }
    guard (200..<300).contains(status) || (path == "door" && [426, 503].contains(status)) else { throw ServerError(status: status) }
    return (data, status)
  }

  public func door() async throws -> DoorAnswer {
    guard let session else { throw Misuse.noShop }
    let (data, status) = try await gate("door", session)
    let answer = try Contract.read(DoorAnswer.self, from: data)
    let want = switch answer {
    case .aws, .old_pc: 200
    case .starting, .wait: 202
    case .old_app: 426
    case .practice: 503
    }
    if case .practice = answer, session.guestCredential == nil { throw Misuse.wrongAnswer }
    guard status == want else { throw Misuse.wrongAnswer }
    return answer
  }

  public func wakeQuietly(_ jobId: String? = nil) { Task { _ = try? await wake(jobId) } }

  /// One wake for each job. A wake that failed is tried again by itself, a little later each time.
  @discardableResult public func wake(_ jobId: String? = nil, delay: TimeInterval = 1) async throws -> WakeAnswer {
    guard let session else { throw Misuse.noShop }
    if let jobId, let pending = wakes[jobId] { return try await pending.value }
    let now = generation
    if let jobId { retries.removeValue(forKey: jobId)?() }
    let body = WakeRequest(shopId: session.shopId, jobId: jobId, guestCredential: session.guestCredential)
    let sent = Task { try Contract.read(WakeAnswer.self, from: try await gate("wake", body).0) }
    if let jobId { wakes[jobId] = sent }
    do { return try await sent.value } catch {
      guard now == generation else { throw error }
      if let jobId, wakes[jobId] == sent {
        wakes[jobId] = nil
        let status = (error as? ServerError)?.status ?? 0
        if status == 0 || status >= 500 || status == 429 {
          retries[jobId] = later(delay) { [weak self] in
            guard let self, now == self.generation else { return }
            self.retries[jobId] = nil
            _ = try? await self.wake(jobId, delay: min(60, delay * 2))
          }
        }
      }
      onWakeError(error)
      throw error
    }
  }

  public func stopWakes() {
    generation += 1
    for cancel in retries.values { cancel() }
    (retries, wakes) = ([:], [:])
  }
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
  func urlSession(_: URLSession, task _: URLSessionTask, willPerformHTTPRedirection _: HTTPURLResponse, newRequest _: URLRequest) async -> URLRequest? { nil }
}
