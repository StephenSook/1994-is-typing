// The one book of what was heard: versions, torn marks and rights, through a rise of the rights and through a start after the app was closed.
// The same cases as apps/android/core/src/test/kotlin/typing1994/logic/ProofsTest.kt.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct ProofsTests {
  typealias Two = TrustTests.Two

  /// One phone with one entry that the shop has, and the pictures that it hears.
  @MainActor private final class Phone {
    let two: Two, id: String
    private var seq = 1
    init() async throws {
      two = try Two()
      id = try await two.open().1
      await two.taken(id)
    }
    var said: Status.Name { two.said(id) }
    func picture(_ job: JobInSnapshot, rights: Int = 1) async {
      seq += 1
      two.world.say(.snapshot(.init(headRev: 41, eventNo: 200 + seq, rightsVersion: rights, power: .on, paused: false, jobs: [job])), seq)
      _ = await two.station.draft()
    }
    var mark: Proofs.Mark? { two.station.mine.first { $0.id == id }?.mark }
    /// A message that got lost.
    func skip() { seq += 1 }
    /// One word about the entry on the line, and no picture.
    func says(_ job: JobInSnapshot) async {
      seq += 1
      two.world.say(.job(.init(headRev: 41, job: job)), seq)
      _ = await two.station.draft()
    }
    /// The app ends and starts again, with what is on the disk and nothing else.
    func restart() async throws {
      for _ in 0..<5 { _ = await two.station.draft() }
      try two.world.restart()
      await two.station.begin()
      seq = 0
    }
    func good(_ version: Int = 4) -> JobInSnapshot { two.good(id, version: version) }
    /// Its receipt did not fit, so nobody can read it.
    func bare(_ state: JobState, _ version: Int = 4) -> JobInSnapshot { JobInSnapshot(id: id, kind: .add, state: state, stateVersion: version, receiptTooLarge: true) }
    func other(_ state: JobState, _ version: Int = 4) -> JobInSnapshot { JobInSnapshot(id: id, kind: .add, state: state, stateVersion: version) }
  }

  @Test(arguments: [false, true]) func two_words_under_one_version_stay_unclear_also_under_newer_rights(_ closed: Bool) async throws {
    let phone = try await Phone()
    await phone.picture(phone.good())
    #expect(phone.said == .saved, "the control")
    await phone.picture(phone.other(.undone))
    #expect(phone.said == .unsure)
    if closed { try await phone.restart() }
    await phone.picture(phone.good(), rights: 2)
    #expect(phone.said == .unsure, "the rights say nothing about which one was right")
    if closed { try await phone.restart(); await phone.picture(phone.good(), rights: 2) }
    #expect(phone.said == .unsure)
    await phone.picture(phone.good(5), rights: 2)
    #expect(phone.said == .saved, "only a higher version settles it")
  }
  /// Of an entry whose receipt is missing, too large or damaged, the state and its version still count.
  @Test(arguments: [false, true], [1, 2]) func a_state_counts_also_beside_a_receipt_that_nobody_can_read(_ closed: Bool, _ rights: Int) async throws {
    let phone = try await Phone()
    await phone.picture(phone.good())
    if closed { try await phone.restart() }
    await phone.picture(phone.bare(.undone), rights: rights)
    #expect(phone.said == .unsure, "another state under the same version")
    if closed { try await phone.restart() }
    await phone.picture(phone.good(), rights: rights)
    #expect(phone.said == .unsure, "only a higher version settles it")
    await phone.picture(phone.good(5), rights: rights)
    #expect(phone.said == .saved)
  }
  @Test(arguments: [false, true]) func a_receipt_may_become_readable_again_under_the_same_version(_ closed: Bool) async throws {
    let phone = try await Phone()
    await phone.picture(phone.bare(.saved))
    #expect(phone.said == .unsure && phone.two.station.mine.first { $0.id == phone.id }?.mark?.state == .saved)
    if closed { try await phone.restart() }
    await phone.picture(phone.good())
    #expect(phone.said == .saved)
    await phone.picture(phone.bare(.undone))
    #expect(phone.said == .unsure)
  }
  /// After a message that got lost a new picture is asked for. Until it comes, the old picture still lists the entry.
  @Test func a_word_that_nobody_can_read_is_kept_also_before_the_next_picture() async throws {
    let phone = try await Phone()
    await phone.picture(phone.other(.checking, 3))
    phone.skip()
    await phone.says(phone.bare(.saved, 4))
    #expect(phone.mark?.version == 4)
    try await phone.restart()
    #expect(phone.mark?.version == 4, "on the disk too")
  }
  /// The shop has no such job, so nothing that was heard under this number counts any more, and the number can begin again.
  @Test(arguments: [false, true]) func no_such_job_ends_the_history_of_a_number(_ closed: Bool) async throws {
    let phone = try await Phone()
    await phone.picture(phone.good(5))
    #expect(phone.said == .saved, "the control")
    phone.two.world.jobs[phone.id] = nil
    for _ in 0..<5 { _ = await phone.two.station.draft() }
    await #expect(throws: Unclear.noSuchJob) { try await phone.two.station.ask(phone.id) }
    #expect(phone.said == .unsure && phone.mark == nil)
    if closed { try await phone.restart() }
    await phone.picture(phone.good(1))
    #expect(phone.said == .saved && phone.mark?.version == 1)
  }
  @Test(arguments: [false, true]) func a_state_is_compared_across_rights(_ closed: Bool) async throws {
    let phone = try await Phone()
    await phone.picture(phone.good())
    if closed { try await phone.restart() }
    await phone.picture(phone.other(.undone), rights: 2)
    #expect(phone.said == .unsure)
  }
  /// The same receipt can look different to this person now.
  @Test func a_receipt_is_compared_only_under_the_same_rights() throws {
    let entry = Entry(id: newNumber(), kind: .add, formId: "customer", formVersion: Form.sccvCustomer.version, values: [:], send: [:], record: nil, at: Date())
    func saved(_ rights: Int, _ change: (inout ReceiptView) -> Void = { _ in }) -> JobInSnapshot {
      var job = Recorded.event("job-saved").job.job
      (job.id, job.receipt!.jobId, job.rights) = (entry.id, entry.id, rights)
      change(&job.receipt!)
      return job
    }
    func less(_ receipt: inout ReceiptView) { receipt.hidden = [receipt.fields.removeLast().key] }
    var book = Proofs(shopId: "shop")
    let start = book.weigh(nil, saved(1)), first = try #require(start)
    let turned = book.weigh(first, saved(1) { $0.fields.reverse() })
    #expect(turned?.torn == false, "another order is the same receipt")
    book.raise(to: 2)
    let hides = book.weigh(first, saved(2, less)), next = try #require(hides)
    #expect(!next.torn && next.state == .saved && next.receipt?.hidden.count == 1)
    let (late, two) = (book.weigh(next, saved(1)), book.weigh(next, saved(2)))
    #expect(late == nil, "from before the rights of now")
    #expect(two?.torn == true, "under the same rights the two speak against each other")
    #expect(book.marks[entry.id] == .init(version: first.stateVersion, rights: 2, torn: true, state: .saved))
  }
  @Test func the_highest_rights_hold_after_a_restart() async throws {
    let phone = try await Phone()
    await phone.picture(phone.other(.waiting, 2), rights: 3)
    try await phone.restart()
    await phone.picture(phone.good(), rights: 2)
    #expect(phone.said != .saved, "a picture from before the newest rights")
    await phone.picture(phone.good(), rights: 3)
    #expect(phone.said == .saved)
  }
  @Test func a_copy_that_cannot_be_read_takes_no_newer_state_away() async throws {
    let phone = try await Phone()
    await phone.picture(phone.good(6))
    var unread = phone.other(.typing, 5)
    unread.unread = UUID()
    await phone.picture(unread)
    #expect(phone.two.station.mine.first { $0.id == phone.id }?.mark?.version == 6)
    await phone.picture(phone.other(.undone, 5))
    #expect(phone.said != .undone, "older than what was heard")
    await phone.picture(phone.good(7))
    #expect(phone.said == .saved)
  }

  // MARK: The disk

  private func file() -> URL { FileManager.default.temporaryDirectory.appending(path: "1994-" + newNumber()).appending(path: "line-3.db") }

  /// The disk fails at any statement of a step, and the steps after it go on. Nothing that came out of a book is ever written, so nothing of it can stay.
  @Test(arguments: ["keep", "remember", "hold", "hear"]) func no_way_to_the_disk_takes_anything_of_a_book_along(_ way: String) async throws {
    var failed = 0
    for n in 0..<12 {
      let file = file(), storage = try Storage(file), shop = Recorded.read(GuestShop.self, "requests/guest-shop").shopId
      defer { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
      var row = Recorded.read(RecordRow.self, "shapes/record-row")
      row.values = ["address": "HIDDEN STREET"]
      var one = Entry(id: newNumber(), kind: .edit, formId: "customer", formVersion: Form.sccvCustomer.version, values: ["name": "ANN"], send: ["name": "ANN"], record: row, at: Date())
      one.shopId = shop
      let said = JobInSnapshot(id: one.id, kind: .edit, state: .refused, stateVersion: 3, reason: "HIDDEN LINE")
      func step() async throws {
        switch way {
        case "keep": try await storage.keep(one, life: 0)
        case "remember": try await storage.remember(one, life: 0)
        case "hold": try await storage.hold(Draft(values: ["name": "ANN", "address": "HIDDEN STREET"], record: row, replaces: nil, shopId: shop), life: 0, turn: n + 1)
        default:
          try await storage.remember(one, life: 0)
          _ = try await storage.hear(said, at: Date())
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
      for one in try FileManager.default.contentsOfDirectory(at: file.deletingLastPathComponent(), includingPropertiesForKeys: nil) {
        #expect(try Data(contentsOf: one).range(of: Data("HIDDEN".utf8)) == nil, "\(way) \(n) \(one.lastPathComponent)")
      }
    }
    #expect(failed > 0, "the control")
  }
  /// What was true before a wait is asked again after it.
  @Test func after_a_wait_only_the_entry_as_it_is_now_counts() async throws {
    let phone = try await Phone(), station = phone.two.station
    await phone.picture(phone.other(.unsure, 2))
    let before = try #require(station.mine.first), turn = station.turn
    #expect(try station.still(before, since: turn)?.id == before.id, "the control")
    await phone.picture(phone.good())
    #expect(phone.said == .saved)
    #expect(try station.still(before, since: turn) == nil, "it is saved by now")
    let now = try #require(station.mine.first)
    await phone.picture(phone.good(), rights: 2)
    #expect(throws: Misuse.anotherShop) { try station.still(now, since: turn) }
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
    #expect(mine.map(\.id) == [first] && mine.first?.last?.state == .waiting && mine.first?.send == ["name": "ANN"])
    #expect(try await storage.count(shop: job.job.shopId) == 0)
  }
  @Test func an_entry_that_nobody_can_read_stays_and_takes_no_other_with_it() async throws {
    let phone = try await Phone(), shop = phone.two.world.guest.shopId
    await phone.picture(phone.good())
    for _ in 0..<5 { _ = await phone.two.station.draft() }
    try await phone.two.station.storage.damage(entry: Data("{\"id\":".utf8), shop: shop)
    try await phone.restart()
    await phone.picture(phone.good())
    #expect(phone.two.station.mine.count == 2 && phone.said == .saved)
    #expect(phone.two.said("damaged") == .unsure)
    #expect(phone.two.sent().count == 1, "it goes nowhere by itself")
  }
}
