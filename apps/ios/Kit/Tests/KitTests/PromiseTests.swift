// The rules A to G of docs/spikes/ios.md, "The seven promises". The same cases as apps/android/core/src/test/kotlin/typing1994/logic/PromiseTest.kt.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct PromiseTests {
  typealias Two = TrustTests.Two

  // MARK: B. Saved needs a receipt of these exact words

  @Test func a_receipt_is_held_against_the_words_of_this_entry() async throws {
    let two = try Two(), (_, id) = try await two.open("Ann")
    await two.taken(id)
    let good = two.good(id), name = good.receipt!.fields.firstIndex { $0.key == "name" }!
    let wrong: [(String, (inout ReceiptView) -> Void)] = [
      ("another person", { $0.fields[name] = .init(key: "name", asked: "BOB", shown: "ANN", found: "BOB", notSeenOnScreen: nil) }),
      ("another person on the screen", { $0.fields[name].shown = "BOB" }),
      ("another person in the file", { $0.fields[name].found = "BOB" }),
      ("a hidden box that the form hides from nobody", { $0.hidden = [$0.fields.remove(at: name).key] }),
      ("the box is not in it", { $0.fields.remove(at: name) }),
      ("nothing about the file", { $0.fields[name].found = nil }),
    ]
    for (n, (why, change)) in wrong.enumerated() {
      var job = good
      change(&job.receipt!)
      job.stateVersion = 5 + n
      two.world.snapshot(2 + n, [job])
      await until { two.said(id) == .unsure }
      #expect(two.said(id) == .unsure, "\(why)")
    }
    var right = good
    right.stateVersion = 90
    two.world.snapshot(90, [right])
    await until { two.said(id) == .saved }
    #expect(two.said(id) == .saved, "the control")
  }
  @Test func signs_count_in_a_box_of_words_and_a_pattern_only_where_the_form_has_one() async throws {
    let two = try Two(), (_, id) = try await two.open("A-B")
    await two.taken(id)
    let good = two.good(id)
    func say(_ n: Int, _ key: String, shown: String, found: String) async -> Status.Name {
      var job = good
      let i = job.receipt!.fields.firstIndex { $0.key == key }!
      (job.receipt!.fields[i].shown, job.receipt!.fields[i].found, job.stateVersion) = (shown, found, n)
      two.world.snapshot(n, [job])
      await until { ![.checking, .refreshing].contains(two.said(id)) }
      return two.said(id)
    }
    #expect(await say(10, "name", shown: "AB", found: "A-B") == .unsure)
    #expect(await say(11, "name", shown: "A-B", found: "AB") == .unsure)
    #expect(await say(12, "name", shown: "A-B  ", found: "A-B") == .saved, "spaces at the end are what trimmed means")
    #expect(await say(13, "postcode", shown: "13010-000", found: "13010000") == .saved, "the pattern of the box")
    #expect(await say(14, "postcode", shown: "13010-001", found: "13010000") == .unsure)
    #expect(await say(15, "postcode", shown: "13010.000", found: "13010000") == .unsure, "another sign than the pattern has")
    #expect(await say(16, "code", shown: "00007", found: "7") == .unsure, "the key of the record is a plain number")
    #expect(await say(17, "name", shown: "A-B", found: "0A-B") == .unsure)
  }
  @Test func a_box_that_was_emptied_has_to_be_empty_in_the_file() {
    let row = Recorded.read(RecordRow.self, "shapes/record-row")
    let entry = Entry(id: newNumber(), kind: .edit, formId: "customer", formVersion: Form.sccvCustomer.version, values: ["city": ""], send: ["city": ""], record: row, at: Date())
    func receipt(_ lines: [ReceiptView.Line]) -> ReceiptView { ReceiptView(jobId: entry.id, place: .cloud, kind: .edit, rev: 1, device: "yard", file: Form.sccvCustomer.file, changedRowKey: row.key, targetJobId: nil, goneRowKey: nil, laterJobsSame: nil, sameAsRev: nil, rowsBefore: 22, rowsAfter: 22, ms: 1, fields: lines, hidden: []) }
    let other = ReceiptView.Line(key: "code", asked: nil, shown: row.key, found: row.key, notSeenOnScreen: nil)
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
    await form.restore()
    #expect(form.trouble == .full, "said before the person types")
    for (key, value) in [("name", "Ann"), ("postcode", "13010-000"), ("state", "SP")] { form.change(form.fields.first { $0.key == key }!, to: value) }
    await form.save()
    #expect(form.trouble == .full && form.shown == nil && form.values["name"] == "Ann" && station.unanswered == 0)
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
    let row = Recorded.read(RecordRow.self, "shapes/record-row")
    two.instead["find_records"] = { _ in (json([row]), 200) }
    let early = try await two.station.find("customer", "MARIA")
    #expect(!two.station.shows(early[0]), "the shop has not said yet that this person may see it")
    two.world.snapshot()
    #expect(!two.station.shows(early[0]), "nobody knew the rights when it was asked for")
    let found = try await two.station.find("customer", "MARIA")
    let form = FormModel(two.station)
    form.open(found[0])
    #expect(form.row == row, "the control")
    form.another()
    // The rights of this person go up. What was found before can hold what they may no longer see.
    two.world.say(.snapshot(.init(headRev: 41, eventNo: 300, rightsVersion: 2, power: .on, paused: false, jobs: [])), 2)
    form.open(found[0])
    #expect(!two.station.shows(found[0]) && form.row == nil)
    let again = try await two.station.find("customer", "MARIA")
    #expect(two.station.shows(again[0]))
    try await two.station.join("abcd-1234")
    form.open(found[0])
    #expect(form.row == nil && form.isEmpty && form.trouble == .elsewhere)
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
        let storage = try Storage(copy.folder.appending(path: "line-3.db"))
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
      two.world.server.answer = { _ in (Data(), 410) }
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
    await two.taken(id)
    two.world.say(.power(.stopped), 2)
    #expect(two.station.page?.needSnapshot == true, "the control")
    two.world.jobs[id] = two.good(id)
    try await two.station.read(id)
    // The answer proves it, and no open line would say when it changes. So it has its time, on the form, in the list and on the lock screen.
    #expect(two.station.said(id).known?.state == .saved && two.station.said(id).status.line == nil && two.world.news.allSatisfy { $0.shown != .saved || $0.time != nil })
    await two.world.timers.all.last { !$0.cancelled && $0.seconds == 0.5 }?.run()
    two.world.snapshot(1, [two.good(id)])
    await until { two.said(id) == .saved }
    #expect(two.said(id) == .saved && two.world.news.last?.state == .saved)
  }

  @Test(arguments: [false, true]) func an_undone_entry_does_not_come_back_as_saved_over_a_new_connection(_ restart: Bool) async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    let old = two.good(id)
    two.world.snapshot(2, [old])
    await until { two.said(id) == .saved }
    #expect(two.said(id) == .saved, "the control")
    var undone = old
    (undone.state, undone.stateVersion, undone.receipt) = (.undone, 5, nil)
    two.world.say(.snapshot(.init(headRev: 42, eventNo: 200, power: .on, paused: false, jobs: [undone])), 3)
    await until { two.said(id) == .undone }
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
    await until { two.station.unanswered == 0 }
    #expect(two.world.server.paths.dropFirst(before).filter { ["add_job", "read_job"].contains($0) }.first == "read_job")
    #expect(two.sent().count == 1)
    gate.release()
  }

  @Test func it_is_not_there_leads_to_a_warning_when_the_shop_knows_the_number() async throws {
    let two = try Two(), (form, id) = try await two.open()
    await two.taken(id)
    var bad = two.good(id)
    bad.receipt!.fields.removeAll { $0.key == "name" }
    two.world.jobs[id] = bad
    two.world.snapshot(2, [bad])
    await until { two.said(id) == .unsure }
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
    await two.taken(id)
    await two.proven(id)
    var number = "", tries = 0
    two.instead["request_undo"] = { call in
      if case .object(let body) = call.body, case .text(let one)? = body["request_id"] { number = one }
      tries += 1
      two.world.jobs[number] = JobInSnapshot(id: number, kind: .undo, state: .waiting, stateVersion: 1, queuePosition: 0, reason: nil, receipt: nil)
      throw URLError(.timedOut)
    }
    func preview() -> UndoPreview { two.world.preview(id) }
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
      // The app before must have finished its writes: two apps never share the file.
      await until { two.station.unanswered == 0 }
      for _ in 0..<200 where try await two.station.storage.mine().first?.last == nil { try await Task.sleep(for: .milliseconds(5)) }
      two.world.timers.now += 7200
      try two.world.restart()
      await two.station.begin()
    } else {
      two.instead["door"] = { _ in (Data(), 410) }
      await two.station.again()
    }
    await until { two.station.link == .ended }
    #expect(two.station.link == .ended)
    if why == "the server says so too" { two.instead["end_guest_shop"] = { _ in (Data(), 410) } }
    if !reached { two.instead["end_guest_shop"] = { _ in throw URLError(.notConnectedToInternet) } }
    let done: Bool
    do { try await two.station.deleteEverything(); done = true } catch { done = false }
    let ends = two.world.server.calls.filter { $0.path == "end_guest_shop" }
    #expect(ends.count == 1)
    if case .object(let body)? = ends.first?.body { #expect(body["guest_credential"] == .text(two.world.guest.guestCredential)) }
    #expect(done == reached, "not reached, so nothing is claimed")
    #expect(two.station.mine.count == (reached ? 0 : 1) && (two.world.drawer.shop == nil) == reached)
    if !reached { #expect(two.station.link == .ended, "it still says that the shop is over") }
  }

  // MARK: C. Old words and old wishes

  /// The machine's word about a job, as the shop has it too.
  private func settle(_ two: TrustTests.Two, _ id: String, _ state: JobState, _ seq: Int, _ version: Int = 3) {
    let kind = two.station.mine.first { $0.id == id }?.kind ?? .add
    let job = state == .saved ? two.good(id, version: version) : JobInSnapshot(id: id, kind: kind, state: state, stateVersion: version, queuePosition: nil, reason: nil, receipt: nil)
    two.world.jobs[id] = job
    two.world.say(.job(.init(headRev: 41, job: job)), seq)
  }

  @Test func refused_words_that_are_taken_up_a_second_time_ask_first() async throws {
    let two = try Two(), (form, first) = try await two.open()
    await until { two.said(first) == .waiting }
    settle(two, first, .refused, 2)
    await form.show(first)
    form.changeIt()
    await form.save()
    let second = try #require(form.shown)
    #expect(second != first, "the control: once is no question")
    await until { two.sent().count == 2 }
    settle(two, second, .saved, 3)
    // The refused one still stands in the list, and its words are in the book by now.
    await form.show(first)
    form.changeIt()
    for _ in 0..<2 {
      await form.save()
      #expect(form.doubt && form.shown == nil && two.sent().count == 2, "a second tap on Save is no yes")
    }
    form.change(form.fields.first { $0.key == "name" }!, to: "Mariana")
    #expect(!form.doubt, "the question was about the words that stood there")
    await form.save()
    #expect(form.doubt)
    // It holds after the app was closed too.
    await form.hold()
    let later = FormModel(two.station, reader: Reader(order: .dmy))
    await later.restore()
    await later.save()
    #expect(later.doubt && two.sent().count == 2)
    await later.saveTwice()
    await until { two.sent().count == 3 }
    #expect(two.sent().count == 3 && later.shown != nil && !later.doubt)
  }
  @Test func words_that_went_out_under_two_numbers_ask_about_both() async throws {
    let two = try Two(), (form, first) = try await two.open()
    await until { two.said(first) == .waiting }
    settle(two, first, .unsure, 2)
    await form.tryAgain()
    await form.typeTwice(first)
    let second = try #require(form.shown)
    #expect(second != first)
    #expect(try await two.station.storage.mine().first { $0.id == first }?.heirs?.contains(second) == true, "the old entry knows the new number")
    await until { two.said(second) == .waiting }
    // The second one was refused. The first one can still be in the book.
    settle(two, second, .refused, 3)
    form.changeIt()
    await form.save()
    #expect(form.doubt && two.sent().count == 2)
    form.another()
    #expect(!form.doubt)
    // The shop does not know the first one, but the second one is in the book after all.
    settle(two, second, .saved, 4, 5)
    two.world.jobs[first] = nil
    await form.show(first)
    await form.tryAgain()
    #expect(form.mayDouble && form.shown == first && two.sent().count == 2)
  }
  @Test func old_words_ask_in_the_next_shop_too() async throws {
    let two = try Two(), (form, first) = try await two.open()
    await until { two.said(first) == .waiting }
    settle(two, first, .unsure, 2)
    await form.tryAgain()
    await form.typeTwice(first)
    let second = try #require(form.shown)
    await until { two.said(second) == .waiting }
    settle(two, second, .refused, 3)
    form.changeIt()
    two.instead["door"] = { _ in (Data(), 410) }
    await two.station.again()
    await until { two.station.link == .ended }
    two.instead["door"] = nil
    two.world.guest = two.other
    await form.save()
    await form.lose(try #require(form.wouldLose), taking: true)
    #expect(two.station.shop?.shopId == two.other.shopId && form.values["name"] == "Maria")
    await form.save()
    #expect(form.doubt && two.sent().count == 2)
  }
  @Test func words_of_an_unknown_entry_go_into_the_next_shop_only_with_a_question() async throws {
    let two = try Two(), (form, first) = try await two.open()
    await until { two.said(first) == .waiting && two.station.unanswered == 0 }
    // While the shop is open it is asked, and the words stay where they are.
    form.changeIt()
    #expect(form.shown == first)
    two.instead["door"] = { _ in (Data(), 410) }
    await two.station.again()
    await until { two.station.link == .ended }
    two.instead["door"] = nil
    two.world.guest = two.other
    form.changeIt()
    #expect(form.shown == nil && form.values["name"] == "Maria")
    await form.save()
    #expect(form.doubt && form.wouldLose == nil)
    await form.openShop()
    // The shop had taken this entry, so nothing of the phone is lost with the old shop.
    #expect(form.wouldLose == nil, "\(String(describing: form.wouldLose))")
    #expect(two.station.shop?.shopId == two.other.shopId && form.values["name"] == "Maria")
    await form.save()
    #expect(form.doubt && two.sent().count == 1)
    await form.saveTwice()
    await until { two.sent().count == 2 }
  }
  @Test func one_wish_is_one_job_also_with_two_taps_and_after_it_was_done() async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    await two.proven(id)
    await until { two.said(id) == .saved }
    var numbers: [String] = []
    let takes: @MainActor (FakeServer.Call) async throws -> (Data, Int) = { call in
      guard case .object(let body) = call.body, case .text(let number)? = body["request_id"] else { return (Data(), 400) }
      numbers.append(number)
      let made = JobInSnapshot(id: number, kind: call.path == "keep_mine" ? .edit : .undo, state: .waiting, stateVersion: 1, queuePosition: 0, reason: nil, receipt: nil)
      two.world.jobs[number] = made
      return (json(made), 200)
    }
    (two.instead["request_undo"], two.instead["keep_mine"]) = (takes, takes)
    func preview() -> UndoPreview { two.world.preview(id) }
    let entry = two.station.mine[0]
    async let one = two.station.undo(preview(), of: entry)
    async let other = two.station.undo(preview(), of: entry)
    let (a, b) = (try await one, try await other)
    #expect(a == b && numbers.count == 1, "two taps at once")
    #expect(try await two.station.undo(preview(), of: entry) == a && numbers.count == 1, "one more while it waits")
    numbers = []
    var row = Recorded.read(RecordRow.self, "shapes/record-row")
    row.formId = entry.formId
    two.instead["find_records"] = { _ in (json([row]), 200) }
    var change = entry
    (change.kind, change.record, change.row) = (.edit, row, .init(key: row.key, rowVersion: 1, seenHash: row.hash))
    let kept = try await two.keep(change)
    settle(two, kept, .saved, 3)
    row.rowVersion += 1
    #expect(try await two.keep(change) == kept && numbers.count == 1, "it is in the book already")
    // The shop said no to it, so this is a new wish.
    settle(two, kept, .conflict, 4, 6)
    #expect(try await two.keep(change) != kept && numbers.count == 2)
  }
  @Test func a_late_failure_of_the_door_does_not_open_a_shop_that_is_over() async throws {
    let two = try Two(), gate = Gate()
    _ = try await two.open()
    await until { two.station.unanswered == 0 }
    var asks = 0
    two.instead["door"] = { _ in
      asks += 1
      if asks == 1 { await gate.wait(); throw URLError(.timedOut) }
      return (Data(), 410)
    }
    let slow = Task { await two.station.again() }
    await until { asks == 1 }
    await two.station.again()
    await until { two.station.link == .ended }
    #expect(two.station.link == .ended)
    gate.release()
    await slow.value
    for _ in 0..<50 { await Task.yield() }
    #expect(two.station.link == .ended)
  }
  @Test func a_late_answer_beats_an_old_no() async throws {
    let two = try Two()
    two.instead["add_job"] = { _ in (Data("{\"code\":\"22000\"}".utf8), 400) }
    let (_, id) = try await two.open()
    await until { two.said(id) == .dropped }
    #expect(two.said(id) == .dropped)
    settle(two, id, .saved, 2)
    await until { two.said(id) == .saved }
    #expect(two.said(id) == .saved)
    for _ in 0..<200 where try await !two.station.atStake().isNone { try await Task.sleep(for: .milliseconds(5)) }
    #expect(try await two.station.atStake() == Stake())
  }
  @Test func a_kept_change_that_never_arrived_stays_with_its_words() async throws {
    let two = try Two(), (_, _) = try await two.open()
    await until { two.station.unanswered == 0 }
    let entry = two.station.mine[0]
    var row = Recorded.read(RecordRow.self, "shapes/record-row")
    row.formId = entry.formId
    let rows = [row]
    two.instead["find_records"] = { _ in (json(rows), 200) }
    two.instead["keep_mine"] = { _ in throw URLError(.timedOut) }
    var change = entry
    (change.kind, change.record, change.row) = (.edit, row, .init(key: row.key, rowVersion: 1, seenHash: row.hash))
    _ = try? await two.keep(change)
    let kept = try #require(two.station.mine.first { $0.kind == .edit })
    #expect(two.said(kept.id) == .unsure && kept.values == change.values)
    let form = FormModel(two.station)
    await form.show(kept.id)
    await form.ask()
    #expect(form.trouble == .failed && two.station.mine.contains { $0.id == kept.id }, "the shop does not know it, and the app says so")
    // The next try gets a clear no. The first change still stands there with its words, and the app says that it did not work.
    two.instead["keep_mine"] = { _ in (Data("{\"code\":\"22000\"}".utf8), 400) }
    await form.run { _ = try await two.keep(change) }
    #expect(form.trouble == .failed && two.station.mine.contains { $0.id == entry.id && $0.values == entry.values })
  }

  /// The first version of a new book is 0, and it counts like every other one.
  @Test func an_answer_from_book_version_0_does_not_say_saved_in_a_later_book() async throws {
    let two = try Two()
    try await two.station.openGuestShop()
    func snapshot(_ seq: Int, _ head: Int) { two.world.say(.snapshot(.init(headRev: head, eventNo: 100 + seq, power: .on, paused: false, jobs: [])), seq) }
    snapshot(1, 0)
    let (_, id) = try await two.save()
    await until { two.station.unanswered == 0 }
    two.world.jobs[id] = two.good(id, rev: 1)
    try await two.station.read(id)
    #expect(two.station.book.facts(id)?.state == .saved, "the control")
    #expect(two.said(id) == .saved, "its receipt is from after the book that this phone knows, and that says nothing about it")
    two.instead["read_job"] = { _ in throw URLError(.timedOut) }
    snapshot(2, 2)
    #expect(two.said(id) != .saved, "the book went on, and this entry can have been taken back in it")
  }
  @Test func an_answer_from_the_shop_before_does_not_bring_it_back() async throws {
    let two = try Two(), gate = Gate()
    try await two.station.openGuestShop()
    two.world.snapshot()
    var asks = 0
    two.instead["door"] = { _ in
      asks += 1
      if asks == 1 { await gate.wait() }
      return (Data(), 410)
    }
    let slow = Task { await two.station.again() }
    await until { asks == 1 }
    two.instead["door"] = nil
    try await two.station.join(String(repeating: "t", count: 24))
    #expect(two.station.shop?.shopId == two.other.shopId)
    gate.release()
    await slow.value
    for _ in 0..<50 { await Task.yield() }
    #expect(two.station.shop?.shopId == two.other.shopId && two.world.drawer.shop?.shop.shopId == two.other.shopId)
    #expect(two.station.link != .ended, "that was about the shop before")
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
