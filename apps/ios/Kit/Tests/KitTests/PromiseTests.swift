// The rules A to G of docs/spikes/ios.md, "The seven promises". The same cases as apps/android/core/src/test/kotlin/typing1994/logic/PromiseTest.kt.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct PromiseTests {
  typealias Two = TrustTests.Two

  // MARK: B. Saved needs a receipt of these exact words

  @Test func a_receipt_with_hidden_boxes_is_still_held_against_the_words_of_this_entry() async throws {
    let two = try Two(), (_, id) = try await two.open("Ann")
    await until { two.station.waiting == 0 }
    let good = two.good(id), name = good.receipt!.fields.firstIndex { $0.key == "name" }!
    let wrong: [(String, (inout ReceiptView) -> Void)] = [
      ("another person", { $0.fields[name] = .init(key: "name", asked: "BOB", shown: "ANN", found: "BOB", notSeenOnScreen: nil) }),
      ("another person on the screen", { $0.fields[name].shown = "BOB" }),
      ("another person in the file", { $0.fields[name].found = "BOB" }),
      ("the box is not in it", { $0.fields.remove(at: name) }),
      ("nothing about the file", { $0.fields[name].found = nil }),
    ]
    for (n, (why, change)) in wrong.enumerated() {
      var job = good
      job.receipt!.hidden = true
      change(&job.receipt!)
      job.stateVersion = 5 + n
      two.world.snapshot(2 + n, [job])
      #expect(two.said(id) == .unsure, "\(why)")
    }
    var right = good
    (right.receipt!.hidden, right.stateVersion) = (true, 90)
    two.world.snapshot(90, [right])
    #expect(two.said(id) == .saved, "the control")
  }
  @Test func signs_count_in_a_box_of_words_and_a_pattern_only_where_the_form_has_one() async throws {
    let two = try Two(), (_, id) = try await two.open("A-B")
    await until { two.station.waiting == 0 }
    let good = two.good(id)
    func say(_ n: Int, _ key: String, shown: String, found: String) -> Status.Name {
      var job = good
      let i = job.receipt!.fields.firstIndex { $0.key == key }!
      (job.receipt!.fields[i].shown, job.receipt!.fields[i].found, job.stateVersion) = (shown, found, n)
      two.world.snapshot(n, [job])
      return two.said(id)
    }
    #expect(say(10, "name", shown: "AB", found: "A-B") == .unsure)
    #expect(say(11, "name", shown: "A-B", found: "AB") == .unsure)
    #expect(say(12, "name", shown: "A-B  ", found: "A-B") == .saved, "spaces at the end are what trimmed means")
    #expect(say(13, "postcode", shown: "13010-000", found: "13010000") == .saved, "the pattern of the box")
    #expect(say(14, "postcode", shown: "13010-001", found: "13010000") == .unsure)
    #expect(say(15, "postcode", shown: "13010.000", found: "13010000") == .unsure, "another sign than the pattern has")
    #expect(say(16, "code", shown: "00007", found: "7") == .saved, "a number")
    #expect(say(17, "name", shown: "A-B", found: "0A-B") == .unsure)
  }
  @Test func a_box_that_was_emptied_has_to_be_empty_in_the_file() {
    let row = Recorded.read(RecordRow.self, "shapes/record-row")
    let entry = Entry(id: newNumber(), kind: .edit, formId: "customer", formVersion: Form.sccvCustomer.version, values: ["city": ""], send: ["city": ""], record: row, at: Date())
    func receipt(_ lines: [ReceiptView.Line]) -> ReceiptView { ReceiptView(jobId: entry.id, place: .cloud, kind: .edit, rev: 1, device: "yard", file: nil, rowsBefore: 22, rowsAfter: 22, ms: 1, fields: lines, hidden: false) }
    let other = ReceiptView.Line(key: "name", asked: "ANN", shown: "ANN", found: "ANN", notSeenOnScreen: nil)
    #expect(receipt([other, .init(key: "city", asked: "", shown: "", found: "", notSeenOnScreen: nil)]).agrees(with: entry))
    #expect(!receipt([other]).agrees(with: entry))
    #expect(!receipt([other, .init(key: "city", asked: "", shown: "", found: "RECIFE", notSeenOnScreen: nil)]).agrees(with: entry))
    #expect(!receipt([other, .init(key: "city", asked: "", shown: "", found: nil, notSeenOnScreen: nil)]).agrees(with: entry))
  }

  // MARK: F. What is lost with a shop is counted

  @Test func a_refused_entry_counts_before_its_shop_goes() async throws {
    let two = try Two()
    two.instead["add_job"] = { _ in (Data(#"{"code":"23505"}"#.utf8), 400) }
    let (_, id) = try await two.open()
    await until { two.station.failed[id] != nil }
    await #expect(throws: WouldLose.self) { try await two.station.join("abcd-1234") }
    two.world.timers.now += 7200
    try two.world.restart()
    await two.station.begin()
    #expect(two.station.link == .ended && two.station.mine.map(\.id) == [id])
  }

  @Test func the_three_kinds_are_counted_apart() async throws {
    let two = try Two(), form = FormModel(two.station)
    two.instead["add_job"] = { _ in (Data(#"{"code":"23505"}"#.utf8), 400) }
    let (_, refused) = try await two.open("Refused")
    await until { two.station.failed[refused] != nil }
    two.instead["add_job"] = { _ in throw URLError(.timedOut) }
    _ = try await two.save("Out")
    await until { two.sent().count == 2 }
    await two.station.setOffline(true)
    _ = try await two.save("Never")
    await until { two.station.waiting == 2 }
    await form.invite("abcd-1234")
    #expect(form.invited?.leaving == .init(stake: Stake(never: 1, unknown: 1, refused: 1), writing: .nothing))
  }
  @Test func when_it_cannot_count_nothing_is_deleted() async throws {
    let two = try Two(), form = FormModel(two.station)
    await two.station.setOffline(true)
    let (_, id) = try await two.open()
    await two.station.storage.uncountable(true)
    await #expect(throws: StorageError.self) { try await two.station.join("abcd-1234") }
    await form.invite("abcd-1234")
    #expect(form.invited == nil && form.trouble == .failed)
    #expect(await form.leaving() == nil)
    two.world.timers.now += 7200
    try two.world.restart()
    await two.station.begin()
    await two.station.storage.uncountable(false)
    #expect(!two.world.server.paths.contains("join_guest_shop"))
    #expect(try await two.station.storage.mine().map(\.id) == [id])
  }

  // MARK: D. Nothing is taken that cannot be kept

  @Test func without_a_file_nothing_is_accepted() async throws {
    let two = try Two()
    let station = Station(storage: .refusing(), backend: two.station.backend, keeper: Drawer(), device: Device(two.world.folder.appending(path: "device")), clock: two.world.timers.clock, connect: { FakeSocket($0) })
    let form = FormModel(station, reader: Reader(order: .dmy))
    for (key, value) in [("name", "Ann"), ("postcode", "13010-000"), ("state", "SP")] { form.change(form.fields.first { $0.key == key }!, to: value) }
    await form.save()
    #expect(form.trouble == .full && form.shown == nil && form.values["name"] == "Ann" && station.waiting == 0)
    #expect(await form.hold() == false)
    await form.openShop()
    #expect(station.shop == nil, "a shop whose name cannot be kept is not entered")
  }

  // MARK: E. Words stay in their shop

  @Test func a_look_at_an_entry_does_not_throw_away_what_is_half_written() async throws {
    let two = try Two(), (form, id) = try await two.open()
    form.another()
    form.change(form.fields.first { $0.key == "name" }!, to: "Half")
    await form.show(id)
    form.another()
    #expect(form.shown == nil && form.values["name"] == "Half")
    form.another()
    #expect(form.isEmpty, "a second tap, in the form itself, empties it")
  }

  @Test func a_search_result_opens_only_in_the_shop_where_it_was_found() async throws {
    let two = try Two()
    try await two.station.openGuestShop()
    two.world.snapshot()
    let row = Recorded.read(RecordRow.self, "shapes/record-row")
    two.instead["find_records"] = { _ in (json([row]), 200) }
    let found = try await two.station.find("customer", "MARIA")
    let form = FormModel(two.station)
    form.open(found[0])
    #expect(form.row == row, "the control")
    form.another()
    try await two.station.join("abcd-1234")
    form.open(found[0])
    #expect(form.row == nil && form.isEmpty && form.trouble == .failed)
  }
  @Test func a_draft_that_was_put_away_never_comes_up_in_another_shop() async throws {
    for joins in [false, true] {
      let two = try Two(), form = FormModel(two.station, reader: Reader(order: .dmy)), stops = TrustTests.Stops(two.world.folder)
      try await two.station.openGuestShop()
      form.change(form.fields.first { $0.key == "name" }!, to: "PRIVATE NAME")
      #expect(await form.hold())
      if joins {
        await two.station.storage.onWrite { stops.copy() }
        await form.invite("abcd-1234")
        #expect(form.invited?.leaving.writing == .words, "it is said before the yes")
        await form.accept()
        #expect(form.isEmpty)
      }
      let shop = two.station.shop?.shopId
      try two.world.restart()
      await two.station.begin()
      let next = FormModel(two.station)
      await next.restore()
      #expect(two.station.shop?.shopId == shop && next.values["name"] == (joins ? nil : "PRIVATE NAME"))
      // At every moment of the change the phone is in one shop, and the draft in the same one.
      for copy in stops.lock.withLock({ stops.copies }) {
        let storage = try Storage(copy.folder.appending(path: "line.db"))
        let place = try await storage.place(), draft = try await storage.draft()
        #expect(draft == nil || draft?.shopId == place?.shopId)
      }
    }
  }
  @Test func after_the_end_of_a_shop_the_person_says_what_becomes_of_the_words_in_the_form() async throws {
    for taking in [false, true] {
      let two = try Two(), form = FormModel(two.station, reader: Reader(order: .dmy))
      try await two.station.openGuestShop()
      form.change(form.fields.first { $0.key == "name" }!, to: "Ann")
      let usual = two.world.server.answer
      two.world.server.answer = { _ in (Data(), 404) }
      two.world.sockets.last!.onClose?()
      await two.world.timers.all.last { !$0.cancelled && $0.seconds == 0.5 }!.run()
      two.world.server.answer = usual
      two.world.guest.shopId = newNumber()
      await form.openShop()
      #expect(form.wouldLose == .init(stake: Stake(), writing: .words) && two.station.shop?.shopId != two.world.guest.shopId)
      await form.lose(form.wouldLose!, taking: taking)
      #expect(two.station.shop?.shopId == two.world.guest.shopId && form.values["name"] == (taking ? "Ann" : nil))
      try two.world.restart()
      await two.station.begin()
      let next = FormModel(two.station)
      await next.restore()
      #expect(next.values["name"] == (taking ? "Ann" : nil))
    }
  }
  /// The key of the next shop is written before the shop changes. A phone that dies in between is still in the old one.
  @Test func a_key_without_its_shop_is_taken_away_and_the_shop_stays() async throws {
    let two = try Two()
    try await two.station.openGuestShop()
    two.world.drawer.shops.append(KeptShop(two.other, joined: true))
    try two.world.restart()
    await two.station.begin()
    #expect(two.station.shop == two.world.guest && !two.station.joined && two.world.drawer.shops.map(\.shop) == [two.world.guest])
  }

  // MARK: A. The highest version that is known

  @Test func while_a_new_snapshot_is_needed_nothing_says_saved() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await until { two.station.waiting == 0 }
    two.world.say(.power(.stopped), 2)
    #expect(two.station.page?.needSnapshot == true, "the control")
    two.world.jobs[id] = two.good(id)
    try await two.station.read(id)
    #expect(two.said(id) != .saved && two.station.job(id)?.state != .saved && !two.world.news.contains { $0.state == .saved }, "the form, the list and the lock screen")
    await two.world.timers.all.last { !$0.cancelled && $0.seconds == 0.5 }?.run()
    two.world.snapshot(1, [two.good(id)])
    #expect(two.said(id) == .saved && two.world.news.last?.state == .saved)
  }

  @Test(arguments: [false, true]) func an_undone_entry_does_not_come_back_as_saved_over_a_new_connection(_ restart: Bool) async throws {
    let two = try Two(), (_, id) = try await two.open()
    await until { two.station.waiting == 0 }
    let old = two.good(id)
    two.world.snapshot(2, [old])
    #expect(two.said(id) == .saved, "the control")
    var undone = old
    (undone.state, undone.stateVersion, undone.receipt) = (.undone, 5, nil)
    two.world.say(.snapshot(.init(headRev: 42, eventNo: 200, power: .on, paused: false, jobs: [undone])), 3)
    #expect(two.said(id) == .undone, "the control")
    await until { (try? await two.station.storage.mine().first?.last?.state) == .undone }
    if restart {
      try two.world.restart()
      await two.station.begin()
    } else { await two.station.again() }
    #expect(two.said(id) != .saved)
    two.world.snapshot(1, [old])
    #expect(two.said(id) != .saved)
  }

  // MARK: C. Asked before it is sent again

  @Test func after_a_stop_in_the_middle_of_a_send_the_phone_asks_first() async throws {
    let two = try Two(), gate = Gate()
    two.instead["add_job"] = { call in
      _ = try await two.usual(call)
      await gate.wait()
      throw URLError(.timedOut)
    }
    _ = try? await two.station.openGuestShop()
    two.world.snapshot()
    let (_, id) = try await two.save()
    await until { two.sent().count == 1 }
    #expect(try await two.station.storage.line(shop: two.world.guest.shopId) == [id: .sent])
    two.instead = [:]
    let before = two.world.server.paths.count
    try two.world.restart()
    await two.station.begin()
    await until { two.station.waiting == 0 }
    #expect(two.world.server.paths.dropFirst(before).filter { ["add_job", "read_job"].contains($0) }.first == "read_job")
    #expect(two.sent().count == 1)
    gate.release()
  }

  @Test func it_is_not_there_leads_to_a_warning_when_the_shop_knows_the_number() async throws {
    let two = try Two(), (form, id) = try await two.open()
    await until { two.station.waiting == 0 }
    var bad = two.good(id)
    bad.receipt!.fields.removeAll { $0.key == "name" }
    two.world.jobs[id] = bad
    two.world.snapshot(2, [bad])
    #expect(two.said(id) == .unsure)
    await form.note(.missing)
    await form.tryAgain()
    #expect(two.sent().count == 1 && form.mayDouble && form.shown == id)
    await form.typeTwice(form.shown!)
    await until { two.sent().count == 2 }
    #expect(two.sent().count == 2 && form.shown != id)
  }
  /// A lost answer to "take it back" is a question too, and it counts as one that nobody knows about.
  @Test func a_wish_with_a_lost_answer_is_asked_about_before_it_goes_again() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await until { two.station.waiting == 0 }
    var number = "", tries = 0
    two.instead["request_undo"] = { call in
      if case .object(let body) = call.body, case .text(let one)? = body["request_id"] { number = one }
      tries += 1
      two.world.jobs[number] = JobInSnapshot(id: number, kind: .undo, state: .waiting, stateVersion: 1, queuePosition: 0, reason: nil, receipt: nil)
      throw URLError(.timedOut)
    }
    func preview() -> UndoPreview { UndoPreview(previewId: newNumber(), targetJobId: id, expectedHead: 41, gone: [], laterJobs: 0, endsAt: two.world.guest.endsAt) }
    let entry = two.station.mine[0]
    _ = try? await two.station.undo(preview(), of: entry)
    #expect(two.said(number) == .unsure)
    #expect(try await two.station.atStake() == Stake(unknown: 1))
    // Another preview has another number, and still it is the same wish.
    let first = number
    #expect(try await two.station.undo(preview(), of: entry) == first && tries == 1)
    for _ in 0..<200 where try await !two.station.atStake().isNone { await Task.yield() }
    #expect(try await two.station.atStake() == Stake())
  }

  @Test func delete_everything_counts_the_entries_that_no_shop_has_yet() async throws {
    let two = try Two()
    two.instead["open_guest_shop"] = { _ in throw URLError(.notConnectedToInternet) }
    await two.station.begin()
    let form = FormModel(two.station)
    form.useExample()
    await form.save()
    #expect(two.station.shop == nil && two.station.mine.count == 1)
    #expect(await form.leaving() == .init(stake: Stake(never: 1), writing: .nothing))
    #expect(await form.deleteEverything(losing: .init(stake: Stake(), writing: .nothing)) == false)
    #expect(two.station.mine.count == 1, "nobody was told about this one")
    #expect(await form.deleteEverything(losing: .init(stake: Stake(never: 1), writing: .nothing)))
    #expect(two.station.mine.isEmpty)
  }

  @Test(arguments: ["the clock", "the door", "the server says so too"], [false, true])
  func delete_everything_ends_the_session_also_when_this_phone_thinks_that_the_shop_is_over(_ why: String, _ reached: Bool) async throws {
    let two = try Two()
    _ = try await two.open()
    if why == "the clock" {
      two.world.timers.now += 7200
      try two.world.restart()
      await two.station.begin()
    } else {
      two.instead["door"] = { _ in (Data(), 404) }
      await two.station.again()
    }
    await until { two.station.link == .ended }
    #expect(two.station.link == .ended)
    if why == "the server says so too" { two.instead["end_guest_session"] = { _ in (Data(), 404) } }
    if !reached { two.instead["end_guest_session"] = { _ in throw URLError(.notConnectedToInternet) } }
    let done: Bool
    do { try await two.station.deleteEverything(); done = true } catch { done = false }
    let ends = two.world.server.calls.filter { $0.path == "end_guest_session" }
    #expect(ends.count == 1)
    if case .object(let body)? = ends.first?.body { #expect(body["guest_credential"] == .text(two.world.guest.guestCredential)) }
    #expect(done == reached, "not reached, so nothing is claimed")
    #expect(two.station.mine.count == (reached ? 0 : 1) && (two.world.drawer.shop == nil) == reached)
    if !reached { #expect(two.station.link == .ended, "it still says that the shop is over") }
  }

  // MARK: G. Digits

  @Test func a_digit_of_any_script_is_the_right_digit_or_it_stays_as_it_was() {
    var seen = 0
    for value in UInt32(0x80)...0x10ffff {
      guard let c = Unicode.Scalar(value) else { continue }
      let text = String(c), out = latinDigits(text)
      if c.properties.numericType == .decimal {
        seen += 1
        #expect(out == String(Int(c.properties.numericValue!)), "\(value)")
      } else { #expect(out == text, "\(value)") }
    }
    #expect(seen > 600, "the control: \(seen)")
    #expect(latinDigits("\u{1d7d9}\u{1d7db}\u{1d7d8}\u{1d7d9}\u{1d7d8}-\u{1d7d8}\u{1d7d8}\u{1d7d8}") == "13010-000")
  }
}
