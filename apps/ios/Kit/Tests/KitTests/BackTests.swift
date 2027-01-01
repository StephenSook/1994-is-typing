// The phone comes back: from a place without a network, from eight minutes in a pocket, from a shop that said no or had no time. Nothing old may
// stand there as the present, and nothing may ask without an end or wait for ever. The same cases as
// apps/android/app/src/test/kotlin/typing1994/PersonTest.kt.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct BackTests {
  private func name(_ two: TrustTests.Two, _ id: String) -> Status.Name { two.station.said(id).status.name }
  private func isPlain(_ two: TrustTests.Two, _ id: String) -> Bool { name(two, id) == .saved && two.station.said(id).known == nil }
  private func asked(_ two: TrustTests.Two, _ path: String) -> Int { two.world.server.paths.count { $0 == path } }
  private func settled() async { for _ in 0..<200 { await Task.yield() } }
  private func passes(_ two: TrustTests.Two, _ seconds: TimeInterval) async { await two.world.timers.pass(seconds, from: 0) { await settled() } }

  /// A question from before the network went can have its answer after it came back. The shop can have taken the entry back in between.
  @Test func plain_saved_goes_with_the_network_and_only_a_new_question_brings_it_back() async throws {
    let two = try TrustTests.Two(), (_, id) = try await two.open()
    await two.taken(id)
    await two.proven(id)
    #expect(isPlain(two, id))
    let gate = Gate(), old = two.world.jobs[id]!
    two.instead["read_job"] = { _ in
      await gate.wait()
      return (json(old, rights: 1), 200)
    }
    let before = asked(two, "read_job")
    Task { try? await two.station.ask(id) }
    await until { asked(two, "read_job") > before }
    await two.station.setOffline(true)
    #expect(!isPlain(two, id) && name(two, id) == .saved, "with its time")
    two.instead["read_job"] = { _ in throw URLError(.timedOut) }
    await two.station.setOffline(false)
    gate.release()
    await settled()
    #expect(!isPlain(two, id), "an answer from before the network went")
    two.instead["read_job"] = nil
    await passes(two, 3)
    #expect(isPlain(two, id), "the way is open: a new question brings it back")
  }

  /// The timers sleep with the phone, and the clock goes on.
  @Test(arguments: [false, true]) func eight_minutes_in_a_pocket_leave_nothing_old_on_the_screen(_ buffered: Bool) async throws {
    let two = try TrustTests.Two(), (_, id) = try await two.open()
    await two.taken(id)
    await two.proven(id)
    #expect(isPlain(two, id) && two.station.mayShow)
    await two.station.look(false)
    let line = two.world.sockets.last!, lines = two.world.sockets.count
    two.world.timers.now += 480
    two.instead["read_job"] = { _ in throw URLError(.timedOut) }
    if buffered {
      // What lay on the line while the phone slept comes first, before anybody looks.
      line.say(LiveEvent(shopId: two.world.guest.shopId, fence: 7, seq: 3, body: .here))
      #expect(!two.station.mayShow && !isPlain(two, id), "a message of the old line brings nothing back")
    }
    // The app draws after this, and before anything that has to wait.
    two.station.wakes()
    #expect(!two.station.mayShow && !isPlain(two, id) && line.closed > 0)
    await two.station.look(true)
    await settled()
    if buffered { await passes(two, 2) }
    #expect(!two.station.mayShow && !isPlain(two, id) && two.world.sockets.count == lines + 1, "the next line is there, and it said nothing yet")
  }

  /// The record of a change is read again by itself. The shop says no to that, and the next picture brings the right back.
  @Test func a_no_to_the_record_of_a_change_makes_no_loop() async throws {
    let two = try TrustTests.Two()
    try await two.station.openGuestShop()
    two.instead["find_records"] = { _ in (json([Recorded.read(RecordRow.self, "shapes/record-row")]), 200) }
    two.world.snapshot()
    let form = FormModel(two.station, reader: Reader(order: .dmy))
    form.open(try #require(try await two.station.find("customer", "ann").first))
    two.instead["find_records"] = { _ in (Data("{}".utf8), 403) }
    let (searches, doors, lines) = (asked(two, "find_records"), asked(two, "door"), two.world.sockets.count)
    _ = try? await two.station.find("customer", "ann")
    #expect(form.bare && !two.station.mayShow)
    // Every new line has its picture at once, for thirty seconds.
    var pictured = lines
    for _ in 0..<30 {
      await passes(two, 1)
      if two.world.sockets.count > pictured {
        pictured = two.world.sockets.count
        two.world.snapshot()
        await settled()
      }
    }
    let now = (asked(two, "find_records") - searches, asked(two, "door") - doors, two.world.sockets.count - lines)
    #expect(now.0 == 2, "the search of the person and one reading, and there were \(now.0)")
    #expect(now.1 <= 3 && now.2 <= 3, "\(now.1) doors and \(now.2) lines")
    #expect(two.station.mayShow && form.bare, "the control: the right is there again")
  }

  @Test func a_record_that_nobody_had_time_to_read_is_asked_for_again_with_a_growing_wait() async throws {
    let two = try TrustTests.Two()
    try await two.station.openGuestShop()
    let ann = Recorded.read(RecordRow.self, "shapes/record-row")
    two.instead["find_records"] = { _ in (json([ann]), 200) }
    two.world.snapshot()
    let form = FormModel(two.station, reader: Reader(order: .dmy))
    form.open(try #require(try await two.station.find("customer", "ann").first))
    await two.station.setOffline(true)
    two.world.timers.now += 40
    two.station.lookAtRight()
    #expect(form.bare)
    two.instead["find_records"] = { _ in (Data(), 503) }
    let searches = asked(two, "find_records")
    await two.station.setOffline(false)
    await two.station.again()
    two.world.snapshot()
    await settled()
    #expect(asked(two, "find_records") - searches == 1 && form.bare)
    var times: [Int] = []
    for second in 1...20 {
      let before = asked(two, "find_records")
      two.world.say(.here, second + 1)
      await passes(two, 1)
      if asked(two, "find_records") > before { times.append(second) }
    }
    #expect(times.count >= 3 && times.count <= 5, "asked at the seconds \(times)")
    #expect(zip(times, times.dropFirst()).map { $1 - $0 }.last ?? 0 >= 4, "the wait grows: \(times)")
    two.instead["find_records"] = { _ in (json([ann]), 200) }
    for second in 21...60 where form.bare {
      two.world.say(.here, second + 1)
      await passes(two, 1)
    }
    #expect(!form.bare, "it is not stuck")
  }

  @Test(arguments: [401, 410, 403, 503]) func a_no_to_the_wake(_ status: Int) async throws {
    let two = try TrustTests.Two()
    two.instead["wake"] = { _ in (Data("{}".utf8), status) }
    try await two.station.openGuestShop()
    two.world.snapshot()
    await settled()
    #expect((two.station.link == .ended) == [401, 410].contains(status))
    #expect(two.station.mayShow == ![401, 410].contains(status))
  }

  @Test func after_a_no_nobody_reads_that_the_connection_is_lost() async throws {
    let two = try TrustTests.Two()
    try await two.station.openGuestShop()
    two.world.snapshot()
    two.instead["door"] = { _ in (Data("{}".utf8), 403) }
    await two.station.again()
    await settled()
    #expect(two.station.link == .lost && Words.why(two.station, stood: true) == Words.noDetails)
    #expect(Words.why(two.station, stood: false) == nil && Words.hidden(two.station, stood: false) == nil, "nothing stood there")
    let (_, ana) = try await two.save("Ana")
    let said = two.station.said(ana)
    #expect(said.status.name == .waiting_on_phone && Words.say(said, .sccv).more == nil, "its words stand there still")
    two.instead["door"] = { _ in throw URLError(.notConnectedToInternet) }
    await two.station.again()
    await settled()
    #expect(two.station.link == .lost && Words.why(two.station, stood: false) == Words.lostLine && Words.hidden(two.station, stood: true) == Words.lostLine)
  }

  @Test func what_was_found_and_taken_away_is_told_and_an_empty_search_is_not() async throws {
    for found in [true, false] {
      let two = try TrustTests.Two()
      try await two.station.openGuestShop()
      two.instead["find_records"] = { _ in (found ? json([Recorded.read(RecordRow.self, "shapes/record-row")]) : Data("[]".utf8), 200) }
      two.world.snapshot()
      let search = Search(station: two.station)
      await search.look("ann")
      two.instead["door"] = { _ in (Data("{}".utf8), 403) }
      await two.station.again()
      await settled()
      await search.again()
      #expect(!two.station.mayShow && search.rows == nil && search.stood == found)
    }
  }
  @Test func a_copy_that_was_put_back_says_restored() {
    #expect(Words.title(Said.Known(state: .saved, at: Date(), kind: .restore), .sccv) == Words.restore)
  }
}
