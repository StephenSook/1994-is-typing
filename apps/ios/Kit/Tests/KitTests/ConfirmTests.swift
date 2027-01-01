// What may say that this person still sees the shop's values: only the newest no of the shop counts, and only a line and a question that began
// after it, in the same session. The same cases as apps/android/app/src/test/kotlin/typing1994/ConfirmTest.kt.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct ConfirmTests {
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
    let world = try World(), gate = Gate(), before = world.server.answer, shop = world.guest.shopId, id = newNumber()
    try await world.station.openGuestShop()
    world.snapshot()
    world.server.answer = { call in
      switch call.path {
      case "read_job":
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
    if status == 403 { world.snapshot() }
    let lines = world.sockets.count
    gate.release()
    for _ in 0..<200 { await Task.yield() }
    #expect(world.station.mayShow == (status == 403) && world.station.job(id) == nil && world.sockets.count == lines && world.sockets.last!.closed == 0)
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
}
