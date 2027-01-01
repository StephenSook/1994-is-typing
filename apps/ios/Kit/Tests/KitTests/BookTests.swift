// The book of what is known, by itself: docs/plan/CONTRACT.md, "Only an answer to read_job proves". The shared stories play most of its rules
// with the whole phone. Here are the ones that they cannot say, and the disk below it.
// The same cases as apps/android/core/src/test/kotlin/typing1994/logic/BookTest.kt.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct BookTests {
  /// A book with a clock, and the answers of a shop.
  @MainActor private final class Desk {
    var book = Book(shopId: "shop", rights: 1), now: TimeInterval = 100
    var date: Date { Date(timeIntervalSince1970: now) }
    func picture(_ jobs: [Hint] = [], rights: Int = 1) {
      book.lineOpens()
      book.picture(jobs, rights: rights, now, date)
    }
    func hint(_ id: String, _ version: Int, _ state: JobState, kind: JobKind = .add, reason: String? = nil, target: String? = nil) {
      book.hint(Hint(id: id, kind: kind, state: state, version: version, reason: reason, target: target), now, date)
    }
    func ask(_ id: String) -> Int { book.ask(id, now, date) }
    @discardableResult func answer(_ number: Int, _ job: JobInSnapshot?, proves: Bool = true) -> Book.Meaning { book.answer(number, job, proves: proves, now) }
    @discardableResult func asked(_ id: String, _ job: JobInSnapshot?, proves: Bool = true) -> Book.Meaning { answer(ask(id), job, proves: proves) }
    func fails(_ number: Int) -> Bool { book.fails(number, now) }
    /// The app ends and starts again, with what is on the disk and nothing else.
    func restart(_ id: String) {
      let facts = book.facts(id).flatMap { try? JSONDecoder().decode(Facts.self, from: JSONEncoder().encode($0)) }
      book = Book(shopId: "shop", rights: book.rights, operations: book.operations)
      book.remember(id, .add, facts, now)
    }
  }
  private func job(_ version: Int, _ state: JobState = .saved, rights: Int = 1, reason: String? = nil, _ change: (inout ReceiptView) -> Void = { _ in }) -> JobInSnapshot {
    var job = JobInSnapshot(id: "a", kind: .add, state: state, stateVersion: version, reason: reason)
    if state == .saved {
      var receipt = Recorded.event("job-saved").job.job.receipt!
      change(&receipt)
      job.receipt = receipt
    }
    job.rights = rights
    return job
  }

  // MARK: Late answers

  /// One late answer is asked again at once. From the second in a row on the question waits like one without an answer (rule 10).
  @Test(arguments: [false, true]) func after_the_second_late_answer_in_a_row_the_next_question_waits(_ none: Bool) {
    let desk = Desk(), hint = Hint(id: "a", kind: .add, state: .typing, version: 2)
    desk.picture([hint])
    var rights = 1
    func late() {
      let number = desk.ask("a")
      rights += 1
      desk.picture([hint], rights: rights)
      #expect(desk.answer(number, none ? nil : job(2, .typing, rights: rights - 1)) == .late)
    }
    func next() -> (id: String?, later: TimeInterval?) { desk.book.next(["a"], must: [], desk.now) }
    late()
    #expect(next().id == "a", "the first one at once")
    var waits: [TimeInterval] = []
    for _ in 0..<8 {
      late()
      guard next().id == nil, let later = next().later else { Issue.record("no wait after \(waits)"); return }
      waits.append(later - desk.now)
      desk.now = later
      #expect(next().id == "a")
    }
    #expect(waits == [0.5, 1, 2, 4, 8, 16, 30, 30])
    desk.asked("a", job(3, .typing, rights: rights))
    late()
    #expect(next().id == "a", "an answer in its time begins again")
    late()
    desk.book.tryAgain("a", desk.now)
    #expect(next().id == "a", "the person does not wait")
  }

  // MARK: One version, two contents

  /// What was heard twice under one version in two ways stays unclear: under newer rights, after a restart, and until a higher version.
  @Test(arguments: [false, true]) func two_words_under_one_version_stay_unclear(_ closed: Bool) {
    let desk = Desk()
    desk.picture()
    desk.asked("a", job(4))
    #expect(desk.book.word("a") == .plain(.saved), "the control")
    desk.hint("a", 4, .undone)
    #expect(desk.book.word("a") == .couldNotTell)
    if closed { desk.restart("a") }
    desk.picture(rights: 2)
    desk.asked("a", job(4, rights: 2))
    #expect(desk.book.word("a") == .couldNotTell, "the same version cannot settle it by itself")
    desk.asked("a", job(5, rights: 2))
    #expect(desk.book.word("a") == .plain(.saved))
  }
  /// What a refused entry says is compared like a receipt (rule 11).
  @Test func another_reason_under_the_same_version_is_another_content() {
    let desk = Desk()
    desk.picture()
    desk.hint("a", 3, .refused, reason: "NO ROOM")
    desk.hint("a", 3, .refused)
    desk.hint("a", 3, .refused, reason: "NO ROOM")
    #expect(desk.book.word("a") == .state(.refused) && desk.book.reason("a") == "NO ROOM", "one that leaves it out says nothing else")
    desk.hint("a", 3, .refused, reason: "WRONG DATE")
    #expect(desk.book.word("a") == .couldNotTell)
  }
  /// Somebody who may see fewer boxes gets another receipt and another reason of the same entry.
  @Test func receipts_and_reasons_are_compared_only_under_the_same_rights() {
    let desk = Desk()
    desk.picture()
    desk.asked("a", job(4))
    desk.picture(rights: 2)
    desk.asked("a", job(4, rights: 2) { $0.device = "another" })
    #expect(desk.book.word("a") == .plain(.saved), "other rights, so it is not compared")
    desk.asked("a", job(4, rights: 2) { $0.device = "a third one" })
    #expect(desk.book.word("a") == .couldNotTell, "the same rights")
    desk.hint("a", 5, .refused, reason: "NO ROOM IN STREET")
    desk.picture(rights: 3)
    desk.hint("a", 5, .refused, reason: "NO ROOM")
    #expect(desk.book.word("a") == .state(.refused))
  }
  /// The state can be read and its receipt cannot. The state counts, and nothing calls it saved.
  @Test func a_state_counts_also_beside_a_receipt_that_proves_nothing() {
    let desk = Desk()
    desk.picture()
    desk.asked("a", job(4), proves: false)
    #expect(desk.book.word("a") == .couldNotTell && desk.book.facts("a")?.version == 4 && desk.book.facts("a")?.state == .saved)
    desk.restart("a")
    #expect(desk.book.word("a") == .couldNotTell)
    desk.picture()
    desk.book.tryAgain("a", desk.now)
    desk.asked("a", job(4))
    #expect(desk.book.word("a") == .plain(.saved), "it can be read now")
  }

  // MARK: No such number

  @Test(arguments: [false, true]) func no_such_job_ends_the_history_of_a_number(_ closed: Bool) {
    let desk = Desk()
    desk.picture()
    desk.hint("a", 5, .typing)
    #expect(desk.asked("a", nil) == .unknown(knew: true))
    #expect(desk.book.word("a") == .couldNotTell && desk.book.facts("a")?.mayBeTyped == true, "the machine had it in its hands")
    if closed { desk.restart("a") }
    desk.picture()
    desk.hint("a", 1, .waiting)
    #expect(desk.book.word("a") == .state(.waiting), "its versions begin again")
  }
  @Test func a_late_no_such_job_says_nothing() {
    let desk = Desk()
    desk.picture()
    desk.hint("a", 2, .typing)
    let first = desk.ask("a")
    desk.hint("a", 3, .checking)
    #expect(desk.answer(first, nil) == .late && desk.book.facts("a")?.version == 3)
    let second = desk.ask("a")
    desk.now += 25
    #expect(desk.answer(second, nil) == .late && desk.book.facts("a")?.version == 3, "after its time")
    #expect(desk.asked("b", nil) == .unknown(knew: false))
  }

  // MARK: Who is asked about

  @Test func three_questions_run_at_the_same_time_and_one_for_each_entry() {
    let desk = Desk()
    desk.picture(["a", "b", "c", "d"].map { Hint(id: $0, kind: .add, state: .saved, version: 2) })
    var asked: [String] = []
    while let id = desk.book.next(["a", "b", "c", "d"], must: ["c"], desk.now).id {
      asked.append(id)
      _ = desk.ask(id)
    }
    #expect(asked == ["c", "a", "b"], "one that went out without an answer goes first, and nobody is asked about twice")
  }
  @Test func the_wait_gets_twice_as_long_until_half_a_minute_and_an_answer_ends_it() {
    let desk = Desk()
    var waits: [TimeInterval] = []
    desk.picture([Hint(id: "a", kind: .add, state: .saved, version: 2)])
    for _ in 0..<8 {
      let number = desk.ask("a")
      #expect(desk.fails(number))
      let next = desk.book.next(["a"], must: [], desk.now)
      #expect(next.id == nil)
      waits.append(next.later! - desk.now)
      desk.now = next.later!
      #expect(desk.book.isSilent("a") == (waits.count >= 3))
    }
    #expect(waits == [0.5, 1, 2, 4, 8, 16, 30, 30])
    #expect(desk.asked("a", job(2)) == .good && !desk.book.isSilent("a") && desk.book.next(["a"], must: [], desk.now).id == nil)
  }
  /// An answer that is late is no answer, so the entry is asked about again. And one of another entry does not disturb it.
  @Test func only_what_is_about_this_entry_makes_its_answer_late() {
    let desk = Desk()
    desk.picture([Hint(id: "a", kind: .add, state: .saved, version: 4), Hint(id: "b", kind: .add, state: .typing, version: 2)])
    let first = desk.ask("a")
    desk.hint("b", 3, .saved)
    #expect(desk.answer(first, job(4)) == .good)
    let second = desk.ask("a")
    desk.hint("u", 2, .saved, kind: .undo, target: "b")
    #expect(desk.answer(second, job(4)) == .good, "an undo of another entry")
    let third = desk.ask("a")
    desk.hint("r", 2, .saved, kind: .restore)
    #expect(desk.answer(third, job(4)) == .late && desk.book.word("a") == .checking(again: true), "a restore can take any of them back")
    #expect(desk.book.next(["a"], must: [], desk.now).id == "a")
    desk.asked("a", job(4))
    desk.hint("r", 2, .saved, kind: .restore)
    #expect(desk.book.word("a") == .plain(.saved), "the same one disturbs only once")
  }
  @Test func while_the_app_is_away_the_waits_stand_still_and_nobody_is_asked() {
    let desk = Desk()
    desk.picture([Hint(id: "a", kind: .add, state: .saved, version: 2)])
    let number = desk.ask("a")
    desk.book.rests(true, desk.now)
    desk.now += 300
    #expect(desk.book.next(["a"], must: [], desk.now).id == nil)
    desk.book.rests(false, desk.now)
    #expect(!desk.fails(number) && !desk.book.isSilent("a"), "it counts as never asked")
    #expect(desk.book.next(["a"], must: [], desk.now).id == "a")
  }

  // MARK: The disk

  /// The disk fails at any statement of a step, and the steps after it go on. Nothing that came out of a book is ever written, so nothing of it can stay.
  @Test(arguments: ["keep", "remember", "hold", "facts"]) func no_way_to_the_disk_takes_anything_of_a_book_along(_ way: String) async throws {
    var failed = 0
    for n in 0..<12 {
      let folder = FileManager.default.temporaryDirectory.appending(path: "1994-" + newNumber()), file = folder.appending(path: "line-3.db")
      let storage = try Storage(file), shop = Recorded.read(GuestShop.self, "requests/guest-shop").shopId
      defer { try? FileManager.default.removeItem(at: folder) }
      var row = Recorded.read(RecordRow.self, "shapes/record-row")
      row.values = ["address": "HIDDEN STREET"]
      var one = Entry(id: newNumber(), kind: .edit, formId: "customer", formVersion: Form.sccvCustomer.version, values: ["name": "ANN"], send: ["name": "ANN"], record: row, at: Date())
      one.shopId = shop
      func step() async throws {
        switch way {
        case "keep": try await storage.keep(one, life: 0)
        case "remember": try await storage.remember(one, life: 0)
        case "hold": try await storage.hold(Draft(values: ["name": "ANN", "address": "HIDDEN STREET"], record: row, replaces: nil, shopId: shop), life: 0, turn: n + 1)
        default:
          try await storage.remember(one, life: 0)
          try await storage.keep(one.id, Facts(version: 3, state: .refused, at: Date()))
        }
      }
      await storage.stumble(at: n)
      let before = await storage.stumbled
      try? await step()
      failed += await storage.stumbled - before
      await storage.stumble(at: nil)
      try? await step()
      let (mine, draft) = (try await Storage(file).mine(), try await Storage(file).draft())
      #expect(way == "hold" ? draft?.values == ["name": "ANN"] : mine.map(\.values) == [["name": "ANN"]], "the person's own words, \(way) \(n)")
      for one in try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil) {
        #expect(try Data(contentsOf: one).range(of: Data("HIDDEN".utf8)) == nil, "\(way) \(n) \(one.lastPathComponent)")
      }
    }
    #expect(failed > 0, "the control")
  }
  /// Two phones can send one draft. The shop answers with the job that came first, and this entry goes on under that number.
  @Test func an_entry_is_followed_under_the_number_that_came_first() async throws {
    let storage = try Storage(nil), job = Recorded.add, first = newNumber()
    var one = Entry(id: job.job.id, kind: .add, formId: "customer", formVersion: Form.sccvCustomer.version, values: ["name": "ANN"], send: ["name": "ANN"], at: Date())
    one.shopId = job.job.shopId
    try await storage.remember(one, life: 0)
    try await storage.enqueue(job, life: 0)
    let place = try #require(try await storage.first(shop: job.job.shopId)).place
    try await storage.finish(place, JobInSnapshot(id: first, kind: .add, state: .waiting, stateVersion: 1, queuePosition: 0), at: Date())
    let mine = try await storage.mine()
    #expect(mine.map(\.id) == [first] && mine.first?.send == ["name": "ANN"])
    #expect(try await storage.count(shop: job.job.shopId) == 0)
  }
  @Test func an_entry_that_nobody_can_read_stays_and_takes_no_other_with_it() async throws {
    let two = try TrustTests.Two(), (_, id) = try await two.open()
    await two.taken(id)
    await two.proven(id)
    await until { (try? await two.station.storage.mine().first?.facts?.proven) != nil }
    try await two.station.storage.damage(entry: Data("{\"id\":".utf8), shop: two.world.guest.shopId)
    try two.world.restart()
    await two.station.begin()
    #expect(two.station.mine.count == 2 && two.said(id) == .saved && two.said("damaged") == .unsure)
    #expect(two.sent().count == 1, "it goes nowhere by itself")
  }
}
