// The promises to the person: no entry is lost, sent twice, sent to another shop, or shown with another person's answer.
// The same cases as apps/android/core/src/test/kotlin/typing1994/logic/TrustTest.kt.
import Foundation
import Testing
@testable import Kit

private let invitation = "abcd-1234"

@MainActor @Suite struct TrustTests {
  let form = FormTests()

  /// A world with a second shop, and with answers that a test can put in the place of the usual ones.
  @MainActor final class Two {
    let world: World
    /// The answers of the shop itself, whatever `instead` says.
    var usual: @MainActor (FakeServer.Call) async throws -> (Data, Int) = { _ in (Data(), 500) }
    var other: GuestShop
    var instead: [String: @MainActor (FakeServer.Call) async throws -> (Data, Int)] = [:]
    init(connected: Bool = true) throws {
      world = try World(connected: connected)
      other = world.guest
      (other.shopId, other.guestCredential) = ("0f0e0d0c-0b0a-4900-8807-060504030201", String(other.guestCredential.reversed()))
      usual = world.server.answer
      let usual = usual
      world.server.answer = { call in
        if let mine = self.instead[call.path] { return try await mine(call) }
        return call.path == "join_guest_shop" ? (json(self.other), 200) : try await usual(call)
      }
    }
    var station: Station { world.station }
    /// What the person does: they look at the other change, and then say that theirs counts.
    func keep(_ change: Entry) async throws -> String { try await station.keepMine(change, over: try await station.theirs(change)) }
    func open(_ name: String = "Maria") async throws -> (FormModel, String) {
      try await station.openGuestShop()
      world.snapshot()
      return try await save(name)
    }
    func save(_ name: String = "Maria") async throws -> (FormModel, String) {
      let form = FormModel(station, reader: Reader(order: .dmy))
      for (key, value) in [("name", name), ("postcode", "13010-000"), ("state", "SP")] { form.change(form.fields.first { $0.key == key }!, to: value) }
      await form.save()
      return (form, try #require(form.shown))
    }
    func sent() -> [(id: String, shop: String)] {
      world.server.calls.filter { $0.path == "add_job" }.compactMap { call in
        guard case .object(let body) = call.body, case .object(let job)? = body["job"], case .text(let shop)? = job["shopId"], case .text(let id)? = job["id"] else { return nil }
        return (id, shop)
      }
    }
    /// The shop has the entry, and the app has taken in what the shop said about it. The list on the disk is empty a moment earlier, and a
    /// picture that comes in between finds no answer to ask about again.
    func taken(_ id: String) async { await until { self.station.unanswered == 0 && self.station.book.facts(id) != nil } }
    /// The line says this of the entry, the shop is asked about it, and its answer proves it.
    func proven(_ id: String, _ seq: Int = 2, version: Int = 4) async {
      world.snapshot(seq, [good(id, version: version)])
      await until { self.said(id) == .saved && self.station.book.receipt(id) != nil }
      #expect(said(id) == .saved && station.book.receipt(id) != nil, "the control")
    }
    func said(_ id: String) -> Status.Name { station.said(id).status.name }
    /// Runs the timer that waits to send again.
    func again() async {
      await until { self.world.timers.all.contains { !$0.cancelled && $0.seconds == 0.5 } }
      let timers = world.timers
      timers.now += 0.5
      // One of them can wait for an answer that another one asks for.
      for _ in 0..<4 {
        for timer in timers.all where !timer.cancelled && !timer.ran && timer.due <= timers.now { timer.ran = true; Task { await timer.run() } }
        for _ in 0..<60 { await Task.yield() }
      }
    }
    /// The answer of a machine that typed exactly this entry.
    func good(_ id: String, version: Int = 4, rev: Int = 41) -> JobInSnapshot {
      var job = world.saved(id, rev: rev)
      job.stateVersion = version
      return job
    }
  }

  /// An ended shop sends nothing by itself, however the app comes and goes. What is in it stays for the person.
  @Test func an_ended_shop_sends_nothing_and_keeps_its_entries() async throws {
    let two = try Two()
    try await two.station.openGuestShop()
    two.world.snapshot()
    two.instead["add_job"] = { _ in throw URLError(.networkConnectionLost) }
    let (_, id) = try await two.save()
    await until { two.sent().count == 1 }
    #expect(two.station.sendsLater, "the control: an open shop is asked again")
    two.instead["door"] = { _ in (Data(), 410) }
    await two.station.again()
    await until { two.station.link == .ended }
    two.instead["add_job"] = nil
    let calls = two.world.server.calls.count
    #expect(!two.station.sendsLater, "no wake is ordered for it")
    for timer in two.world.timers.all where !timer.cancelled { await timer.run() }
    await two.station.sendWaiting()
    await two.station.sendAgain()
    await two.station.setOffline(true)
    await two.station.setOffline(false)
    await two.station.look(false)
    await two.station.look(true)
    await until { false }
    #expect(two.sent().count == 1)
    #expect(two.world.server.calls.dropFirst(calls).allSatisfy { $0.path != "add_job" && $0.path != "read_job" })
    #expect(two.station.mine.map(\.id) == [id])
    #expect(try await two.station.outbox?.count() == 1)
    #expect(two.station.unanswered == 1)
  }

