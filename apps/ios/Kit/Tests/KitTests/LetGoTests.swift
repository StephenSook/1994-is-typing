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
    two.instead["door"] = { _ in (Data(), 401) }
    await two.station.again()
    await until { two.station.link == .ended }
  }

  // MARK: The right goes

  @Test(arguments: ["less", "over"]) func what_the_book_said_leaves_the_form_the_entries_and_the_disk(_ how: String) async throws {
    let two = try Two(), (_, id) = try await two.open(), form = FormModel(two.station, reader: Reader(order: .dmy))
    await two.taken(id)
    await two.proven(id)
    form.open(Found(row: ann, shopId: two.world.guest.shopId, turn: two.station.turn, rights: two.station.book.rights))
    form.change(box(form, "city"), to: "Olinda")
    await form.hold()
    if how == "less" { await seesLess(two) } else { await isOver(two) }
    #expect(form.values == ["city": "Olinda"] && form.row?.values == [:] && form.row?.key == ann.key, "\(form.values)")
    #expect(two.station.receipt(id) == nil && two.station.reason(id) == nil)
    #expect(!two.world.onDisk("RECIFE"))
    // What is proven about the person's own entry is the word, with its time.
    let said = two.station.said(id)
    #expect(said.status.name == .saved && said.known?.state == .saved)
  }
  @Test func a_row_from_before_cannot_be_opened_any_more() async throws {
    let two = try Two()
    _ = try await two.open()
    two.world.snapshot()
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
    await two.proven(id)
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
    await two.proven(id)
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
    #expect(two.station.receipt(id) == nil && two.station.book.facts(id)?.version == 1)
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
    await two.proven(id)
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
    form.open(Found(row: ann, shopId: two.world.guest.shopId, turn: two.station.turn, rights: two.station.book.rights))
    form.change(box(form, "city"), to: "Olinda")
    await form.save()
    let id = try #require(form.shown)
    #expect(two.station.mine.first { $0.id == id }?.record?.values["city"] == "RECIFE", "the control")
    await two.station.storage.full(true)
    await seesLess(two)
    #expect(two.station.mine.first { $0.id == id }?.record?.values == [:])
    await two.station.storage.full(false)
  }
  /// What came out of a book is only ever in memory. So a start after the app was closed shows none of it, and a full disk owes nothing.
  @Test func nothing_of_the_book_is_ever_on_the_disk() async throws {
    let two = try Two(), form = FormModel(two.station, reader: Reader(order: .dmy))
    try await two.station.openGuestShop()
    two.world.snapshot()
    form.open(Found(row: ann, shopId: two.world.guest.shopId, turn: two.station.turn, rights: two.station.book.rights))
    form.change(box(form, "city"), to: "Olinda")
    await form.save()
    let id = try #require(form.shown)
    form.open(Found(row: ann, shopId: two.world.guest.shopId, turn: two.station.turn, rights: two.station.book.rights))
    form.change(box(form, "name"), to: "Anna")
    await form.hold()
    func shows(_ form: FormModel) async -> Bool { "\(two.station.mine) \(String(describing: await two.station.draft())) \(form.values) \(String(describing: form.row))".contains("RECIFE") }
    #expect(await shows(form), "the control")
    #expect(!two.world.onDisk("RECIFE"))
    try two.world.restart()
    await two.station.begin()
    let next = FormModel(two.station, reader: Reader(order: .dmy))
    await next.restore()
    #expect(await !shows(next), "the app started again")
    #expect(next.values == ["name": "Anna"] && two.station.mine.first { $0.id == id }?.values == ["city": "Olinda"], "the person's own words stay")
  }
  /// The shop is asked about the first try, and while it answers this person may see less.
  @Test func a_record_that_was_read_before_a_wait_is_not_written_after_the_right_is_gone() async throws {
    let two = try Two(), form = FormModel(two.station, reader: Reader(order: .dmy)), gate = Gate()
    try await two.station.openGuestShop()
    two.world.snapshot()
    form.open(Found(row: ann, shopId: two.world.guest.shopId, turn: two.station.turn, rights: two.station.book.rights))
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
    #expect("\(two.station.mine)".contains("NATAL"), "the control")
    two.instead["read_job"] = { _ in await gate.wait(); return (Data("null".utf8), 200) }
    let slow = Task { try? await two.station.keepMine(entry, over: other) }
    await until { false }
    await seesLess(two)
    gate.release()
    _ = await slow.value
    for word in ["NATAL", "RECIFE"] { #expect(!"\(two.station.mine)".contains(word) && !two.world.onDisk(word), "\(word)") }
  }

  // MARK: Half a minute

  /// A phone with a record in the form, a row in the list and a receipt behind Saved.
  private func full() async throws -> (two: Two, form: FormModel, id: String, found: Found, began: Int) {
    let two = try Two(), (_, id) = try await two.open(), rows = [ann], form = FormModel(two.station, reader: Reader(order: .dmy))
    await two.taken(id)
    let began = two.world.timers.all.count
    await two.proven(id)
    two.instead["find_records"] = { _ in (json(rows), 200) }
    let found = try #require(try await two.station.find("customer", "ann").first)
    form.open(found)
    form.change(box(form, "city"), to: "Olinda")
    #expect(two.station.mayShow && two.station.shows(found) && two.station.receipt(id) != nil && form.values["name"] == "ANN", "the control")
    return (two, form, id, found, began)
  }
  private func isBare(_ two: Two, _ form: FormModel, _ id: String, _ found: Found) -> Bool {
    !two.station.mayShow && !two.station.shows(found) && two.station.receipt(id) == nil && two.station.page?.screen == nil && form.values == ["city": "Olinda"] && form.bare
  }
  @Test func without_a_word_of_the_shop_its_values_go_after_half_a_minute() async throws {
    let (two, form, id, found, _) = try await full(), timers = two.world.timers
    two.world.sockets.last!.onClose?()
    timers.now += 29
    two.station.lookAtRight()
    #expect(two.station.mayShow)
    timers.now += 1
    await timers.all.last { !$0.cancelled && $0.seconds == 1 && $0.due <= timers.now }!.run()
    #expect(isBare(two, form, id, found))
    #expect(two.station.mine.first { $0.id == id }?.send.isEmpty == false && form.row?.key == ann.key, "the person's own words stay, and which record it is")
  }
  /// A word of the line with no change in it is a word too.
  @Test func each_word_of_the_line_gives_another_half_minute() async throws {
    let (two, form, id, found, _) = try await full()
    for n in 3...5 {
      two.world.timers.now += 20
      two.world.say(.here, n)
      two.station.lookAtRight()
      #expect(two.station.mayShow)
    }
    two.world.timers.now += 30
    two.station.lookAtRight()
    #expect(isBare(two, form, id, found))
  }
  /// A timer of a sleeping phone comes too late. So it is looked at before anything is drawn.
  @Test func whoever_comes_back_after_half_a_minute_sees_nothing_of_the_shop_before_it_speaks() async throws {
    let (two, form, id, found, _) = try await full()
    two.instead["read_job"] = { _ in throw URLError(.timedOut) }
    await two.station.look(false)
    two.world.timers.now += 31
    let back = Task { await two.station.look(true) }
    await back.value
    #expect(isBare(two, form, id, found))
  }
  @Test func the_record_is_read_again_when_the_shop_speaks_again() async throws {
    let (two, form, id, _, _) = try await full()
    two.world.timers.now += 30
    two.station.lookAtRight()
    #expect(form.bare)
    two.world.snapshot(3, [two.good(id, version: 4)])
    await until { !form.bare }
    #expect(form.values["name"] == "ANN" && form.values["city"] == "Olinda" && form.row?.rowVersion == ann.rowVersion)
  }

  // MARK: A no

  @Test(arguments: [400, 403]) func a_no_to_a_question_takes_the_values_and_the_line(_ status: Int) async throws {
    for path in ["read_job", "find_records"] {
      let (two, form, id, found, _) = try await full()
      let rows = [ann]
      two.instead[path] = { _ in (Data("{}".utf8), status) }
      if path == "read_job" { try? await two.station.read(id) } else { _ = try? await two.station.find("customer", "x") }
      #expect(isBare(two, form, id, found) && two.station.link != .ended, "\(path)")
      #expect(two.world.sockets.last!.closed == 1, "the line is given up")
      // What was found before the no does not come back, also when the shop speaks again.
      two.instead["find_records"] = { _ in (json(rows), 200) }
      two.instead["read_job"] = nil
      await two.station.again()
      await until { two.world.sockets.last!.closed == 0 }
      #expect(!two.station.mayShow, "the door alone says nothing")
      two.world.snapshot(9, [two.good(id, version: 4)])
      await until { two.station.mayShow }
      #expect(two.station.mayShow && !two.station.shows(found))
    }
  }
  @Test(arguments: [401, 410]) func the_end_of_the_session_takes_them_for_good(_ status: Int) async throws {
    let (two, form, id, found, _) = try await full()
    two.instead["read_job"] = { _ in (Data("{}".utf8), status) }
    try? await two.station.read(id)
    #expect(isBare(two, form, id, found) && two.station.link == .ended)
  }
  /// Nobody had time, or something in between answered. That says nothing about what this person may see.
  @Test(arguments: [0, 404, 408, 429, 500, 503]) func no_answer_changes_nothing(_ status: Int) async throws {
    let (two, form, id, found, _) = try await full()
    two.instead["read_job"] = { _ in (Data("{}".utf8), status) }
    try? await two.station.read(id)
    #expect(two.station.mayShow && two.station.shows(found) && two.station.receipt(id) != nil && form.values["name"] == "ANN" && two.station.link == .open)
  }
  /// The answer to a question from before the no comes after it.
  @Test func an_answer_from_before_the_no_confirms_nothing() async throws {
    let (two, _, id, _, _) = try await full(), gate = Gate(), good = two.good(id, version: 4)
    var n = 0
    two.instead["read_job"] = { _ in
      n += 1
      if n == 1 { await gate.wait() }
      return n == 1 ? (json(good), 200) : (json(good), 200)
    }
    let slow = Task { try? await two.station.read(id) }
    await until { n == 1 }
    two.instead["find_records"] = { _ in (Data("{}".utf8), 403) }
    _ = try? await two.station.find("customer", "x")
    two.instead["read_job"] = { _ in throw URLError(.timedOut) }
    gate.release()
    await slow.value
    #expect(!two.station.mayShow)
  }

  // MARK: Whose entries

  /// Two sessions in one shop are two people. What the first one wrote waits for a yes to go away, and never goes out for the second one.
  @Test func another_session_in_the_same_shop_neither_sees_nor_sends_the_entries_of_the_first() async throws {
    let two = try Two()
    try await two.station.openGuestShop()
    two.instead["add_job"] = { _ in throw URLError(.timedOut) }
    two.instead["read_job"] = { _ in throw URLError(.timedOut) }
    let (_, id) = try await two.save()
    await until { two.sent().count == 1 }
    let first = two.world.guest
    two.other.shopId = first.shopId
    #expect(two.other.guestCredential != first.guestCredential, "the control")
    await #expect(throws: WouldLose.self) { try await two.station.join("abcd-1234") }
    #expect(two.station.mine.map(\.id) == [id], "nothing goes without a yes")
    try await two.station.join("abcd-1234", losing: two.station.atStake())
    #expect(two.station.shop == two.other && two.station.mine.isEmpty)
    two.instead = [:]
    await two.station.sendAgain()
    await until { false }
    #expect(two.sent().count == 1 && !two.world.onDisk(id))
    // The key of the first one is gone too.
    #expect(two.world.drawer.shops.map(\.shop) == [two.other])
  }
  /// The key that the phone has must be the one of the person whose entries stand here.
  @Test func a_key_of_another_session_opens_nothing_of_this_one() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    var key = try #require(two.world.drawer.shop)
    key.shop.guestCredential += "x"
    two.world.drawer.shop = key
    try two.world.restart()
    await two.station.begin()
    #expect(two.station.link == .ended && two.world.drawer.shops.isEmpty, "as without a key")
  }

  // MARK: The line is not the entry

  @Test func saved_stays_saved_while_only_the_line_is_new() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    await two.proven(id)
    #expect(two.station.said(id).status.line != nil)
    await two.station.setOffline(true)
    #expect(two.said(id) == .saved && two.station.said(id).status.offline)
    await two.station.setOffline(false)
    await two.station.again()
    let said = two.station.said(id)
    #expect(said.status.name == .saved && said.known?.state == .saved && Words.say(said, .sccv).title == Words.saved)
    // Now the machine lists everything and not this one. That is a word of the shop, so it is asked about again. What was proven stays true
    // with its time until the answer comes.
    let asked = two.world.server.paths.count { $0 == "read_job" }
    two.instead["read_job"] = { _ in throw URLError(.timedOut) }
    two.world.snapshot(3, [])
    #expect(two.said(id) == .saved && two.station.said(id).known != nil)
    await until { two.world.server.paths.count { $0 == "read_job" } > asked }
    #expect(two.world.server.paths.count { $0 == "read_job" } > asked)
  }
  @Test func a_lost_word_is_no_new_line() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    await two.proven(id)
    two.world.say(.line(.init(paused: false, reason: nil)), 9)
    #expect(two.said(id) == .refreshing, "what was lost can have been about this one")
    await two.station.again()
    #expect(two.said(id) == .refreshing, "and a new connection does not bring it back")
  }

  /// An older picture and a change that can have taken others back: each can have been about this one. That another entry was saved in an older
  /// book says nothing about this one.
  @Test(arguments: ["older picture", "older book", "others"]) func a_word_that_cannot_be_placed_is_no_new_line(_ how: String) async throws {
    let two = try Two(), (_, id) = try await two.open(), other = "0f0e0d0c-0b0a-4900-8807-060504030201"
    await two.taken(id)
    await two.proven(id)
    let page = try #require(two.station.page)
    #expect(!page.needSnapshot, "the control")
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
    #expect(two.said(id) == (how == "older book" ? .saved : .refreshing))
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
    form.open(Found(row: ann, shopId: two.world.guest.shopId, turn: two.station.turn, rights: two.station.book.rights))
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
  /// The shop took "Keep mine" and forgot it. The tap is the yes, because the person sees both versions then. So nothing else sends it again,
  /// and what goes is the version of the second look.
  @Test func a_forgotten_keep_mine_goes_again_only_with_a_tap_while_both_stand_on_the_screen() async throws {
    let two = try Two(), form = FormModel(two.station, reader: Reader(order: .dmy))
    try await two.station.openGuestShop()
    two.world.snapshot()
    form.open(Found(row: ann, shopId: two.world.guest.shopId, turn: two.station.turn, rights: two.station.book.rights))
    form.change(box(form, "city"), to: "Olinda")
    await form.save()
    let id = try #require(form.shown)
    await two.taken(id)
    let conflict = JobInSnapshot(id: id, kind: .edit, state: .conflict, stateVersion: 3, queuePosition: nil, reason: nil, receipt: nil)
    two.world.snapshot(2, [conflict])
    var now = ann, sent: [[String: JSON]] = []
    (now.rowVersion, now.hash, now.values["city"]) = (4, String(repeating: "b", count: 64), "NATAL")
    two.instead["find_records"] = { _ in (json([now]), 200) }
    two.instead["keep_mine"] = { call in
      guard case .object(let body) = call.body, case .text(let number)? = body["request_id"] else { return (Data(), 400) }
      sent.append(body)
      return (json(JobInSnapshot(id: number, kind: .edit, state: .waiting, stateVersion: 1, queuePosition: 0, reason: nil, receipt: nil)), 200)
    }
    await form.askMine()
    let seen = try #require(form.theirs)
    await form.keepMine(over: seen)
    let kept = try #require(form.shown)
    #expect(sent.count == 1 && kept != id, "the control")
    await until { two.station.isForgotten(kept) }
    #expect(two.station.isForgotten(kept), "the control: the shop does not know it")

    let adds = two.world.server.paths.filter { $0 == "add_job" }.count
    for seq in 3...5 {
      two.world.snapshot(seq, [conflict])
      await two.station.sendAgain()
      await form.show(id)
      await form.show(kept)
      try await Task.sleep(for: .milliseconds(20))
    }
    #expect(sent.count == 1 && two.world.server.paths.filter { $0 == "add_job" }.count == adds, "nothing goes by itself")
    await form.show(id)
    await form.keepMine(over: seen)
    #expect(sent.count == 1, "nothing stands on the screen to compare")
    (now.rowVersion, now.hash, now.values["city"]) = (5, String(repeating: "c", count: 64), "BELEM")
    await form.askMine()
    let newer = try #require(form.theirs)
    await form.keepMine(over: seen)
    #expect(sent.count == 1, "that is not the one on the screen")
    await form.keepMine(over: newer)
    #expect(sent.count == 2 && sent[1]["request_id"] == .text(kept) && sent[1]["seen_hash"] == .text(newer.hash) && newer.rowVersion == 5, "the same number, with what was shown")
    #expect("\(sent[1]["row_version"]!)".contains("5"))
  }
  @Test func a_receipt_shows_only_the_boxes_that_this_person_is_asked_for() async throws {
    let two = try Two(), (form, id) = try await two.open()
    var receipt = try #require(two.good(id).receipt)
    receipt.fields = ["name", "code", "group"].map { .init(key: $0, asked: nil, shown: "1", found: "1", notSeenOnScreen: nil) }
    #expect(form.seen(receipt).fields.map(\.key) == ["name"])
  }
}
