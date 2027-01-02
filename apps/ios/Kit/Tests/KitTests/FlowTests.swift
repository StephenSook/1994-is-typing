// The way of an entry through the app, where a mistake costs the person a record: the wrong customer, the same words twice, a wrong date,
// "Saved" without proof. Found in the web page first. The same cases as apps/android/core/src/test/kotlin/typing1994/logic/FlowTest.kt.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct FlowTests {
  typealias Two = TrustTests.Two

  private func box(_ form: FormModel, _ key: String) -> Field { form.fields.first { $0.key == key }! }

  // MARK: Another customer with the same number

  /// A change of Ann that came too late for the record, and then the person keeps their own words.
  private func conflict(now there: (inout RecordRow) -> Void) async throws -> (Two, FormModel) {
    let two = try Two(), form = FormModel(two.station, reader: Reader(order: .dmy))
    try await two.station.openGuestShop()
    two.world.snapshot()
    var row = Recorded.read(RecordRow.self, "shapes/record-row")
    row.values = ["name": "ANN", "city": "RECIFE", "state": "SP"]
    row.rowVersion = 3
    form.open(Found(row: row, shopId: two.world.guest.shopId, turn: two.station.turn, rights: two.station.book.rights))
    form.change(box(form, "city"), to: "Olinda")
    await form.save()
    let id = try #require(form.shown)
    await two.taken(id)
    two.world.snapshot(2, [JobInSnapshot(id: id, kind: .edit, state: .conflict, stateVersion: 3, queuePosition: nil, reason: nil, receipt: nil)])
    var now = row
    there(&now)
    two.instead["find_records"] = { _ in (json([now]), 200) }
    two.instead["keep_mine"] = { call in
      guard case .object(let body) = call.body, case .text(let id)? = body["request_id"] else { return (Data(), 400) }
      return (json(JobInSnapshot(id: id, kind: .edit, state: .waiting, stateVersion: 1, queuePosition: 0, reason: nil, receipt: nil)), 200)
    }
    await form.askMine()
    if let theirs = form.theirs { await form.keepMine(over: theirs) }
    return (two, form)
  }
  @Test func keep_mine_goes_over_the_same_customer_as_it_is_now() async throws {
    let (two, form) = try await conflict { $0.rowVersion = 4; $0.hash = String(repeating: "b", count: 64); $0.values["city"] = "NATAL" }
    #expect(two.world.server.paths.contains("keep_mine") && form.trouble == nil)
  }
  @Test func keep_mine_never_goes_over_another_customer_who_got_the_same_number() async throws {
    // Ann was deleted, and Bob got her number. A new record starts again at version 1, and can have been changed since.
    for version in [1, 9] {
      let (two, form) = try await conflict { $0.rowVersion = version; $0.hash = String(repeating: "b", count: 64); $0.values = ["name": "BOB", "city": "NATAL", "state": "SP"] }
      #expect(!two.world.server.paths.contains("keep_mine") && form.trouble == .failed, "version \(version)")
    }
    let (two, _) = try await conflict { $0.rowVersion = 1; $0.hash = String(repeating: "b", count: 64) }
    #expect(!two.world.server.paths.contains("keep_mine"), "another Ann")
  }

  // MARK: The shop does not know a saved entry any more

  @Test func a_saved_entry_that_the_shop_forgets_is_could_not_tell_and_never_goes_out_again_by_itself() async throws {
    let two = try Two(), (form, id) = try await two.open()
    await two.taken(id)
    await two.proven(id)
    await until { two.said(id) == .saved }
    #expect(two.said(id) == .saved, "the control")
    two.world.jobs[id] = nil
    two.world.say(.snapshot(.init(headRev: 43, eventNo: 300, power: .on, paused: false, jobs: [])), 3)
    await form.ask()
    #expect(two.said(id) == .unsure && two.station.said(id).asks && !two.station.isSurelyOver(id))
    form.changeIt()
    #expect(form.shown == id && form.isEmpty, "its words are not free")
    await form.tryAgain()
    #expect(two.sent().count == 1 && form.mayDouble, "the person is asked first")
  }
  @Test func saved_comes_back_only_with_a_picture_from_after_the_question() async throws {
    let two = try Two(), (form, id) = try await two.open()
    await two.taken(id)
    await two.proven(id)
    two.world.jobs[id] = nil
    await form.ask()
    #expect(two.said(id) == .unsure && two.station.job(id)?.state != .saved && !form.mayUndo, "the receipt is from before the answer")
    // The same question once more, and its answer takes its time.
    let gate = Gate()
    two.instead["read_job"] = { _ in await gate.wait(); return (Data("null".utf8), 200) }
    async let again: Void = form.ask()
    await until { two.world.server.paths.filter { $0 == "read_job" }.count > 1 }
    #expect(two.said(id) == .unsure, "asking is no answer")
    gate.release()
    await again
    #expect(two.said(id) == .unsure)
    two.instead["read_job"] = nil
    two.world.snapshot(3, [two.good(id, version: 5)])
    await until { two.said(id) == .saved }
    #expect(two.said(id) == .saved, "the machine says it again, after the question")
  }

  // MARK: Dates

  @Test func a_date_stays_the_same_day_when_the_language_changes() async throws {
    let world = try World()
    await world.station.begin()
    let first = FormModel(world.station, reader: Reader(order: .mdy))
    first.change(box(first, "birthday"), to: "03/04/1990")
    await first.hold()
    let next = FormModel(world.station, reader: Reader(order: .dmy))
    await next.restore()
    #expect(next.values["birthday"] == "04/03/1990" && next.checked(box(next, "birthday"))?.send == first.checked(box(first, "birthday"))?.send)
    await next.hold()
    let last = FormModel(world.station, reader: Reader(order: .ymd))
    await last.restore()
    #expect(last.values["birthday"] == "1990/03/04")
  }
  /// The boxes that the words fill come up with them. So they stand there before the shop answers, which can take a minute.
  @Test func the_words_from_before_stand_there_before_the_shop_answers() async throws {
    let two = try Two(), first = FormModel(two.station), gate = Gate(), usual = two.world.server.answer
    try await two.station.openGuestShop()
    first.change(box(first, "city"), to: "Recife")
    await first.hold()
    try two.world.restart()
    two.world.server.answer = { call in
      if call.path == "door" { await gate.wait() }
      return try await usual(call)
    }
    let next = FormModel(two.station), start = Task { await two.station.begin() }
    await until { two.world.server.paths.count { $0 == "door" } > 1 }
    #expect(next.values["city"] == "Recife" && two.station.link == .opening, "the door said nothing yet")
    // They come back once. What the person takes out of the form meanwhile stays out.
    next.another()
    gate.release()
    await start.value
    await next.restore()
    #expect(next.isEmpty)
  }
  @Test func the_words_of_an_entry_come_back_with_the_same_day() async throws {
    let two = try Two()
    try await two.station.openGuestShop()
    two.world.snapshot()
    two.instead["add_job"] = { _ in (Data(#"{"code":"23505"}"#.utf8), 400) }
    let us = FormModel(two.station, reader: Reader(order: .mdy))
    for (key, value) in [("name", "Maria"), ("postcode", "13010-000"), ("state", "SP"), ("birthday", "03/04/1990")] { us.change(box(us, key), to: value) }
    await us.save()
    let id = try #require(us.shown)
    await until { two.station.failed[id] != nil }
    let here = FormModel(two.station, reader: Reader(order: .dmy))
    await here.show(id)
    here.changeIt()
    #expect(here.values["birthday"] == "04/03/1990" && here.values["name"] == "Maria")
  }

  /// A record has its dates in the order of the old program. The person reads and writes them in their own, and the same letters can be another day.
  @Test func a_date_of_a_record_is_another_one_when_the_day_is_another_one() async throws {
    let world = try World()
    try await world.station.openGuestShop()
    world.snapshot()
    let form = FormModel(world.station, reader: Reader(order: .mdy))
    let row = RecordRow(rev: 1, formId: "customer", key: "7", rowVersion: 1, hash: String(repeating: "a", count: 64), values: ["name": "MARIA", "city": "RECIFE", "birthday": "04/03/90"], copy: String(repeating: "b", count: 64))
    form.open(Found(row: row, shopId: try #require(world.station.shop?.shopId), turn: world.station.turn, rights: world.station.book.rights))
    let birthday = box(form, "birthday")
    #expect(form.values["birthday"] == "03/04/90" && form.checked(birthday) == nil)
    form.change(birthday, to: "3/4/1990")
    #expect(form.checked(birthday) == nil, "the same day, written shorter")
    form.change(birthday, to: "")
    form.change(birthday, to: "04/03/1990")
    #expect(form.checked(birthday)?.send == "03/04/90", "the third of April")
  }

  // MARK: Out of sight

  @Test func nobody_who_looks_rings_nobody() async throws {
    let world = try World()
    await world.station.look(false)
    try await world.station.openGuestShop()
    #expect(!world.server.paths.contains("wake") && !world.server.paths.contains("door"), "\(world.server.paths)")
    await world.station.look(true)
    await until { world.server.paths.contains("wake") }
    #expect(world.server.paths.contains("door"))
    // No computer is free. The app is hidden before it asks again.
    world.door = "practice"
    await world.station.again()
    await until { ["wake", "door"].allSatisfy { name in world.server.paths.count { $0 == name } == 2 } }
    let asked = world.server.paths.count, from = world.timers.all.count - 1
    await world.station.look(false)
    await world.timers.pass(120, from: max(0, from)) { try? await Task.sleep(for: .milliseconds(5)) }
    #expect(world.server.paths.count == asked, "\(world.server.paths.suffix(3))")
    await world.station.look(true)
    await until { world.server.paths.count > asked }
  }

  // MARK: A phone that takes no more

  @Test func a_phone_that_cannot_write_still_shows_what_it_kept() async throws {
    // A phone that was closed: nothing holds the file open any more.
    let folder = FileManager.default.temporaryDirectory.appending(path: "1994-full-" + newNumber()), file = folder.appending(path: "line-3.db"), id = newNumber()
    do { try await Storage(file).keep(Entry(id: id, formId: "customer", formVersion: 1, values: ["name": "Maria"], send: ["name": "MARIA"], at: .now), life: 0) }
    // Closing wrote everything into the file itself. Without the two files beside it, opening it needs to write, and that is the hard case.
    for beside in ["-wal", "-shm"] { try? FileManager.default.removeItem(at: folder.appending(path: "line-3.db" + beside)) }
    defer { try? FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: folder.path) }
    try FileManager.default.setAttributes([.posixPermissions: 0o400], ofItemAtPath: file.path)
    try FileManager.default.setAttributes([.posixPermissions: 0o500], ofItemAtPath: folder.path)
    #expect(throws: StorageError.self, "the control: it cannot be written") { try Storage(file) }
    let storage = try Opening.storage(in: folder, keeper: Drawer())
    let (kept, isStandIn) = (try await storage.mine(), await storage.isStandIn)
    #expect(kept.map(\.id) == [id] && !isStandIn)
    var more = try #require(kept.first)
    more.id = newNumber()
    await #expect(throws: (any Error).self) { try await storage.keep(more, life: 0) }
  }
}
