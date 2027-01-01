// What came out of the book goes when the right to see it goes, and what was proven stays proven when only the line is new.
// Found in the web page first. The same cases as apps/android/core/src/test/kotlin/typing1994/logic/LetGoTest.kt.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct LetGoTests {
  typealias Two = TrustTests.Two

  private func box(_ form: FormModel, _ key: String) -> Field { form.fields.first { $0.key == key }! }
  private let ann: RecordRow = {
    var row = Recorded.read(RecordRow.self, "shapes/record-row")
    (row.values, row.rowVersion) = (["name": "ANN", "city": "RECIFE", "state": "SP"], 3)
    return row
  }()
  /// The same shop and the same phone, and from now on this person may see less.
  private func seesLess(_ two: Two) async {
    let all = String(decoding: json(Recorded.value("requests/door-answer-aws")), as: UTF8.self)
    let less = Data(all.replacing("\"everything\"", with: "\"no_screen\"").utf8)
    two.instead["door"] = { _ in (less, 200) }
    await two.station.again()
    await until { !two.station.sees }
    #expect(!two.station.sees)
  }
  private func isOver(_ two: Two) async {
    two.instead["door"] = { _ in (Data(), 404) }
    await two.station.again()
    await until { two.station.link == .ended }
  }

  // MARK: The right goes

  @Test(arguments: ["less", "over"]) func what_the_book_said_leaves_the_form_the_entries_and_the_disk(_ how: String) async throws {
    let two = try Two(), (_, id) = try await two.open(), form = FormModel(two.station, reader: Reader(order: .dmy))
    await two.taken(id)
    two.world.snapshot(2, [two.good(id, version: 4)])
    form.open(Found(row: ann, shopId: two.world.guest.shopId, turn: two.station.turn))
    form.change(box(form, "city"), to: "Olinda")
    await form.hold()
    if how == "less" { await seesLess(two) } else { await isOver(two) }
    #expect(form.values == ["city": "Olinda"] && form.row?.values == [:] && form.row?.key == ann.key, "\(form.values)")
    #expect(two.station.page?.jobs == [:] && two.station.answers == [:])
    await until { !two.world.onDisk("RECIFE") }
    #expect(!two.world.onDisk("RECIFE"))
    // What is proven about the person's own entry is the word, with its time.
    let said = two.station.said(id)
    #expect(said.status.name == .saved && said.known?.state == .saved && two.station.mine.first { $0.id == id }?.last?.receipt == nil)
  }
  @Test func a_row_from_before_cannot_be_opened_any_more() async throws {
    let two = try Two()
    _ = try await two.open()
    let rows = [ann], form = FormModel(two.station)
    two.instead["find_records"] = { _ in (json(rows), 200) }
    let found = try #require(try await two.station.find("customer", "ann").first)
    await seesLess(two)
    form.open(found)
    #expect(form.row == nil && form.trouble == .elsewhere)
  }
  @Test(arguments: [false, true]) func a_preview_goes_with_the_right_to_see_it(_ newer: Bool) async throws {
    let two = try Two(), (form, id) = try await two.open()
    await two.taken(id)
    two.world.snapshot(2, [two.good(id, version: 4)])
    let preview = two.world.preview(id)
    two.instead["preview_undo"] = { _ in (json(preview), 200) }
    await form.askUndo()
    #expect(form.preview != nil)
    if newer {
      let turn = two.station.turn
      two.world.say(.snapshot(.init(headRev: 41, eventNo: 300, rightsVersion: 2, power: .on, paused: false, jobs: [two.good(id, version: 4)])), 3)
      await until { two.station.turn > turn }
    } else { await seesLess(two) }
    #expect(form.preview == nil)
  }
  /// The yes went out, and the shop says no with a word.
  @Test(arguments: ["no_preview", "book_moved", "index", "a_word_from_later"]) func the_word_of_the_shop_after_the_yes(_ word: String) async throws {
    let two = try Two(), (form, id) = try await two.open()
    await two.taken(id)
    two.world.snapshot(2, [two.good(id, version: 4)])
    let preview = two.world.preview(id)
    two.instead["preview_undo"] = { _ in (json(preview), 200) }
    two.instead["request_undo"] = { _ in Taking.no(word) }
    await form.askUndo()
    await form.undo(try #require(form.preview))
    switch word {
    case "index": #expect(form.trouble == .undoCannot && form.preview == nil)
    case "a_word_from_later": #expect(form.trouble == .failed && form.preview == nil)
    default: #expect(form.trouble == nil && form.preview != nil, "the person is asked again")
    }
  }
  @Test func an_answer_from_before_the_end_does_not_fill_the_shop_again() async throws {
    let two = try Two(), (_, id) = try await two.open(), gate = Gate()
    await two.taken(id)
    let good = two.good(id, version: 4)
    two.instead["read_job"] = { _ in
      await gate.wait()
      return (json(good), 200)
    }
    let slow = Task { try? await two.station.read(id) }
    await until { two.world.server.paths.contains("read_job") }
    await isOver(two)
    gate.release()
    await slow.value
    #expect(two.station.answers == [:])
  }
  @Test func a_question_on_its_way_keeps_its_number_when_the_right_changes() async throws {
    let two = try Two(), (_, id) = try await two.open(), gate = Gate()
    await two.taken(id)
    let good = two.good(id, version: 4)
    var asked = 0
    two.instead["read_job"] = { _ in
      asked += 1
      if asked == 1 { await gate.wait() }
      return (json(good), 200)
    }
    let slow = Task { try? await two.station.read(id) }
    await until { asked == 1 }
    await seesLess(two)
    gate.release()
    await slow.value
    #expect(asked >= 2, "the first answer was for somebody who could see more")
  }
  /// The yes went out, and before its answer came this person may see less. The entry stays, and the shop is asked what became of it.
  @Test func a_wish_on_its_way_keeps_its_number_when_the_right_changes() async throws {
    let two = try Two(), (form, id) = try await two.open(), gate = Gate()
    await two.taken(id)
    two.world.snapshot(2, [two.good(id, version: 4)])
    let preview = two.world.preview(id)
    two.instead["preview_undo"] = { _ in (json(preview), 200) }
    var number = "", asked: [String] = []
    func job(_ state: JobState, _ version: Int) -> JobInSnapshot { .init(id: number, kind: .undo, state: state, stateVersion: version, queuePosition: 0, reason: nil, receipt: nil) }
    two.instead["request_undo"] = { call in
      if case .object(let body) = call.body, case .text(let one)? = body["request_id"] { number = one }
      await gate.wait()
      return (json(job(.waiting, 1)), 200)
    }
    two.instead["read_job"] = { call in
      if case .object(let body) = call.body, case .text(let one)? = body["job_id"] { asked.append(one) }
      return (json(job(.waiting, 2)), 200)
    }
    await form.askUndo()
    let yes = try #require(form.preview)
    let slow = Task { await form.undo(yes) }
    await until { !number.isEmpty }
    await seesLess(two)
    asked = []
    gate.release()
    await slow.value
    await until { asked.contains(number) }
    #expect(asked.contains(number) && two.station.mine.contains { $0.id == number && $0.over == id })
  }
  /// The phone may have no room to write that it has to go. What it holds in its memory goes all the same.
  @Test func the_memory_lets_go_also_when_the_disk_is_full() async throws {
    let two = try Two(), form = FormModel(two.station, reader: Reader(order: .dmy))
    try await two.station.openGuestShop()
    two.world.snapshot()
    form.open(Found(row: ann, shopId: two.world.guest.shopId, turn: two.station.turn))
    form.change(box(form, "city"), to: "Olinda")
    await form.save()
    let id = try #require(form.shown)
    #expect(two.station.mine.first { $0.id == id }?.record?.values["city"] == "RECIFE", "the control")
    await two.station.storage.full(true)
    await seesLess(two)
    #expect(two.station.mine.first { $0.id == id }?.record?.values == [:])
    await two.station.storage.full(false)
  }
  /// What could not be erased is never shown again, whatever becomes of the line or of the app, and it goes as soon as there is room.
  @Test(arguments: ["less", "over"]) func an_erase_that_found_no_room_is_still_owed_after_the_next_start(_ how: String) async throws {
    let two = try Two(), form = FormModel(two.station, reader: Reader(order: .dmy))
    try await two.station.openGuestShop()
    two.world.snapshot()
    form.open(Found(row: ann, shopId: two.world.guest.shopId, turn: two.station.turn))
    form.change(box(form, "city"), to: "Olinda")
    await form.save()
    let id = try #require(form.shown)
    form.open(Found(row: ann, shopId: two.world.guest.shopId, turn: two.station.turn))
    form.change(box(form, "name"), to: "Anna")
    await form.hold()
    func shows(_ form: FormModel) async -> Bool { "\(two.station.mine) \(String(describing: await two.station.draft())) \(form.values) \(String(describing: form.row))".contains("RECIFE") }
    #expect(await shows(form), "the control")
    await two.station.storage.full(true)
    if how == "less" { await seesLess(two) } else { await isOver(two) }
    #expect(await !shows(form))
    // The line comes back, and the phone is still full.
    two.instead["door"] = nil
    await two.station.again()
    await until { false }
    #expect(await !shows(form), "the line is back")
    try two.world.restart()
    await two.station.storage.full(true)
    await two.station.begin()
    let next = FormModel(two.station, reader: Reader(order: .dmy))
    await next.restore()
    #expect(await !shows(next), "the app started again")
    #expect(next.values == ["name": "Anna"] && two.station.mine.first { $0.id == id }?.values == ["city": "Olinda"], "the person's own words stay")
    await two.station.storage.full(false)
    #expect(two.world.onDisk("RECIFE"), "the control: it was owed")
    await two.station.again()
    await until { !two.world.onDisk("RECIFE") }
    #expect(!two.world.onDisk("RECIFE"), "there is room")
  }
  /// The shop is asked about the first try, and while it answers this person may see less.
  @Test func a_record_that_was_read_before_a_wait_is_not_written_after_the_right_is_gone() async throws {
    let two = try Two(), form = FormModel(two.station, reader: Reader(order: .dmy)), gate = Gate()
    try await two.station.openGuestShop()
    two.world.snapshot()
    form.open(Found(row: ann, shopId: two.world.guest.shopId, turn: two.station.turn))
    form.change(box(form, "city"), to: "Olinda")
    await form.save()
    let id = try #require(form.shown)
    await two.taken(id)
    two.world.snapshot(2, [JobInSnapshot(id: id, kind: .edit, state: .conflict, stateVersion: 3, queuePosition: nil, reason: nil, receipt: nil)])
    var seen = ann
    (seen.rowVersion, seen.hash, seen.values["city"]) = (4, String(repeating: "b", count: 64), "NATAL")
    let entry = try #require(two.station.mine.first { $0.id == id }), other = seen
    two.instead["keep_mine"] = { _ in throw URLError(.timedOut) }
    await #expect(throws: (any Error).self) { try await two.station.keepMine(entry, over: other) }
    #expect(two.world.onDisk("NATAL"), "the control")
    two.instead["read_job"] = { _ in await gate.wait(); return (Data("null".utf8), 200) }
    let slow = Task { try? await two.station.keepMine(entry, over: other) }
    await until { false }
    await seesLess(two)
    gate.release()
    _ = await slow.value
    await until { !two.world.onDisk("NATAL") && !two.world.onDisk("RECIFE") }
    for word in ["NATAL", "RECIFE"] { #expect(!"\(two.station.mine)".contains(word) && !two.world.onDisk(word), "\(word)") }
  }
  /// A write can stand in line behind the end of the right. What it holds of the book was read before, so it goes in without it.
  @Test func a_late_write_brings_nothing_of_the_book_back() async throws {
    let storage = try Storage(nil), before = storage.sight.turn
    let draft = Draft(values: ["name": "Anna"], record: ann, replaces: nil, shopId: "shop")
    var entry = Entry(id: "one", kind: .edit, formId: "customer", formVersion: 1, values: ["city": "Olinda"], send: ["city": "OLINDA"], record: ann, at: Date())
    entry.shopId = "shop"
    /// Which of the three places show the city of the record.
    func shown() async throws -> [String] {
      let (mine, unsent, draft) = (try await storage.mine(), try await storage.unsent(), try await storage.draft())
      return (mine + unsent).filter { $0.record?.values.isEmpty == false }.map(\.id) + (draft?.record?.values.isEmpty == false ? ["draft"] : [])
    }
    try await storage.keep(entry, life: 0, turn: 1, seen: before)
    try await storage.hold(draft, life: 0, turn: 2, seen: before)
    #expect(try await shown() == ["one", "one", "draft"], "the control")
    storage.sight.end()
    #expect(try await shown() == [], "at once")
    try await storage.hold(draft, life: 0, turn: 3, seen: before)
    entry.id = "two"
    try await storage.remember(entry, life: 0, seen: before)
    #expect(!storage.sight.may && storage.sight.turn == before + 1)
    // What is read from now on may be kept, and what had to go does not come back with it.
    entry.id = "three"
    try await storage.remember(entry, life: 0, seen: before + 1)
    #expect(try await shown() == ["three"])
    entry.id = "four"
    try await storage.remember(entry, life: 0, seen: before)
    #expect(try await shown() == ["three"], "what was read before stays out, also now")
    #expect(try await storage.draft()?.values == ["name": "Anna"], "the person's own words stay")
  }

  // MARK: The line is not the entry

  @Test func saved_stays_saved_while_only_the_line_is_new() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    two.world.snapshot(2, [two.good(id, version: 4)])
    #expect(two.station.said(id).status.line != nil)
    await two.station.setOffline(true)
    #expect(two.said(id) == .saved && two.station.said(id).status.offline)
    await two.station.setOffline(false)
    await two.station.again()
    let said = two.station.said(id)
    #expect(said.status.name == .saved && said.known?.state == .saved && Words.say(said, .sccv).title == Words.saved)
    // Now the machine lists everything and not this one. That is a word of the shop, so it is asked about again.
    two.instead["read_job"] = { _ in throw URLError(.timedOut) }
    two.world.snapshot(3, [])
    #expect(two.said(id) == .refreshing)
  }
  @Test func a_lost_word_is_no_new_line() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    two.world.snapshot(2, [two.good(id, version: 4)])
    two.world.say(.line(.init(paused: false, reason: nil)), 9)
    #expect(two.said(id) == .refreshing, "what was lost can have been about this one")
    await two.station.again()
    #expect(two.said(id) == .refreshing, "and a new connection does not bring it back")
  }

  /// An older picture, a Saved from before the book that is known, and a change that can have taken others back. Each can have been about this one.
  @Test(arguments: ["older picture", "older book", "others"]) func a_word_that_cannot_be_placed_is_no_new_line(_ how: String) async throws {
    let two = try Two(), (_, id) = try await two.open(), other = "0f0e0d0c-0b0a-4900-8807-060504030201"
    await two.taken(id)
    two.world.snapshot(2, [two.good(id, version: 4)])
    let page = try #require(two.station.page)
    #expect(!page.doubt && !page.needSnapshot, "the control")
    func saved(_ kind: JobKind, _ head: Int) -> LiveEvent.Body {
      var one = two.good(id, version: 3)
      (one.id, one.kind) = (other, kind)
      one.receipt?.jobId = other
      one.receipt?.kind = kind
      one.receipt?.rev = head
      return .job(.init(headRev: head, job: one))
    }
    switch how {
    case "older picture": two.world.say(.snapshot(.init(headRev: page.headRev, eventNo: page.eventNo - 1, power: .on, paused: false, jobs: [])), 3)
    case "older book": two.world.say(saved(.add, page.headRev - 1), 3)
    default: two.world.say(saved(.restore, page.headRev + 1), 3)
    }
    #expect(two.station.page?.doubt == true && two.said(id) == .refreshing)
  }

  @Test func an_undo_that_was_saved_is_called_undone_also_from_before() {
    let known = Said.Known(state: .saved, at: Date(), kind: .undo)
    #expect(Words.title(known, .sccv) == Words.undone && Words.say(Said(status: Status(name: .saved, offline: false, waiting: 0), known: known), .sccv).title == Words.undone)
  }

  // MARK: Two changes of one record

  @Test func keep_mine_sends_the_version_that_stood_on_the_screen() async throws {
    let two = try Two(), form = FormModel(two.station, reader: Reader(order: .dmy))
    try await two.station.openGuestShop()
    two.world.snapshot()
    form.open(Found(row: ann, shopId: two.world.guest.shopId, turn: two.station.turn))
    form.change(box(form, "city"), to: "Olinda")
    await form.save()
    let id = try #require(form.shown)
    await two.taken(id)
    two.world.snapshot(2, [JobInSnapshot(id: id, kind: .edit, state: .conflict, stateVersion: 3, queuePosition: nil, reason: nil, receipt: nil)])
    var now = ann, sent = ""
    (now.rowVersion, now.hash, now.values["city"], now.values["state"]) = (4, String(repeating: "b", count: 64), "NATAL", "RN")
    two.instead["find_records"] = { _ in (json([now]), 200) }
    two.instead["keep_mine"] = { call in
      guard case .object(let body) = call.body, case .text(let number)? = body["request_id"] else { return (Data(), 400) }
      sent = "\(body)"
      return (json(JobInSnapshot(id: number, kind: .edit, state: .waiting, stateVersion: 1, queuePosition: 0, reason: nil, receipt: nil)), 200)
    }
    await form.askMine()
    let seen = try #require(form.theirs)
    #expect(sent.isEmpty, "the first tap sends nothing")
    #expect(form.compared(seen).map { $0.field.key + " " + $0.theirs + " " + ($0.mine ?? "-") }.sorted() == ["city NATAL Olinda", "state RN -"])
    // A third person is faster than the yes.
    (now.rowVersion, now.hash, now.values["city"]) = (5, String(repeating: "c", count: 64), "BELEM")
    await form.keepMine(over: seen)
    #expect(sent.contains(seen.hash) && !sent.contains(now.hash))
    #expect(two.station.mine.first { $0.over == id }?.record?.rowVersion == 4)
  }
  @Test func a_receipt_shows_only_the_boxes_that_this_person_is_asked_for() async throws {
    let two = try Two(), (form, id) = try await two.open()
    var receipt = try #require(two.good(id).receipt)
    receipt.fields = ["name", "code", "group"].map { .init(key: $0, asked: nil, shown: "1", found: "1", notSeenOnScreen: nil) }
    #expect(form.seen(receipt).fields.map(\.key) == ["name"])
  }
}
