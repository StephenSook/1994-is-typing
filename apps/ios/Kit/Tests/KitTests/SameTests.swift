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
    two.world.server.answer = { _ in (Data(), 410) }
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
    try await two.station.read(id)
    #expect(two.station.said(id).known?.state == .saved, "the control: the shop said saved, and there is no picture yet, so it has its time")
    undone(two, id)
    firstPicture(two, head: head)
    #expect(two.said(id) != .saved || two.station.said(id).known != nil)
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
    #expect(good.proves(entry), "the control")
    let wrong: [(String, (inout ReceiptView) -> Void)] = [
      ("the name of another person beside this one", { $0.fields.append(line("name", "BOB")) }),
      ("the same box twice", { $0.fields.append(line("name", "MARIA")) }),
      ("the key of the record, twice", { $0.fields.append($0.fields.first { $0.key == "code" }!) }),
      ("nothing about a city that was sent empty", { $0.fields.removeAll { $0.key == "city" } }),
      ("a city that nobody wrote", { $0.fields.removeAll { $0.key == "city" }; $0.fields.append(line("city", "SANTOS")) }),
      ("a city that only the file has", { $0.fields.removeAll { $0.key == "city" }; $0.fields.append(.init(key: "city", asked: nil, shown: nil, found: "SANTOS", notSeenOnScreen: nil)) }),
      ("a box that this form does not have", { $0.fields.append(line("shoe", "42")) }),
    ]
    for (why, change) in wrong {
      var job = good
      change(&job.receipt!)
      #expect(!job.proves(entry), "\(why)")
    }
    var change = entry, other = good
    (change.kind, change.send, change.row) = (.edit, ["city": "SANTOS"], .init(key: "7", rowVersion: 1, seenHash: String(repeating: "a", count: 64)))
    (other.kind, other.receipt!.kind, other.receipt!.rowsAfter, other.receipt!.fields) = (.edit, .edit, 22, [line("city", "SANTOS")])
    #expect(other.proves(change), "the control")
    other.receipt!.fields.append(line("name", "MARIA"))
    #expect(!other.proves(change), "a box that nobody changed")
    other.receipt!.fields.removeLast()
    other.receipt!.changedRowKey = "8"
    #expect(!other.proves(change), "another record")
  }

  @Test(arguments: ["another entry", "another kind", "another kind of both", "a practice copy"])
  func a_receipt_of_something_else_is_saved_nowhere(_ how: String) async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    var job = two.good(id)
    switch how {
    case "another entry": job.receipt!.jobId = newNumber()
    case "another kind": job.receipt!.kind = .undo
    case "another kind of both": (job.kind, job.receipt!.kind) = (.undo, .undo)
    default: job.receipt!.place = .practice
    }
    // The contract lets no event with the receipt of another entry through, and the client no such answer.
    // So what can come, comes over both ways. A job of another kind than the one that was asked about is no answer, and it is asked again.
    #expect(((try? job.check()) == nil) == ["another entry", "another kind", "another kind of both"].contains(how))
    two.world.say(.job(.init(headRev: 41, job: job)), 2)
    #expect(two.said(id) == .checking, "the line alone proves nothing")
    two.world.jobs[id] = job
    _ = try? await two.station.read(id)
    // The shop was asked, and its receipt does not prove this entry. So nobody can tell.
    #expect(two.said(id) == (how == "another kind of both" ? .checking : .unsure), "the form")
    #expect(two.station.job(id)?.state != .saved, "the list")
    #expect(!two.world.news.contains { $0.shown == .saved }, "the lock screen")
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
      two.world.server.answer = { call in if call.path == "door" { return (Data(), 410) }; throw URLError(.timedOut) }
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
    await until { two.world.timers.all.contains { !$0.cancelled && $0.seconds == 0.5 } }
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
    await until { two.said(id) == .saved }
    #expect(two.said(id) == .saved)
    await until { two.world.errors.count > 0 }
    #expect(try await storage.mine().first { $0.id == id }?.last?.state != .saved, "the control: there was no room")
    await storage.full(false)
    two.world.snapshot(3, [])
    for _ in 0..<400 where try await storage.mine().first(where: { $0.id == id })?.last?.stateVersion != 4 { try await Task.sleep(for: .milliseconds(5)) }
    #expect(try await storage.mine().first { $0.id == id }?.last?.state == .saved)
  }

  // MARK: Try again

  @Test func two_taps_on_try_again_are_one_question_and_one_more_send() async throws {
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
    #expect(form.mayDouble && two.sent().count == 1, "nothing goes before the yes")
    let yes = (Task { await form.typeTwice(id) }, Task { await form.typeTwice(id) })
    await yes.0.value
    await yes.1.value
    await until { two.sent().count >= 2 }
    try await Task.sleep(for: .milliseconds(20))
    #expect(two.station.mine.map(\.id) == [id], "the same number (rule 18)")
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
    // The shop has no such job, so nothing is known of it any more, and opening it asks again. The first answer can be a late one, and then
    // the first tap waits for the second answer too.
    let again = Task { await form.show(id) }
    try await Task.sleep(for: .milliseconds(20))
    gates[1].release()
    await first.value
    await again.value
    await second.value
    await form.typeTwice(id)
    await until { two.sent().count >= 2 }
    try await Task.sleep(for: .milliseconds(20))
    #expect(two.station.mine.map(\.id) == [id] && two.sent().count == 2 && !form.mayDouble)
  }

  // MARK: What an older word may not bring back

  /// An undo names itself and not the entry that it took back, and a record names no entry at all.
  @Test(arguments: ["an undo", "a record"]) func a_change_that_is_heard_in_a_gap_makes_every_older_picture_too_old(_ what: String) async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    let good = two.good(id)
    func picture(_ head: Int, _ number: Int, _ jobs: [JobInSnapshot]) -> LiveEvent.Body { .snapshot(.init(headRev: head, eventNo: number, power: .on, paused: false, jobs: jobs)) }
    two.world.say(picture(41, 200, [good]), 2)
    await until { two.said(id) == .saved }
    #expect(two.said(id) == .saved, "the control")
    var undo = two.good(newNumber(), rev: 43)
    (undo.kind, undo.receipt!.kind) = (.undo, .undo)
    (undo.receipt!.targetJobId, undo.receipt!.goneRowKey, undo.receipt!.laterJobsSame, undo.receipt!.changedRowKey) = (id, "23", true, nil)
    (undo.receipt!.rowsBefore, undo.receipt!.rowsAfter, undo.receipt!.fields) = (23, 22, [])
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
    var page = Page(shopId: "s"), book = Book(shopId: "s")
    let id = newNumber(), at = Date(timeIntervalSince1970: 1)
    func hear(_ seq: Int, _ body: LiveEvent.Body) {
      page = page.receive(LiveEvent(shopId: "s", fence: 1, seq: seq, body: body))
      if case .snapshot = body { book.picture(body.jobs.map(Hint.init), rights: 1, 1, at) } else { for job in body.jobs { book.hint(Hint(job), 1, at) } }
    }
    hear(1, .snapshot(.init(headRev: 50, eventNo: 1, power: .on, paused: false, jobs: [])))
    hear(2, .job(.init(headRev: 41, job: JobInSnapshot(id: id, kind: .add, state: .saved, stateVersion: 4))))
    #expect(page.headRev == 50 && book.facts(id)?.version == 4)
    hear(3, .snapshot(.init(headRev: 50, eventNo: 2, power: .on, paused: false, jobs: [JobInSnapshot(id: id, kind: .add, state: .typing, stateVersion: 3)])))
    #expect(book.facts(id)?.version == 4 && book.word(id) == .checking(again: false))
  }
  @Test func what_the_shop_said_last_is_not_forgotten_when_an_older_word_comes_in_another_book() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    let good = two.good(id)
    undone(two, id)
    try await two.station.read(id)
    #expect(two.said(id) == .undone, "the control")
    var old = 0
    two.instead["read_job"] = { _ in
      old += 1
      if old % 2 == 0 { throw URLError(.timedOut) }
      return (json(good), 200)
    }
    for seq in [2, 3] {
      two.world.say(.snapshot(.init(headRev: 43, eventNo: 200 + seq, power: .on, paused: false, jobs: [good])), seq)
      #expect(two.said(id) != .saved)
      // An answer that is just as old says nothing either.
      try? await two.station.read(id)
      #expect(two.said(id) != .saved)
    }
  }
  /// The rights of this person go up, and the new picture does not list the entry. What was read under the old rights is not shown until
  /// the shop answers again. Both ways are tried: the phone was told by the database, or by the picture before.
  @Test(arguments: [true, false]) func what_was_read_under_older_rights_is_not_shown_when_the_new_picture_leaves_the_entry_out(asked: Bool) async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    let good = two.good(id), gate = Gate()
    // This form hides no box from a guest, so the receipt of the new rights is another one only by the name of its machine.
    var newer = good
    newer.receipt?.device = "under the new rights"
    let answer = json(JobAnswer(job: newer, shopId: two.world.guest.shopId, rightsVersion: 2))
    two.instead["read_job"] = { _ in (json(good), 200) }
    func picture(_ seq: Int, rights: Int, _ jobs: [JobInSnapshot]) {
      two.world.say(.snapshot(.init(headRev: 41, eventNo: 200 + seq, rightsVersion: rights, power: .on, paused: false, jobs: jobs)), seq)
    }
    picture(2, rights: 1, asked ? [] : [good])
    try await two.station.read(id)
    #expect(two.said(id) == .saved && two.station.job(id)?.receipt?.fields.isEmpty == false, "the control")
    var reads = 0
    two.instead["read_job"] = { _ in
      reads += 1
      await gate.wait()
      return (answer, 200)
    }
    picture(3, rights: 2, [])
    await until { reads > 0 }
    #expect(two.station.receipt(id) == nil && two.station.job(id) == nil && two.said(id) != .saved)
    gate.release()
    await until { two.station.job(id) != nil }
    await until { two.station.receipt(id) != nil }
    #expect(two.station.receipt(id)?.device == "under the new rights" && reads > 0)
  }
  /// No receipt is ever in the file of the phone. When the rights go up, also while the app is closed, the state and its time stay, and the next answer of the same version counts.
  @Test(arguments: [false, true]) func no_receipt_reaches_the_disk_and_the_same_version_counts_under_new_rights(closed: Bool) async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    let good = two.good(id), file = try #require(good.receipt?.file)
    func picture(_ seq: Int, rights: Int, _ jobs: [JobInSnapshot]) {
      two.world.say(.snapshot(.init(headRev: 41, eventNo: 200 + seq, rightsVersion: rights, power: .on, paused: false, jobs: jobs)), seq)
    }
    picture(2, rights: 1, [good])
    await until { two.said(id) == .saved }
    #expect(!two.world.onDisk(file) && two.said(id) == .saved)
    if closed { try two.world.restart(); await two.station.begin(); two.station.shows(entry: id) }
    two.instead["read_job"] = { _ in throw URLError(.timedOut) }
    picture(closed ? 1 : 3, rights: 2, [])
    let last = two.station.mine.first { $0.id == id }?.facts
    #expect(last?.state == .saved && last?.version == good.stateVersion && two.station.receipt(id) == nil)
    // After a start it is said with its time, which was true then.
    #expect(two.said(id) != .saved || closed && two.station.said(id).known != nil)
    two.instead["read_job"] = { _ in (json(JobAnswer(job: good, shopId: two.world.guest.shopId, rightsVersion: 2)), 200) }
    try await two.station.ask(id)
    picture(closed ? 2 : 4, rights: 2, [good])
    await until { two.said(id) == .saved && two.station.said(id).known == nil }
    #expect(two.station.mine.first { $0.id == id }?.facts?.version == 4 && two.said(id) == .saved && !two.world.onDisk(file))
  }
  /// The rights of this person go up, also while the app is closed. Every copy of a record goes, in memory and on the disk: of an entry that
  /// the shop has without a receipt, of one that waits on this phone, of the draft and of the open form. What the person typed stays.
  @Test(arguments: [false, true]) func a_record_that_was_read_under_older_rights_goes_everywhere(closed: Bool) async throws {
    let two = try Two(), secret = "HIDDEN STREET 9"
    try await two.station.openGuestShop()
    func picture(_ seq: Int, rights: Int, _ jobs: [JobInSnapshot] = []) {
      two.world.say(.snapshot(.init(headRev: 41, eventNo: 200 + rights * 10 + seq, rightsVersion: rights, power: .on, paused: false, jobs: jobs)), seq)
    }
    picture(1, rights: 1)
    // The network of this test answers at once. What the first picture starts on the disk goes first here, as it does on a phone.
    _ = await two.station.draft()
    var row = Recorded.read(RecordRow.self, "shapes/record-row")
    row.values["address"] = secret
    let rows = Rows(row)
    two.instead["find_records"] = { _ in
      guard let row = rows.row else { throw URLError(.timedOut) }
      return (json([row]), 200)
    }
    let name = Form.sccvCustomer.fields.first { $0.key == "name" }!
    func change(_ form: FormModel, _ to: String) async throws -> String {
      form.open(try await two.station.find("customer", "MARIA")[0])
      form.change(name, to: to)
      await form.save()
      return try #require(form.shown)
    }
    var form = FormModel(two.station)
    let there = try await change(form, "ANN")
    await two.taken(there)
    two.instead["add_job"] = { _ in throw URLError(.timedOut) }
    let waits = try await change(form, "BOB")
    form.another()
    form.open(try await two.station.find("customer", "MARIA")[0])
    form.change(name, to: "EVE")
    #expect(await form.hold())
    #expect(two.station.mine.map { $0.record?.values["address"] } == [secret, secret] && !two.world.onDisk(secret), "only ever in memory")
    if closed {
      try two.world.restart()
      await two.station.begin()
      form = FormModel(two.station)
      await form.restore()
      #expect(form.values == ["name": "EVE"], "the record is read again when the shop says that this person may see it")
    }
    rows.row = nil
    picture(closed ? 1 : 2, rights: 2)
    await until { form.trouble != nil }
    #expect(!two.world.onDisk(secret) && two.station.mine.allSatisfy { $0.record?.values == [:] } && two.station.mine.count == 2)
    #expect(two.station.mine.first { $0.id == waits }?.send == ["name": "BOB"])
    #expect(form.values == ["name": "EVE"] && form.row?.values.isEmpty == true && form.writing == .change && form.trouble == .failed)
    await form.save()
    #expect(form.shown == nil && form.trouble == .failed && two.station.mine.count == 2, "without the network nothing goes out")

    (row.values["address"], row.rowVersion) = ("NEW STREET", 2)
    rows.row = row
    await form.save()
    #expect(form.shown == nil && form.values["address"] == "NEW STREET" && form.values["name"] == "EVE", "the person sees the record first")
    await form.save()
    let sent = two.station.mine.first { $0.id == form.shown }
    #expect(sent?.send == ["name": "EVE"] && sent?.row?.rowVersion == 1)

    // "Change it" reads the record again too.
    picture(closed ? 2 : 3, rights: 2, [JobInSnapshot(id: there, kind: .edit, state: .refused, stateVersion: 5, reason: "no")])
    form.another()
    await form.show(there)
    rows.row = nil
    form.changeIt()
    await until { form.trouble != nil }
    #expect(form.trouble == .failed && form.shown == there)
    rows.row = row
    form.changeIt()
    await until { form.shown == nil }
    #expect(form.values["address"] == "NEW STREET" && form.values["name"] == "ANN" && form.row?.rowVersion == 1)
  }
  /// There is no room on the phone while the rights go up. What the book gave goes from memory at once, and it never was on the disk. Only
  /// the number of the new rights is owed, and the next picture with room writes it.
  @Test func a_full_phone_writes_the_new_rights_at_the_next_picture_that_finds_room() async throws {
    let (two, secret) = (try Two(), "HIDDEN STREET 9")
    try await two.station.openGuestShop()
    func picture(_ seq: Int, rights: Int) {
      two.world.say(.snapshot(.init(headRev: 41, eventNo: 200 + seq, rightsVersion: rights, power: .on, paused: false, jobs: [])), seq)
    }
    func written() async throws -> Int { try await two.station.storage.all(shop: two.world.guest.shopId).rights }
    picture(1, rights: 1)
    await until { (try? await written()) == 1 }
    let form = FormModel(two.station)
    var row = Recorded.read(RecordRow.self, "shapes/record-row")
    row.values["address"] = secret
    form.open(Found(row: row, shopId: two.world.guest.shopId, turn: two.station.turn, rights: two.station.book.rights))
    form.change(Form.sccvCustomer.fields.first { $0.key == "name" }!, to: "ANN")
    await form.save()
    let id = try #require(form.shown)
    await two.taken(id)
    #expect(two.station.mine.map(\.record) == [row] && !two.world.onDisk(secret), "only ever in memory")
    var raises = 0
    two.station.onLetGo.append { raises += 1 }

    await two.station.storage.full(true)
    let errors = two.world.errors.count
    picture(2, rights: 2)
    await until { two.world.errors.count > errors }
    #expect(two.world.errors.count > errors && two.station.mine.count == 1 && two.station.mine[0].record?.values == [:])
    #expect(try await two.station.storage.all(shop: two.world.guest.shopId).rights == 1, "the control: it is owed")
    await two.station.storage.full(false)
    picture(3, rights: 2)
    await until { (try? await written()) == 2 }
    #expect(try await written() == 2 && two.station.mine[0].record?.values == [:] && !two.world.onDisk(secret))
    #expect(raises == 1, "the open form is asked once")
  }
  /// The number of an undo is remembered without the record of the entry that it takes back.
  @Test func an_undo_keeps_no_copy_of_the_record() async throws {
    let two = try Two()
    try await two.station.openGuestShop()
    two.world.snapshot()
    _ = await two.station.draft()
    let (_, id) = try await two.save()
    await two.taken(id)
    await two.proven(id)
    let entry = try #require(two.station.mine.first { $0.id == id })
    two.instead["request_undo"] = { _ in throw URLError(.timedOut) }
    let preview = UndoPreview(previewId: newNumber(), targetJobId: entry.id, expectedHead: 41, gone: [World.row(["name": "HIDDEN WORDS"])], laterJobs: 0, endsAt: two.world.guest.endsAt)
    _ = try? await two.station.undo(preview, of: entry)
    #expect(!two.world.onDisk("HIDDEN WORDS"))
    let undo = try #require(two.station.mine.first { $0.kind == .undo })
    #expect(undo.record == nil && undo.over == entry.id)
  }
  /// What the shop finds. Nothing = no network.
  @MainActor final class Rows { var row: RecordRow?; init(_ row: RecordRow?) { self.row = row } }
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
    let timers = two.world.timers
    // The wait gets twice as long each time.
    for (round, wait) in [0.5, 1, 2].enumerated() {
      await until { times == round + 1 && two.station.book.calls.isEmpty }
      #expect(times == round + 1 && two.said(id) != .saved && two.station.said(id).silent == (round == 2))
      if round == 2 { two.instead["read_job"] = nil }
      let from = timers.all.count - 1
      await timers.pass(wait - 0.1, from: from) { for _ in 0..<60 { await Task.yield() } }
      #expect(times == round + 1, "not before its time")
      await timers.pass(0.1, from: from) { for _ in 0..<60 { await Task.yield() } }
    }
    await until { two.said(id) == .saved }
    #expect(two.said(id) == .saved && !two.station.said(id).silent)
    let asked = two.world.server.paths.count { $0 == "read_job" }
    await until { false }
    #expect(two.world.server.paths.count { $0 == "read_job" } == asked, "after an answer it is quiet")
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
