// The rules that the page and both phones share: when an entry may be called saved, and when it went out.
// The same cases as apps/android/core/src/test/kotlin/typing1994/logic/SameTest.kt.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct SameTests {
  typealias Two = TrustTests.Two

  /// The machine undid it while this phone was away, and the first picture of the shop does not list it any more.
  private func undone(_ two: Two, _ id: String) {
    var job = two.good(id)
    (job.state, job.stateVersion, job.receipt) = (.undone, 5, nil)
    two.world.jobs[id] = job
  }
  private func firstPicture(_ two: Two, head: Int = 43) { two.world.say(.snapshot(.init(headRev: head, eventNo: 300, power: .on, paused: false, jobs: [])), 1) }
  private func theShopEnds(_ two: Two) async {
    two.world.server.answer = { _ in (Data(), 404) }
    two.world.sockets.last!.onClose?()
    await two.world.timers.all.last { !$0.cancelled && $0.seconds == 0.5 }!.run()
    #expect(two.station.link == .ended, "the control")
  }

  // MARK: Before the first picture

  @Test(arguments: [41, 43]) func an_answer_from_before_the_first_picture_is_asked_again_when_the_picture_leaves_the_entry_out(_ head: Int) async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    two.world.jobs[id] = two.good(id)
    try two.world.restart()
    await two.station.begin()
    let form = FormModel(two.station, reader: Reader(order: .dmy))
    await form.show(id)
    #expect(two.station.answers[id]?.state == .saved && two.said(id) != .saved, "the control: the shop said saved, and there is no picture yet")
    undone(two, id)
    firstPicture(two, head: head)
    #expect(two.said(id) != .saved)
    await until { two.said(id) == .undone }
    #expect(two.said(id) == .undone)
  }
  @Test func an_answer_that_was_asked_before_the_first_picture_and_comes_after_it_is_asked_again() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    let old = two.good(id), gate = Gate()
    try two.world.restart()
    await two.station.begin()
    var reads = 0
    two.instead["read_job"] = { call in
      reads += 1
      if reads > 1 { return try await two.usual(call) }
      await gate.wait()
      return (json(old), 200)
    }
    let read = Task { try await two.station.read(id) }
    await until { reads == 1 }
    undone(two, id)
    // The head of a new book is 0, and that is also what a page without a picture has.
    firstPicture(two, head: 0)
    gate.release()
    try await read.value
    #expect(two.said(id) == .undone && reads == 2)
  }

  // MARK: One decision about Saved

  @Test func a_receipt_with_a_box_twice_or_with_a_box_that_the_person_left_empty_is_not_saved() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    let entry = try #require(two.station.mine.first), good = two.good(id)
    #expect(good.believed(for: entry).state == .saved, "the control")
    func line(_ key: String, _ value: String) -> ReceiptView.Line { .init(key: key, asked: value, shown: value, found: value, notSeenOnScreen: nil) }
    let wrong: [(String, (inout ReceiptView) -> Void)] = [
      ("the name of another person beside this one", { $0.fields.append(line("name", "BOB")) }),
      ("the same box twice", { $0.fields.append(line("name", "MARIA")) }),
      ("a box that the machine fills, twice", { $0.fields.append(line("code", "7")) }),
      ("a city that nobody wrote", { $0.fields.append(line("city", "SANTOS")) }),
      ("a city that only the file has", { $0.hidden = true; $0.fields.append(.init(key: "city", asked: nil, shown: nil, found: "SANTOS", notSeenOnScreen: nil)) }),
      ("a box that this form does not have", { $0.fields.append(line("shoe", "42")) }),
    ]
    for (why, change) in wrong {
      var job = good
      change(&job.receipt!)
      #expect(job.believed(for: entry).state == .unsure, "\(why)")
    }
    var empty = good
    empty.receipt!.fields += [line("city", ""), line("phone", "")]
    #expect(empty.believed(for: entry).state == .saved, "a box that stayed empty")
    var change = entry, other = good
    (change.kind, change.send) = (.edit, ["city": "SANTOS"])
    (other.kind, other.receipt!.kind, other.receipt!.rowsAfter, other.receipt!.fields) = (.edit, .edit, 22, [line("city", "SANTOS"), line("name", "MARIA")])
    #expect(other.believed(for: change).state == .saved, "a change says what the rest of the record holds")
  }

  @Test(arguments: ["another entry", "another kind", "another kind of both", "a practice copy", "after the head"])
  func a_receipt_of_something_else_is_saved_nowhere(_ how: String) async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    var job = two.good(id)
    switch how {
    case "another entry": job.receipt!.jobId = newNumber()
    case "another kind": job.receipt!.kind = .undo
    case "another kind of both": (job.kind, job.receipt!.kind) = (.undo, .undo)
    case "a practice copy": job.receipt!.place = .practice
    default: job.receipt!.rev = 99
    }
    // The contract lets no event with a receipt from after the head through, and the client no such answer about another entry.
    // So what can come, comes over both ways.
    if how != "after the head" { two.world.say(.job(.init(headRev: 41, job: job)), 2) }
    two.world.jobs[id] = job
    _ = try? await two.station.read(id)
    // Only one of them speaks about these words. The others say nothing about them, so nobody is sent to look, and the shop is asked again.
    #expect(two.said(id) == (how == "another kind of both" ? .unsure : .refreshing), "the form")
    #expect(two.station.job(id)?.state != .saved, "the list")
    #expect(!two.world.news.contains { $0.state == .saved || how != "another kind of both" && $0.state == .unsure }, "the lock screen")
    if how == "after the head" { return }
    try await Task.sleep(for: .milliseconds(20))
    #expect(try await two.station.storage.mine().first?.last?.state != .saved, "the disk")
    await theShopEnds(two)
    #expect(two.station.said(id).known?.state != .saved && two.said(id) != .saved, "the history")
  }

  // MARK: It went out

  /// The answer was lost, the shop does not know the number, and the phone waits before it sends again.
  private func lost() async throws -> (Two, FormModel, String) {
    let two = try Two()
    two.instead["add_job"] = { _ in throw URLError(.timedOut) }
    let (form, id) = try await two.open()
    await two.again()
    await until { try! await two.station.storage.line(shop: two.world.guest.shopId)[id] == .again }
    #expect(try await two.station.storage.line(shop: two.world.guest.shopId) == [id: .again], "the control")
    return (two, form, id)
  }
  @Test(arguments: [false, true]) func an_entry_that_went_out_is_never_called_not_typed(_ closed: Bool) async throws {
    let (two, form, id) = try await lost()
    #expect(try await two.station.atStake() == Stake(unknown: 1))
    if closed {
      two.instead = [:]
      two.world.server.answer = { call in if call.path == "door" { return (Data(), 404) }; throw URLError(.timedOut) }
      try two.world.restart()
      await two.station.begin()
      await until { two.station.link == .ended }
    } else { await theShopEnds(two) }
    #expect(two.said(id) == .unsure)
    #expect(try await two.station.atStake() == Stake(unknown: 1))
    guard !closed else { return }
    // Its words can go into the next shop, and they ask first.
    form.changeIt()
    #expect(form.values["name"] == "Maria", "the control")
    await form.save()
    #expect(form.doubt && form.shown == nil)
  }
  @Test func one_that_went_out_is_not_said_to_wait_on_this_phone() async throws {
    let two = try Two()
    two.instead["add_job"] = { _ in throw URLError(.timedOut) }
    let (_, first) = try await two.open()
    await until { two.world.timers.all.contains { !$0.cancelled && $0.seconds == 1 } }
    await until { two.station.waiting == 0 }
    #expect(two.said(first) == .unsure && two.station.said(first).sent && two.station.waiting == 0, "nothing else happened that would look at the line again")
    let (_, second) = try await two.save("Jose")
    // One that went out and has no answer, one that never went out.
    #expect(two.said(first) == .unsure && two.station.said(first).sent && two.station.waiting == 1)
    #expect(two.said(second) == .waiting_on_phone && two.station.said(second).status.waiting == 1)
    await two.again()
    await until { try! await two.station.storage.line(shop: two.world.guest.shopId)[first] == .again }
    #expect(two.said(first) == .unsure && two.station.said(first).sent && two.station.waiting == 1, "also while it waits to go again")
    await two.station.setOffline(true)
    #expect(two.said(first) == .unsure && two.said(second) == .waiting_on_phone)
  }

  @Test func one_that_was_stopped_before_it_went_out_still_waits_on_this_phone() async throws {
    let two = try Two(), station = two.station
    try await station.openGuestShop()
    two.world.snapshot()
    await station.setOffline(true)
    let (_, id) = try await two.save()
    // The network comes back, and it goes away while the disk writes down that the entry goes out.
    let writes = Fuse()
    await station.storage.onWrite {
      writes.wrote()
      if writes.writes == 1 { Task { @MainActor in await station.setOffline(true) } }
    }
    await station.setOffline(false)
    await until { station.phone.offline }
    #expect(two.sent().isEmpty && writes.writes > 0, "the control")
    #expect(try await two.station.storage.line(shop: two.world.guest.shopId) == [id: .new])
    #expect(two.said(id) == .waiting_on_phone)
  }

  @Test(arguments: [false, true]) func what_a_full_phone_heard_is_written_down_with_the_next_picture(less: Bool) async throws {
    let two = try Two(), (_, id) = try await two.open(), storage = two.station.storage
    func job(_ state: JobState, _ version: Int) -> JobInSnapshot { .init(id: id, kind: .add, state: state, stateVersion: version, queuePosition: state == .waiting ? 0 : nil, reason: nil, receipt: nil) }
    func kept() async throws -> Int? { try await storage.mine().first { $0.id == id }?.last?.stateVersion }
    await until { two.station.unanswered == 0 }
    two.world.snapshot(2, [job(.waiting, 1)])
    await storage.full(true)
    let errors = two.world.errors.count
    two.world.snapshot(3, [job(.typing, 2)])
    await until { two.world.errors.count > errors }
    #expect(try await kept() ?? 0 < 2, "the control: there was no room")
    await storage.full(false)
    // It leaves the entry out, or it is an old one that knows less of it.
    two.world.snapshot(4, less ? [job(.waiting, 1)] : [])
    for _ in 0..<400 where try await kept() != 2 { try await Task.sleep(for: .milliseconds(5)) }
    #expect(try await kept() == 2)
  }

  /// Its receipt is gone by then, and the word was weighed with it already. Weighed once more it would be "could not tell".
  @Test func a_saved_that_a_full_phone_heard_is_written_down_as_saved() async throws {
    let two = try Two(), (_, id) = try await two.open(), storage = two.station.storage
    await two.taken(id)
    await until { two.station.unanswered == 0 }
    await storage.full(true)
    two.world.snapshot(2, [two.good(id, version: 4)])
    #expect(two.said(id) == .saved)
    await until { two.world.errors.count > 0 }
    #expect(try await storage.mine().first { $0.id == id }?.last?.state != .saved, "the control: there was no room")
    await storage.full(false)
    two.world.snapshot(3, [])
    for _ in 0..<400 where try await storage.mine().first(where: { $0.id == id })?.last?.stateVersion != 4 { try await Task.sleep(for: .milliseconds(5)) }
    #expect(try await storage.mine().first { $0.id == id }?.last?.state == .saved)
  }

  // MARK: Try again

  @Test func two_taps_on_try_again_are_one_new_entry() async throws {
    let two = try Two(), (form, id) = try await two.open()
    await two.taken(id)
    var open = two.good(id)
    (open.state, open.receipt) = (.set_aside, nil)
    two.world.snapshot(2, [open])
    #expect(two.said(id) == .set_aside, "the control")
    // The shop does not know the number any more, and its answer is slow.
    let gate = Gate()
    two.instead["read_job"] = { _ in await gate.wait(); return (Data("null".utf8), 200) }
    let taps = (Task { await form.tryAgain() }, Task { await form.tryAgain() })
    await until { two.world.server.paths.contains("read_job") }
    try await Task.sleep(for: .milliseconds(20))
    gate.release()
    await taps.0.value
    await taps.1.value
    two.instead = [:]
    await until { two.sent().count >= 2 }
    try await Task.sleep(for: .milliseconds(20))
    #expect(two.station.mine.count == 2, "the first one and one more")
    #expect(two.sent().count == 2)
  }
  /// The person opens the old one again before the second answer comes.
  @Test func a_second_tap_from_before_makes_no_new_entry_when_the_old_one_is_opened_again() async throws {
    let two = try Two(), (form, id) = try await two.open()
    await two.taken(id)
    var open = two.good(id)
    (open.state, open.receipt) = (.set_aside, nil)
    two.world.snapshot(2, [open])
    let gates = [Gate(), Gate()]
    var reads = 0
    two.instead["read_job"] = { _ in
      reads += 1
      if reads <= 2 { await gates[reads - 1].wait() }
      return (Data("null".utf8), 200)
    }
    let first = Task { await form.tryAgain() }
    await until { reads == 1 }
    let second = Task { await form.tryAgain() }
    try await Task.sleep(for: .milliseconds(20))
    gates[0].release()
    await first.value
    await form.show(id)
    gates[1].release()
    await second.value
    #expect(two.station.mine.count == 2)
  }

  // MARK: What an older word may not bring back

  /// An undo names itself and not the entry that it took back, and a record names no entry at all.
  @Test(arguments: ["an undo", "a record"]) func a_change_that_is_heard_in_a_gap_makes_every_older_picture_too_old(_ what: String) async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    let good = two.good(id)
    func picture(_ head: Int, _ number: Int, _ jobs: [JobInSnapshot]) -> LiveEvent.Body { .snapshot(.init(headRev: head, eventNo: number, power: .on, paused: false, jobs: jobs)) }
    two.world.say(picture(41, 200, [good]), 2)
    #expect(two.said(id) == .saved, "the control")
    var undo = two.good(newNumber(), rev: 43)
    (undo.kind, undo.receipt!.kind) = (.undo, .undo)
    // Message 3 got lost.
    two.world.say(what == "an undo" ? .job(.init(headRev: 43, job: undo)) : .record(.init(op: .delete, rev: 43, formId: "customer", key: "7", rowVersion: 2, hash: nil, values: nil)), 4)
    #expect(two.said(id) != .saved && two.station.page?.seq == 4, "the control: it was heard, and nothing is said before the next picture")
    two.world.say(picture(41, 201, [good]), 5)
    #expect(two.said(id) != .saved, "this picture is from before the change")
    #expect(two.station.page?.headRev == 43 && two.station.page?.needSnapshot == true)
    undone(two, id)
    two.world.say(picture(43, 202, []), 6)
    try? await two.station.read(id)
    #expect(two.said(id) == .undone)
  }
  @Test func a_saved_that_comes_with_an_older_book_leaves_its_version() {
    var page = Page(shopId: "s")
    let id = newNumber()
    func hear(_ seq: Int, _ body: LiveEvent.Body) { page = page.receive(LiveEvent(shopId: "s", fence: 1, seq: seq, body: body)) }
    hear(1, .snapshot(.init(headRev: 50, eventNo: 1, power: .on, paused: false, jobs: [])))
    hear(2, .job(.init(headRev: 41, job: JobInSnapshot(id: id, kind: .add, state: .saved, stateVersion: 4))))
    #expect(page.needSnapshot && page.omitted[id] == 4)
    hear(3, .snapshot(.init(headRev: 50, eventNo: 2, power: .on, paused: false, jobs: [JobInSnapshot(id: id, kind: .add, state: .typing, stateVersion: 3)])))
    #expect(page.jobs[id] == nil)
  }
  @Test func what_the_shop_said_last_is_not_forgotten_when_an_older_word_comes_in_another_book() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    let good = two.good(id)
    undone(two, id)
    try await two.station.read(id)
    #expect(two.said(id) == .undone, "the control")
    two.instead["read_job"] = { _ in (json(good), 200) }
    for seq in [2, 3] {
      two.world.say(.snapshot(.init(headRev: 43, eventNo: 200 + seq, power: .on, paused: false, jobs: [good])), seq)
      #expect(two.said(id) != .saved)
      // An answer that is just as old says nothing either.
      try? await two.station.read(id)
      #expect(two.said(id) != .saved)
    }
  }
  @Test func an_old_answer_about_an_entry_on_its_way_ends_with_the_next_picture() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    let checking = JobInSnapshot(id: id, kind: .add, state: .checking, stateVersion: 3), good = two.good(id)
    two.world.jobs[id] = checking
    two.world.snapshot(2)
    try await two.station.read(id)
    #expect(two.said(id) == .checking, "the control")
    two.world.jobs[id] = good
    two.world.snapshot(3)
    #expect(two.said(id) != .checking)
    await until { two.said(id) == .saved }
    #expect(two.said(id) == .saved)
  }

  // MARK: Asking until there is an answer

  @Test func a_question_that_got_no_answer_is_asked_again() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    two.world.jobs[id] = two.good(id)
    var times = 0
    two.instead["read_job"] = { _ in times += 1; throw URLError(.timedOut) }
    // The picture leaves the entry out, so the app asks by itself.
    two.world.snapshot(2)
    await until { two.world.timers.all.contains { !$0.cancelled && $0.seconds == 9 } }
    for round in 1...2 {
      #expect(times == round && two.said(id) != .saved)
      let waits = two.world.timers.all.filter { !$0.cancelled && $0.seconds == 9 }
      #expect(waits.count == 1)
      if round == 2 { two.instead["read_job"] = nil }
      for wait in waits { wait.cancelled = true; await wait.run() }
      await until { round == 2 ? two.said(id) == .saved : times == 2 }
      await until { round == 2 || two.world.timers.all.contains { !$0.cancelled && $0.seconds == 9 } }
    }
    #expect(two.said(id) == .saved)
    #expect(!two.world.timers.all.contains { !$0.cancelled && $0.seconds == 9 }, "after an answer it is quiet")
  }

  @Test func a_kept_change_that_went_out_before_stays_after_a_clear_no() async throws {
    let two = try Two(), (_, _) = try await two.open()
    await until { two.station.unanswered == 0 }
    var row = Recorded.read(RecordRow.self, "shapes/record-row"), change = two.station.mine[0]
    row.formId = change.formId
    let rows = [row]
    (change.kind, change.record, change.row) = (.edit, row, .init(key: row.key, rowVersion: 1, seenHash: row.hash))
    two.instead["find_records"] = { _ in (json(rows), 200) }
    two.instead["keep_mine"] = { _ in throw URLError(.timedOut) }
    _ = try? await two.keep(change)
    let kept = try #require(two.station.mine.first { $0.kind == .edit })
    // The shop does not know the number yet, and says no to the second try. The first one can still be on its way.
    two.instead["keep_mine"] = { _ in (Data("{\"code\":\"22000\"}".utf8), 400) }
    await #expect(throws: (any Error).self) { try await two.keep(change) }
    #expect(two.station.mine.contains { $0.id == kept.id && $0.values == kept.values } && two.said(kept.id) == .unsure)
    // A change that never went out before goes away after a clear no.
    var other = change
    other.id = newNumber()
    await #expect(throws: (any Error).self) { try await two.keep(other) }
    #expect(two.station.mine.filter { $0.kind == .edit }.map(\.id) == [kept.id])
  }
}
