// The tests of outbox.test.ts, under the same names.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct OutboxTests {
  let shopId = newNumber(), timers = Timers()
  let folder = FileManager.default.temporaryDirectory.appending(path: "1994-" + newNumber())
  let calls = Calls()
  final class Calls {
    var sent: [CloudJob] = [], read: [String] = [], errors: [any Error] = [], changes: [(Int, JobInSnapshot?)] = []
    /// Answers to the next sends and reads. After them everything is accepted.
    var sends: [@MainActor (CloudJob) async throws -> JobInSnapshot] = [], reads: [@MainActor (String) async throws -> JobInSnapshot] = []
  }
  var file: URL { folder.appending(path: "line-3.db") }

  func job(_ id: String = newNumber()) -> CloudJob {
    var job = Recorded.add.job
    (job.id, job.shopId) = (id, shopId)
    return try! CloudJob(job)
  }
  static let answer = Recorded.snapshot.shot.jobs.first { $0.id == Recorded.add.job.id }!
  static func yes(_ id: String) -> JobInSnapshot {
    var a = answer
    a.id = id
    return a
  }
  func open(online: Bool = false, storage: Storage? = nil) throws -> Outbox {
    Outbox(try storage ?? Storage(file), shopId: shopId, online: online, later: timers.later,
           send: { job in
             calls.sent.append(job)
             let said = calls.sends.isEmpty ? Self.yes(job.job.id) : try await calls.sends.removeFirst()(job)
             return try cloudAnswer(json(said, shop: shopId), id: job.job.id, shopId: shopId, kind: job.job.kind)
           },
           read: { id, kind in
             calls.read.append(id)
             let said = calls.reads.isEmpty ? Self.yes(id) : try await calls.reads.removeFirst()(id)
             return try cloudAnswer(json(said, shop: shopId), id: id, shopId: shopId, kind: kind)
           },
           onChange: { calls.changes.append(($0, $1)) }, onError: { calls.errors.append($0) })
  }

  @Test func reload_keeps_the_line() async throws {
    let one = job()
    calls.sends = [{ _ in throw ServerError(status: 0) }]
    let first = try open()
    try await first.enqueue(one)
    await first.setOnline(true)
    #expect(calls.sent == [one])
    #expect(try await first.count() == 1 && timers.all.count == 1)
    first.close()
    let second = try open()
    #expect(try await second.count() == 1)
    await second.setOnline(true)
    // It went out once, so the shop is asked first, and it has it.
    #expect(calls.sent == [one] && calls.read == [one.job.id])
    #expect(try await second.count() == 0)
  }
  @Test func when_an_answer_cannot_be_written_down_the_line_asks_again_by_itself() async throws {
    let one = job(), storage = try Storage(file), line = try open(storage: storage)
    calls.sends = [{ job in await storage.full(true); return Self.yes(job.job.id) }]
    try await line.enqueue(one)
    await line.setOnline(true)
    #expect(calls.errors.count == 1 && timers.all.count == 1)
    await storage.full(false)
    await timers.all.first?.run()
    #expect(try await line.count() == 0)
    #expect(calls.sent == [one] && calls.read == [one.job.id], "it went out once, so it is asked about")
  }
  @Test func after_a_new_start_it_is_sent_again_only_when_the_shop_does_not_know_the_number() async throws {
    let one = job()
    calls.sends = [{ _ in throw ServerError(status: 0) }]
    let first = try open()
    try await first.enqueue(one)
    await first.setOnline(true)
    first.close()
    calls.reads = [{ _ in throw ServerError(status: 404) }, { _ in throw Unclear.noSuchJob }]
    let second = try open()
    await second.setOnline(true)
    #expect(calls.read.count == 1 && calls.sent == [one], "a 404 can also mean that the shop is gone")
    await timers.all.last!.run()
    #expect(calls.read.count == 2 && calls.sent == [one])
    await timers.all.last!.run()
    #expect(calls.sent == [one, one])
    #expect(try await second.count() == 0)
  }
  @Test func a_refusal_after_an_earlier_try_is_final_only_when_the_shop_does_not_know_the_number() async throws {
    for known in [true, false] {
      let one = job(), line = try open()
      (calls.sent, calls.read, calls.changes) = ([], [], [])
      calls.sends = [{ _ in throw ServerError(status: 0) }, { _ in throw ServerError(status: 409, code: "23505") }]
      calls.reads = [{ _ in throw Unclear.noSuchJob }, { if known { return Self.yes($0) }; throw Unclear.noSuchJob }]
      try await line.enqueue(one)
      await line.setOnline(true)
      await timers.all.last!.run()
      await timers.all.last!.run()
      #expect(calls.sent == [one, one] && calls.read.count == 2)
      #expect(try await line.count() == 0)
      #expect(try await line.failed().map(\.id) == (known ? [] : [one.job.id]))
      #expect(calls.changes.contains { $0.1?.id == one.job.id } == known)
      line.close()
    }
  }
  @Test func one_attempt_at_a_time_in_order_including_concurrent_taps() async throws {
    let (one, two) = (job(), job()), line = try open(), gate = Gate()
    async let a: Void = line.enqueue(one)
    async let b: Void = line.enqueue(one)
    _ = try await (a, b)
    try await line.enqueue(two)
    #expect(try await line.count() == 2)
    calls.sends = [{ job in await gate.wait(); return Self.yes(job.job.id) }]
    let first = Task { await line.setOnline(true) }
    await until { calls.sent.count == 1 }
    let again = Task { await line.setOnline(true) }
    #expect(try await line.count() == 2 && calls.sent.count == 1)
    gate.release()
    await first.value
    await again.value
    #expect(calls.sent == [one, two])
    #expect(try await line.count() == 0)
  }
  @Test func same_number_with_another_body_stops_before_and_after_acknowledgement() async throws {
    let one = job(), line = try open()
    var other = one.job
    other.placeVersion += 1
    try await line.enqueue(one)
    await #expect(throws: Misuse.sameNumberOtherBody) { try await line.enqueue(CloudJob(other)) }
    #expect(calls.sent.isEmpty)
    await line.setOnline(true)
    line.close()
    let again = try open(online: true)
    try await again.enqueue(one)
    await #expect(throws: Misuse.sameNumberOtherBody) { try await again.enqueue(CloudJob(other)) }
    #expect(calls.sent.count == 1)
  }
  @Test func retries_the_first_job_with_growing_delays_and_wakes_on_return() async throws {
    let line = try open()
    calls.sends = [{ _ in throw ServerError(status: 0) }]
    calls.reads = [{ _ in throw ServerError(status: 0) }]
    try await line.enqueue(job())
    await line.setOnline(true)
    await timers.all[0].run()
    #expect(timers.all[1].seconds > timers.all[0].seconds)
    await line.setOnline(false)
    #expect(timers.all[1].cancelled)
    await line.setOnline(true)
    #expect(try await line.count() == 0)
  }
  @Test func only_a_matching_database_answer_releases_the_job() async throws {
    let one = job(), line = try open()
    calls.sends = [{ _ in Self.yes(newNumber()) }]
    calls.reads = [{ _ in throw ServerError(status: 0) }]
    try await line.enqueue(one)
    await line.setOnline(true)
    #expect(try await line.count() == 1 && calls.read == [one.job.id])
    line.close()
    let again = try open()
    await again.setOnline(true)
    #expect(calls.read.count == 2 && calls.sent.count == 1)
    #expect(try await again.count() == 0)
  }
  @Test func rejects_jobs_for_another_shop_and_after_the_end() async throws {
    let line = try open(online: true)
    await #expect(throws: Misuse.wrongShop) { try await line.enqueue(Recorded.add) }
    line.close()
    await #expect(throws: Misuse.closed) { try await line.enqueue(job()) }
    #expect(try await line.count() == 0 && calls.sent.isEmpty)
  }
  @Test(arguments: [ServerError(status: 409, code: "WRITE_CONFLICT"), ServerError(status: 409, code: "23505"), ServerError(status: 400)])
  func keeps_a_refused_job_and_sends_the_rest_in_order(_ error: ServerError) async throws {
    let jobs = [job(), job(), job()], line = try open()
    calls.sends = [{ _ in throw error }]
    for one in jobs { try await line.enqueue(one) }
    await line.setOnline(true)
    #expect(calls.sent == jobs && calls.read.isEmpty && timers.all.isEmpty)
    line.close()
    let again = try open()
    try await again.enqueue(jobs[0])
    await again.setOnline(true)
    #expect(calls.sent.count == 3)
    let failed = try await again.failed()
    #expect(failed.map(\.reason) == [error.code ?? "400"] && failed.map(\.id) == [jobs[0].job.id])
    #expect(try Contract.read(CloudJob.self, from: failed[0].body) == jobs[0])
  }
  @Test(arguments: [ServerError(status: 429), ServerError(status: 503), ServerError(status: 400, code: "DB_UNAVAILABLE"), ServerError(status: 409, code: "40001"), ServerError(status: 400, code: "08006"), ServerError(status: 401, code: "invalid_credential")])
  func retries_temporary_failure_before_later_jobs(_ error: ServerError) async throws {
    let jobs = [job(), job()], line = try open()
    calls.sends = [{ _ in throw error }]
    for one in jobs { try await line.enqueue(one) }
    await line.setOnline(true)
    #expect(calls.sent == [jobs[0]])
    #expect(try await line.count() == 2)
    await timers.all[0].run()
    #expect(calls.read == [jobs[0].job.id] && calls.sent == [jobs[0], jobs[1]])
    #expect(try await line.failed().isEmpty)
  }
  @Test(arguments: ["wrong job", "invalid", "wrong place"]) func checks_an_unclear_answer_before_moving_on(_ problem: String) async throws {
    let jobs = [job(), job()], line = try open()
    calls.sends = [{ job in
      var a = Self.yes(job.job.id)
      switch problem {
      case "invalid": a.stateVersion = 0
      case "wrong job": a.id = jobs[1].job.id
      default:
        a = Recorded.snapshot.shot.jobs.first { $0.state == .saved }!
        (a.id, a.receipt!.jobId, a.receipt!.place) = (job.job.id, job.job.id, .practice)
      }
      return a
    }]
    for one in jobs { try await line.enqueue(one) }
    await line.setOnline(true)
    #expect(calls.read == [jobs[0].job.id] && calls.sent == jobs && timers.all.isEmpty)
    var right = Self.yes(jobs[0].job.id)
    right.rights = 1
    let first = calls.changes.filter { $0.0 == 1 }.map(\.1)
    #expect(first.contains(right))
    #expect(try await line.failed().isEmpty)
  }
  /// Unlike the web: an answer that nobody can use says nothing about the entry, so it stays an open question.
  @Test func an_entry_that_nobody_can_read_is_asked_about_again_and_holds_nobody_up() async throws {
    let jobs = [job(), job()], line = try open()
    calls.sends = [{ job in var a = Self.yes(job.job.id); a.kind = .undo; return a }]
    calls.reads = [{ _ in Self.yes(newNumber()) }]
    for one in jobs { try await line.enqueue(one) }
    await line.setOnline(true)
    #expect(calls.read.count == 1 && calls.sent == jobs, "the unclear one holds nobody up")
    #expect(try await line.failed().isEmpty)
    #expect(try await Storage(file).line(shop: shopId) == [jobs[0].job.id: .ask])
    await timers.all.last!.run()
    #expect(calls.read.count == 2 && calls.sent == jobs)
    #expect(try await line.count() == 0)
  }
  @Test func sends_again_when_the_database_never_got_the_job() async throws {
    let one = job(), line = try open()
    calls.sends = [{ _ in Self.yes(newNumber()) }]
    calls.reads = [{ _ in throw Unclear.noSuchJob }]
    try await line.enqueue(one)
    await line.setOnline(true)
    #expect(try await line.count() == 1)
    #expect(try await line.failed().isEmpty)
    await timers.all[0].run()
    #expect(calls.sent == [one, one])
    #expect(try await line.count() == 0)
  }
  @Test func keeps_corrupt_and_wrong_shop_entries_out_of_the_send_path() async throws {
    let storage = try Storage(file), good = job()
    try await storage.damage(shop: shopId, body: Data("null".utf8))
    try await storage.damage(shop: shopId, body: json(Recorded.add))
    let line = try open(storage: storage)
    try await line.enqueue(good)
    await line.setOnline(true)
    #expect(calls.sent == [good])
    #expect(try await line.failed().map(\.reason) == ["Invalid job", "Wrong shop"])
  }

  // MARK: Only on the iPhone

  /// An answer that is written down twice: nothing is lost and nothing comes twice.
  @Test func settling_the_same_place_twice_takes_nothing_else_away() async throws {
    let jobs = [job(), job()], storage = try Storage(file), line = try open(storage: storage)
    for one in jobs { try await line.enqueue(one) }
    let waiting = try #require(try await storage.first(shop: shopId))
    for _ in 0..<2 { try await line.settle(waiting, .answer(Self.yes(jobs[0].job.id))) }
    #expect(try await line.count() == 1)
  }
  @Test func entries_are_kept_before_there_is_a_shop() async throws {
    let storage = try Storage(file)
    let entries = (0..<3).map { Entry(id: newNumber(), formId: "customer", formVersion: 1, values: ["name": "Jo\u{e3}o \($0)"], send: ["name": "JO\u{c3}O"], at: Date(timeIntervalSince1970: Double($0))) }
    for entry in entries { try await storage.keep(entry, life: 0) }
    try await storage.keep(entries[0], life: 0)
    let again = try Storage(file)
    #expect(try await again.unsent() == entries)
    #expect(try await again.mine() == entries.reversed())
    var mine = job(entries[1].id).job
    mine.shopId = shopId
    try await again.enqueue(CloudJob(mine), life: 0)
    #expect(try await again.unsent() == [entries[0], entries[2]])
    try await again.forgetEverything(life: 1)
    #expect(try await again.unsent().isEmpty)
    #expect(try await again.mine().isEmpty)
    #expect(try await again.count(shop: shopId) == 0)
    #expect(onDisk("customer").isEmpty)
  }

  /// The files that still hold these letters.
  func onDisk(_ letters: String) -> [String] {
    let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
    return files.filter { (try? Data(contentsOf: $0))?.range(of: Data(letters.utf8)) != nil }.map(\.lastPathComponent)
  }

  enum Late: CaseIterable { case fails, succeeds, unclear, never, offline }
  /// The person takes everything away while a send is under way. Whatever its answer is, nothing of the customer comes back.
  @Test(arguments: Late.allCases, [true, false]) func a_wipe_while_a_send_is_under_way_leaves_nothing(_ late: Late, _ everything: Bool) async throws {
    let storage = try Storage(file), line = try open(storage: storage), gate = Gate()
    var body = job().job
    guard case .add(var entry) = body.ask else { return }
    entry.values = ["name": "PRIVATE NAME"]
    body.ask = .add(entry)
    let one = try CloudJob(body)
    calls.sends = [{ job in
      await gate.wait()
      switch late {
      case .fails: throw ServerError(status: 400, code: "23505")
      case .succeeds: return Self.yes(job.job.id)
      case .unclear: throw Unclear.answer("cut")
      case .never: throw Unclear.noSuchJob
      case .offline: throw ServerError(status: 0)
      }
    }]
    try await line.enqueue(one)
    #expect(!onDisk("PRIVATE NAME").isEmpty) // the control: before the wipe it is there
    let send = Task { await line.setOnline(true) }
    await until { calls.sent.count == 1 }
    let waiting = try #require(try await storage.first(shop: shopId))
    if everything { try await storage.forgetEverything(life: 1) } else { try await storage.forget(shop: shopId) }
    gate.release()
    await send.value
    // The same answers once more, past the loop above.
    for outcome in [Outcome.failed("23505"), .answer(Self.yes(one.job.id)), .pendingRead, .doubted("23505"), .sendAgain, .retry(ServerError(status: 0))] { try await line.settle(waiting, outcome) }
    #expect(try await line.failed().isEmpty)
    #expect(try await line.count() == 0)
    #expect(onDisk("PRIVATE NAME").isEmpty)
  }
  @Test func a_slow_write_from_before_the_wipe_brings_nothing_back() async throws {
    let storage = try Storage(file)
    let entry = Entry(id: newNumber(), formId: "f", formVersion: 1, values: ["name": "PRIVATE NAME"], send: [:], at: Date())
    try await storage.keep(entry, life: 0)
    try await storage.forgetEverything(life: 1)
    await #expect(throws: Misuse.closed) { try await storage.keep(entry, life: 0) }
    await #expect(throws: Misuse.closed) { try await storage.remember(entry, life: 0) }
    await #expect(throws: Misuse.closed) { try await storage.enqueue(job(), life: 0) }
    try await storage.keep(entry.id, Facts(version: 1, state: .waiting, at: Date()))
    try await storage.note(.there, on: entry.id)
    #expect(onDisk("PRIVATE NAME").isEmpty)
    try await storage.keep(entry, life: 1)
    #expect(try await storage.mine() == [entry])
  }
  private func done(_ state: JobState, _ doubt: Facts.Doubt? = nil) -> Facts {
    var facts = Facts(version: 4, state: state)
    (facts.proven, facts.doubt) = (Date(), doubt)
    return facts
  }
  @Test func only_the_last_entries_stay_but_never_lose_an_unsent_one() async throws {
    let storage = try Storage(nil)
    func entry(_ n: Int) -> Entry {
      var entry = Entry(id: "e\(n)", formId: "f", formVersion: 1, values: [:], send: [:], at: Date(timeIntervalSince1970: Double(n)))
      if n > 0 { entry.facts = done(n % 2 == 0 ? .saved : .undone) }
      return entry
    }
    try await storage.keep(entry(0), life: 0)
    for n in 1...60 { try await storage.remember(entry(n), life: 0) }
    let mine = try await storage.mine()
    #expect(mine.count == 41 && mine.first?.id == "e60" && mine.last?.id == "e0")
  }
  /// With these the person has something to do still, so newer entries do not push them out of the list.
  @Test func only_what_is_surely_saved_or_undone_leaves_the_list() async throws {
    let storage = try Storage(nil)
    var n = 0
    func put(_ name: String, _ facts: Facts?) async throws -> String {
      n += 1
      var entry = Entry(id: name, formId: "f", formVersion: 1, values: [:], send: [:], at: Date(timeIntervalSince1970: Double(n)))
      entry.facts = facts
      try await storage.remember(entry, life: 0)
      return name
    }
    var open: [String] = []
    for state in JobState.allCases where !state.needsProof { open.append(try await put("open \(state)", Facts(version: 2, state: state))) }
    open.append(try await put("not proven", Facts(version: 4, state: .saved)))
    open.append(try await put("torn", done(.saved, .torn)))
    open.append(try await put("nobody knows", nil))
    let settled = try await [put("saved", done(.saved)), put("undone", done(.undone))]
    #expect(try await storage.mine().count == open.count + 2, "the control")
    for m in 1...40 { _ = try await put("new \(m)", done(.saved)) }
    let left = Set(try await storage.mine().map(\.id))
    #expect(open.allSatisfy(left.contains) && !settled.contains(where: left.contains) && left.count == open.count + 40, "\(left)")
  }
  @Test func one_number_for_one_intent() {
    var n = 0
    let numbers = JobNumbers { n += 1; return "\(n)" }
    #expect(numbers.save() == "1" && numbers.save() == "1")
    numbers.start()
    #expect(numbers.save() == "2" && numbers.save() == "2")
  }
}

