// An entry that the shop took and that has no settled end when the phone leaves that shop: it stays in the list until the person deletes it, and
// it goes to no other shop. The same cases as apps/android/core/src/test/kotlin/typing1994/logic/LeftTest.kt.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct LeftTests {
  enum Road: CaseIterable { case newShop, invitation, invitationAfterTheEnd, endStartAndNewShop }
  nonisolated static let open: [JobState] = [.waiting, .typing, .checking, .unsure, .set_aside, .refused, .conflict]

  private func rest() async { for _ in 0..<20 { try? await Task.sleep(for: .milliseconds(1)) } }
  private func other(_ world: World, _ number: String = "0f0e0d0c-0b0a-4900-8807-060504030201") -> GuestShop {
    var other = world.guest
    (other.shopId, other.guestCredential) = (number, String(other.guestCredential.reversed()))
    return other
  }
  private func name(_ state: JobState) -> Status.Name {
    switch state { case .refused: .refused; case .conflict: .conflict; case .set_aside: .set_aside; default: .unsure }
  }

  /// The shop took the entry and said this of it.
  private func taken(_ state: JobState) async throws -> (World, String) {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy)), usual = world.server.answer
    world.server.answer = { call in call.path == "join_guest_shop" ? (json(world.guest), 200) : try await usual(call) }
    try await world.station.openGuestShop()
    world.snapshot()
    fillIn(form, "ANN")
    await form.save()
    await rest()
    let id = try #require(form.shown)
    if state != .waiting {
      let job = state == .saved ? world.saved(id) : JobInSnapshot(id: id, kind: .add, state: state, stateVersion: 4, queuePosition: nil, reason: nil, receipt: nil)
      world.snapshot(2, [job])
      await rest()
      try await world.station.read(id)
      await rest()
    }
    #expect(world.station.state(id) == state, "the control: the shop said it")
    return (world, id)
  }
  private func ends(_ world: World) async {
    let usual = world.server.answer
    world.server.answer = { $0.path == "door" ? (Data(), 410) : try await usual($0) }
    await world.station.again()
    await rest()
    world.server.answer = usual
    #expect(world.station.link == .ended, "the control")
  }
  private func newShop(_ world: World, _ shop: GuestShop) async throws {
    (world.guest, world.jobs) = (shop, [:])
    try await world.station.openGuestShop(losing: world.station.atStake(), takesDraft: false)
    await rest()
  }
  private func go(_ road: Road, _ world: World) async throws {
    let next = other(world)
    if road == .newShop || road == .invitationAfterTheEnd || road == .endStartAndNewShop { await ends(world) }
    if road == .endStartAndNewShop {
      try world.restart()
      await world.station.begin()
      await rest()
      await ends(world)
    }
    if road == .newShop || road == .endStartAndNewShop { try await newShop(world, next) } else {
      (world.guest, world.jobs) = (next, [:])
      try await world.station.join(String(repeating: "t", count: 24), losing: world.station.atStake())
      await rest()
    }
    #expect(world.station.shop?.shopId == next.shopId, "the control")
  }

  @Test(arguments: Road.allCases, open) func an_entry_that_the_shop_took_and_never_ended_stays_in_the_list(_ road: Road, _ state: JobState) async throws {
    let (world, id) = try await taken(state), first = world.guest.shopId
    try await go(road, world)
    let from = world.server.calls.count
    for start in 1...3 {
      let there = world.station.mine.first { $0.id == id }
      #expect(there?.shopId == first, "start \(start)")
      let said = world.station.said(id)
      #expect(said.status.name == name(state) && !said.asks && said.over, "start \(start): \(said)")
      #expect(Words.say(said, .sccv).more != Words.unsureHint, "nobody can look at the screen of that shop")
      #expect(try await world.station.atStake() == Stake(), "start \(start)")
      try world.restart()
      await world.station.begin()
      world.snapshot(start + 10)
      await world.timers.pass(120, from: 0, rest: rest)
    }
    #expect(world.server.paths.filter { $0 == "add_job" }.count == 1, "it went out once")
    let later = try world.server.calls.dropFirst(from).map { String(decoding: try JSONEncoder().encode($0.body), as: UTF8.self) }
    #expect(!later.isEmpty && !later.contains { $0.contains(id) }, "the next shop hears nothing of it")
  }

  @Test func it_stays_over_a_second_change_of_shop_too() async throws {
    let (world, id) = try await taken(.waiting)
    try await go(.newShop, world)
    await ends(world)
    try await newShop(world, other(world, "5d0c38a3-3f0f-4a0e-9d2f-0d3d5c7a1f22"))
    #expect(world.station.mine.map(\.id) == [id])
  }

  @Test(arguments: Road.allCases) func a_settled_one_leaves_the_list_with_its_shop(_ road: Road) async throws {
    for (state, noted, stays) in [(JobState.saved, nil, false), (.unsure, .there, false), (.unsure, .missing, true)] as [(JobState, Entry.Noted?, Bool)] {
      let (world, id) = try await taken(state)
      if let noted { try await world.station.note(noted, on: id) }
      try await go(road, world)
      #expect(world.station.mine.map(\.id) == (stays ? [id] : []), "\(state), \(String(describing: noted))")
    }
  }

  @Test(arguments: Road.allCases) func only_the_person_deletes_it_and_it_does_not_come_back(_ road: Road) async throws {
    let (world, id) = try await taken(.waiting)
    try await go(road, world)
    try await world.station.throwAway(id)
    #expect(world.station.mine.isEmpty)
    try world.restart()
    await world.station.begin()
    #expect(world.station.mine.isEmpty)
  }

  @Test func it_can_be_deleted_as_soon_as_the_shop_is_over_and_not_before() async throws {
    let (world, id) = try await taken(.waiting)
    try await world.station.throwAway(id)
    #expect(world.station.mine.map(\.id) == [id], "the shop still runs")
    await ends(world)
    #expect(world.station.said(id).status.name == .unsure)
    try await world.station.throwAway(id)
    #expect(world.station.mine.isEmpty)
  }

  @Test func whoever_deletes_everything_reads_that_it_has_no_answer() async throws {
    let (world, _) = try await taken(.waiting)
    await ends(world)
    #expect(try await world.station.atStake() == Stake(), "it stays when the phone leaves")
    #expect(try await world.station.everything() == Stake(unknown: 1))
    try await newShop(world, other(world))
    #expect(try await world.station.everything() == Stake(unknown: 1))
    await #expect(throws: WouldLose(stake: Stake(unknown: 1))) { try await world.station.deleteEverything(losing: Stake()) }
  }

  @Test func whoever_deletes_everything_reads_of_one_that_the_shop_refused_too() async throws {
    let (world, _) = try await taken(.refused)
    await ends(world)
    #expect(try await world.station.everything() == Stake(refused: 1))
  }

  /// Another person in the same shop must not ask about it, and it stays all the same.
  @Test func it_stays_when_another_person_goes_into_the_same_shop() async throws {
    let (world, id) = try await taken(.waiting)
    var same = world.guest
    same.guestCredential = String(same.guestCredential.reversed())
    (world.guest, world.jobs) = (same, [:])
    try await world.station.join(String(repeating: "t", count: 24))
    await rest()
    let from = world.server.calls.count
    world.snapshot(3)
    await rest()
    #expect(world.station.mine.map(\.id) == [id] && world.station.said(id).over && world.station.said(id).status.name == .unsure)
    #expect(!world.server.calls.dropFirst(from).contains { $0.path == "read_job" })
  }
}
