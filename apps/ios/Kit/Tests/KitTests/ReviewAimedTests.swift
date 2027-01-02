// Aimed tests of an independent reviewer. Each one states what docs/plan/CONTRACT.md asks for.
import Foundation
import Testing
@testable import Kit

@MainActor private final class Gate2 { var on = false }

@MainActor @Suite struct ReviewAimedTests {
  /// Like Timers.pass, and nobody waits for what a timer started: it can wait for an answer that is held back.
  private func pass(_ world: World, _ seconds: TimeInterval) async {
    let timers = world.timers, end = timers.now + seconds
    while let next = timers.all.filter({ !$0.cancelled && !$0.ran && $0.due <= end }).min(by: { $0.due < $1.due }) {
      timers.now = max(timers.now, next.due)
      next.ran = true
      Task { await next.run() }
      await rest()
    }
    timers.now = end
    await rest()
  }
  private func rest() async { for _ in 0..<25 { try? await Task.sleep(for: .milliseconds(1)) } }

  /// control = the same walk, and the person does not leave.
  @Test(arguments: [false, true]) func the_person_leaves_and_comes_back_while_a_shop_opens(_ control: Bool) async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), front = Front(world.station, form, active: true), gate = Gate(), before = world.server.answer
    world.server.answer = { call in if call.path == "open_guest_shop" { await gate.wait() }; return try await before(call) }
    await front.station.begin()
    let opens = Task { await form.openShop() }
    await rest()
    if !control {
      let leaves = Task { await front.away() }
      await rest()
      await front.here()
      gate.release()
      await leaves.value
    } else { gate.release() }
    await opens.value
    await rest()
    #expect(front.active && front.station.mayAsk, "the app is in front, and the station takes it for hidden")
    #expect(world.sockets.count == 1, "nobody opened a line")
    fillIn(form, "Maria")
    await form.save()
    await rest()
    let id = try #require(form.shown)
    world.jobs[id] = world.saved(id)
    world.jobs[id]!.stateVersion = 4
    await pass(world, 120)
    #expect([.saved].contains(front.station.said(id).status.name), "after two minutes in front it says \(front.station.said(id).status.name)")
  }

  /// Rule 18: the client says so, and the entry goes again when the person says so.
  @Test func an_entry_that_the_shop_forgot_can_go_again_when_the_person_says_so() async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy))
    try await world.station.openGuestShop()
    world.snapshot()
    fillIn(form, "Maria")
    await form.save()
    let id = try #require(form.shown)
    await rest()
    #expect(world.jobs[id] != nil)
    world.jobs[id] = nil
    world.snapshot(2)
    await rest()
    let said = world.station.said(id)
    print("REVIEW gone: \(said.status.name) asks \(said.asks) facts \(String(describing: world.station.mine.first?.facts))")
    #expect(said.status.name == .unsure)
    // What the screen offers: AnswerView has "Another" and "Try again" = form.ask() for an unsure entry with `asks`.
    for _ in 0..<3 { await form.ask(); await rest() }
    let sends = world.server.paths.filter { $0 == "add_job" }.count, now = world.station.said(id)
    print("REVIEW gone after three taps: sends \(sends), reads \(world.server.paths.filter { $0 == "read_job" }.count), \(now.status.name) asks \(now.asks) mayDouble \(form.mayDouble) trouble \(String(describing: form.trouble))")
    #expect(form.mayDouble || sends == 2 || !now.asks, "the person has no way to send it again")
  }

  /// Rules 11 and "what a state carries": one version has one reason, also when the first word named none.
  @Test func a_reason_that_comes_later_under_the_same_version() {
    var book = Book(shopId: "a", rights: 1)
    let none = Hint(id: "x", kind: .add, state: .refused, version: 3, reason: nil), why = Hint(id: "x", kind: .add, state: .refused, version: 3, reason: "other")
    book.hint(none, 0, .now)
    book.hint(why, 1, .now)
    // No reason is not a content. So one that comes later fills it, and that is no second content.
    #expect(book.word("x") == .state(.refused) && book.reason("x") == "other")
    // Nothing takes it away again, and another one is a second content.
    book.hint(none, 2, .now)
    #expect(book.word("x") == .state(.refused) && book.reason("x") == "other")
    var two = why
    two.reason = "full"
    book.hint(two, 3, .now)
    #expect(book.word("x") == .couldNotTell)
  }

  /// A 401 and a 410 at every call end the session, the values go, and no question repeats afterwards.
  @Test(arguments: [401, 410], ["door", "read_job", "find_records", "add_job", "preview_undo", "request_undo", "keep_mine", "wake"])
  func every_call_can_end_the_session(_ status: Int, _ path: String) async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), before = world.server.answer
    let broken = Gate2()
    world.server.answer = { call in broken.on && call.path == path ? (Data("{}".utf8), status) : try await before(call) }
    try await world.station.openGuestShop()
    world.snapshot()
    fillIn(form, "Maria")
    await form.save()
    let id = try #require(form.shown)
    await rest()
    world.jobs[id] = world.saved(id)
    world.jobs[id]!.stateVersion = 4
    world.snapshot(2, [world.jobs[id]!])
    await rest()
    #expect(world.station.said(id).status.name == .saved && world.station.said(id).known == nil && world.station.mayShow, "the control")
    broken.on = true
    let entry = world.station.mine[0], row = BackendTests.row
    switch path {
    case "door", "wake": await world.station.again()
    case "read_job": try? await world.station.ask(id)
    case "find_records": _ = try? await world.station.find("customer", "x")
    case "add_job": form.another(); fillIn(form, "Jose"); await form.save()
    case "preview_undo": Task { _ = try? await world.station.previewUndo(id) }
    case "request_undo":
      let preview = world.preview(id, head: world.station.page?.headRev)
      _ = try? await world.station.undo(preview, of: entry)
    default:
      var edit = entry
      (edit.kind, edit.row) = (.edit, .init(row))
      _ = try? await world.station.keepMine(edit, over: row)
    }
    await rest()
    let asked = world.server.paths.contains(path), calls = world.server.calls.count
    #expect(asked)
    guard asked else { return }
    if path == "keep_mine" || path == "request_undo" { print("REVIEW \(path) went out \(world.server.paths.filter { $0 == path }.count)") }
    #expect(world.station.link == .ended, "\(path) \(status) does not end the session")
    #expect(!world.station.mayShow && world.station.receipt(id) == nil)
    #expect(world.station.said(id).known != nil, "a plain Saved gets its time")
    await pass(world, 200)
    #expect(world.server.calls.count <= calls + 1, "somebody still asks: \(world.server.paths.suffix(5))")
  }

  /// Rule 10: after the first failure the next question waits half a second, and the wait stands still only while nobody asks.
  /// fails = the first question after the phone comes back breaks, as it does when the radio is not up yet.
  @Test(arguments: [false, true]) func the_first_question_after_a_long_absence_breaks(_ fails: Bool) async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), front = Front(world.station, form, active: true), before = world.server.answer, broken = Gate2()
    world.server.answer = { call in
      if broken.on, call.path == "add_job" || call.path == "read_job" { throw URLError(.timedOut) }
      return try await before(call)
    }
    try await world.station.openGuestShop()
    world.snapshot()
    broken.on = true
    fillIn(form, "Maria")
    await form.save()
    let first = try #require(form.shown)
    await rest()
    // The send broke. The phone goes into the pocket for 40 minutes. No timer runs.
    await front.away()
    world.timers.now += 2400
    broken.on = fails
    world.station.wakes()
    await front.here()
    await rest()
    broken.on = false
    form.another()
    fillIn(form, "Jose")
    await form.save()
    let second = try #require(form.shown)
    var goes: [String: Int] = [:]
    for minute in 1...15 {
      await pass(world, 60)
      for id in world.jobs.keys where goes[id] == nil { goes[id] = minute }
    }
    let said = world.station.said(first)
    print("REVIEW absence, breaks \(fails): Maria there after \(String(describing: goes[first])) min, Jose after \(String(describing: goes[second])) min, \(said.status.name) asks \(said.asks) silent \(said.silent), link \(world.station.link)")
    #expect(goes[first] != nil && goes[second] != nil, "a quarter of an hour in front with a good network, and the entries are not in the shop")
    // The shop of a guest ends an hour after it began.
    world.server.answer = { _ in (Data("{}".utf8), 410) }
    for _ in 0..<45 { await pass(world, 60) }
    print("REVIEW absence, breaks \(fails), and then the shop ends: Maria \(world.station.said(first).status.name), Jose \(world.station.said(second).status.name), link \(world.station.link)")
  }

  /// Rule 15: a no counts also when it is late.
  @Test(arguments: [403, 410]) func a_late_no_at_the_door_after_the_rights_went_up(_ status: Int) async throws {
    let world = try World(), before = world.server.answer, gate = Gate(), slow = Gate2(), mute = Gate2()
    world.server.answer = { call in
      if slow.on, call.path == "door" { slow.on = false; await gate.wait(); return (Data("{}".utf8), status) }
      // From then on no newer question is answered, so nothing else can confirm the right.
      if mute.on { throw URLError(.timedOut) }
      return try await before(call)
    }
    try await world.station.openGuestShop()
    world.snapshot()
    await rest()
    slow.on = true
    world.sockets.last!.onClose?()
    await pass(world, 1)
    #expect(!slow.on, "the door is asked and does not answer")
    // Other rights come with an answer about an entry, so the door is asked anew, and the new line brings its picture.
    world.rights = 2
    let form = FormModel(world.station, reader: Reader(order: .dmy))
    fillIn(form, "Maria")
    await form.save()
    await rest()
    await pass(world, 5)
    #expect(world.sockets.count == 2, "a new line")
    world.say(.snapshot(.init(headRev: 41, eventNo: 300, rightsVersion: 2, power: .on, paused: false, jobs: Array(world.jobs.values))), 1)
    await rest()
    #expect(world.station.mayShow, "the control")
    mute.on = true
    gate.release()
    await rest()
    #expect(!world.station.mayShow, "the late \(status) of the door hid nothing")
    if status == 410 { #expect(world.station.link == .ended) }
  }

  /// The list of this phone is read while the right to see changes. Then the entry still has to say what became of it.
  @Test(arguments: [false, true]) func the_shop_refuses_the_entry_while_the_rights_change(_ together: Bool) async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), before = world.server.answer, no = Gate2()
    world.server.answer = { call in no.on && call.path == "add_job" ? (Data("{}".utf8), 403) : try await before(call) }
    try await world.station.openGuestShop()
    world.snapshot()
    await rest()
    no.on = true
    fillIn(form, "Maria")
    await form.save()
    let id = try #require(form.shown)
    if together {
      for _ in 0..<4000 {
        if try await world.station.storage.failed(shop: world.guest.shopId).count == 1 { break }
        await Task.yield()
      }
      world.say(.snapshot(.init(headRev: 41, eventNo: 300, rightsVersion: 2, power: .on, paused: false, jobs: [])), 2)
    }
    await pass(world, 120)
    let said = world.station.said(id)
    print("REVIEW refused entry, together \(together): \(said.status.name) asks \(said.asks) on the disk failed \(try await world.station.storage.failed(shop: world.guest.shopId).count)")
    #expect(said.status.name == .dropped)
  }

  /// App/Shop.swift waits in `here` for everything that goes out before it says that somebody looks. The server takes the send and does not answer.
  @Test func the_person_comes_back_while_a_send_hangs() async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), front = Front(world.station, form, active: true), before = world.server.answer, slow = Gate2(), gate = Gate()
    world.server.answer = { call in
      if slow.on, call.path == "add_job" { await gate.wait() }
      return try await before(call)
    }
    try await world.station.openGuestShop()
    world.snapshot()
    slow.on = true
    fillIn(form, "Maria")
    await form.save()
    await rest()
    await front.away()
    world.timers.now += 10
    world.station.wakes()
    let back = Task { await front.here() }
    var waited = 0
    for _ in 0..<40 where !world.station.mayAsk { await pass(world, 1); waited += 1 }
    print("REVIEW back in front, and the station knew it after \(waited) s")
    #expect(waited <= 1)
    // And the person leaves again before that.
    await front.away()
    gate.release()
    await back.value
  }

  // MARK: The letters of the coordinator

  /// B: the first shop cannot be opened while a search is under way. Afterwards a line has to come by itself.
  @Test func the_first_shop_fails_while_somebody_searches() async throws {
    let world = try World(), before = world.server.answer, gate = Gate(), broken = Gate2(), search = Search(station: world.station)
    broken.on = true
    world.server.answer = { call in
      if broken.on, call.path == "open_guest_shop" { await gate.wait(); return (Data("{}".utf8), 503) }
      return try await before(call)
    }
    await world.station.begin()
    let opens = Task { try? await world.station.openGuestShop() }
    await rest()
    let looks = Task { await search.look("7") }
    await rest()
    gate.release()
    await opens.value
    await looks.value
    broken.on = false
    await pass(world, 60)
    #expect(world.station.shop != nil && world.sockets.count >= 1, "link \(world.station.link)")
  }

  /// D: a line opens, and the phone sleeps before its first picture is read. Rule 16: after 8 seconds the line is given up.
  @Test func a_picture_that_waited_in_a_sleeping_phone_confirms_nothing() async throws {
    let world = try World()
    try await world.station.openGuestShop()
    await rest()
    #expect(world.sockets.count == 1 && !world.station.mayShow, "a line, and no picture yet")
    await world.station.look(false)
    world.timers.now += 400
    world.station.wakes()
    world.snapshot()
    await world.station.look(true)
    await rest()
    print("REVIEW old first picture: mayShow \(world.station.mayShow) link \(world.station.link) closed \(world.sockets[0].closed)")
    #expect(!world.station.mayShow, "a picture from 400 seconds ago confirms the right to see")
  }

  /// E: an entry that is still open at the shop, and many newer ones.
  @Test func an_open_entry_stays_in_the_list() async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy), now: world.timers.clock.now)
    try await world.station.openGuestShop()
    world.snapshot()
    var all: [String] = []
    for i in 0..<60 {
      form.another()
      fillIn(form, "Maria \(i)")
      await form.save()
      all.append(try #require(form.shown))
      world.timers.now += 1
      await until { world.jobs.count == i + 1 }
    }
    await rest()
    let gone = all.indices.filter { i in !world.station.mine.contains { $0.id == all[i] } }
    print("REVIEW of 60 open entries \(gone.count) are gone from the list: \(gone)")
    #expect(gone.isEmpty)
  }

  /// F: rules 7 and 9. A null that comes late says nothing, and the entry is asked about again.
  @Test func a_late_null_makes_the_phone_ask_again() {
    var book = Book(shopId: "a", rights: 1)
    let waits = Hint(id: "x", kind: .add, state: .waiting, version: 1, position: 0)
    book.knocks(); book.lineOpens()
    book.picture([waits], rights: 1, 0, .now)
    book.tryAgain("x", 0)
    let number = book.ask("x", 0, .now)
    book.picture([waits], rights: 1, 1, .now)
    let meaning = book.answer(number, nil, proves: false, 2)
    #expect(meaning == .late)
    // The tap is still open, so this alone asks again. Without a tap:
    var other = Book(shopId: "a", rights: 1)
    other.knocks(); other.lineOpens()
    other.picture([waits], rights: 1, 0, .now)
    other.picture([], rights: 1, 1, .now)
    let second = other.ask("x", 1, .now)
    other.picture([waits], rights: 1, 2, .now)
    #expect(other.answer(second, nil, proves: false, 3) == .late)
    print("REVIEW late null: next \(other.next(["x"], must: [], 3)), with a tap \(book.next(["x"], must: [], 3))")
    #expect(other.next(["x"], must: [], 3).id == "x", "its last answer was late, and nobody asks")
  }
}
