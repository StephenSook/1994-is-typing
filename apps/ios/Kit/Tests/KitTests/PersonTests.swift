// What a person wrote and what was heard, when the right to see goes, when a session ends, and when the app is closed: docs/plan/CONTRACT.md,
// rules 5 and 15. The shared stories have no form and no second person in them, so these stand here. The same cases as
// apps/android/app/src/test/kotlin/typing1994/PersonTest.kt.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct PersonTests {
  typealias Two = TrustTests.Two
  @MainActor private final class Reads { var count = 0, allowed = true }
  private func box(_ form: FormModel, _ key: String) -> Field { form.fields.first { $0.key == key }! }
  private func settled() async { for _ in 0..<400 { await Task.yield() } }

  // MARK: The record that is being changed

  @Test(arguments: ["time", "a no", "a no to a search", "other rights"]) func a_record_that_is_being_changed_loses_its_values_whenever_they_go(_ why: String) async throws {
    let two = try Two()
    try await two.station.openGuestShop()
    var ann = Recorded.read(RecordRow.self, "shapes/record-row")
    (ann.values, ann.rowVersion) = (["name": "ANN", "city": "RECIFE", "state": "SP"], 3)
    let good = ann, no = (Data("{}".utf8), 403), reads = Reads()
    two.instead["find_records"] = { _ in
      reads.count += 1
      return reads.allowed ? (json([good]), 200) : no
    }
    two.world.snapshot()
    let (_, id) = try await two.save("Maria")
    await two.taken(id)
    let form = FormModel(two.station, reader: Reader(order: .dmy))
    form.open(try #require(try await two.station.find("customer", "ann").first))
    form.change(box(form, "city"), to: "Olinda")
    #expect(form.values["name"] == "ANN" && form.row?.values["name"] == "ANN", "the control")

    reads.allowed = false
    switch why {
    case "time":
      two.world.timers.now += 30
      two.station.lookAtRight()
    case "a no":
      two.instead["read_job"] = { _ in no }
      try? await two.station.read(id)
    case "a no to a search": _ = try? await two.station.find("customer", "x")
    default:
      // The right is there again at once, and the record is read once more. The shop says no to that here.
      two.world.say(.snapshot(.init(headRev: 41, eventNo: 200, rightsVersion: 2, power: .on, paused: false, jobs: [])), 2)
    }
    await until { form.bare }
    #expect(form.row?.values == [:] && form.values == ["city": "Olinda"], "only the box that the person wrote in")
    #expect(form.row?.key == ann.key && form.row?.rowVersion == 3 && form.row?.hash == ann.hash, "its key and the version that they opened")

    // Save waits for the record of now. Without it nothing goes out, and the words stay.
    let (before, sent) = (reads.count, two.sent().count)
    await form.save()
    #expect(two.sent().count == sent && form.shown == nil && form.values == ["city": "Olinda"] && reads.count > before, "it was asked for, and not without it")

    reads.allowed = true
    two.instead["read_job"] = nil
    if two.world.sockets.last!.closed > 0 { await two.station.again() }
    two.world.say(.snapshot(.init(headRev: 41, eventNo: 300, rightsVersion: 2, power: .on, paused: false, jobs: [])), 9)
    await until { two.station.mayShow && !form.bare }
    #expect(form.values["name"] == "ANN" && form.values["city"] == "Olinda" && form.row?.rowVersion == 3)
    #expect(two.sent().count == sent, "nothing goes out by itself")
    await form.save()
    await until { two.sent().count == sent + 1 }
    let change = try #require(two.station.mine.first { $0.kind == .edit })
    #expect(change.send == ["city": "OLINDA"] && change.row?.rowVersion == 3)
  }

  /// The record in the form is read again by itself when the right is back. After its own no only Save reads it once more.
  @Test func a_record_that_the_shop_refuses_to_read_is_not_asked_for_without_an_end() async throws {
    let two = try Two(), reads = Reads()
    try await two.station.openGuestShop()
    let ann = Recorded.read(RecordRow.self, "shapes/record-row")
    two.instead["find_records"] = { _ in
      reads.count += 1
      return reads.allowed ? (json([ann]), 200) : (Data("{}".utf8), 403)
    }
    two.world.snapshot()
    let form = FormModel(two.station, reader: Reader(order: .dmy))
    form.open(try #require(try await two.station.find("customer", "ann").first))
    (reads.count, reads.allowed) = (0, false)
    _ = try? await two.station.find("customer", "x")
    #expect(form.bare)
    for _ in 0..<4 {
      if two.world.sockets.last!.closed == 0 { two.world.sockets.last!.onClose?() }
      await two.station.again()
      let turn = two.station.turn
      two.world.snapshot()
      await settled()
      #expect(two.station.mayShow || two.station.turn > turn, "the control: the line confirmed the right again")
    }
    #expect(reads.count == 2, "the search of the person, and one reading")
    await form.save()
    #expect(reads.count == 3, "a tap asks")
  }

  // MARK: The same person, and another one

  /// A 401 says that the session is over. Nobody else is here, so nothing of the person goes: not in memory and not on the disk.
  @Test(arguments: [false, true]) func what_was_half_typed_waits_for_the_same_person(_ closed: Bool) async throws {
    let two = try Two()
    try await two.station.openGuestShop()
    two.world.snapshot()
    var form = FormModel(two.station, reader: Reader(order: .dmy))
    form.change(box(form, "name"), to: "Maria Half")
    await form.hold()
    two.instead["door"] = { _ in (Data(), 401) }
    await two.station.again()
    await until { two.station.link == .ended }
    #expect(form.values["name"] == "Maria Half")
    two.instead["door"] = nil
    // The same key opens the same shop again.
    if closed {
      try two.world.restart()
      form = FormModel(two.station, reader: Reader(order: .dmy))
      await two.station.begin()
      await form.restore()
    }
    #expect(form.values["name"] == "Maria Half" && form.writing == .words)
    #expect(two.station.shop?.guestCredential == two.world.guest.guestCredential)
  }
  @Test(arguments: [false, true]) func what_was_half_typed_goes_when_another_person_signs_in(_ sameShop: Bool) async throws {
    let two = try Two()
    try await two.station.openGuestShop()
    two.world.snapshot()
    if sameShop { two.other.shopId = two.world.guest.shopId }
    let form = FormModel(two.station, reader: Reader(order: .dmy))
    form.change(box(form, "name"), to: "Maria Half")
    await form.hold()
    #expect(two.world.onDisk("Maria Half"), "the control")
    two.instead["door"] = { _ in (Data(), 401) }
    await two.station.again()
    await until { two.station.link == .ended }
    two.instead["door"] = nil
    await form.invite("abcd-1234")
    #expect(form.invited?.leaving.writing == .words, "the person sees first what goes")
    await form.accept()
    #expect(two.station.shop == two.other && form.isEmpty && form.writing == .nothing)
    await settled()
    #expect(!two.world.onDisk("Maria Half"))
    try two.world.restart()
    let next = FormModel(two.station, reader: Reader(order: .dmy))
    await two.station.begin()
    await next.restore()
    #expect(next.isEmpty)
  }

  // MARK: Undos and restores over a restart

  /// Every picture says again which undos and restores are saved. Each of them disturbs only once, and the app may have been closed since.
  @Test(arguments: [JobKind.undo, .restore], [false, true]) func an_undo_or_a_restore_that_was_heard_before_the_restart_takes_nothing_away(_ kind: JobKind, _ newer: Bool) async throws {
    let two = try Two(), (_, id) = try await two.open()
    await two.taken(id)
    var old = JobInSnapshot(id: newNumber(), kind: kind, state: .saved, stateVersion: 3, receiptTooLarge: true)
    old.targetJobId = kind == .undo ? id : nil
    two.world.say(.job(.init(headRev: 41, job: old)), 2)
    await two.proven(id, 3)
    await until { two.station.book.operations == [old.id: 3] }
    await until { (try? await two.station.storage.mine().first { $0.id == id }?.facts?.proven) != nil }
    await until { (try? await two.station.storage.all(shop: two.world.guest.shopId).operations) == [old.id: 3] }

    try two.world.restart()
    two.instead["read_job"] = { _ in throw URLError(.timedOut) }
    await two.station.begin()
    #expect(two.said(id) == .saved && two.station.said(id).known != nil, "what was proven stays proven, with its time")
    if newer { old.stateVersion = 4 }
    two.world.snapshot(1, [old, two.good(id)])
    await settled()
    let word = two.station.said(id)
    if newer { #expect(word.status.name == .refreshing, "the control: one that nobody heard of disturbs") } else { #expect(word.status.name == .saved && word.known != nil) }
  }
}
