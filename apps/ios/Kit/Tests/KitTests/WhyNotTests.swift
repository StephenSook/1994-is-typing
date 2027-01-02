// Each reason for which Save takes nothing stands above it, also after an old error. Found in the web page first: why-not.test.tsx.
// The same cases as apps/android/app/src/test/kotlin/typing1994/WhyNotTest.kt.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct WhyNotTests {
  typealias Two = TrustTests.Two
  enum Reason: CaseIterable { case same, doubt, offline, notRead, tooLarge, reading, otherShop, over }

  private func change(_ form: FormModel, _ key: String, _ text: String) { form.change(form.fields.first { $0.key == key }!, to: text) }
  private func ann(_ version: Int = 3) -> RecordRow {
    var row = Recorded.read(RecordRow.self, "shapes/record-row")
    (row.values, row.rowVersion) = (["name": "ANN", "city": "RECIFE", "state": "SP"], version)
    return row
  }
  private func opens(_ two: Two, _ form: FormModel) {
    form.open(Found(row: ann(), shopId: two.world.guest.shopId, turn: two.station.turn, rights: two.station.book.rights))
  }
  /// A change of a record is open, and the right to see goes. So the record has to be read again before anything is saved.
  private func bare(_ two: Two, _ form: FormModel, _ answer: @escaping @MainActor (FakeServer.Call) async throws -> (Data, Int)) async {
    opens(two, form)
    change(form, "city", "Olinda")
    two.instead["find_records"] = answer
    two.world.say(.snapshot(.init(headRev: 41, eventNo: 300, rightsVersion: 2, power: .on, paused: false, jobs: [])), 2)
    await until { form.bare }
    #expect(form.bare, "the control")
  }

  @Test(arguments: Reason.allCases, [false, true]) func save_takes_nothing_and_the_form_says_why_first(_ reason: Reason, after error: Bool) async throws {
    let two = try Two(), why: FormModel.WhyNot
    var form = FormModel(two.station, reader: Reader(order: .dmy))
    try await two.station.openGuestShop()
    two.world.snapshot()
    await until { two.station.link == .open }
    switch reason {
    case .same:
      opens(two, form)
      why = .same
    case .doubt:
      let (first, id) = try await two.save()
      await two.taken(id)
      two.world.snapshot(2, [JobInSnapshot(id: id, kind: .add, state: .refused, stateVersion: 2, reason: "no")])
      await until { two.said(id) == .refused }
      first.changeIt()
      await first.save()
      await two.taken(try #require(first.shown))
      await first.show(id)
      first.changeIt()
      (form, why) = (first, .doubt)
    case .notRead:
      await bare(two, form) { _ in throw URLError(.timedOut) }
      await until { form.whyNot == .unread(.failed) }
      why = .unread(.failed)
    case .tooLarge:
      await bare(two, form) { _ in (Data("{\"details\":\"answer_too_large\"}".utf8), 422) }
      await until { form.whyNot == .unread(.tooLarge) }
      why = .unread(.tooLarge)
    case .reading:
      await bare(two, form) { _ in try await Task.sleep(for: .seconds(600)); throw URLError(.timedOut) }
      why = .unread(nil)
    case .offline:
      await bare(two, form) { _ in throw URLError(.notConnectedToInternet) }
      await until { form.whyNot == .unread(.failed) }
      await two.station.setOffline(true)
      why = .unread(.failed)
    case .otherShop:
      change(form, "name", "Maria")
      try await two.station.join("good-invitation-0123456789", losing: try await two.station.atStake())
      why = .elsewhere
    case .over:
      change(form, "name", "Maria")
      two.instead["door"] = { _ in (Data(), 401) }
      await two.station.again()
      await until { two.station.link == .ended }
      why = .over
    }
    // An error of something else, from before.
    if error { form.trouble = .tooWide }
    let sent = two.sent().count
    if reason == .same || reason == .doubt { await form.save() }
    #expect(form.shown == nil && two.sent().count == sent, "the control: Save takes nothing")
    #expect(form.notes.first == .why(why), "\(form.notes)")
    #expect(form.notes.contains(.trouble(.tooWide)) == error, "an error of something else is not lost: \(form.notes)")
  }
  /// Every pair of a reason and a state of the line. What the line says never takes the place of the reason, and is not lost under it.
  @Test func the_reason_stands_first_whatever_the_line_says() {
    let whys: [FormModel.WhyNot] = [.over, .elsewhere, .unread(.failed), .unread(.tooLarge), .unread(.tooWide), .doubt, .same]
    for why in whys { for talks in [false, true] { for trouble in [nil, .tooWide, .failed] as [FormModel.Trouble?] {
      let notes = FormModel.notes(why, trouble, lineTalks: talks), same = trouble.map { why == .unread($0) } ?? true
      #expect(notes.first == .why(why), "\(notes)")
      #expect(notes.contains(.line) == (talks && { if case .unread = why { true } else { false } }()), "\(why), \(talks): \(notes)")
      #expect(notes.contains { $0 == trouble.map { .trouble($0) } } == !same, "an error of something else is not lost, and the same one is said once: \(notes)")
    } } }
    // Nothing failed yet. The line is the whole reason then, or it takes a moment.
    #expect(FormModel.notes(.unread(nil), nil, lineTalks: true) == [.line])
    #expect(FormModel.notes(.unread(nil), nil, lineTalks: false) == [.why(.unread(nil))])
  }
  /// The same with the real shop: the record is too large, and then the phone goes offline, or all computers are busy.
  @Test(arguments: [true, false]) func a_record_that_could_not_be_read_keeps_its_reason_when_the_line_goes(_ offline: Bool) async throws {
    let two = try Two(), form = FormModel(two.station, reader: Reader(order: .dmy))
    try await two.station.openGuestShop()
    two.world.snapshot()
    await until { two.station.link == .open }
    await bare(two, form) { _ in (Data("{\"details\":\"answer_too_large\"}".utf8), 422) }
    await until { form.whyNot == .unread(.tooLarge) }
    #expect(form.notes == [.why(.unread(.tooLarge))], "the control: \(form.notes)")
    if offline { await two.station.setOffline(true) } else {
      two.instead["door"] = { _ in (Data("{\"kind\":\"wait\",\"retryAfterMs\":3000}".utf8), 202) }
      await two.station.again()
      await until { two.station.link != .open }
    }
    #expect(two.station.phone.offline || two.station.link != .open, "the control: \(two.station.link)")
    #expect(form.notes == [.why(.unread(.tooLarge)), .line], "\(form.notes)")
  }
  /// The error of a reading lives with that reading. When the next one works it is over, and nothing keeps Save back any more.
  @Test func the_error_of_a_reading_goes_when_the_next_one_works() async throws {
    let two = try Two(), form = FormModel(two.station, reader: Reader(order: .dmy))
    try await two.station.openGuestShop()
    two.world.snapshot()
    await until { two.station.link == .open }
    await bare(two, form) { _ in throw URLError(.timedOut) }
    await until { form.whyNot == .unread(.failed) }
    #expect(form.notes == [.why(.unread(.failed))], "the same error is said once: \(form.notes)")
    let now = json([ann(4)])
    two.instead["find_records"] = { _ in (now, 200) }
    await form.save()
    #expect(!form.bare && form.notes.isEmpty && form.shown == nil, "\(form.notes)")
    await form.save()
    #expect(form.shown != nil)
  }
  /// The form stays behind an entry that is opened. What its own reading says does not stand under that entry.
  @Test func the_error_of_a_reading_does_not_stand_under_another_entry() async throws {
    let two = try Two(), form = FormModel(two.station, reader: Reader(order: .dmy))
    try await two.station.openGuestShop()
    two.world.snapshot()
    await until { two.station.link == .open }
    let (_, other) = try await two.save()
    await two.taken(other)
    opens(two, form)
    change(form, "city", "Olinda")
    await form.show(other)
    two.instead["find_records"] = { _ in throw URLError(.timedOut) }
    two.world.say(.snapshot(.init(headRev: 41, eventNo: 300, rightsVersion: 2, power: .on, paused: false, jobs: [])), 2)
    await until { form.whyNot == .unread(.failed) }
    #expect(form.whyNot == .unread(.failed) && form.shown == other, "the control")
    #expect(form.trouble == nil)
    form.another()
    #expect(form.notes == [.why(.unread(.failed))], "it stands over Save: \(form.notes)")
  }
  /// A question never outlives the version of the record that it was asked about. Found in the web page first. The same case as in RaiseTest.kt.
  @Test func somebody_else_changes_the_same_box_while_the_phone_asks_if_it_may_go_twice() async throws {
    let two = try Two(), form = FormModel(two.station, reader: Reader(order: .dmy))
    try await two.station.openGuestShop()
    two.world.snapshot()
    await until { two.station.link == .open }
    opens(two, form)
    change(form, "city", "Olinda")
    await form.save()
    let first = try #require(form.shown), no = JobInSnapshot(id: first, kind: .edit, state: .refused, stateVersion: 2, reason: "no")
    await two.taken(first)
    two.world.snapshot(2, [no])
    await until { two.said(first) == .refused }
    form.changeIt()
    await form.save()
    await two.taken(try #require(form.shown))
    await form.show(first)
    form.changeIt()
    await form.save()
    #expect(form.doubt, "the control: the phone asks")
    let before = two.station.mine.count

    var other = ann(4)
    (other.values["city"], other.hash) = ("NATAL", String(repeating: "4", count: 64))
    let now = json([other])
    two.instead["find_records"] = { _ in (now, 200) }
    two.world.say(.snapshot(.init(headRev: 41, eventNo: 300, rightsVersion: 2, power: .on, paused: false, jobs: [no])), 3)
    await until { two.world.server.paths.contains("find_records") && !form.bare }
    #expect(two.world.server.paths.contains("find_records") && !form.bare, "the control: it was read anew")
    #expect(!form.doubt && form.whyNot == nil, "the question was about the record of before")
    await form.saveTwice()
    #expect(form.shown == nil && two.station.mine.count == before)
    // It asks anew, and what goes after the yes is a change of the version that the person saw. So the shop says conflict.
    await form.save()
    #expect(form.doubt && form.shown == nil)
    await form.saveTwice()
    let id = try #require(form.shown), sent = two.station.mine.first { $0.id == id }
    #expect(sent?.send["city"] == "OLINDA" && sent?.row?.rowVersion == 3)
    await two.taken(id)
    two.world.say(.snapshot(.init(headRev: 41, eventNo: 301, rightsVersion: 2, power: .on, paused: false, jobs: [no, JobInSnapshot(id: id, kind: .edit, state: .conflict, stateVersion: 3)])), 4)
    await until { two.said(id) == .conflict }
    await form.askMine()
    let both = form.theirs.flatMap { form.compared($0).first { $0.field.key == "city" } }
    #expect(both?.theirs == "NATAL" && both?.mine == "Olinda", "both stand there before anything goes over the new one")
  }
}