  /// The system has started the app without a screen, and the phone does not know yet that its shop is over.
  @Test(arguments: [401, 410]) func a_wake_for_a_shop_that_ended_is_the_last_one(_ status: Int) async throws {
    let two = try Two()
    try await two.station.openGuestShop()
    two.world.snapshot()
    two.instead["add_job"] = { _ in throw URLError(.networkConnectionLost) }
    let (_, id) = try await two.save()
    await until { two.sent().count == 1 }
    for name in ["door", "add_job", "read_job"] { two.instead[name] = { _ in (Data(), status) } }
    try two.world.restart()
    await two.station.look(false)
    await two.station.begin()
    await two.station.sendWaiting()
    await until { !two.station.sendsLater }
    #expect(!two.station.sendsLater && two.station.link == .ended)
    #expect(two.station.mine.map(\.id) == [id] && two.station.unanswered == 1)
  }

  // MARK: 1. The same number never carries other words

  @Test func after_a_save_the_form_cannot_put_other_words_under_the_same_number() async throws {
    let two = try Two(), (form, id) = try await two.open()
    await two.taken(id)
    form.change(form.fields.first { $0.key == "name" }!, to: "Jose")
    await form.save()
    #expect(two.station.mine.first { $0.id == id }?.send["name"] == "MARIA")
    #expect(two.station.mine.count == 1 || form.shown != id)
  }
  @Test func the_same_number_with_other_words_is_refused_and_changes_nothing() async throws {
    let storage = try Storage(nil), now = Date(timeIntervalSince1970: 1)
    let one = Entry(id: newNumber(), formId: "customer", formVersion: 1, values: ["name": "Maria"], send: ["name": "MARIA"], at: now)
    var two = one
    (two.values, two.send) = (["name": "Jose"], ["name": "JOSE"])
    try await storage.keep(one, life: 0)
    try await storage.keep(one, life: 0)
    await #expect(throws: Misuse.sameNumberOtherBody) { try await storage.keep(two, life: 0) }
    #expect(try await storage.mine().map(\.send) == [one.send])
    #expect(try await storage.unsent().map(\.send) == [one.send])
  }

  // MARK: 8. An unknown outcome is unknown

  @Test(arguments: ["another job", "a refusal", "not json"]) func a_question_that_nobody_can_answer_is_could_not_tell_and_is_asked_again_with_the_same_number(_ how: String) async throws {
    let two = try Two()
    two.instead["add_job"] = { _ in (Data("{".utf8), 200) }
    two.instead["read_job"] = { _ in
      switch how {
      case "another job": (json(two.world.saved(newNumber())), 200)
      case "a refusal": (Data("{\"code\":\"22000\"}".utf8), 400)
      default: (Data("{".utf8), 200)
      }
    }
    let (_, id) = try await two.open()
    await until { two.world.server.paths.contains("read_job") }
    await until { two.said(id) == .unsure }
    #expect(two.said(id) == .unsure && two.station.failed.isEmpty)
    let answer = two.good(id)
    two.world.jobs[id] = answer
    two.instead = [:]
    await two.again()
    // A no to a question also ends the line, and that one comes back with a timer of its own.
    if how == "a refusal" {
      await two.again()
      await until { two.world.server.paths.count { $0 == "door" } == 2 }
      two.world.snapshot()
    }
    await until { two.said(id) == .saved }
    await until { two.station.unanswered == 0 }
    #expect(two.said(id) == .saved && two.sent().count == 1 && two.station.unanswered == 0)
  }
  @Test func an_entry_that_the_shop_had_taken_is_not_called_not_typed_in_when_the_shop_ends() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    two.world.server.answer = { _ in (Data(), 410) }
    two.world.sockets.last!.onClose?()
    await two.world.timers.all.last { !$0.cancelled && $0.seconds == 0.5 }!.run()
    #expect(two.station.link == .ended && two.said(id) == .unsure)
  }
  /// A 403 is a no of a shop that is there. Then its null to the number is the truth, and the entry is not in.
  @Test(arguments: [401, 404, 410]) func a_refusal_after_a_lost_answer_does_not_say_not_typed_in_when_only_the_shop_is_gone(_ status: Int) async throws {
    let two = try Two()
    var times = 0
    two.instead["add_job"] = { _ in
      times += 1
      if times == 1 { throw URLError(.timedOut) }
      return (Data("{}".utf8), status)
    }
    let (_, id) = try await two.open()
    await until { times == 1 && two.world.timers.all.contains { !$0.cancelled && $0.seconds == 0.5 } }
    // First it is asked about, and the shop does not know the number. Then it goes out again.
    await two.again()
    await until { two.world.timers.all.contains { !$0.cancelled && $0.seconds == 1 } }
    if let timer = two.world.timers.all.last(where: { !$0.cancelled && $0.seconds == 1 }) { timer.cancelled = true; await timer.run() }
    await until { times == 2 }
    try await Task.sleep(for: .milliseconds(20))
    #expect(times == 2 && two.said(id) != .dropped)
  }

  // MARK: 9. An answer older than what is known

