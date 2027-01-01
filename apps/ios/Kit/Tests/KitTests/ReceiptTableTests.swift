import Foundation
import Testing
@testable import Kit

/// The shared table of receipts: may this device say Saved? See packages/contract/stories/README.md.
/// The page and the Android app answer the same file.
struct ReceiptCase: Decodable, Sendable, CustomTestStringConvertible {
  struct Undo: Decodable, Sendable { var targetJobId: String, goneRowKey: String }
  struct Sent: Decodable, Sendable { var kind: JobKind, values: Vals, row: Job.Row?, undo: Undo? }
  var name: String, sent: Sent, job: JobInSnapshot, headRev: Int, saved: Bool, why: String
  var testDescription: String { name }

  static let file = Recorded.repo.appending(path: "packages/contract/stories/receipts.json")
  static let all = try! JSONDecoder().decode([ReceiptCase].self, from: Data(contentsOf: file))
}

@MainActor @Suite struct ReceiptTableTests {
  /// A file with fewer cases than it had is not a file that we agree with.
  private let cases = 116

  @Test func no_case_is_lost_and_none_says_something_that_this_runner_does_not_know() throws {
    #expect(ReceiptCase.all.count >= cases)
    #expect(Set(ReceiptCase.all.map(\.name)).count == ReceiptCase.all.count)
    for saved in [true, false] { #expect(ReceiptCase.all.filter { $0.saved == saved }.count > 15) }
    guard case .list(let raw) = try JSONDecoder().decode(JSON.self, from: Data(contentsOf: ReceiptCase.file)) else { Issue.record("no list"); return }
    for case .object(let one) in raw {
      #expect(Set(one.keys) == ["name", "sent", "job", "headRev", "saved", "why"])
      if case .object(let sent)? = one["sent"] { #expect(Set(sent.keys).isSubset(of: ["kind", "values", "row", "undo"])) } else { Issue.record("nothing was sent") }
    }
  }

  @Test(arguments: ReceiptCase.all) func the_form_the_list_the_lock_screen_and_what_is_kept_say_the_same(_ one: ReceiptCase) async throws {
    let world = try World(), id = one.job.id, form = Form.sccvCustomer
    try await world.station.openGuestShop()
    // The contract refuses the receipt of another job or kind, so no message brings it here. The rule does not take it for evidence either.
    let foreign = one.job.receipt.map { $0.jobId != id || $0.kind != one.job.kind } ?? false
    #expect(((try? one.job.check()) == nil) == foreign)
    var entry = Entry(id: id, kind: one.sent.kind, formId: form.id, formVersion: form.version, values: one.sent.values, send: one.sent.values, at: world.timers.now)
    (entry.row, entry.shopId) = (one.sent.row, world.guest.shopId)
    (entry.over, entry.goneRow) = (one.sent.undo?.targetJobId, one.sent.undo?.goneRowKey)
    if foreign { #expect(one.job.proof(for: entry, head: one.headRev) == .open) }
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

/// The shared table of answers: what does the database say about this entry? See packages/contract/stories/README.md.
struct AnswerCase: Decodable, Sendable, CustomTestStringConvertible {
  struct Sent: Decodable, Sendable { var id: String, kind: JobKind, shopId: String, draftId: String? }
  var name: String, sent: Sent, answer: JSON, gives: String, id: String?, why: String
  var testDescription: String { name }

  static let file = Recorded.repo.appending(path: "packages/contract/stories/answers.json")
  static let all = try! JSONDecoder().decode([AnswerCase].self, from: Data(contentsOf: file))
}

@Suite struct AnswerTableTests {
  @Test func no_case_is_lost() {
    #expect(AnswerCase.all.count >= 21)
    for answer in ["job", "null", "unclear"] { #expect(AnswerCase.all.contains { $0.gives == answer }) }
  }
  @Test(arguments: AnswerCase.all) func the_answer_says_what_stands_in_the_table(_ one: AnswerCase) throws {
    func said() throws -> String {
      do { return try "job " + cloudAnswer(Contract.write(one.answer), id: one.sent.id, shopId: one.sent.shopId, kind: one.sent.kind, draftId: one.sent.draftId).id }
      catch Unclear.noSuchJob { return "null" }
      catch is Unclear { return "unclear" }
    }
    #expect(try said() == (one.gives == "job" ? "job " + one.id! : one.gives), "\(one.why)")
  }
}
