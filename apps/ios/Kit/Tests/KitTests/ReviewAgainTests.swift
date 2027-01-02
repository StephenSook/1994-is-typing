// Written by the second review of the iPhone app. Faults of the repairs, each in its exact order.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct ReviewAgainTests {
  private func rest() async { for _ in 0..<30 { try? await Task.sleep(for: .milliseconds(1)) } }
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
  final class Box { var on = false, mute = false }

  /// Rule 15: a no counts also when it is late. A question about the entry is on its way, the shop forgets the entry, the person sends it
  /// once more, and then the old question brings a no. again = false is the control: the entry does not go once more.
  @Test(arguments: [403, 410], [false, true]) func a_late_no_to_a_question_from_the_life_before(_ status: Int, _ again: Bool) async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), before = world.server.answer, gate = Gate(), slow = Box()
    world.server.answer = { call in
      if slow.on, call.path == "read_job" { slow.on = false; await gate.wait(); return (Data("{}".utf8), status) }
      if slow.mute { throw URLError(.timedOut) }
      return try await before(call)
    }
    try await world.station.openGuestShop()
    world.snapshot()
    fillIn(form, "Maria")
    await form.save()
    await rest()
    let id = try #require(form.shown)
    // A picture leaves the entry out, and the question about it hangs.
    world.jobs[id] = nil
    slow.on = true
    world.snapshot(2)
    await rest()
    #expect(!slow.on, "the question hangs")
    // After 25 seconds the next question brings the null.
    for _ in 0..<5 { await pass(world, 5.5); world.snapshot(world.station.page!.seq + 1); await rest() }
    #expect(world.station.isForgotten(id), "the shop forgot it")
    if again { await form.ask(); await rest(); if form.mayDouble { await form.typeTwice(id); await rest() } }
    #expect(world.station.mayShow, "the control")
    slow.mute = true
    gate.release()
    await rest()
    print("AGAIN late \(status), again \(again): mayShow \(world.station.mayShow) link \(world.station.link)")
    #expect(!world.station.mayShow, "the late \(status) hid nothing")
    if status == 410 { #expect(world.station.link == .ended) }
  }

  /// The shop typed the entry while this phone did not look, and then lost it. The phone only ever heard "waiting".
  @Test func a_forgotten_entry_that_may_be_typed_asks_first() async throws {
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
    let sends = { world.server.paths.filter { $0 == "add_job" }.count }, first = sends()
    await form.ask()
    await rest()
    print("AGAIN forgotten after waiting: asked first \(form.mayDouble), sends \(first) then \(sends())")
    #expect(form.mayDouble && sends() == first, "it went out again and nobody was asked whether it may be typed twice")
  }

  /// Rule 12: nothing of a dead line stands as the present.
  @Test func the_old_screen_goes_with_every_end_of_its_line() async throws {
    for end in ["close", "silent", "sleep"] {
      let world = try World()
      try await world.station.openGuestShop()
      world.snapshot()
      guard case .full(let full) = Recorded.event("screen-full").body else { Issue.record("no full screen in the recording"); return }
      world.say(.full(full), 2)
      await rest()
      let stood = world.station.screen != nil
      switch end {
      case "close": world.sockets.last!.onClose?()
      case "silent": await pass(world, 26)
      default:
        await world.station.look(false)
        world.timers.now += 26
        world.station.wakes()
      }
      await rest()
      print("AGAIN screen, \(end): stood \(stood), stands \(world.station.screen != nil)")
      #expect(stood && world.station.screen == nil, "\(end)")
    }
  }

  /// The own list: what may leave it, and what not.
  @Test(arguments: [JobState.waiting, .refused, .set_aside, .unsure, .conflict]) func an_entry_with_something_to_do_stays(_ state: JobState) async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy), now: world.timers.clock.now)
    try await world.station.openGuestShop()
    world.snapshot()
    fillIn(form, "Maria")
    await form.save()
    await rest()
    let id = try #require(form.shown)
    if state != .waiting { world.snapshot(2, [JobInSnapshot(id: id, kind: .add, state: state, stateVersion: 2, queuePosition: nil, reason: nil, receipt: nil)]); await rest() }
    for i in 0..<45 {
      world.timers.now += 0.1
      form.another(); fillIn(form, "Other \(i)"); await form.save()
      await until { world.jobs.count == i + 2 }
    }
    await rest()
    #expect(world.station.mine.contains { $0.id == id }, "\(state)")
  }

  /// The person leaves and comes back while the words are still being kept, as often as they like.
  @Test func away_and_here_in_every_order_end_with_the_truth() async throws {
    for last in [true, false] {
      let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), gate = Gate(), before = world.server.answer
      world.server.answer = { call in if call.path == "open_guest_shop" { await gate.wait() }; return try await before(call) }
      await world.station.begin()
      let front = Front(world.station, form, active: true)
      await front.here()
      Task { await form.openShop() }
      await rest()
      for now in [false, true, false, true, false] + (last ? [true] : []) { Task { if now { await front.here() } else { await front.away() } }; await rest() }
      gate.release()
      await rest()
      #expect(front.active == last && world.station.mayAsk == last, "last \(last)")
    }
  }

  /// This person was taken out of the shop. The shop refuses the entry, and at the same moment the door says no as well. The no of the door makes a
  /// new turn, and the list that is being read from the disk just then is thrown away. So the phone never learns that the entry was refused.
  /// `status` of the door: 500 is the control, because it makes no new turn.
  @Test(arguments: [403, 500]) func the_entry_is_refused_and_the_door_says_no_at_the_same_moment(_ status: Int) async throws {
    var said: [String: Int] = [:], healed = 0
    for late in 0..<60 {
      let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), before = world.server.answer, door = Gate(), slow = Box()
      world.server.answer = { call in
        if slow.on, call.path == "door" { slow.on = false; await door.wait(); return (Data("{}".utf8), status) }
        if call.path == "add_job" {
          Task { for _ in 0..<late { await Task.yield() }; door.release() }
          return (Data("{}".utf8), 403)
        }
        return try await before(call)
      }
      try await world.station.openGuestShop()
      world.snapshot()
      await rest()
      slow.on = true
      world.sockets.last!.onClose?()
      await pass(world, 1)
      #expect(!slow.on, "the door hangs")
      fillIn(form, "Maria")
      await form.save()
      let id = try #require(form.shown)
      await rest()
      for _ in 0..<4 { await pass(world, 10) }
      let now = world.station.said(id), word = "\(now.status.name) asks \(now.asks)"
      said[word, default: 0] += 1
      if now.status.name == .unsure {
        let kept = try await world.station.storage.failed(shop: world.guest.shopId)
        #expect(kept.count == 1, "the disk knows that it was refused")
        // Any other entry makes the phone read its list again.
        form.another(); fillIn(form, "Jose"); await form.save(); await rest()
        if world.station.said(id).status.name == .dropped { healed += 1 }
      }
    }
    print("AGAIN refused while the door says \(status): \(said), right after the next entry: \(healed)")
    #expect(said.keys.allSatisfy { $0.hasPrefix("dropped") }, "\(said)")
  }
}
