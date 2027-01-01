// The phone waits for the preview of an undo. The same cases as apps/android/core/src/test/kotlin/typing1994/logic/UndoTest.kt and, for the
// form, apps/android/app/src/test/kotlin/typing1994/UndoTest.kt.
import Foundation
import Testing
@testable import Kit

/// A phone with one saved entry on the screen, and a shop whose answers about the undo the test decides.
@MainActor private final class Taking {
  let world: World, form: FormModel, start: Date, first: Int
  var id = ""
  /// The answer to each question. It gets the number of the question, from 1 on, and the head that was asked with.
  var preview: @MainActor (Int, Int) async throws -> (Data, Int) = { _, _ in (Data("null".utf8), 200) }
  var wake: @MainActor () async throws -> (Data, Int) = { (json(Recorded.value("requests/wake-answer")), 200) }
  /// When something was asked, in seconds after the tap, and with which head.
  var questions: [Int] = [], heads: [Int] = [], rings: [Int] = [], under = 0, most = 0

  init() async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy))
    (self.world, self.form) = (world, form)
    try await world.station.openGuestShop()
    world.snapshot()
    for (key, value) in [("name", "Maria"), ("postcode", "13010-000"), ("state", "SP")] { form.change(form.fields.first { $0.key == key }!, to: value) }
    await form.save()
    let id = try #require(form.shown)
    await until { world.jobs[id] != nil && world.station.unanswered == 0 }
    world.say(.job(.init(headRev: 42, job: world.saved(id))), 2)
    await until { world.station.said(id).status.name == .saved }
    #expect(world.station.said(id).status.name == .saved)
    // The machine is asked for when a page opens. Those calls are over before anything here is counted.
    for _ in 0..<200 { await Task.yield() }
    (start, first, self.id) = (world.timers.now, world.timers.all.count, id)
    let before = world.server.answer
    world.server.answer = { call in
      guard ["preview_undo", "wake"].contains(call.path), case .object(let body) = call.body else { return try await before(call) }
      if call.path == "wake" {
        #expect(body["jobId"] == nil, "the bell is rung for no job")
        self.rings.append(self.seconds)
        return try await self.wake()
      }
      guard case .number(let head)? = body["expected_head"] else { return (Data(), 400) }
      self.questions.append(self.seconds)
      self.heads.append(Int(head))
      self.under += 1
      self.most = max(self.most, self.under)
      defer { self.under -= 1 }
      return try await self.preview(self.questions.count, Int(head))
    }
  }
  private var seconds: Int { Int(world.timers.now.timeIntervalSince(start).rounded()) }
  func rest() async { for _ in 0..<60 { await Task.yield() } }
  func pass(_ seconds: TimeInterval) async { await world.timers.pass(seconds, from: first, rest: rest) }
  /// What the machine tells after a sleep.
  func picture(_ head: Int, _ job: JobInSnapshot) { world.say(.snapshot(.init(headRev: head, eventNo: 110, power: .on, paused: false, jobs: [job])), 3) }
  func tap() async -> Task<Void, Never> {
    let going = Task { await form.askUndo() }
    await rest()
    return going
  }
  /// A waiting that does not end is a fault, and not a test that stands still.
  func ends(_ going: Task<Void, Never>, _ place: SourceLocation = #_sourceLocation) async {
    await rest()
    if form.preparing { Issue.record("it still waits", sourceLocation: place); form.keepIt() }
    await going.value
  }
  func ready(_ head: Int) -> (Data, Int) { (json(UndoPreview(previewId: "7d1e9a52-61c4-4b0e-9f0a-3c5b8e2d7f11", targetJobId: id, expectedHead: head, gone: [], laterJobs: 0, endsAt: world.guest.endsAt)), 200) }
  static func no(_ word: String) -> (Data, Int) { (Data(#"{"code":"PT409","details":"\#(word)"}"#.utf8), 409) }
}

@MainActor @Suite struct UndoTests {
  @Test func not_ready_and_then_there() async throws {
    let one = try await Taking()
    one.preview = { n, head in n < 3 ? (Data("null".utf8), 200) : one.ready(head) }
    let going = await one.tap()
    #expect(one.form.preparing && one.form.preview == nil && one.questions == [0] && one.rings == [0])
    await one.pass(4)
    await one.ends(going)
    #expect(one.questions == [0, 2, 4] && one.rings == [0] && !one.form.preparing && one.form.preview?.targetJobId == one.id && one.form.trouble == nil)
    await one.pass(60)
    #expect(one.questions.count == 3 && one.rings.count == 1, "nothing goes on after it")
  }
  @Test func one_that_is_there_at_once_rings_nobody() async throws {
    let one = try await Taking()
    one.preview = { _, head in one.ready(head) }
    await one.form.askUndo()
    #expect(one.form.preview != nil && one.questions == [0] && one.rings.isEmpty)
  }
  @Test func never_ready_stops_after_two_minutes_and_a_new_tap_asks_again() async throws {
    let one = try await Taking(), going = await one.tap()
    await one.pass(119)
    #expect(one.form.preparing && one.form.trouble == nil)
    await one.pass(1)
    await one.ends(going)
    #expect(one.questions == Array(stride(from: 0, to: 120, by: 2)) && one.rings == Array(stride(from: 0, to: 120, by: 10)))
    #expect(one.form.trouble == .undoSlow && !one.form.preparing && one.form.preview == nil)
    await one.pass(60)
    #expect(one.questions.count == 60 && one.rings.count == 12)
    one.preview = { _, head in one.ready(head) }
    await one.form.askUndo()
    #expect(one.form.preview != nil && one.form.trouble == nil)
  }
  @Test func a_question_without_an_answer_does_not_outlive_the_two_minutes() async throws {
    let one = try await Taking(), gate = Gate()
    one.preview = { _, head in await gate.wait(); return one.ready(head) }
    let going = await one.tap()
    await one.pass(119)
    #expect(one.questions == [0] && one.form.preparing, "never two at once")
    await one.pass(1)
    await one.ends(going)
    #expect(one.form.trouble == .undoSlow)
    gate.release()
    await one.rest()
    #expect(one.form.preview == nil && one.form.trouble == .undoSlow, "a late answer changes nothing")
  }
  @Test func the_next_question_comes_two_seconds_after_the_answer() async throws {
    let one = try await Taking(), gate = Gate()
    one.preview = { n, _ in if n == 1 { await gate.wait() }; return (Data("null".utf8), 200) }
    _ = await one.tap()
    await one.pass(7)
    #expect(one.questions == [0] && one.rings.isEmpty)
    gate.release()
    await one.rest()
    await one.pass(4)
    #expect(one.questions == [0, 9, 11] && one.rings == [7] && one.most == 1)
  }
  @Test func a_ring_that_fails_or_says_wait_is_rung_again() async throws {
    let one = try await Taking()
    var said = [(Data(), 503), (Data(#"{"state":"wait"}"#.utf8), 200), (Data(#"{"state":"off"}"#.utf8), 200), (Data(#"{"state":"starting"}"#.utf8), 200)]
    one.wake = { if said.isEmpty { throw URLError(.timedOut) }; return said.removeFirst() }
    one.preview = { _, head in one.rings.count > 5 ? one.ready(head) : (Data("null".utf8), 200) }
    let going = await one.tap()
    await one.pass(52)
    await one.ends(going)
    #expect(one.rings == [0, 10, 20, 30, 40, 50] && one.form.preview != nil && one.form.trouble == nil)
  }
  @Test func a_ring_that_never_answers_holds_nothing_up() async throws {
    let one = try await Taking(), gate = Gate()
    one.wake = { await gate.wait(); return (Data(), 503) }
    _ = await one.tap()
    await one.pass(10)
    #expect(one.questions == [0, 2, 4, 6, 8, 10] && one.rings == [0, 10])
    gate.release()
  }
  @Test func the_book_moves_and_the_next_question_has_the_new_head() async throws {
    let one = try await Taking()
    one.preview = { _, head in head == 42 ? Taking.no("book_moved") : one.ready(head) }
    let going = await one.tap()
    #expect(one.form.preparing && one.rings.isEmpty)
    // Another entry got into the book.
    var other = one.world.saved(newNumber(), rev: 43)
    other.stateVersion = 9
    one.world.say(.job(.init(headRev: 43, job: other)), 3)
    await one.pass(2)
    await one.ends(going)
    #expect(one.heads == [42, 43] && one.form.preview?.expectedHead == 43 && one.form.trouble == nil)
  }
  @Test func a_lost_call_and_a_broken_server_are_not_the_end() async throws {
    let one = try await Taking()
    one.preview = { n, head in
      if n == 1 { throw URLError(.networkConnectionLost) }
      return n == 2 ? (Data(), 503) : one.ready(head)
    }
    let going = await one.tap()
    await one.pass(4)
    await one.ends(going)
    #expect(one.questions == [0, 2, 4] && one.form.preview != nil && one.form.trouble == nil)
  }
  @Test(arguments: ["only_an_add", "not_saved", "changed_later", "cannot_rebuild"]) func a_refusal_ends_it_at_once(_ word: String) async throws {
    let one = try await Taking()
    one.preview = { n, _ in n == 1 ? (Data("null".utf8), 200) : Taking.no(word) }
    let going = await one.tap()
    await one.pass(2)
    await one.ends(going)
    #expect(one.form.trouble == .undoCannot && one.form.preview == nil && !one.form.preparing)
    await one.pass(60)
    #expect(one.questions == [0, 2])
  }
  @Test func another_error_is_the_same_as_before() async throws {
    let one = try await Taking()
    one.preview = { _, _ in Taking.no("a_word_from_later") }
    await one.form.askUndo()
    #expect(one.form.trouble == .failed && one.questions == [0])
  }
  @Test func keep_it_stops_at_once_and_a_late_preview_is_thrown_away() async throws {
    let one = try await Taking(), gate = Gate()
    one.preview = { _, head in await gate.wait(); return one.ready(head) }
    let going = await one.tap()
    one.form.keepIt()
    await one.ends(going)
    #expect(!one.form.preparing && one.form.trouble == nil)
    gate.release()
    await one.rest()
    await one.pass(60)
    #expect(one.form.preview == nil && one.questions == [0] && one.rings.isEmpty)
    // The next tap begins anew, and the end of the first one does not touch it.
    one.preview = { n, head in n < 3 ? (Data("null".utf8), 200) : one.ready(head) }
    let next = await one.tap()
    #expect(one.form.preparing)
    await one.pass(2)
    await one.ends(next)
    #expect(one.form.preview != nil)
    one.form.keepIt()
    #expect(one.form.preview == nil && one.world.station.said(one.id).status.name == .saved && !one.world.server.paths.contains("request_undo"))
  }
  @Test func kept_and_tapped_again_at_once_the_new_waiting_goes_on() async throws {
    let one = try await Taking(), first = await one.tap()
    one.form.keepIt()
    let next = await one.tap()
    await first.value
    #expect(one.form.preparing, "the end of the first one does not touch the second")
    one.preview = { _, head in one.ready(head) }
    await one.pass(2)
    await one.ends(next)
    #expect(one.form.preview != nil)
  }
  @Test func leaving_the_entry_stops_it() async throws {
    let one = try await Taking(), going = await one.tap()
    one.form.another()
    await one.ends(going)
    await one.pass(60)
    #expect(one.questions == [0] && !one.form.preparing && one.form.trouble == nil && one.form.preview == nil)
  }
  @Test func another_shop_or_the_end_of_this_one_stops_it() async throws {
    let one = try await Taking(), going = await one.tap()
    try await one.world.station.deleteEverything()
    await one.ends(going)
    await one.pass(60)
    #expect(one.questions == [0] && !one.form.preparing && one.form.preview == nil)

    let two = try await Taking(), over = await two.tap()
    two.world.server.answer = { call in call.path == "door" ? (Data(), 404) : (Data("null".utf8), 200) }
    await two.world.station.again()
    await until { two.world.station.link == .ended }
    await two.ends(over)
    #expect(!two.form.preparing && two.form.preview == nil && two.form.trouble == nil)
  }
  /// Two minutes are two minutes on the clock: Q5 in PLAN.md and docs/plan/CONTRACT.md name a time and no pause. Until now this test
  /// expected that the time stands still while the app is hidden.
  @Test func away_from_the_screen_it_asks_nothing_and_the_two_minutes_go_on() async throws {
    let one = try await Taking()
    let going = await one.tap()
    await one.pass(3)
    await one.world.station.look(false)
    await one.pass(57)
    #expect(one.questions == [0, 2] && one.rings == [0] && one.form.preparing)
    await one.world.station.look(true)
    one.picture(42, one.world.saved(one.id))
    await one.pass(59)
    #expect(one.questions.count > 20 && one.questions.allSatisfy { $0 < 3 || $0 >= 60 } && one.form.preparing)
    await one.pass(1)
    await one.ends(going)
    #expect(one.form.trouble == .undoSlow && one.questions.last! < 120)
  }
  @Test func two_minutes_end_also_while_the_app_is_hidden() async throws {
    let one = try await Taking(), going = await one.tap()
    await one.world.station.look(false)
    await one.pass(120)
    await one.ends(going)
    #expect(one.form.trouble == .undoSlow && one.questions == [0] && one.rings == [0])
  }
  /// The system stopped the whole app, and no timer ran.
  @Test func whoever_comes_back_too_late_is_told_so_and_nobody_is_asked() async throws {
    let one = try await Taking(), going = await one.tap()
    await one.world.station.look(false)
    one.world.timers.now += 121
    await one.world.station.look(true)
    await one.ends(going)
    #expect(one.form.trouble == .undoSlow && one.questions == [0] && one.rings == [0])
  }
  @Test(arguments: [true, false]) func an_answer_to_a_hidden_phone_rings_nobody_and_shows_nothing(_ ready: Bool) async throws {
    let one = try await Taking(), gate = Gate()
    one.preview = { n, head in
      if n == 1 { await gate.wait() }
      return ready || n > 1 ? one.ready(head) : (Data("null".utf8), 200)
    }
    let going = await one.tap()
    await one.world.station.look(false)
    gate.release()
    await one.rest()
    #expect(one.rings.isEmpty && one.form.preview == nil && one.form.preparing)
    await one.world.station.look(true)
    await one.ends(going)
    #expect(one.form.preview != nil && one.questions == [0, 0])
  }
  @Test func an_answer_after_the_two_minutes_is_too_late() async throws {
    let one = try await Taking(), gate = Gate()
    one.preview = { _, head in await gate.wait(); return one.ready(head) }
    let going = await one.tap()
    // The app stood still, so the timer did not run before the answer came.
    one.world.timers.now += 120
    gate.release()
    await one.ends(going)
    #expect(one.form.preview == nil && one.form.trouble == .undoSlow && one.rings.isEmpty)
  }
  @Test func every_lost_call_is_only_not_yet_until_the_two_minutes_end() async throws {
    let one = try await Taking()
    one.preview = { n, _ in if n % 2 == 1 { throw URLError(.notConnectedToInternet) }; return (Data(), 500 + n % 5) }
    let going = await one.tap()
    await one.pass(119)
    #expect(one.form.preparing && one.questions.count == 60)
    await one.pass(1)
    await one.ends(going)
    #expect(one.form.trouble == .undoSlow)
  }
  /// The app slept, and another phone took the entry back meanwhile. The socket still looks well.
  @Test func after_a_sleep_neither_saved_nor_undo_is_offered_before_the_new_picture() async throws {
    let one = try await Taking(), station = one.world.station!, socket = one.world.sockets.last!
    await station.look(false)
    one.world.timers.now += 60
    await station.look(true)
    #expect(station.said(one.id).status.name == .refreshing && !one.form.mayUndo && socket.sent.last == LiveTests.ask)
    await one.form.askUndo()
    #expect(one.questions.isEmpty && !one.form.preparing)
    var gone = one.world.saved(one.id)
    (gone.state, gone.stateVersion, gone.receipt) = (.undone, 9, nil)
    one.picture(43, gone)
    #expect(station.said(one.id).status.name == .undone && !one.form.mayUndo)
  }
  @Test func a_waiting_goes_on_after_a_sleep_only_with_the_new_picture() async throws {
    let one = try await Taking(), station = one.world.station!
    let going = await one.tap()
    await station.look(false)
    await one.pass(20)
    await station.look(true)
    await one.pass(4)
    #expect(one.questions == [0] && one.rings == [0], "the head that it knows may be old")
    one.preview = { _, head in one.ready(head) }
    one.picture(43, one.world.saved(one.id))
    await one.pass(2)
    await one.ends(going)
    #expect(one.heads == [42, 43] && one.form.preview?.expectedHead == 43)
  }
  @Test func away_and_back_during_a_question_asks_no_second_one() async throws {
    let one = try await Taking(), gate = Gate()
    one.preview = { _, head in await gate.wait(); return one.ready(head) }
    let going = await one.tap()
    await one.world.station.look(false)
    await one.world.station.look(true)
    await one.pass(5)
    #expect(one.questions == [0] && one.most == 1)
    gate.release()
    await one.ends(going)
    #expect(one.form.preview != nil)
  }
  @Test func two_taps_are_one_waiting() async throws {
    let one = try await Taking()
    one.preview = { n, head in n < 3 ? (Data("null".utf8), 200) : one.ready(head) }
    let a = await one.tap(), b = await one.tap()
    async let c = one.world.station.previewUndo(one.id)
    await one.pass(4)
    await one.ends(a)
    await one.ends(b)
    #expect(try await c == one.form.preview && one.questions == [0, 2, 4] && one.most == 1)
  }
  @Test func only_an_entry_that_was_added_can_be_taken_back() async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), row = BackendTests.row
    try await world.station.openGuestShop()
    world.snapshot()
    form.open(Found(row: row, shopId: world.guest.shopId))
    form.change(form.fields.first { $0.key == "name" }!, to: "Another Name")
    await form.save()
    let id = try #require(form.shown)
    await until { world.jobs[id] != nil && world.station.unanswered == 0 }
    var done = world.saved(id)
    (done.kind, done.receipt!.kind) = (.edit, .edit)
    world.say(.job(.init(headRev: 42, job: done)), 2)
    await until { world.station.said(id).status.name == .saved }
    #expect(world.station.said(id).status.name == .saved && !form.mayUndo)
    await form.askUndo()
    #expect(!world.server.paths.contains("preview_undo"))
  }
}
