// Aimed tests of an independent reviewer, third reading: the roads on which a forgotten entry could go again without a yes (rule 18).
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct ReviewLastTests {
  private func rest() async { for _ in 0..<30 { try? await Task.sleep(for: .milliseconds(1)) } }
  private func adds(_ world: World) -> [String] {
    world.server.calls.filter { $0.path == "add_job" }.compactMap { call in
      guard case .object(let body) = call.body, case .object(let job)? = body["job"], case .text(let id)? = job["id"] else { return nil }
      return id
    }
  }
  private func forgotten() async throws -> (World, FormModel, String) {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy))
    try await world.station.openGuestShop()
    world.snapshot()
    fillIn(form, "Maria")
    await form.save()
    await rest()
    let id = try #require(form.shown)
    world.jobs[id] = nil
    world.snapshot(2)
    await rest()
    #expect(world.station.isForgotten(id) && adds(world) == [id], "the control")
    return (world, form, id)
  }

  /// Everything that a person or the phone does without a yes.
  @Test(arguments: [false, true]) func no_road_without_a_yes(_ full: Bool) async throws {
    let (world, form, id) = try await forgotten()
    if full { await world.station.storage.full(true) }
    func still(_ road: String) { #expect(adds(world) == [id], "\(road), full \(full)") }
    await form.show(id); world.station.shows(entry: id); world.station.shows(row: id, true); await rest(); still("opening a row")
    await form.ask(); await rest(); still("looking again"); form.mayDouble = false
    await form.ask(); await form.tryAgain(); await rest(); still("try again twice"); form.mayDouble = false
    await world.station.setOffline(true); await world.station.setOffline(false); await rest(); still("no network and back")
    world.sockets.last!.onClose?(); await rest(); await world.station.again(); await rest(); world.snapshot(); await rest(); still("the line is back")
    let screen = Front(world.station, form, active: true)
    await screen.away(); await world.station.sendWaiting(); await rest(); still("sent in the background")
    await screen.here(); await rest(); still("here again")
    try await world.station.openEntries(); await rest(); still("the line on the phone opened again")
    await world.timers.pass(120, from: 0, rest: rest); still("two minutes")
    // A second one on the same file.
    let first = world.station!
    try world.restart(); await world.station.begin(); await rest(); world.snapshot(3); await rest(); still("a second station")
    let second = FormModel(world.station, reader: Reader(order: .dmy))
    await second.show(id); await rest(); await world.station.sendWaiting(); await rest(); await world.station.sendAgain(); await rest(); still("the second one sends")
    await first.sendWaiting(); await rest(); still("the first one sends")
    await world.station.storage.full(false); await first.storage.full(false)
    await second.ask(); await rest()
    #expect(second.mayDouble)
    await second.typeTwice(id); await rest()
    #expect(adds(world) == [id, id], "the control: with a yes it goes")
  }

  /// The disk is full from the moment when the entry went out. The line says what became of it, the shop forgets it, the phone is killed.
  @Test(arguments: [JobState.waiting, .saved], ["from the send", "from the forgetting", "never"]) func full_and_then_killed(_ state: JobState, _ when: String) async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), before = world.server.answer
    var first = true
    world.server.answer = { call in
      let answer = try await before(call)
      if call.path == "add_job", first { first = false; if when == "from the send" { await world.station.storage.full(true) }; throw URLError(.networkConnectionLost) }
      return answer
    }
    try await world.station.openGuestShop()
    world.snapshot()
    fillIn(form, "Maria")
    await form.save()
    await rest()
    let id = try #require(form.shown)
    var job = state == .saved ? world.saved(id) : world.jobs[id]!
    job.stateVersion = 4
    world.say(.job(.init(headRev: 42, job: job)), 2)
    world.jobs[id] = job
    await rest()
    if when == "from the forgetting" { await world.station.storage.full(true) }
    world.jobs[id] = nil
    world.snapshot(3)
    await rest()
    for _ in 0..<4 where !world.station.isForgotten(id) { await world.timers.pass(6, from: 0, rest: rest); world.snapshot(world.station.page!.seq + 1); await rest() }
    let sent = adds(world).count
    #expect(world.station.isForgotten(id), "the control")
    world.station = nil
    world.timers.all = []
    try world.restart()
    await world.station.begin()
    await rest()
    world.snapshot(1)
    world.station.shows(entry: id)
    await rest()
    for _ in 0..<6 { await world.timers.pass(6, from: 0, rest: rest); world.snapshot(world.station.page!.seq + 1); await rest() }
    #expect(adds(world).count == sent, "nobody said yes")
    #expect(world.station.isForgotten(id))
    // Whoever deletes everything reads of one that got no answer. The others had one before.
    #expect(try await world.station.atStake() == (when == "from the send" ? Stake(unknown: 1) : Stake()))
  }

  /// An entry that waits beside the line (the disk failed once) is changed in the same moment in which the app looks again.
  @Test func a_changed_entry_beside_the_line_goes_once() async throws {
    var both = 0, tries = 0, orders = 0
    for statement in 0..<40 {
      for yields in [0, 1, 2, 3, 4, 6, 8, 12, 20] {
        let world = try World(), station = world.station!, id = newNumber(), other = newNumber()
        try await station.openGuestShop()
        world.snapshot()
        await rest()
        await station.storage.stumble(at: statement)
        let form = Form.sccvCustomer, send = allBoxes(["name": "MARIA", "postcode": "13010000", "state": "SP"]), send2 = allBoxes(["name": "MARIO", "postcode": "13010000", "state": "SP"])
        let kept: ()? = try? await station.post(Entry(id: id, formId: form.id, formVersion: form.version, values: ["name": "Maria"], send: send, at: world.timers.now))
        await station.storage.stumble(at: nil)
        await rest()
        guard kept != nil, adds(world).isEmpty, try await station.storage.unsent().count == 1 else { break }
        orders += 1; tries += 1
        // Can the person change it at all now?
        let over = station.isSurelyOver(id)
        #expect(!over, "the disk failed once, so nobody knows that it is over")
        var next = Entry(id: other, formId: form.id, formVersion: form.version, values: ["name": "Mario"], send: send2, at: world.timers.now)
        next.replaces = id
        let look = Task { await station.sendAgain() }
        for _ in 0..<yields { await Task.yield() }
        try? await station.post(next)
        await look.value
        await rest()
        if Set(adds(world)) == [id, other] { both += 1 }
      }
    }
    #expect(orders > 0, "the control")
  }

  /// The line was opened before the shop forgot the entry, and its picture comes after the person sent it again. It shows the shop as it was.
  @Test func a_picture_of_before_says_nothing_about_the_one_that_went_again() async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy))
    try await world.station.openGuestShop()
    fillIn(form, "Maria")
    await form.save()
    await rest()
    let id = try #require(form.shown)
    world.jobs[id] = nil
    await form.ask()
    await rest()
    #expect(world.station.isForgotten(id), "the control")
    await form.ask()
    await form.typeTwice(id)
    await rest()
    #expect(adds(world) == [id, id] && world.station.state(id) == .waiting, "the control: it went again")
    let old = JobInSnapshot(id: id, kind: .add, state: .refused, stateVersion: 2, reason: "why")
    let new = world.jobs[id]
    // Said on the line only. Whoever asks the shop hears of the one that went again.
    world.say(.snapshot(.init(headRev: 41, eventNo: 101, power: .on, paused: false, jobs: [old])), 1)
    world.jobs[id] = new
    await rest()
    #expect(world.station.state(id) == .waiting, "asked for before that")
    #expect(!world.station.isSurelyOver(id), "so its words do not go twice")
    world.sockets.last!.onClose?()
    await rest()
    await world.station.again()
    await rest()
    world.snapshot(1, [old])
    await rest()
    #expect(world.station.state(id) == .refused, "the control: one that was asked for since counts")
  }

  /// The old answer comes while the yes is on its way out. Does it go out although the phone knows at that moment that it has to ask?
  @Test func an_old_answer_in_the_moment_of_the_send() async throws {
    var late = 0, asked = 0, went = 0
    for yields in 0..<140 {
      let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), before = world.server.answer, gate = Gate()
      let now = Now()
      world.server.answer = { call in
        if now.slow, call.path == "read_job" { now.slow = false; let old = try await before(call); await gate.wait(); return old }
        if call.path == "add_job", !now.id.isEmpty { now.known.append(world.station.isForgotten(now.id)) }
        return try await before(call)
      }
      try await world.station.openGuestShop()
      world.snapshot()
      fillIn(form, "Maria")
      await form.save()
      await rest()
      let id = try #require(form.shown)
      (now.id, now.slow) = (id, true)
      world.snapshot(2)
      await rest()
      world.jobs[id] = nil
      for _ in 0..<6 where !world.station.isForgotten(id) { Task { await world.timers.pass(5.5, from: 0, rest: {}) }; await rest(); world.snapshot(world.station.page!.seq + 1); await rest() }
      guard world.station.isForgotten(id) else { continue }
      asked += 1
      await form.ask()
      let yes = Task { await form.typeTwice(id) }
      for _ in 0..<yields { await Task.yield() }
      gate.release()
      await yes.value
      await rest()
      went += now.known.count
      if now.known.contains(true) { late += 1 }
    }
    #expect(asked > 0 && went > 0, "the control")
    #expect(late == 0, "it went out although the phone knew that it has to ask")
  }
}
@MainActor private final class Now { var slow = false, known: [Bool] = [], id = "" }
