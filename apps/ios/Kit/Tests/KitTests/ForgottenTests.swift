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
  /// A question went out before the person said it, and its "no such number" comes too late to count.
  @Test func no_such_number_to_a_question_from_before_the_person_said_yes_is_late() {
    var book = Book(shopId: "a", rights: 1)
    let day = Date(timeIntervalSince1970: 0)
    book.lineOpens()
    book.picture([Hint(id: "x", kind: .add, state: .waiting, version: 7)], rights: 1, 0, day)
    _ = book.answer(book.ask("x", 1, day), nil, proves: false, 1)
    #expect(book.facts("x")?.gone == true)
    let old = book.ask("x", 2, day)
    book.forgets("x")
    book.hint(Hint(id: "x", kind: .add, state: .waiting, version: 1), 3, day)
    #expect(book.answer(old, nil, proves: false, 4) == .late)
    #expect(book.word("x") == .state(.waiting) && book.facts("x")?.version == 1)
  }
  /// A book that heard of this entry, and then that there is no such number.
  private func lost() -> Book {
    var book = Book(shopId: "a", rights: 1)
    book.lineOpens()
    book.picture([Hint(id: "x", kind: .add, state: .waiting, version: 7)], rights: 1, 0, .distantPast)
    _ = book.answer(book.ask("x", 1, .distantPast), nil, proves: false, 1)
    return book
  }
  /// Only "no such number" draws the line (rule 18). What was asked after it and before the yes can be true, so it counts as a late word.
  @Test func a_true_answer_from_between_no_such_number_and_the_yes_is_not_lost() {
    var book = lost()
    let one = book.ask("x", 2, .distantPast), two = book.ask("x", 2, .distantPast)
    book.forgets("x")
    #expect(book.answer(one, nil, proves: false, 3) == .nothing)
    #expect(book.next([], must: ["x"], 3).id == "x", "nobody waits for the old question")
    _ = book.answer(two, JobInSnapshot(id: "x", kind: .add, state: .saved, stateVersion: 4, queuePosition: nil, reason: nil, receipt: nil), proves: true, 4)
    #expect(book.facts("x")?.state == .saved && book.facts("x")?.version == 4 && book.facts("x")?.proven == nil, "a word, and no proof")
    #expect(book.next(["x"], must: [], 4).id == "x")
  }
  /// The first send was slow, and the shop took it after it had said "no such number". So the old answer is a reason for one question.
  @Test(arguments: [true, false]) func after_an_old_answer_the_shop_is_asked_once_how_it_stands(_ there: Bool) {
    var book = once()
    #expect(book.facts("x")?.gone == true && book.word("x") == .couldNotTell)
    #expect(book.next(["x"], must: [], 1).id == "x")
    var now = there ? JobInSnapshot(id: "x", kind: .add, state: .waiting, stateVersion: 1, queuePosition: nil, reason: nil, receipt: nil) : nil
    now?.rights = 1
    _ = book.answer(book.ask("x", 2, .distantPast), now, proves: false, 2)
    #expect(book.word("x") == (there ? .state(.waiting) : .couldNotTell))
    #expect(book.next(["x"], must: [], 2).id == nil, "one question")
    book.had("x", 2, .distantPast)
    #expect(book.facts("x")?.gone == !there, "the shop has it again, so nothing changes")
    #expect(book.next(["x"], must: [], 2).id == (there ? nil : "x"), "one more for the next old answer")
  }
  /// A book in which an old answer came after "no such number".
  private func once() -> Book {
    var book = Book(shopId: "a", rights: 1)
    book.lineOpens()
    book.picture([], rights: 1, 0, .distantPast)
    _ = book.answer(book.ask("x", 1, .distantPast), nil, proves: false, 1)
    book.had("x", 1, .distantPast)
    return book
  }
  /// The question after an old answer gets no answer itself. Then it waits like every other one.
  @Test func the_question_after_an_old_answer_waits_when_nobody_answers_it() {
    var book = once(), now = 1.0
    for wait in [0.5, 1, 2] {
      _ = book.fails(book.ask("x", now, .distantPast), now)
      #expect(book.next(["x"], must: [], now + wait - 0.01).id == nil, "no loop")
      now += wait
      #expect(book.next(["x"], must: [], now).id == "x")
    }
  }
  /// The person says yes while that question is out. Its answer is an old one for the new send: a null counts for nothing, and a job proves nothing.
  @Test(arguments: [true, false]) func the_answer_to_that_question_after_the_yes_is_an_old_one(_ there: Bool) {
    var book = once()
    let asked = book.ask("x", 1, .distantPast)
    book.forgets("x")
    book.hint(Hint(id: "x", kind: .add, state: .waiting, version: 1), 2, .distantPast)
    var now = there ? JobInSnapshot(id: "x", kind: .add, state: .saved, stateVersion: 4, queuePosition: nil, reason: nil, receipt: nil) : nil
    now?.rights = 1
    #expect(book.answer(asked, now, proves: true, 2) == .late)
    #expect(book.word("x") == (there ? .checking(again: false) : .state(.waiting)) && book.facts("x")?.proven == nil && book.facts("x")?.gone == false)
    #expect(book.next(["x"], must: [], 2).id == "x", "so the shop is asked again")
  }
  /// A message that was on its way on the line before "no such number". The line cannot tell, so it is a word, and the shop is asked again.
  @Test func an_old_message_on_the_line_never_says_saved() {
    var book = lost()
    book.hint(Hint(id: "x", kind: .add, state: .saved, version: 8), 2, .distantPast)
    #expect(book.word("x") == .checking(again: false) && book.next(["x"], must: [], 2).id == "x")
    _ = book.answer(book.ask("x", 2, .distantPast), nil, proves: false, 3)
    #expect(book.facts("x")?.gone == true)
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
  /// The first question is given up, the next one hears that there is no such job, and then the answer to the first one comes. It is from
  /// before, so it says nothing but that the shop had the entry (rule 18).
  @Test(arguments: [JobState.waiting, .typing, .saved]) func a_very_late_answer_about_a_forgotten_entry_gives_no_state(_ old: JobState) async throws {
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
    await quiet(world, 60, &seq)
    #expect(numbers(world, "read_job", "job_id").count == before + 3, "it is a reason for exactly one question")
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
    // The first two calls have to be on their way before time goes by. On a busy computer that takes a while.
    await until { numbers(world, "add_job", "id").count == 1 }
    await settled()
    var seq = 1
    for _ in 0..<9 where numbers(world, "add_job", "id").count < 2 || world.station.state(world.station.mine[0].id) != .waiting { await quiet(world, 10, &seq) }
    let id = try #require(world.station.mine.first?.id)
    #expect(first.isEmpty && numbers(world, "add_job", "id") == [id, id], "the control: it went again by itself")
    #expect(world.station.state(id) == .waiting && world.station.book.facts(id)?.version == 1 && world.station.book.rights == 1, "the control")
    gate.release()
    await until { world.station.book.rights == 2 }
    await settled()
    #expect(world.station.state(id) == .waiting && world.station.book.facts(id)?.version == 1)
    #expect(world.station.book.rights == 2, "its rights count")
    never.release()
  }
  /// The same, but what the phone sends by itself never arrives. The old answer says nothing about the state, and still the shop once had the
  /// entry, so it can be in the book. From then on the person is asked before it goes again (rule 18).
  @Test(arguments: ["read_job", "add_job"], [JobState.waiting, .saved, .undone]) func after_an_answer_from_before_no_such_number_the_person_is_asked(_ call: String, _ old: JobState) async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), gate = Gate(), never = Gate(), usual = world.server.answer
    try await world.station.openGuestShop()
    world.snapshot()
    var first: Set = ["read_job", "add_job"]
    world.server.answer = { asked in
      guard first.remove(asked.path) != nil else {
        if asked.path == "add_job" { throw URLError(.timedOut) }
        return try await usual(asked)
      }
      let id = try #require(world.station.mine.first?.id)
      await (asked.path == call ? gate : never).wait()
      var said = world.saved(id)
      if old != .saved { (said.state, said.receipt) = (old, nil) }
      said.stateVersion = 3
      return (json(said, rights: 2), 200)
    }
    fillIn(form, "Maria")
    Task { await form.save() }
    await until { numbers(world, "add_job", "id").count == 1 }
    await settled()
    var seq = 1
    for _ in 0..<9 where numbers(world, "add_job", "id").count < 2 { await quiet(world, 10, &seq) }
    let id = try #require(world.station.mine.first?.id)
    #expect(first.isEmpty && numbers(world, "add_job", "id").count > 1, "the control: it goes again by itself")
    #expect(world.station.book.facts(id)?.version ?? 0 == 0 && !world.station.isForgotten(id), "the control: nobody heard of it")
    gate.release()
    await until { world.station.book.rights == 2 }
    await settled()
    let before = numbers(world, "add_job", "id").count, facts = world.station.book.facts(id)
    #expect(world.station.isForgotten(id), "the shop once had it")
    #expect(facts?.version == 0 && facts?.state == nil && facts?.proven == nil, "no state and no proof")
    seq += 1
    world.snapshot(seq)
    await quiet(world, 120, &seq)
    #expect(numbers(world, "add_job", "id").count == before, "it never goes by itself")
    #expect(world.station.said(id).status.name == .unsure)
    await form.show(id)
    await form.ask()
    #expect(form.mayDouble, "the person is asked")
    world.server.answer = usual
    await form.typeTwice(id)
    await until { world.station.book.facts(id)?.version == 1 }
    #expect(world.station.book.facts(id)?.version == 1, "the person said yes")
    never.release()
  }
  /// Two old answers, and the person says yes after the first one. The second one says too that the shop had it, so the person
  /// is asked again.
  @Test(arguments: ["read_job", "add_job"]) func an_old_answer_from_before_the_yes_asks_the_person_again(_ one: String) async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), gates = ["read_job": Gate(), "add_job": Gate()], usual = world.server.answer
    try await world.station.openGuestShop()
    world.snapshot()
    var first: Set = ["read_job", "add_job"], back = 0
    world.server.answer = { asked in
      guard first.remove(asked.path) != nil else {
        if asked.path == "add_job" { throw URLError(.timedOut) }
        return try await usual(asked)
      }
      let id = try #require(world.station.mine.first?.id)
      await gates[asked.path]?.wait()
      back += 1
      return (json(JobInSnapshot(id: id, kind: .add, state: .typing, stateVersion: 2, queuePosition: nil, reason: nil, receipt: nil)), 200)
    }
    fillIn(form, "Maria")
    Task { await form.save() }
    await until { numbers(world, "add_job", "id").count == 1 }
    await settled()
    var seq = 1
    for _ in 0..<9 where numbers(world, "add_job", "id").count < 2 { await quiet(world, 10, &seq) }
    let id = try #require(world.station.mine.first?.id)
    gates[one]?.release()
    await until { world.station.isForgotten(id) }
    #expect(world.station.isForgotten(id) && back == 1, "the control")
    try await world.station.sendAgain(id)
    await settled()
    #expect(!world.station.isForgotten(id), "the control: the person said yes")
    let before = numbers(world, "add_job", "id").count
    for gate in gates.values { gate.release() }
    await until { back == 2 }
    await until { world.station.isForgotten(id) }
    #expect(world.station.isForgotten(id), "the person is asked again")
    await quiet(world, 120, &seq)
    #expect(numbers(world, "add_job", "id").count == before && world.station.said(id).status.name == .unsure, "and it does not go by itself")
  }
  /// An old answer is a reason for exactly one question. And when the shop loses the entry again after the yes, the person is asked again.
  @Test func an_old_answer_asks_the_shop_once_and_a_second_loss_asks_the_person_again() async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), usual = world.server.answer
    var hold: Gate? = Gate()
    let first = hold
    try await world.station.openGuestShop()
    world.snapshot()
    world.server.answer = { asked in
      guard asked.path == "add_job" else { return try await usual(asked) }
      guard let gate = hold else { throw URLError(.timedOut) }
      hold = nil
      let id = try #require(world.station.mine.first?.id)
      await gate.wait()
      return (json(JobInSnapshot(id: id, kind: .add, state: .typing, stateVersion: 2, queuePosition: nil, reason: nil, receipt: nil)), 200)
    }
    fillIn(form, "Maria")
    Task { await form.save() }
    await until { numbers(world, "add_job", "id").count == 1 }
    await settled()
    var seq = 1
    for _ in 0..<9 where numbers(world, "add_job", "id").count < 2 { await quiet(world, 10, &seq) }
    let id = try #require(world.station.mine.first?.id)
    var asked = world.server.calls.filter { $0.path == "read_job" }.count
    first?.release()
    await until { world.station.isForgotten(id) }
    await quiet(world, 120, &seq)
    #expect(world.server.calls.filter { $0.path == "read_job" }.count == asked + 1, "one question")
    #expect(world.station.isForgotten(id), "and its null leaves it with the person")

    let second = Gate()
    hold = second
    try await world.station.sendAgain(id)
    await until { hold == nil }
    let sends = numbers(world, "add_job", "id").count
    for _ in 0..<9 where numbers(world, "add_job", "id").count == sends { await quiet(world, 10, &seq) }
    #expect(numbers(world, "add_job", "id").count > sends && !world.station.isForgotten(id), "the control: no such number after the yes, so it goes by itself")
    asked = world.server.calls.filter { $0.path == "read_job" }.count
    let went = numbers(world, "add_job", "id").count
    // To open the row is no yes.
    await form.show(id)
    second.release()
    await until { world.station.isForgotten(id) }
    #expect(world.station.isForgotten(id), "the shop had it after the yes too, so the person is asked again")
    await quiet(world, 120, &seq)
    #expect(world.server.calls.filter { $0.path == "read_job" }.count == asked + 1, "one question")
    #expect(numbers(world, "add_job", "id").count == went && world.station.said(id).status.name == .unsure, "and nothing goes by itself")
  }
  /// The send after the yes is still on its way when an old answer comes. Nobody can tell until that send is answered, and then the true state
  /// stands there, also when the shop said "no such number" once more in between.
  @Test(arguments: [true, false]) func an_old_answer_while_the_send_after_the_yes_is_on_its_way(_ between: Bool) async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), usual = world.server.answer
    let old = ["read_job": Gate(), "add_job": Gate()], yes = Gate(), slow = Gate()
    try await world.station.openGuestShop()
    world.snapshot()
    var first: Set = ["read_job", "add_job"]
    world.server.answer = { asked in
      guard old[asked.path] != nil else { return try await usual(asked) }
      let id = try #require(world.station.mine.first?.id)
      if first.remove(asked.path) != nil {
        await old[asked.path]?.wait()
        return (json(JobInSnapshot(id: id, kind: .add, state: .saved, stateVersion: 4, queuePosition: nil, reason: nil, receipt: nil)), 200)
      }
      if asked.path == "add_job" { throw URLError(.timedOut) }
      return try await usual(asked)
    }
    fillIn(form, "Maria")
    Task { await form.save() }
    await until { numbers(world, "add_job", "id").count == 1 }
    await settled()
    var seq = 1
    for _ in 0..<9 where numbers(world, "add_job", "id").count < 2 { await quiet(world, 10, &seq) }
    let id = try #require(world.station.mine.first?.id)
    old["read_job"]?.release()
    await until { world.station.isForgotten(id) }
    await quiet(world, 1, &seq)
    #expect(world.station.isForgotten(id), "the control")
    let taken = json(JobInSnapshot(id: id, kind: .add, state: .waiting, stateVersion: 1, queuePosition: 0, reason: nil, receipt: nil))
    world.server.answer = { asked in
      guard old[asked.path] != nil, asked.path == "add_job" || !between else { return try await usual(asked) }
      await (asked.path == "add_job" ? yes : slow).wait()
      return (taken, 200)
    }
    let sends = numbers(world, "add_job", "id").count
    try await world.station.sendAgain(id)
    await until { numbers(world, "add_job", "id").count == sends + 1 }
    #expect(numbers(world, "add_job", "id").count == sends + 1, "it goes at once, also when the last try failed a moment ago")
    #expect(!world.station.isForgotten(id), "the control: the person said yes")
    old["add_job"]?.release()
    await until { world.station.isForgotten(id) }
    await settled()
    #expect(world.station.isForgotten(id) && world.station.said(id).status.name == .unsure, "nobody can tell")
    world.server.answer = { old[$0.path] == nil ? try await usual($0) : (taken, 200) }
    yes.release()
    slow.release()
    await until { world.station.state(id) == .waiting }
    await quiet(world, 20, &seq)
    #expect(world.station.state(id) == .waiting && !world.station.isForgotten(id) && world.station.said(id).status.name == .waiting, "the true state")
    #expect(numbers(world, "add_job", "id").count == sends + 1, "it went out no more")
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
  /// A question about a forgotten entry is on its way, the person sends the entry again, and then the shop answers that question. The
  /// question is from after "no such number", so its job is a true word, only a late one (rule 18). And a no is about the person or the shop, and so are higher rights (rules 14 and 15). again = false is the control.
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
    if again, status != 410 { #expect(world.station.book.facts(id)?.version == (status == 200 ? 9 : 1), "its job counts as a word") }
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
    await until { world.station.book.rights == 2 }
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
