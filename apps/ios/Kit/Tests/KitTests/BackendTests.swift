// The tests of backend.test.ts, under the same names.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct BackendTests {
  static let session = Recorded.read(DoorRequest.self, "requests/door"), guest = Recorded.read(GuestShop.self, "requests/guest-shop")
  static let row = Recorded.read(RecordRow.self, "shapes/record-row")
  static let job = OutboxTests.answer
  /// The same, as the client keeps it: with the rights under which the database wrote it.
  static let heard = { var heard = job; heard.rights = 1; return heard }()
  static let there = Addresses(url: "https://db.example.org", key: "public.local", gate: "https://gate.example.org/gate")!
  let server = FakeServer(), timers = Timers()

  init() { server.answer = { call in call.path == "wake" ? (json(Recorded.value("requests/wake-answer")), 200) : (json(Self.job), 200) } }
  func backend(_ session: DoorRequest? = Self.session) -> Backend { Backend(Self.there, session: session, later: timers.later, send: server.send) }
  func body(_ n: Int) -> [String: JSON] { if case .object(let o) = server.calls[n].body { o } else { [:] } }

  @Test func addresses_are_all_there_or_there_are_none() {
    #expect(Addresses(url: "", key: "k", gate: "https://g.example.org") == nil)
    #expect(Addresses(url: "https://a.example.org", key: " ", gate: "https://g.example.org") == nil)
    #expect(Addresses(url: "https:", key: "k", gate: "https://g.example.org") == nil)
  }
  @Test func opens_a_guest_shop_once_and_uses_the_returned_credential() async throws {
    let api = backend(nil)
    server.answer = { call in (call.path == "open_guest_shop" ? json(Self.guest) : call.path == "wake" ? json(Recorded.value("requests/wake-answer")) : json(Self.job), 200) }
    #expect(try await api.openGuestShop() == Self.guest)
    #expect(body(0).isEmpty && server.calls[0].headers["apikey"] == "public.local" && server.calls[0].headers["Authorization"] == nil)
    var mine = Recorded.add.job
    mine.shopId = Self.guest.shopId
    _ = try await api.addJob(CloudJob(mine))
    #expect(body(1)["guest_credential"] == .text(Self.guest.guestCredential))
    #expect(body(1)["shop_id"] == .text(Self.guest.shopId))
    let sent = try Contract.read(CloudJob.self, from: body(1)["job"]!)
    #expect(sent.job == mine)
  }
  @Test func rejects_a_cross_shop_request_before_contact() async throws {
    var other = Recorded.add.job
    other.shopId = newNumber()
    await #expect(throws: Misuse.wrongShop) { try await backend().addJob(CloudJob(other)) }
    await #expect(throws: Misuse.wrongShop) { try await backend().readJob("x", shopId: newNumber()) }
    #expect(server.calls.isEmpty)
  }
  @Test func reads_only_checked_jobs_and_rows() async throws {
    let api = backend()
    #expect(try await api.readJob(Self.job.id) == Self.heard)
    server.answer = { _ in (json([Self.row]), 200) }
    #expect(try await api.findRecords(Self.row.formId, "Maria") == [Self.row])
    await #expect(throws: Misuse.wrongForm) { try await api.findRecords("another", "") }
    server.answer = { _ in var r = Self.row; r.hash = "?"; return (json([r]), 200) }
    await #expect(throws: ContractError.self) { try await api.findRecords(Self.row.formId, "") }
    server.answer = { _ in var j = Self.job; j.state = .saved; return (json(j), 200) }
    // Saved without its receipt: nobody can tell, and only the state and its version are kept.
    let damaged = await #expect(throws: Unclear.self) { try await api.readJob(Self.job.id) }
    guard case .damaged(let facts)? = damaged else { Issue.record("its facts came too"); return }
    #expect(facts.state == .unsure && facts.claim == .saved && facts.stateVersion == Self.job.stateVersion && facts.receipt == nil)
    server.answer = { _ in (Data("null".utf8), 200) }
    await #expect(throws: Unclear.noSuchJob) { try await api.readJob(Self.job.id) }
    server.answer = { _ in (Data("{".utf8), 200) }
    await #expect(throws: Unclear.answer("Wrong job answer")) { try await api.addJob(Recorded.add) }
  }
  @Test func keeps_the_database_status_and_code_and_nothing_else() async throws {
    server.answer = { _ in (Data(#"{"code":"DB_UNAVAILABLE","message":"private"}"#.utf8), 503) }
    await #expect(throws: ServerError(status: 503, code: "DB_UNAVAILABLE")) { try await backend().addJob(Recorded.add) }
    server.answer = { _ in throw URLError(.notConnectedToInternet) }
    await #expect(throws: ServerError(status: 0)) { try await backend().addJob(Recorded.add) }
  }
  @Test func a_refusal_of_an_undo_keeps_its_word_and_no_other() async throws {
    func refused(_ status: Int, _ body: String) async -> ServerError? {
      server.answer = { _ in (Data(body.utf8), status) }
      do { _ = try await backend().previewUndo(newNumber(), head: 1); return nil } catch { return error as? ServerError }
    }
    for word in ["only_an_add", "not_saved", "changed_later", "cannot_rebuild", "book_moved"] {
      #expect(await refused(409, #"{"code":"PT409","details":"\#(word)","message":"private"}"#) == ServerError(status: 409, code: "PT409", word: .init(rawValue: word)!))
    }
    #expect(await refused(409, #"{"code":"PT409","details":"something private"}"#) == ServerError(status: 409, code: "PT409"))
    #expect(await refused(409, #"{"code":"PT409","details":{"a":1}}"#) == ServerError(status: 409, code: "PT409"))
    #expect(await refused(500, #"{"code":"X","details":"not_saved"}"#) == ServerError(status: 500, code: "X"), "only a 409 says it")
  }
  @Test func maps_each_new_request_to_its_named_function_with_the_same_id() async throws {
    let api = backend(), preview = Recorded.read(UndoPreview.self, "shapes/undo-preview"), guest = JSON.text(Self.session.guestCredential!)
    server.answer = { _ in (json(preview), 200) }
    #expect(try await api.previewUndo(preview.targetJobId, head: preview.expectedHead) == preview)
    await #expect(throws: Misuse.wrongAnswer) { try await api.previewUndo(newNumber(), head: preview.expectedHead) }
    // Not ready yet is no error, and it is one question.
    (server.calls, server.answer) = ([], { _ in (Data("null".utf8), 200) })
    #expect(try await api.previewUndo(preview.targetJobId, head: 4) == nil && server.paths == ["preview_undo"])
    server.calls = []
    server.answer = { call in
      if call.path == "wake" { return (json(Recorded.value("requests/wake-answer")), 200) }
      var j = Self.job
      j.kind = call.path == "keep_mine" ? .edit : .undo
      return (json(j), 200)
    }
    _ = try await api.requestUndo(Self.job.id, previewId: preview.previewId)
    #expect(server.paths[0] == "request_undo" && body(0) == ["shop_id": .text(Self.guest.shopId), "request_id": .text(Self.job.id), "preview_id": .text(preview.previewId), "guest_credential": guest])
    // The machine is woken beside it. That call must not come in between.
    await until { server.paths.contains("wake") }
    server.calls = []
    _ = try await api.keepMine(Self.job.id, over: "old", rowVersion: 4, seenHash: Self.row.hash)
    #expect(server.paths[0] == "keep_mine" && body(0) == ["shop_id": .text(Self.guest.shopId), "request_id": .text(Self.job.id), "job_id": .text("old"), "row_version": .number(4), "seen_hash": .text(Self.row.hash), "guest_credential": guest])
  }
  @Test(arguments: [("aws", 200), ("old-pc", 200), ("starting", 202), ("database", 202), ("wait", 202), ("old-app", 426), ("practice", 503)])
  func checks_door_responses(_ source: String, _ status: Int) async throws {
    let value = Recorded.read(DoorAnswer.self, "requests/door-answer-" + source), api = backend()
    server.answer = { _ in (json(value), status) }
    #expect(try await api.door() == value)
    #expect(server.calls[0].body == Recorded.value("requests/door"))
    server.answer = { _ in (json(value), 403) }
    await #expect(throws: ServerError(status: 403)) { try await api.door() }
    server.answer = { _ in (json(value), 201) }
    await #expect(throws: Misuse.wrongAnswer) { try await api.door() }
  }
  @Test func only_a_guest_is_offered_practice() async throws {
    let api = backend(DoorRequest(shopId: Self.session.shopId, guestCredential: nil))
    server.answer = { _ in (json(Recorded.value("requests/door-answer-practice")), 503) }
    await #expect(throws: Misuse.wrongAnswer) { try await api.door() }
  }
  @Test func wakes_only_once_per_accepted_job_and_allows_a_separate_page_wake() async throws {
    let api = backend()
    _ = try await api.addJob(Recorded.add)
    _ = try await api.readJob(Self.job.id)
    _ = try await api.wake(Self.job.id)
    #expect(server.paths.filter { $0 == "wake" }.count == 1)
    _ = try await api.wake()
    #expect(server.paths.filter { $0 == "wake" }.count == 2)
  }
  @Test func a_missed_wake_retries_without_adding_the_job_twice() async throws {
    let api = backend()
    var failed = false
    server.answer = { call in
      if call.path == "wake", !failed { failed = true; throw URLError(.timedOut) }
      return (call.path == "wake" ? json(Recorded.value("requests/wake-answer")) : json(Self.job), 200)
    }
    #expect(try await api.addJob(Recorded.add) == Self.heard)
    await until { !timers.all.isEmpty }
    await timers.all[0].run()
    #expect(server.paths.filter { $0 == "wake" }.count == 2 && server.paths.filter { $0 == "add_job" }.count == 1)
    _ = try await api.wake(Self.job.id)
    #expect(server.paths.filter { $0 == "wake" }.count == 2)
  }
  @Test(arguments: [400, 429, 503]) func a_second_wake_replaces_any_pending_retry(_ status: Int) async throws {
    let api = backend()
    server.answer = { _ in throw URLError(.timedOut) }
    await #expect(throws: ServerError(status: 0)) { try await api.wake("a") }
    server.answer = { _ in (Data(), status) }
    await #expect(throws: ServerError(status: status)) { try await api.wake("a") }
    #expect(timers.all[0].cancelled && timers.all.count == (status == 400 ? 1 : 2))
    api.stopWakes()
    #expect(!timers.all.contains { !$0.cancelled })
  }
  @Test func a_late_guest_reply_cannot_replace_the_shop_opened_last() async throws {
    let api = backend(), gate = Gate()
    var first = true
    server.answer = { call in
      guard first else { return (json(Self.guest), 200) }
      first = false
      await gate.wait()
      var other = Self.guest
      other.shopId = newNumber()
      return (json(other), 200)
    }
    let late = Task { try await api.openGuestShop() }
    await until { server.calls.count == 1 }
    _ = try await api.openGuestShop()
    gate.release()
    await #expect(throws: Misuse.anotherShop) { try await late.value }
    #expect(api.session?.shopId == Self.guest.shopId)
  }
  @Test func an_accepted_job_never_wakes_a_shop_opened_while_the_call_was_pending() async throws {
    let api = backend(), gate = Gate()
    server.answer = { call in
      if call.path == "add_job" { await gate.wait() }
      return (call.path == "add_job" ? json(Self.job) : json(Self.guest), 200)
    }
    let pending = Task { try await api.addJob(Recorded.add) }
    await until { server.calls.count == 1 }
    _ = try await api.openGuestShop()
    gate.release()
    #expect(try await pending.value == Self.heard)
    #expect(!server.paths.contains("wake"))
  }
  @Test func the_key_of_the_guest_is_never_in_an_address() async throws {
    let api = backend()
    for name in ["add_job", "read_job", "find_records"] {
      let query = try api.request(name, [:]).url?.query()
      #expect(query == nil)
    }
    let address = try api.request("read_job", ["job_id": .text("x")]).url!.absoluteString
    #expect(!address.contains(Self.session.guestCredential!) && !address.contains("public.local"))
  }
}
