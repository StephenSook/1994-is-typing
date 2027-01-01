// What may say that this person still sees the shop's values: only the newest no of the shop counts, and only a line and a question that began
// after it, in the same session. The same cases as apps/android/core/src/test/kotlin/typing1994/logic/ConfirmTest.kt.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct ConfirmTests {
  /// What the server says, and the test can change it.
  final class Said {
    var text: String
    init(_ text: String) { self.text = text }
  }
  /// The shop says no to a search. Then only what begins after that confirms anything.
  private func refuse(_ world: World) async {
    let before = world.server.answer
    world.server.answer = { call in if call.path == "find_records" { (Data("{}".utf8), 403) } else { try await before(call) } }
    _ = try? await world.station.find("customer", "ann")
    world.server.answer = before
  }
  private func picture(_ world: World, rights: Int, seq: Int = 1) {
    world.say(.snapshot(.init(headRev: 41, eventNo: 100 + seq, rightsVersion: rights, power: .on, paused: false, jobs: [])), seq)
  }
  private func nextLine(_ world: World) async {
    let lines = world.sockets.count
    await world.timers.pass(2, from: 0) { for _ in 0..<60 { await Task.yield() } }
    await until { world.sockets.count > lines }
  }

  @Test func a_picture_with_lower_rights_confirms_nothing_and_its_line_is_given_up() async throws {
    let world = try World()
    try await world.station.openGuestShop()
    picture(world, rights: 2)
    #expect(world.station.mayShow)
    await refuse(world)
    #expect(!world.station.mayShow)
    await nextLine(world)
    picture(world, rights: 1)
    #expect(!world.station.mayShow && world.sockets.last!.closed > 0)
    await nextLine(world)
    picture(world, rights: 2)
    #expect(world.station.mayShow)
  }

  @Test(arguments: [200, 403]) func an_answer_from_the_session_before_says_nothing_in_the_same_shop(status: Int) async throws {
    let world = try World(), gate = Gate(), second = Gate(), before = world.server.answer, shop = world.guest.shopId, id = newNumber()
    try await world.station.openGuestShop()
    world.snapshot()
    world.server.answer = { call in
      switch call.path {
      case "read_job":
        if world.server.paths.filter({ $0 == "read_job" }).count > 1 { await second.wait(); throw URLError(.notConnectedToInternet) }
        await gate.wait()
        return status == 200 ? (json(JobInSnapshot(id: id, kind: .add, state: .typing, stateVersion: 3), shop: shop), 200) : (Data("{}".utf8), status)
      case "join_guest_shop": return (json(GuestShop(shopId: shop, guestCredential: "another-person-of-this-test-1994", endsAt: world.guest.endsAt)), 200)
      default: return try await before(call)
      }
    }
    Task { try? await world.station.read(id) }
    await until { world.server.paths.contains("read_job") }
    try await world.station.join("s" + newNumber())
    #expect(!world.station.mayShow, "nobody confirmed anything for the person who is here now")
    // The one who is here now asks too. Its question must not get the number, and so the answer, of the one before.
    Task { try? await world.station.read(newNumber()) }
    await until { world.server.paths.filter { $0 == "read_job" }.count == 2 }
    if status == 403 { world.snapshot() }
    let lines = world.sockets.count
    gate.release()
    for _ in 0..<200 { await Task.yield() }
    #expect(world.station.mayShow == (status == 403) && world.station.job(id) == nil && world.sockets.count == lines && world.sockets.last!.closed == 0)
    second.release()
  }

  @Test func a_line_whose_door_was_asked_before_the_no_is_not_opened() async throws {
    let world = try World(), gate = Gate(), before = world.server.answer
    world.server.answer = { call in
      if call.path == "door" { await gate.wait() }
      return try await before(call)
    }
    Task { try? await world.station.openGuestShop() }
    await until { world.server.paths.contains("door") }
    await refuse(world)
    world.server.answer = before
    gate.release()
    for _ in 0..<200 { await Task.yield() }
    #expect(world.sockets.isEmpty && !world.station.mayShow)
    await nextLine(world)
    world.snapshot()
    #expect(world.station.mayShow)
  }

  /// A line that still runs can bring the screen again after the right to see it was over.
  @Test func the_old_screen_is_there_only_while_the_right_is_confirmed() async throws {
    let world = try World()
    try await world.station.openGuestShop()
    world.snapshot()
    guard case .full(let full) = Recorded.event("screen-full").body else { Issue.record("no full screen in the recording"); return }
    world.say(.full(full), 2)
    #expect(world.station.screen != nil)
    world.timers.now += Times.hideValuesAfter + 1
    world.station.lookAtRight()
    #expect(world.station.screen == nil && !world.station.mayShow)
  }

  /// The door says that this person sees something else now. No picture said so yet, and the next one can come before its screen.
  @Test(arguments: [("everything", "no_screen"), ("no_screen", "everything")]) func what_the_door_changes_takes_the_old_screen_away_for_good(first: String, then: String) async throws {
    let world = try World(), before = world.server.answer
    let sees = Said(first)
    world.server.answer = { call in
      guard call.path == "door", case .object(var door) = Recorded.value("requests/door-answer-aws") else { return try await before(call) }
      door["sees"] = .text(sees.text)
      return (json(JSON.object(door)), 200)
    }
    try await world.station.openGuestShop()
    world.snapshot()
    guard case .full(let full) = Recorded.event("screen-full").body else { Issue.record("no full screen in the recording"); return }
    world.say(.full(full), 2)
    #expect(world.station.screen != nil)
    sees.text = then
    world.sockets.last!.onClose?()
    await nextLine(world)
    world.snapshot(2)
    #expect(world.station.mayShow && world.station.screen == nil, "the picture confirms the right of now, and the screen is from before it")
  }

  /// The first number that anybody names can come from an answer. A picture that is older than that is as old as every other one.
  @Test(arguments: ["add_job", "read_job"]) func the_first_number_of_the_rights_holds_for_the_line_too(call: String) async throws {
    let world = try World(), before = world.server.answer, id = newNumber(), shop = world.guest.shopId
    world.server.answer = { said in
      if said.path == call { return (json(JobInSnapshot(id: id, kind: .add, state: .waiting, stateVersion: 1, queuePosition: 0), rights: 5, shop: shop), 200) }
      return try await before(said)
    }
    try await world.station.openGuestShop()
    if call == "read_job" { try await world.station.read(id) } else {
      try await world.station.post(Entry(id: id, formId: Form.sccvCustomer.id, formVersion: Form.sccvCustomer.version, values: ["name": "Ann"], send: allBoxes(["name": "ANN"]), at: world.timers.now))
      await until { world.station.book.rights == 5 }
    }
    #expect(world.station.book.rights == 5 && world.station.page?.rights == 5)
    let line = try #require(world.sockets.last)
    #expect(line.closed == 0, "it did not say anything yet, so nothing of it is old")
    world.timers.now += Times.hideValuesAfter + 1
    world.station.lookAtRight()
    picture(world, rights: 4)
    #expect(!world.station.mayShow && world.station.page?.needSnapshot == true && line.closed > 0)
  }

  /// The shop's own words about an entry are for the rights under which they were said.
  @Test func a_reason_that_was_said_under_lower_rights_is_neither_shown_nor_compared() async throws {
    let world = try World(), before = world.server.answer, id = newNumber(), shop = world.guest.shopId
    let reason = Said("the line of an old screen")
    world.server.answer = { said in
      guard said.path == "add_job" || said.path == "read_job" else { return try await before(said) }
      let job = JobInSnapshot(id: id, kind: .add, state: .refused, stateVersion: 3, reason: reason.text)
      return (json(job, rights: said.path == "add_job" ? 1 : 2, shop: shop), 200)
    }
    try await world.station.openGuestShop()
    picture(world, rights: 2)
    try await world.station.post(Entry(id: id, formId: Form.sccvCustomer.id, formVersion: Form.sccvCustomer.version, values: ["name": "Ann"], send: allBoxes(["name": "ANN"]), at: world.timers.now))
    await until { world.station.book.facts(id) != nil }
    #expect(world.station.book.facts(id)?.state == .refused && world.station.reason(id) == nil, "the state counts, and the words do not")
    reason.text = "another line of the new one"
    try await world.station.read(id)
    #expect(world.station.reason(id) == reason.text && world.station.state(id) == .refused, "two different words under two different rights are no two contents")
  }
}
