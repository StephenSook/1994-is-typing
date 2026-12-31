import Foundation
import Testing
@testable import Kit

/// The shared table of receipts: may this device say Saved? See packages/contract/stories/README.md.
/// The page and the Android app answer the same file.
struct ReceiptCase: Decodable, Sendable, CustomTestStringConvertible {
  struct Sent: Decodable, Sendable { var kind: JobKind, values: Vals, row: Job.Row? }
  var name: String, sent: Sent, job: JobInSnapshot, headRev: Int, saved: Bool, why: String
  var testDescription: String { name }

  static let file = Recorded.repo.appending(path: "packages/contract/stories/receipts.json")
  static let all = try! JSONDecoder().decode([ReceiptCase].self, from: Data(contentsOf: file))
}

@MainActor @Suite struct ReceiptTableTests {
  /// A file with fewer cases than it had is not a file that we agree with.
  private let cases = 62

  @Test func no_case_is_lost_and_none_says_something_that_this_runner_does_not_know() throws {
    #expect(ReceiptCase.all.count >= cases)
    #expect(Set(ReceiptCase.all.map(\.name)).count == ReceiptCase.all.count)
    for saved in [true, false] { #expect(ReceiptCase.all.filter { $0.saved == saved }.count > 15) }
    guard case .list(let raw) = try JSONDecoder().decode(JSON.self, from: Data(contentsOf: ReceiptCase.file)) else { Issue.record("no list"); return }
    for case .object(let one) in raw {
      #expect(Set(one.keys) == ["name", "sent", "job", "headRev", "saved", "why"])
      if case .object(let sent)? = one["sent"] { #expect(Set(sent.keys).isSubset(of: ["kind", "values", "row"])) } else { Issue.record("nothing was sent") }
    }
  }

  /// The machine finds the number of a new customer by itself. The receipt never says that this phone sent it.
  @Test func only_boxes_that_were_sent_count_as_sent_and_all_that_match_are_counted() throws {
    func receipt(_ name: String) throws -> (Entry, ReceiptView) {
      let one = try #require(ReceiptCase.all.first { $0.name == name })
      return (Entry(id: one.job.id, kind: one.sent.kind, formId: "customer", formVersion: 1, values: one.sent.values, send: one.sent.values, at: Date()), try #require(one.job.receipt))
    }
    let (entry, filled) = try receipt("a box that nobody is asked for is filled")
    #expect(filled.fields.filter { !entry.sent($0.key) }.map(\.key) == ["code"] && filled.fields.count == 7)
    #expect(ReceiptChecks(filled).right == 7)
    var wrong = filled
    // One that is wrong in the file, one that is wrong on the screen, and one that the screen cannot show.
    wrong.fields[0].found = "ANN"
    wrong.fields[1].shown = "RUA"
    (wrong.fields[2].shown, wrong.fields[2].notSeenOnScreen) = (nil, true)
    #expect(ReceiptChecks(wrong).right == 5)
  }

  @Test(arguments: ReceiptCase.all) func the_form_the_list_the_lock_screen_and_what_is_kept_say_the_same(_ one: ReceiptCase) async throws {
    let world = try World(), id = one.job.id, form = Form.sccvCustomer
    try await world.station.openGuestShop()
    var entry = Entry(id: id, kind: one.sent.kind, formId: form.id, formVersion: form.version, values: one.sent.values, send: one.sent.values, at: world.timers.now)
    (entry.row, entry.shopId) = (one.sent.row, world.guest.shopId)
    try await world.station.storage.remember(entry, life: 0)
    try world.restart()
    await world.station.begin()
    await until { world.sockets.count == 2 }
    world.say(.snapshot(.init(headRev: one.headRev, eventNo: 100, power: .on, paused: false, jobs: [])), 1)
    world.jobs[id] = one.job
    // An answer about something else does not come through the door of the database. The machine can still say it.
    do { try await world.station.read(id) } catch Unclear.answer { world.say(.job(.init(headRev: one.headRev, job: one.job)), 2) }
    #expect((world.station.said(id).status.name == .saved) == one.saved, "the form: \(one.why)")
    #expect((world.station.job(id)?.state == .saved) == one.saved, "the list: \(one.why)")
    #expect(world.news.contains { $0.state == .saved } == one.saved, "the lock screen: \(one.why)")
    // What is kept is shown with its time, so there a book that this phone has not seen yet is no reason.
    let kept = one.saved || one.job.state == .saved && one.job.receipt!.rev > one.headRev
    #expect((world.station.mine.first?.last?.state == .saved) == kept, "what is kept: \(one.why)")
    await until { (try? await world.station.storage.mine().first?.last) != nil }
    #expect((try await world.station.storage.mine().first?.last?.state == .saved) == kept, "the disk: \(one.why)")
  }
}