/// What each answer of the server means for one entry.
@Suite struct AnswerTests {
  @Test func reads_every_kind_of_answer() {
    let id = Recorded.add.job.id
    func outcome(_ text: String, _ status: Int, _ step: Step = .new) -> String {
      let outcome: Outcome
      do { outcome = .answer(try cloudAnswer(try Backend.body(Data(text.utf8), status), id: id, shopId: Recorded.shopId, kind: step.maySend ? .add : nil)) } catch { outcome = Outcome(error, step: step) }
      switch outcome {
      case .answer: return "answer"
      case .failed(let why): return why
      case .pendingRead: return "read"
      case .sendAgain: return "again"
      case .doubted: return "doubted"
      case .retry: return "retry"
      }
    }
    let good = String(decoding: json(JobInSnapshot(id: id, kind: .add, state: .waiting, stateVersion: 1, queuePosition: 0, reason: nil, receipt: nil), shop: Recorded.shopId), as: UTF8.self)
    #expect(outcome(good, 200) == "answer" && outcome("", 0) == "retry" && outcome("<html>", 200) == "read")
    #expect(outcome("null", 200, .ask) == "again" && outcome("", 404, .ask) == "retry" && outcome("", 404, .again) == "retry" && outcome("null", 200, .sent) == "again" && outcome(#"{"code":"23505"}"#, 400, .again) == "doubted" && outcome("", 404) == "retry" && outcome("", 410) == "410" && outcome("", 403) == "403" && outcome("", 403, .again) == "doubted" && outcome("", 410, .again) == "retry" && outcome(#"{"code":"23505"}"#, 400) == "23505" && outcome("", 503) == "retry")
  }
}