  @Test func a_late_answer_about_an_entry_that_the_snapshot_no_longer_lists_brings_no_old_state_back() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    let old = two.good(id), gate = Gate()
    two.world.say(.job(.init(headRev: 41, job: old)), 2)
    var times = 0
    two.instead["read_job"] = { call in
      times += 1
      if times > 1 { return try await two.usual(call) }
      await gate.wait()
      return (json(old), 200)
    }
    let read = Task { try await two.station.read(id) }
    await until { two.world.server.paths.contains("read_job") }
    var undone = old
    (undone.state, undone.stateVersion, undone.receipt) = (.undone, 5, nil)
    two.world.say(.job(.init(headRev: 41, job: undone)), 3)
    two.world.snapshot(4, [])
    gate.release()
    _ = try? await read.value
    #expect(two.said(id) != .saved)
  }
  @Test func an_answer_that_was_asked_before_the_book_changed_is_asked_again() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    let old = two.good(id), gate = Gate()
    var undone = old, times = 0
    (undone.state, undone.stateVersion, undone.receipt) = (.undone, 5, nil)
    let now = undone
    two.instead["read_job"] = { _ in
      times += 1
      if times == 1 { await gate.wait(); return (json(old), 200) }
      return (json(now), 200)
    }
    let read = Task { try await two.station.read(id) }
    await until { times == 1 }
    two.world.say(.snapshot(.init(headRev: 42, eventNo: 200, power: .on, paused: false, jobs: [])), 2)
    gate.release()
    _ = try? await read.value
    #expect(two.said(id) == .undone)
  }
  @Test func an_answer_older_than_a_picture_leaves_only_its_version_when_the_second_question_gets_lost() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    let saved = two.good(id), gate = Gate()
    var times = 0
    two.instead["read_job"] = { _ in
      times += 1
      if times > 1 { throw URLError(.timedOut) }
      await gate.wait()
      return (json(saved), 200)
    }
    let read = Task { try await two.station.read(id) }
    await until { times == 1 }
    two.world.say(.snapshot(.init(headRev: 42, eventNo: 200, power: .on, paused: false, jobs: [])), 2)
    gate.release()
    _ = try? await read.value
    #expect(times >= 2 && two.said(id) != .saved, "it may be about the time before")
    #expect(two.station.mine[0].facts?.version == saved.stateVersion && two.station.mine[0].last?.state != .saved)
    for _ in 0..<5 { _ = await two.station.draft() }
    let kept = try await two.station.storage.mine()[0]
    #expect(kept.facts?.version == saved.stateVersion && kept.last?.state != .saved)
  }
  @Test func an_answer_that_comes_after_the_line_was_opened_again_leaves_its_version() async throws {
    let two = try Two(), gate = Gate()
    try await two.station.openGuestShop()
    two.world.snapshot()
    two.instead["add_job"] = { call in await gate.wait(); return try await two.usual(call) }
    // The new line asks for the entry, and that question gets lost.
    two.instead["read_job"] = { _ in throw URLError(.timedOut) }
    let (_, id) = try await two.save()
    await until { two.sent().count == 1 }
    try await two.station.openEntries()
    gate.release()
    await until { two.station.mine.first?.last != nil }
    #expect(two.station.mine.first?.id == id && two.station.mine.first?.last?.state == .waiting)
    await until { (try? await two.station.storage.mine().first?.last) != nil }
    #expect(try await two.station.storage.mine().first?.last?.state == .waiting && two.sent().count == 1)
  }
  @Test func a_state_that_comes_before_the_list_was_read_again_is_kept() async throws {
    let two = try Two()
    _ = try await two.open()
    await until { two.station.unanswered == 0 }
    // On the disk already, and not yet in the list in memory.
    var entry = two.station.mine[0]
    (entry.id, entry.facts) = (newNumber(), nil)
    try await two.station.storage.remember(entry, life: 0)
    let typing = JobInSnapshot(id: entry.id, kind: .add, state: .typing, stateVersion: 3)
    two.world.say(.job(.init(headRev: 41, job: typing)), 2)
    // After each write of an entry the app reads the list again. So does a note on another one.
    try await two.station.note(.missing, on: two.station.mine[0].id)
    await until { two.station.mine.first { $0.id == entry.id }?.last?.stateVersion == 3 }
    #expect(two.station.mine.first { $0.id == entry.id }?.last?.stateVersion == 3)
    await until { (try? await two.station.storage.mine().first { $0.id == entry.id }?.last?.stateVersion) == 3 }
    #expect(try await two.station.storage.mine().first { $0.id == entry.id }?.last?.stateVersion == 3)
  }
  @Test func an_answer_from_before_the_book_changed_is_asked_again_also_when_nothing_was_known() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    // The picture leaves the entry out, so the app asks, and the shop does not know the number yet. Now nothing is known.
    var asked = false
    two.instead["read_job"] = { _ in asked = true; return (Data("null".utf8), 200) }
    two.world.say(.snapshot(.init(headRev: 42, eventNo: 200, power: .on, paused: false, jobs: [])), 2)
    await until { asked }
    await until { two.said(id) == .unsure }
    #expect(asked && two.said(id) == .unsure, "the shop had it once")
    let old = two.good(id), gate = Gate()
    var undone = old, times = 0
    (undone.state, undone.stateVersion, undone.receipt) = (.undone, 5, nil)
    let now = undone
    two.instead["read_job"] = { _ in
      times += 1
      if times == 1 { await gate.wait(); return (json(old), 200) }
      return (json(now), 200)
    }
    let read = Task { try await two.station.read(id) }
    await until { times == 1 }
    two.world.say(.snapshot(.init(headRev: 43, eventNo: 201, power: .on, paused: false, jobs: [])), 3)
    gate.release()
    _ = try? await read.value
    #expect(two.said(id) == .undone && times == 2)
  }
  @Test func the_entry_on_the_screen_is_read_again_when_the_book_changes() async throws {
    let two = try Two(), (form, id) = try await two.open()
    await two.taken(id)
    two.world.jobs[id] = two.good(id)
    try await two.station.read(id)
    #expect(two.said(id) == .saved && form.shown == id)
    two.world.jobs[id]!.state = .undone
    two.world.jobs[id]!.stateVersion = 5
    two.world.say(.snapshot(.init(headRev: 42, eventNo: 200, power: .on, paused: false, jobs: [])), 2)
    await until { two.said(id) == .undone }
    #expect(two.said(id) == .undone)
  }
  @Test func a_result_that_comes_back_for_a_repeated_send_is_read_beside_the_present_book() async throws {
    let two = try Two()
    var old: JobInSnapshot?
    two.instead["add_job"] = { call in
      guard case .object(let body) = call.body, case .object(let job)? = body["job"], case .text(let id)? = job["id"] else { return (Data(), 400) }
      old = two.good(id)
      var now = old!
      (now.state, now.stateVersion, now.receipt) = (.undone, 5, nil)
      two.world.jobs[id] = now
      return (json(old!), 200)
    }
    let (_, id) = try await two.open()
    await until { two.said(id) == .undone }
    #expect(old != nil && two.said(id) == .undone && !two.world.news.contains { $0.state == .saved })
  }

  // MARK: 11. Saved only with evidence that agrees

  @Test func saved_is_shown_only_when_the_receipt_holds_the_words_of_this_entry() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    let good = two.good(id), name = good.receipt!.fields.firstIndex { $0.key == "name" }!
    let wrong: [(String, (inout ReceiptView) -> Void)] = [
      ("the file holds something else", { $0.fields[name].found = "MARTA" }),
      ("the file was not read", { $0.fields[name].found = nil }),
      ("the screen showed something else", { $0.fields[name].shown = "MARTA" }),
      ("the words of another person", { $0.fields[name] = .init(key: "name", asked: "JOSE", shown: "JOSE", found: "JOSE", notSeenOnScreen: nil) }),
      ("a box of this entry is not in it", { $0.fields.remove(at: name) }),
      ("no box at all", { $0.fields = [] }),
      ("two rows more", { $0.rowsAfter = 24 }),
      ("no row more", { $0.rowsAfter = 22 }),
    ]
    var seq = 1
    for (why, change) in wrong {
      seq += 1
      var job = good
      change(&job.receipt!)
      job.stateVersion = 3 + seq
      two.world.snapshot(seq, [job])
      #expect(two.said(id) != .saved, "\(why)")
      #expect(two.world.news.last?.state != .saved && two.station.mine[0].last?.state != .saved, "\(why): also the lock screen and the list")
    }
    var last = good
    last.stateVersion = 100
    two.world.snapshot(seq + 1, [last])
    await until { two.said(id) == .saved }
    #expect(two.said(id) == .saved, "the control")
  }

  // MARK: 13. Change it

  @Test func change_it_after_a_refused_change_is_still_a_change_of_the_same_record() async throws {
    let two = try Two(), world = two.world, form = FormModel(two.station, reader: Reader(order: .dmy))
    two.instead["add_job"] = { _ in (Data(#"{"code":"23505"}"#.utf8), 400) }
    try await two.station.openGuestShop()
    world.snapshot()
    var row = Recorded.read(RecordRow.self, "shapes/record-row")
    row.values = ["name": "MARIA", "city": "RECIFE"]
    form.open(Found(row: row, shopId: world.station.shop!.shopId, turn: world.station.turn, rights: world.station.book.rights))
    form.change(form.fields.first { $0.key == "city" }!, to: "Olinda")
    await form.save()
    let first = try #require(form.shown)
    form.changeIt()
    #expect(form.shown == first, "nobody knows yet what became of it")
    await until { two.station.failed[first] != nil }
    form.changeIt()
    #expect(form.shown == nil && form.row == row && form.values == ["name": "MARIA", "city": "Olinda"])
    form.change(form.fields.first { $0.key == "city" }!, to: "Natal")
    await form.save()
    let entry = try #require(form.entry)
    #expect(entry.id != first && entry.kind == .edit && entry.send == ["city": "NATAL"] && entry.row == .init(key: row.key, rowVersion: row.rowVersion, seenHash: row.hash))
    // The refused one made room for it.
    #expect(world.station.mine.map(\.id) == [entry.id])
  }

  // MARK: 14. No digit goes away in silence

  @Test func a_digit_too_many_in_a_date_is_not_dropped() {
    #expect(dateTyped(before: "", now: "140319619", order: .dmy) == "14/03/19619")
    #expect(dateTyped(before: "14/03/1961", now: "14/03/19619", order: .dmy) == "14/03/19619")
    let form = Form.sccvCustomer, birthday = form.fields.first { $0.key == "birthday" }!
    #expect(!check(birthday, form.text, "14/03/19619", Reader(order: .dmy)).problems.isEmpty)
    #expect(check(birthday, form.text, "14/03/1961", Reader(order: .dmy)).problems.isEmpty, "the control")
  }

  // MARK: 2, 3, 6, 7. As on Android, but already right here

  @Test func an_entry_from_before_a_shop_is_never_lost_or_sent_by_itself_to_a_joined_one() async throws {
    let two = try Two()
    let (_, id) = try await two.save()
    try await two.station.join(invitation)
    for _ in 0..<3 {
      try two.world.restart()
      await two.station.begin()
      try await Task.sleep(for: .milliseconds(20))
      #expect(two.sent().isEmpty && two.station.mine.map(\.id) == [id] && two.station.unasked == 1)
    }
  }
  @Test func after_a_join_nothing_more_goes_to_the_shop_before() async throws {
    let two = try Two()
    two.instead["add_job"] = { _ in throw URLError(.timedOut) }
    _ = try await two.open()
    await until { !two.sent().isEmpty }
    let old = two.station.outbox!, count = two.sent().count
    try await two.station.join(invitation, losing: Stake(unknown: 1))
    await two.again()
    await old.setOnline(true)
    await old.drain()
    try await Task.sleep(for: .milliseconds(20))
    #expect(two.sent().count == count)
  }

  // MARK: What the review did not list

  @Test func taking_back_an_entry_is_never_tried_again_as_an_entry() async throws {
    let two = try Two(), (form, id) = try await two.open()
    await two.taken(id)
    two.instead["request_undo"] = { call in
      guard case .object(let body) = call.body, case .text(let number)? = body["request_id"] else { return (Data(), 400) }
      return (json(JobInSnapshot(id: number, kind: .undo, state: .set_aside, stateVersion: 1, queuePosition: nil, reason: nil, receipt: nil)), 200)
    }
    two.world.say(.job(.init(headRev: 42, job: two.good(id, rev: 42))), 2)
    await until { two.said(id) == .saved }
    two.instead["preview_undo"] = { _ in (json(two.world.preview(id)), 200) }
    await form.askUndo()
    await form.undo(try #require(form.preview))
    let back = try #require(form.entry)
    #expect(back.kind == .undo)
    await form.tryAgain()
    try await Task.sleep(for: .milliseconds(20))
    #expect(two.sent().map(\.id) == [id], "it would type the entry a second time")
    form.changeIt()
    #expect(form.shown == back.id || form.isEmpty)
  }
  @Test func a_second_tap_on_undo_or_keep_mine_after_a_lost_answer_uses_the_same_number() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    await two.proven(id)
    var numbers: [String] = []
    let lost: @MainActor (FakeServer.Call) async throws -> (Data, Int) = { call in
      if case .object(let body) = call.body, case .text(let number)? = body["request_id"] { numbers.append(number) }
      throw URLError(.timedOut)
    }
    (two.instead["request_undo"], two.instead["keep_mine"]) = (lost, lost)
    let preview = two.world.preview(id)
    let entry = two.station.mine[0]
    for _ in 0..<2 { _ = try? await two.station.undo(preview, of: entry) }
    #expect(numbers.count == 2 && Set(numbers).count == 1)
    #expect(two.station.mine.contains { $0.id == numbers[0] }, "it is written down before it is asked for")
    numbers = []
    var row = Recorded.read(RecordRow.self, "shapes/record-row")
    row.formId = entry.formId
    let rows = [row]
    two.instead["find_records"] = { _ in (json(rows), 200) }
    var change = entry
    (change.kind, change.record, change.row) = (.edit, row, .init(key: row.key, rowVersion: 1, seenHash: row.hash))
    for _ in 0..<2 { _ = try? await two.keep(change) }
    #expect(numbers.count == 2 && Set(numbers).count == 1)
  }
  @Test func a_change_of_a_record_never_goes_to_another_shop() async throws {
    let two = try Two()
    try await two.station.openGuestShop()
    two.world.snapshot()
    let form = FormModel(two.station, reader: Reader(order: .dmy))
    var row = Recorded.read(RecordRow.self, "shapes/record-row")
    row.values = ["name": "MARIA", "city": "RECIFE"]
    form.open(Found(row: row, shopId: two.world.guest.shopId, turn: two.station.turn, rights: two.station.book.rights))
    form.change(form.fields.first { $0.key == "city" }!, to: "Olinda")
    #expect(form.row == row, "the control")
    try await two.station.join(invitation)
    await form.save()
    try await Task.sleep(for: .milliseconds(20))
    #expect(two.sent().isEmpty)
  }
  @Test func a_change_of_a_record_does_not_wait_for_another_shop_when_its_own_is_over() async throws {
    let two = try Two()
    try await two.station.openGuestShop()
    two.world.snapshot()
    let form = FormModel(two.station, reader: Reader(order: .dmy))
    var row = Recorded.read(RecordRow.self, "shapes/record-row")
    row.values = ["name": "MARIA", "city": "RECIFE"]
    form.open(Found(row: row, shopId: two.world.guest.shopId, turn: two.station.turn, rights: two.station.book.rights))
    form.change(form.fields.first { $0.key == "city" }!, to: "Olinda")
    let usual = two.world.server.answer
    two.world.server.answer = { _ in (Data(), 410) }
    two.world.sockets.last!.onClose?()
    await two.world.timers.all.last { !$0.cancelled && $0.seconds == 0.5 }!.run()
    #expect(two.station.link == .ended)
    await form.save()
    #expect(form.wouldLose?.writing == .change && form.shown == nil && form.values["city"] == "Olinda" && two.station.mine.isEmpty)
    two.world.server.answer = usual
    two.world.guest.shopId = two.other.shopId
    await form.openShop()
    #expect(form.wouldLose == .init(stake: Stake(), writing: .change) && two.station.shop?.shopId != two.other.shopId && form.values["city"] == "Olinda")
    await form.lose(form.wouldLose!)
    #expect(two.station.shop?.shopId == two.other.shopId && form.row == nil && form.isEmpty && two.sent().isEmpty)
  }
  @Test func a_number_or_a_time_that_not_every_side_can_read_is_refused() throws {
    let line = String(decoding: json(Recorded.event("box-started")), as: UTF8.self)
    func takes(seq: String) -> Bool {
      let text = line.replacing(/"seq":[0-9]+/, with: "\"seq\":" + seq)
      return (try? Contract.read(LiveEvent.self, from: Data(text.utf8))) != nil
    }
    for number in ["1", "2147483647"] { #expect(takes(seq: number), "\(number)") }
    for number in ["-1", "4.0", "4e2", "4.5", "2147483648", "9007199254740991", "9223372036854775807", "9223372036854775808", "1e30", "1e999999999"] { #expect(!takes(seq: number), "\(number)") }
    for time in ["2027-01-08T20:15:00Z", "2027-01-08T20:15:00.5Z", "2027-01-08T20:15:00.123Z", "2027-01-08T20:15:00.123456Z", "2028-02-29T23:59:59.123456789Z"] { #expect(moment(time) != nil, "\(time)") }
    for time in ["2027-01-08T20:15Z", "2027-01-08T20:15:00.0123456789Z", "2027-02-29T20:15:00Z", "2027-13-08T20:15:00Z", "2027-01-08T24:00:00Z", "2027-01-08T20:60:00Z", "2027-01-08T20:15:60Z",
                 "2027-01-08T20:15:00", "2027-01-08T20:15:00+00:00", "2027-01-08t20:15:00z", "2027-01-08 20:15:00Z", " 2027-01-08T20:15:00Z", "2027-1-8T20:15:00Z", "+12027-01-08T20:15:00Z", "2027-01-08T20:15:00.Z", "2027-01-08T20:15:00,5Z", ""] {
      #expect(moment(time) == nil, "\(time)")
    }
  }
  @Test func a_place_in_the_line_near_the_largest_number_is_refused_and_does_not_crash() throws {
    var job = try #require(Recorded.snapshot.shot.jobs.first { $0.state == .waiting })
    job.queuePosition = 9_007_199_254_740_992
    #expect(throws: (any Error).self) { try cloudAnswer(json(job, shop: Recorded.shopId), id: job.id, shopId: Recorded.shopId) }
  }
  @Test func an_answer_over_one_megabyte_is_thrown_away_unread_and_says_nothing_about_the_entry() async throws {
    let two = try Two(), long = Data(repeating: 32, count: 2_000_000) + Data("null".utf8)
    #expect(throws: (any Error).self) { try Backend.body(long, 200) }
    var times = 0
    two.instead["add_job"] = { _ in times += 1; return (long, 400) }
    let (_, id) = try await two.open()
    await until { two.world.server.paths.contains("read_job") }
    #expect(two.station.failed.isEmpty && two.said(id) != .dropped)
    let before = two.station.page
    two.world.sockets.last!.onMessage?(String(repeating: " ", count: 2_000_000) + String(decoding: json(LiveEvent(shopId: two.world.guest.shopId, fence: 7, seq: 2, body: .snapshot(.init(headRev: 41, eventNo: 300, power: .on, paused: false, jobs: [])))), as: UTF8.self))
    // Nothing of it is believed. And nobody knows what it said, so a new picture is asked for.
    var asks = before
    asks?.needSnapshot = true
    #expect(before?.needSnapshot == false && two.station.page == asks && two.said(id) != .dropped)
  }

  @Test func an_entry_that_did_not_reach_the_shop_stays_in_the_list_however_many_come_after() async throws {
    let two = try Two()
    try await two.station.openGuestShop()
    two.world.snapshot()
    await two.station.setOffline(true)
    for n in 0..<45 { two.world.timers.now += 1; _ = try await two.save("Maria \(n)") }
    #expect(two.station.waiting == 45 && two.station.mine.count == 45)
    let refused = try Storage(nil), entry = two.station.mine[0]
    try await refused.keep(entry, life: 0)
    try await refused.enqueue(CloudJob(Job(id: entry.id, deviceId: newNumber(), shopId: two.world.guest.shopId, placeVersion: 1, place: .cloud, ask: .add(.init(formId: entry.formId, formVersion: 1, values: entry.send)))), life: 0)
    let place = try #require(try await refused.first(shop: two.world.guest.shopId)).place
    try await refused.fail(place, id: entry.id, reason: "23505")
    for n in 1...60 { try await refused.remember(Entry(id: "e\(n)", formId: "f", formVersion: 1, values: [:], send: [:], at: entry.at + Double(n)), life: 0) }
    #expect(try await refused.mine().contains { $0.id == entry.id })
  }
  @Test func an_entry_that_is_saved_is_not_said_to_wait_while_another_one_waits() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    await two.proven(id)
    await until { two.said(id) == .saved }
    #expect(two.said(id) == .saved)
    await until { (try? await two.station.storage.mine().first?.last?.state) == .saved }
    await two.station.setOffline(true)
    let (_, other) = try await two.save("Jose")
    try two.world.restart()
    await two.station.setOffline(true)
    await two.station.begin()
    #expect(two.said(other) == .waiting_on_phone && two.said(id) != .waiting_on_phone && two.station.said(id).known?.state == .saved)
  }
  /// The network can stay away for hours, and a button may not wait for it.
  @Test(arguments: [false, true]) func a_tap_without_a_network_ends_at_once(_ before: Bool) async throws {
    let two = try Two(), (form, id) = try await two.open()
    await two.taken(id)
    var open = two.good(id)
    (open.state, open.receipt) = (.unsure, nil)
    two.world.snapshot(2, [open])
    await until { two.said(id) == .unsure }
    await form.show(id)
    let gate = Gate()
    var asked = false, over = false
    two.instead["read_job"] = { _ in
      asked = true
      await gate.wait()
      throw URLError(.notConnectedToInternet)
    }
    if before { await two.station.setOffline(true) }
    Task {
      await form.ask()
      over = true
    }
    if !before {
      await until { asked }
      await two.station.setOffline(true)
    }
    await until { over }
    #expect(over && form.trouble == .failed && two.said(id) == .unsure)
    gate.release()
  }
  @Test func when_the_shop_ends_what_went_out_is_unknown_and_what_never_went_out_was_not_typed() async throws {
    let two = try Two()
    two.instead["add_job"] = { _ in throw URLError(.timedOut) }
    let (_, first) = try await two.open()
    await until { !two.sent().isEmpty }
    let (_, second) = try await two.save("Jose")
    two.world.server.answer = { _ in (Data(), 410) }
    two.world.sockets.last!.onClose?()
    await two.world.timers.all.last { !$0.cancelled && $0.seconds == 0.5 }!.run()
    await until { two.said(first) == .unsure }
    #expect(two.station.link == .ended && two.said(first) == .unsure && !two.station.said(first).asks && two.said(second) != .unsure && two.said(second) != .saved)
  }
  @Test func try_again_after_could_not_tell_asks_with_the_same_number() async throws {
    let two = try Two(), (form, id) = try await two.open()
    await two.taken(id)
    let good = two.good(id)
    var bad = good
    bad.receipt!.fields[0].found = "SOMETHING ELSE"
    bad.stateVersion = 3
    two.world.snapshot(2, [bad])
    await until { two.said(id) == .unsure }
    #expect(two.said(id) == .unsure && two.station.said(id).asks)
    two.world.jobs[id] = good
    await form.ask()
    #expect(two.said(id) == .saved && two.sent().count == 1 && form.shown == id && two.station.mine.count == 1)
  }
  @Test func a_clear_no_to_an_undo_leaves_nothing_behind() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    await two.proven(id)
    two.instead["request_undo"] = { _ in (Data("{\"code\":\"P0001\"}".utf8), 409) }
    let preview = two.world.preview(id)
    await #expect(throws: ServerError.self) { try await two.station.undo(preview, of: two.station.mine[0]) }
    #expect(two.station.mine.map(\.id) == [id])
  }
  @Test(arguments: [401, 410]) func delete_everything_works_when_the_shop_is_over(_ status: Int) async throws {
    let two = try Two()
    _ = try await two.open("PRIVATE NAME")
    two.instead["end_guest_shop"] = { _ in (Data("{}".utf8), status) }
    try await two.station.deleteEverything()
    #expect(two.station.mine.isEmpty && two.station.shop == nil && !two.world.onDisk("PRIVATE NAME"))
  }
  /// No other number says that the shop is gone, so the app does not say it either.
  @Test(arguments: [403, 404, 429, 503]) func delete_everything_claims_nothing_when_the_shop_did_not_say_that_it_is_over(_ status: Int) async throws {
    let two = try Two()
    _ = try await two.open("PRIVATE NAME")
    two.instead["end_guest_shop"] = { _ in (Data("{}".utf8), status) }
    await #expect(throws: (any Error).self) { try await two.station.deleteEverything() }
    #expect(two.station.mine.count == 1 && two.station.shop != nil)
  }
  @Test(arguments: ["the end of the shop", "the line", "an entry", "no key"]) func delete_everything_works_whatever_is_stored(_ what: String) async throws {
    let two = try Two()
    _ = try await two.open("PRIVATE NAME")
    await two.station.setOffline(true)
    _ = try await two.save("PRIVATE NAME")
    switch what {
    case "the end of the shop": two.world.drawer.shop!.shop.endsAt = "2027-01-08T20:15Z"
    case "the line": try await two.station.storage.damage(shop: two.world.guest.shopId, body: Data("PRIVATE NAME {".utf8))
    case "an entry": try await two.station.storage.damage(entry: Data("PRIVATE NAME {".utf8), shop: two.world.guest.shopId)
    default: two.world.drawer.shop = nil
    }
    try two.world.restart()
    await two.station.begin()
    if what == "the end of the shop" { #expect(two.station.link == .ended) }
    try await two.station.deleteEverything()
    #expect(two.station.mine.isEmpty && two.station.shop == nil && two.station.unanswered == 0 && !two.world.onDisk("PRIVATE NAME"))
  }

  // MARK: Stopped after every write

  /// A phone that can die after each write: a copy of its disk and of its key from every one of those moments.
  final class Stops: @unchecked Sendable {
    let folder: URL, lock = NSLock()
    var shops: [KeptShop] = [], copies: [(folder: URL, shops: [KeptShop])] = []
    init(_ folder: URL) { self.folder = folder }
    func copy() {
      lock.withLock {
        let next = folder.deletingLastPathComponent().appending(path: folder.lastPathComponent + "-\(copies.count)")
        try? FileManager.default.copyItem(at: folder, to: next)
        copies.append((next, shops))
      }
    }
  }
  final class Watched: ShopKeeping {
    let stops: Stops
    init(_ stops: Stops) { self.stops = stops }
    func read() -> [KeptShop] { stops.lock.withLock { stops.shops } }
    func write(_ shops: [KeptShop]) { stops.lock.withLock { stops.shops = shops }; stops.copy() }
  }
  enum Way: String, CaseIterable { case save_in_my_own_shop, save_with_a_lost_answer, save_then_join, join_then_yes, join_and_lose_what_waits }

  @Test(arguments: Way.allCases) func stopped_after_any_write_nothing_is_lost_doubled_or_sent_elsewhere(_ way: Way) async throws {
    let two = try Two(), world = two.world, stops = Stops(world.folder)
    func start(_ folder: URL, _ keeper: any ShopKeeping) throws -> Station {
      Station(storage: try Storage(folder.appending(path: "line-3.db")), backend: Backend(BackendTests.there, later: world.timers.later, send: world.server.send), keeper: keeper,
              device: Device(folder.appending(path: "device")), clock: world.timers.clock, connect: { world.sockets.append(FakeSocket($0)); return world.sockets.last! })
    }
    world.station = try start(world.folder, Watched(stops))
    await two.station.storage.onWrite { stops.copy() }
    let mine = world.guest.shopId, other = two.other.shopId
    var lost = way == .save_with_a_lost_answer
    let usual = world.server.answer
    world.server.answer = { call in
      let answer = try await usual(call)
      // The shop has it, and the phone does not hear so.
      if call.path == "add_job", lost { lost = false; throw URLError(.timedOut) }
      return answer
    }
    let id: String
    switch way {
    case .save_in_my_own_shop, .save_with_a_lost_answer:
      try await two.station.openGuestShop()
      id = try await two.save().1
      await until { !two.sent().isEmpty }
      await two.again()
      await until { two.station.unanswered == 0 }
    case .save_then_join, .join_then_yes:
      id = try await two.save().1
      try await two.station.join(invitation)
      if way == .join_then_yes {
        try await two.station.sendUnasked()
        await until { two.station.unanswered == 0 }
      }
    case .join_and_lose_what_waits:
      try await two.station.openGuestShop()
      await two.station.setOffline(true)
      id = try await two.save().1
      try await two.station.join(invitation, losing: Stake(never: 1))
      await two.station.setOffline(false)
    }
    // The writes come from other tasks. On a slow computer they take their time.
    await until { stops.lock.withLock { stops.copies.count >= 3 } }
    try await Task.sleep(for: .milliseconds(20))
    let copies = stops.lock.withLock { stops.copies }
    #expect(copies.count >= 3, "the control: this way really writes")
    var kept = 0
    for (n, copy) in copies.enumerated() {
      let before = two.sent().count, drawer = Drawer()
      drawer.shops = copy.shops
      let station = try start(copy.folder, drawer)
      await station.begin()
      if station.shop == nil, way != .join_and_lose_what_waits, way != .save_then_join, way != .join_then_yes { try await station.openGuestShop() }
      await until { station.unanswered == station.unasked || station.shop == nil }
      try await Task.sleep(for: .milliseconds(5))
      let sent = two.sent().dropFirst(before)
      let has = station.mine.contains { $0.id == id }
      kept += has ? 1 : 0
      switch way {
      case .save_in_my_own_shop, .save_with_a_lost_answer:
        #expect(sent.allSatisfy { $0.shop == mine }, "stop \(n)")
        if has { #expect(world.jobs[id] != nil && station.unanswered == 0, "stop \(n): it is in the shop once") }
      case .save_then_join:
        #expect(sent.isEmpty && (has || n == 0), "stop \(n)")
      case .join_then_yes:
        #expect(sent.allSatisfy { $0.shop == other } && has, "stop \(n)")
      case .join_and_lose_what_waits:
        #expect(sent.allSatisfy { $0.shop == mine }, "stop \(n)")
      }
      station.outbox?.close()
    }
    #expect(kept > 0)
    // One number, and never two shops or two bodies. A copy from before the first entry makes its own number for the phone.
    let bodies = world.server.calls.filter { $0.path == "add_job" }.compactMap { call -> JSON? in 
      guard case .object(let body) = call.body, case .object(var job)? = body["job"] else { return nil }
      job["deviceId"] = nil
      return .object(job)
    }
    for body in bodies { #expect(body == bodies[0]) }
  }
}
