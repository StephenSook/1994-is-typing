// An entry that the shop had and then forgot (rule 18), waits over a time away (rule 10), and the app that comes and goes while something is
// still on its way. The same cases as in apps/android: PersonTest and BookTest.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct ForgottenTests {
  private func settled() async { for _ in 0..<40 { try? await Task.sleep(for: .milliseconds(1)) } }
  /// The numbers under which something went out.
  private func numbers(_ world: World, _ path: String, _ name: String) -> [String] {
    world.server.calls.filter { $0.path == path }.compactMap { call in
      guard case .object(let body) = call.body else { return nil }
      if case .text(let id)? = body[name] { return id }
      if case .object(let job)? = body["job"], case .text(let id)? = job["id"] { return id }
      return nil
    }
  }
  /// An entry that the shop has, and then it does not know the number any more.
  private func forgotten(_ state: JobState = .waiting) async throws -> (World, FormModel, String) {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy))
    try await world.station.openGuestShop()
    world.snapshot()
    fillIn(form, "Maria")
    await form.save()
    await settled()
    let id = try #require(form.shown)
    if state != .waiting {
      world.snapshot(2, [JobInSnapshot(id: id, kind: .add, state: state, stateVersion: 2, queuePosition: nil, reason: nil, receipt: nil)])
      await settled()
    }
    #expect(world.station.state(id) == state, "the control")
    world.jobs[id] = nil
    world.snapshot(3)
    await settled()
    #expect(world.station.isForgotten(id) && world.station.said(id).status.name == .unsure && world.station.said(id).asks)
    return (world, form, id)
  }

  @Test func a_forgotten_entry_goes_once_more_under_its_number() async throws {
    let (world, form, id) = try await forgotten(), calls = world.server.calls.count
    await twice(world, form, id)
    #expect(numbers(world, "add_job", "id") == [id, id] && world.server.paths[calls] == "add_job", "it is sent, and the shop is not asked first")
    #expect(world.station.mine.map(\.id) == [id] && form.shown == id && form.trouble == nil && world.errors.isEmpty)
    #expect(world.station.state(id) == .waiting && world.station.book.facts(id)?.version == 1, "its versions begin again")
    // The machine goes on with it, and a second tap has nothing to do.
    world.jobs[id] = world.saved(id)
    world.jobs[id]!.stateVersion = 4
    world.snapshot(4, [world.jobs[id]!])
    await settled()
    #expect(world.station.said(id).status.name == .saved)
    #expect(numbers(world, "add_job", "id").count == 2)
  }
  /// The person says it without a network, and the app is closed before there is one.
  @Test func it_goes_after_the_next_start_too() async throws {
    let (world, form, id) = try await forgotten()
    await world.station.setOffline(true)
    await twice(world, form, id)
    #expect(numbers(world, "add_job", "id") == [id] && form.trouble == nil)
    #expect(!world.station.isForgotten(id))
    try world.restart()
    await world.station.begin()
    await settled()
    #expect(numbers(world, "add_job", "id") == [id, id] && world.jobs[id]?.state == .waiting)
  }
  /// The app asks whether it may be typed twice, and the person says yes.
  private func twice(_ world: World, _ form: FormModel, _ id: String) async {
    await form.ask()
    await settled()
    #expect(form.mayDouble && numbers(world, "add_job", "id") == [id], "nothing goes before the yes")
    await form.typeTwice(id)
    await settled()
  }
  /// The machine can have typed it, also when this phone only heard that it waits. So the person hears that before the words go once more.
  @Test(arguments: [JobState.waiting, .typing]) func every_forgotten_entry_asks_the_person_first(_ heard: JobState) async throws {
    let (world, form, id) = try await forgotten(heard)
    await twice(world, form, id)
    #expect(!form.mayDouble && numbers(world, "add_job", "id") == [id, id] && world.station.mine.map(\.id) == [id], "the same number, and no second entry")
  }
  /// Written by an older app that did not ask for a box that 1994 needs. Its words go into the form, with that box asking.
  @Test func a_forgotten_entry_of_an_older_app_without_such_a_box_never_goes_out_as_it_is() async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), id = newNumber(), sccv = Form.sccvCustomer
    try await world.station.openGuestShop()
    world.snapshot()
    try await world.station.post(Entry(id: id, formId: sccv.id, formVersion: sccv.version, values: ["name": "Maria"], send: ["name": "MARIA"], at: world.timers.now))
    await form.show(id)
    await settled()
    world.jobs[id] = nil
    world.snapshot(2)
    await settled()
    await form.ask()
    #expect(world.station.isForgotten(id) && form.mayDouble, "the control")
    await form.typeTwice(id)
    await settled()
    #expect(numbers(world, "add_job", "id") == [id], "it did not go again")
    #expect(form.shown == nil && form.ask == "postcode" && form.values["name"] == "Maria")
    // It may be in already, so Save asks first.
    fillIn(form, "Maria")
    await form.save()
    #expect(form.doubt && numbers(world, "add_job", "id") == [id])
  }
  /// A question went out before the person said it. Its answer is about the time before.
  @Test func an_answer_to_a_question_from_before_says_nothing_about_it() {
    var book = Book(shopId: "a", rights: 1)
    let day = Date(timeIntervalSince1970: 0)
    book.lineOpens()
    book.picture([Hint(id: "x", kind: .add, state: .waiting, version: 7)], rights: 1, 0, day)
    _ = book.answer(book.ask("x", 1, day), nil, proves: false, 1)
    #expect(book.facts("x")?.gone == true)
    let old = book.ask("x", 2, day)
    book.forgets("x")
    book.hint(Hint(id: "x", kind: .add, state: .waiting, version: 1), 3, day)
    #expect(book.answer(old, nil, proves: false, 4) == .nothing)
    #expect(book.word("x") == .state(.waiting) && book.facts("x")?.version == 1)
  }
  /// Lets time go by on a line that is open and says nothing but that it is there. Nobody waits for what a timer started: it can hang.
  private func quiet(_ world: World, _ seconds: Int, _ seq: inout Int) async {
    let timers = world.timers
    for second in 1...seconds {
      let end = timers.now + 1
      while let next = timers.all.filter({ !$0.cancelled && !$0.ran && $0.due <= end }).min(by: { $0.due < $1.due }) {
        timers.now = max(timers.now, next.due)
        next.ran = true
        Task { await next.run() }
        for _ in 0..<5 { try? await Task.sleep(for: .milliseconds(1)) }
      }
      timers.now = end
      if second % 10 == 0 {
        seq += 1
        world.say(.here, seq)
      }
    }
    await settled()
  }
  /// The first question is given up, the next one hears that there is no such job, and then the answer to the first one comes. It brings an old
  /// state back, so the entry needs a question again (rule 9). Without one it would stand there as Waiting until the next picture.
  @Test(arguments: [JobState.waiting, .typing, .saved]) func a_very_late_answer_about_a_forgotten_entry_says_nothing(_ old: JobState) async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), gate = Gate(), usual = world.server.answer
    try await world.station.openGuestShop()
    world.snapshot()
    fillIn(form, "Maria")
    await form.save()
    await settled()
    let id = try #require(form.shown), before = numbers(world, "read_job", "job_id").count
    let late = JobInSnapshot(id: id, kind: .add, state: old, stateVersion: old == .waiting ? 1 : 2, queuePosition: nil, reason: nil, receipt: nil)
    var first = true
    world.server.answer = { call in
      guard call.path == "read_job", first else { return try await usual(call) }
      first = false
      await gate.wait()
      return (json(late), 200)
    }
    world.jobs[id] = nil
    var seq = 2
    world.snapshot(seq)
    await quiet(world, 27, &seq)
    #expect(numbers(world, "read_job", "job_id").count == before + 2 && world.station.isForgotten(id), "the control: one hangs, and the next one heard null")
    gate.release()
    await quiet(world, 2, &seq)
    #expect(numbers(world, "read_job", "job_id").count == before + 2, "nothing is new, so nobody asks")
    #expect(world.station.isForgotten(id) && world.station.said(id).status.name == .unsure && world.station.said(id).asks)
    #expect(world.sockets.count == 1, "the control: the same line all the time")
  }
  /// The shop lost the entry before this phone ever heard of it, so the phone sends it again by itself (rule 18). Then an old answer comes: to the
  /// first question or to the first send. Only its rights count.
  @Test(arguments: ["read_job", "add_job"], [JobState.checking, .saved]) func an_answer_from_before_no_such_number_says_nothing(_ call: String, _ old: JobState) async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), gate = Gate(), never = Gate(), usual = world.server.answer
    try await world.station.openGuestShop()
    world.snapshot()
    var first: Set = ["read_job", "add_job"]
    world.server.answer = { asked in
      guard first.remove(asked.path) != nil else { return try await usual(asked) }
      let id = try #require(world.station.mine.first?.id)
      await (asked.path == call ? gate : never).wait()
      var said = world.saved(id)
      if old != .saved { (said.state, said.receipt) = (old, nil) }
      said.stateVersion = 3
      return (json(said, rights: 2), 200)
    }
    fillIn(form, "Maria")
    Task { await form.save() }
    await settled()
    var seq = 1
    await quiet(world, 60, &seq)
    let id = try #require(world.station.mine.first?.id)
    #expect(first.isEmpty && numbers(world, "add_job", "id") == [id, id], "the control: it went again by itself")
    #expect(world.station.state(id) == .waiting && world.station.book.facts(id)?.version == 1 && world.station.book.rights == 1, "the control")
    gate.release()
    await settled()
    #expect(world.station.state(id) == .waiting && world.station.book.facts(id)?.version == 1)
    #expect(world.station.book.rights == 2, "its rights count")
    never.release()
  }
  /// On a quiet open line nobody asks the database (rule 13), also not about an entry that the shop does not have.
  @Test func nobody_asks_about_a_forgotten_entry_on_a_quiet_line() async throws {
    let (world, form, id) = try await forgotten(), before = numbers(world, "read_job", "job_id").count
    world.station.shows(row: id, true)
    var seq = 3
    await quiet(world, 300, &seq)
    #expect(form.shown == id && world.station.isForgotten(id) && world.sockets.count == 1, "the control: it is seen, and the line is the same")
    #expect(before > 0 && numbers(world, "read_job", "job_id").count == before)
  }
  /// A picture that does not name it is a reason for one question, until one answer in time came (rule 9). The shop can have it after all. The
  /// question never sends the entry again.
  @Test func each_picture_without_a_forgotten_entry_is_a_reason_for_one_question() async throws {
    let (world, _, id) = try await forgotten(), before = numbers(world, "read_job", "job_id").count
    func asked() -> Int { numbers(world, "read_job", "job_id").count - before }
    var seq = 4
    world.snapshot(seq)
    await quiet(world, 1, &seq)
    #expect(asked() == 1, "one question after the picture")
    await quiet(world, 60, &seq)
    #expect(asked() == 1 && world.station.isForgotten(id), "none after the next words of the line")
    // Nobody sees it, so nobody asks. The reason stays until somebody looks.
    world.station.shows(entry: nil)
    seq += 1
    world.snapshot(seq)
    await quiet(world, 20, &seq)
    #expect(asked() == 1, "it is not drawn")
    world.jobs[id] = world.saved(id)
    world.station.shows(entry: id)
    await quiet(world, 1, &seq)
    #expect(asked() == 2, "one more after the next picture")
    #expect(world.station.said(id).status.name == .saved && !world.station.isForgotten(id) && world.station.receipt(id) != nil)
    await quiet(world, 60, &seq)
    #expect(asked() == 2 && world.sockets.count == 1)
    #expect(numbers(world, "add_job", "id") == [id], "it was sent once, by the person")
  }
  /// A question about a forgotten entry is on its way, the person sends the entry again, and then the shop answers that question. Its job says
  /// nothing. But a no is about the person or the shop, and so are higher rights (rules 14 and 15). again = false is the control.
  @Test(arguments: [403, 410, 200], [false, true]) func a_no_counts_also_when_the_entry_went_again(_ status: Int, _ again: Bool) async throws {
    let (world, form, id) = try await forgotten(), gate = Gate(), usual = world.server.answer
    let old = JobInSnapshot(id: id, kind: .add, state: .typing, stateVersion: 9, queuePosition: nil, reason: nil, receipt: nil)
    var first = true
    world.server.answer = { call in
      guard call.path == "read_job" else { return try await usual(call) }
      guard first else { throw URLError(.timedOut) }
      first = false
      await gate.wait()
      return status == 200 ? (json(old, rights: 2), 200) : (Data("{}".utf8), status)
    }
    Task { try? await world.station.ask(id) }
    await settled()
    if again { await twice(world, form, id) }
    #expect(numbers(world, "add_job", "id").count == (again ? 2 : 1) && world.station.mayShow && !first, "the control")
    gate.release()
    await settled()
    #expect(!world.station.mayShow, "the values went")
    #expect((world.station.link == .ended) == (status == 410))
    if again, status != 410 { #expect(world.station.book.facts(id)?.version == 1, "the job in it is from before") }
  }
  /// The first answer to add_job comes after the shop forgot the number and the person sent it again. It is about the life before (rule 18).
  @Test func a_send_from_before_the_shop_forgot_the_number_says_nothing_about_the_new_one() async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), gate = Gate(), usual = world.server.answer
    try await world.station.openGuestShop()
    world.snapshot()
    var first = true
    world.server.answer = { call in
      let said = try await usual(call)
      guard call.path == "add_job", first, let id = form.shown ?? world.jobs.keys.first else { return said }
      first = false
      await gate.wait()
      return (json(JobInSnapshot(id: id, kind: .add, state: .typing, stateVersion: 2, queuePosition: nil, reason: nil, receipt: nil)), 200)
    }
    fillIn(form, "Maria")
    Task { await form.save() }
    await settled()
    var seq = 1
    await quiet(world, 30, &seq)
    let id = try #require(form.shown)
    #expect(!first && world.station.book.facts(id)?.version == 1, "the control: the shop had it")
    world.jobs[id] = nil
    seq += 1
    world.snapshot(seq)
    await settled()
    #expect(world.station.isForgotten(id))
    try await world.station.sendAgain(id)
    await settled()
    #expect(numbers(world, "add_job", "id") == [id, id] && world.station.book.facts(id)?.version == 1, "the control: it begins again")
    gate.release()
    await settled()
    #expect(world.station.state(id) == .waiting && world.station.book.facts(id)?.version == 1)
  }
  /// The entry was kept, and then the disk failed before it stood in the line. It goes when somebody looks again or the system
  /// wakes the app, also when a line is open.
  @Test(arguments: [false, true]) func what_waits_goes_out_with_the_next_look(_ woken: Bool) async throws {
    var beside = 0
    for statement in 0..<60 {
      let world = try World(), station = world.station!, id = newNumber()
      try await station.openGuestShop()
      world.snapshot()
      await settled()
      await station.storage.stumble(at: statement)
      let form = Form.sccvCustomer, send = allBoxes(["name": "MARIA", "postcode": "13010000", "state": "SP"])
      let kept: ()? = try? await station.post(Entry(id: id, formId: form.id, formVersion: form.version, values: ["name": "Maria"], send: send, at: world.timers.now))
      await station.storage.stumble(at: nil)
      await settled()
      guard kept != nil, numbers(world, "add_job", "id").isEmpty, try await station.storage.unsent().count == 1 else { continue }
      beside += 1
      let screen = Front(station, FormModel(station, reader: Reader(order: .dmy)), active: true)
      await screen.away()
      await settled()
      #expect(numbers(world, "add_job", "id").isEmpty, "a hidden app begins nothing")
      if woken { await station.sendWaiting() } else { await screen.here() }
      await settled()
      #expect(numbers(world, "add_job", "id") == [id] && world.sockets.count == 1, "statement \(statement)")
    }
    #expect(beside > 0, "the control: it waited beside the line")
  }
  /// An undo goes once more too, with its number. But the person sees first what would go from the book of now.
  @Test func a_forgotten_undo_goes_once_more_after_a_new_look() async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), before = world.server.answer
    world.server.answer = { call in
      guard case .object(let body) = call.body else { return try await before(call) }
      if call.path == "preview_undo", case .text(let id)? = body["target_job_id"] { return (json(world.preview(id)), 200) }
      if call.path == "request_undo", case .text(let id)? = body["request_id"] {
        let made = JobInSnapshot(id: id, kind: .undo, state: .waiting, stateVersion: 1, queuePosition: 0, reason: nil, receipt: nil)
        world.jobs[id] = made
        return (json(made), 200)
      }
      return try await before(call)
    }
    try await world.station.openGuestShop()
    world.snapshot()
    fillIn(form, "Maria")
    await form.save()
    await settled()
    let id = try #require(form.shown)
    world.jobs[id] = world.saved(id)
    world.jobs[id]!.stateVersion = 4
    world.snapshot(2, [world.jobs[id]!])
    await settled()
    await form.askUndo()
    await form.undo(try #require(form.preview))
    await settled()
    let wish = try #require(form.shown)
    #expect(wish != id && world.station.state(wish) == .waiting, "the control")
    world.jobs[wish] = nil
    world.snapshot(3, [world.jobs[id]!])
    await settled()
    // The view says which entry is open.
    world.station.shows(entry: wish)
    await settled()
    #expect(world.station.isForgotten(wish))
    await form.ask()
    await settled()
    let preview = try #require(form.preview)
    #expect(preview.targetJobId == id && numbers(world, "request_undo", "request_id") == [wish], "nothing goes before the yes")
    await form.undo(preview)
    await settled()
    #expect(numbers(world, "request_undo", "request_id") == [wish, wish] && form.shown == wish && world.station.state(wish) == .waiting && form.trouble == nil)
    #expect(world.station.mine.count { $0.kind == .undo } == 1)
  }

  // MARK: Waits

  /// The third question in a row breaks, so the next one waits two seconds. Before the rest, during it, or after the return and before
  /// anybody told the book: nobody waits longer than that after the person came back.
  @Test(arguments: ["before", "while away", "after"]) func a_wait_is_as_long_as_it_is(_ order: String) {
    var book = Book(shopId: "shop", rights: 1)
    let day = Date(timeIntervalSince1970: 0)
    func breaks(_ time: TimeInterval) { for _ in 0..<3 { _ = book.fails(book.ask("a", time, day), time) } }
    book.lineOpens()
    book.picture([Hint(id: "a", kind: .add, state: .saved, version: 2)], rights: 1, 100, day)
    // A rest from before counts for nothing.
    book.rests(true, 100)
    book.rests(false, 900)
    if order == "before" { breaks(999) }
    book.rests(true, 1000)
    if order == "while away" {
      breaks(1500)
      #expect(book.next([], must: ["a"], 1501.9).id == nil && book.next([], must: ["a"], 1502).id == "a", "the work in the background waits in real time")
    }
    if order == "after" { breaks(3400) }
    book.rests(false, 3400)
    // One second of it was over before the phone was put away.
    let left: TimeInterval = order == "before" ? 1 : 2
    #expect(book.next(["a"], must: [], 3400 + left - 0.1).id == nil, "the wait stands still, and it does not go away")
    #expect(book.next(["a"], must: [], 3400 + left + 0.01).id == "a")
  }

  // MARK: The app comes and goes

  /// The person leaves while the app still starts. Then nothing goes on for somebody who is not there.
  @Test func who_left_while_the_app_began_is_not_here() async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), gate = Gate()
    var stops = 0
    let front = Front(world.station, form, begin: { await gate.wait() }, stop: { stops += 1 })
    let comes = Task { await front.here() }
    await settled()
    #expect(world.station.mayAsk, "that somebody looks is known at once")
    await front.away()
    gate.release()
    await comes.value
    #expect(stops == 0 && !world.station.mayAsk && !front.active)
  }
  /// What the door is asked for waits for somebody who looks. They look, and leave again before it is done.
  @Test func a_line_hears_nothing_from_somebody_who_left() async throws {
    let world = try World(), before = world.server.answer, gate = Gate()
    world.door = "practice"
    try await world.station.openGuestShop()
    await settled()
    await world.station.look(false)
    await world.timers.pass(25, from: 0) { await self.settled() }
    world.door = "aws"
    world.server.answer = { call in
      if call.path == "door" { await gate.wait() }
      return try await before(call)
    }
    let looks = Task { await world.station.look(true) }
    await settled()
    await world.station.look(false)
    gate.release()
    await looks.value
    await settled()
    if world.sockets.last?.closed == 0 {
      world.snapshot()
      await settled()
      await world.timers.pass(12, from: 0) { await self.settled() }
      #expect(!world.sockets.last!.sent.contains { $0.contains("here") }, "the app is away, and the line says that somebody is here")
    }
    #expect(!world.station.mayAsk)
  }

  /// The system woke the app to send, and the person is back before that began. What the phone says about its signal counts for them.
  @Test(arguments: [false, true]) func who_is_back_hears_that_there_is_no_network(_ back: Bool) async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy))
    try await world.station.openGuestShop()
    world.snapshot()
    await world.station.setOffline(true)
    fillIn(form, "Maria")
    await form.save()
    await settled()
    await world.station.look(back)
    await world.station.sendWaiting()
    await settled()
    #expect(numbers(world, "add_job", "id").count == (back ? 0 : 1))
  }

  /// The last screen of a dead line is not what stands on the old computer now.
  @Test func the_old_screen_goes_with_its_line() async throws {
    let world = try World()
    try await world.station.openGuestShop()
    world.snapshot()
    let full = Recorded.event("screen-full").body
    world.say(full, 2)
    await settled()
    #expect(world.station.screen != nil && world.station.hasLine, "the control")
    world.sockets.last!.onClose?()
    await settled()
    #expect(world.station.mayShow && world.station.screen == nil && !world.station.hasLine)
    await world.timers.pass(1, from: 0) { await self.settled() }
    world.snapshot()
    await settled()
    #expect(world.station.screen == nil && world.sockets.last!.sent.contains { $0.contains("need_full_screen") }, "the next line brings it whole")
    world.say(full, 2)
    await settled()
    #expect(world.station.screen != nil)
  }
}
