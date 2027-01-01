import Foundation
import Testing
@testable import Kit

/// The shared table of receipts: may this device say Saved? See packages/contract/stories/README.md.
/// The page and the Android app answer the same file.
struct ReceiptCase: Decodable, Sendable, CustomTestStringConvertible {
  struct Undo: Decodable, Sendable { var targetJobId: String, goneRowKey: String }
  struct Sent: Decodable, Sendable { var kind: JobKind, values: Vals, row: Job.Row?, undo: Undo?, restore: Int? }
  var name: String, sent: Sent?, hiddenFor: [String: [Role]]?, formWithout: [String]?, contract: String?, job: JobInSnapshot, headRev: Int, saved: Bool, why: String
  var testDescription: String { name }

  static let file = Recorded.repo.appending(path: "packages/contract/stories/receipts.json")
  static let all = try! JSONDecoder().decode([ReceiptCase].self, from: Data(contentsOf: file))
}

@MainActor @Suite struct ReceiptTableTests {
  /// A file with fewer cases than it had is not a file that we agree with.
  private let cases = 174

  @Test func no_case_is_lost_and_none_says_something_that_this_runner_does_not_know() throws {
    #expect(ReceiptCase.all.count >= cases)
    #expect(Set(ReceiptCase.all.map(\.name)).count == ReceiptCase.all.count)
    for saved in [true, false] { #expect(ReceiptCase.all.filter { $0.saved == saved }.count > 15) }
    guard case .list(let raw) = try JSONDecoder().decode(JSON.self, from: Data(contentsOf: ReceiptCase.file)) else { Issue.record("no list"); return }
    for case .object(let one) in raw {
      #expect(Set(one.keys).subtracting(["hiddenFor", "formWithout", "contract"]) == ["name", "sent", "job", "headRev", "saved", "why"])
      if case .object(let sent)? = one["sent"] { #expect(Set(sent.keys).isSubset(of: ["kind", "values", "row", "undo", "restore"])) } else { #expect(one["sent"] == .null) }
    }
  }

  /// The machine finds the number of a new customer by itself. The receipt never says that this phone sent it.
  @Test func only_boxes_that_were_sent_count_as_sent_and_all_that_match_are_counted() throws {
    func receipt(_ name: String) throws -> (Entry, ReceiptView) {
      let one = try #require(ReceiptCase.all.first { $0.name == name })
      let sent = try #require(one.sent)
      return (Entry(id: one.job.id, kind: sent.kind, formId: "customer", formVersion: 1, values: sent.values, send: sent.values, at: Date()), try #require(one.job.receipt))
    }
    let (entry, filled) = try receipt("a new customer")
    #expect(filled.fields.filter { !entry.sent($0.key) }.map(\.key) == ["code", "group"] && filled.fields.count == 11)
    #expect(ReceiptChecks(filled).right == 11)
    var wrong = filled
    // One that is wrong in the file, one that is wrong on the screen, and one that the screen cannot show.
    wrong.fields[0].found = "ANN"
    wrong.fields[1].shown = "RUA"
    (wrong.fields[2].shown, wrong.fields[2].notSeenOnScreen) = (nil, true)
    #expect(ReceiptChecks(wrong).right == 9)
  }

  @Test(arguments: ReceiptCase.all) func the_form_the_list_the_lock_screen_and_what_is_kept_say_the_same(_ one: ReceiptCase) async throws {
    let world = try World(), id = one.job.id
    var form = Form.sccvCustomer
    // What the contract refuses comes here in no message. The rule does not take it for evidence either.
    #expect(((try? one.job.check()) == nil) == (one.contract == "refuses"))
    let foreign = one.job.receipt.map { $0.jobId != id || $0.kind != one.job.kind || Set($0.fields.map(\.key)).count != $0.fields.count } ?? false
    try await world.station.openGuestShop()
    let entry = one.sent.map { sent in
      var entry = Entry(id: id, kind: sent.kind, formId: form.id, formVersion: form.version, values: sent.values, send: sent.values, at: world.timers.now)
      (entry.row, entry.shopId) = (sent.row, world.guest.shopId)
      (entry.over, entry.goneRow) = (sent.undo?.targetJobId ?? sent.restore.map(String.init), sent.undo?.goneRowKey)
      return entry
    }
    // The app has its form built in, and that one hides nothing. So another form is asked where the rule is. And where nothing was sent, this
    // phone shows the entry of another device.
    form.fields.removeAll { one.formWithout?.contains($0.key) == true }
    for i in form.fields.indices { if let roles = one.hiddenFor?[form.fields[i].key] { form.fields[i].hiddenFor = roles } }
    #expect((one.job.state == .saved && one.job.proof(for: entry, head: one.headRev, form: form) == .good) == one.saved, "the rule: \(one.why)")
    guard let entry, one.hiddenFor == nil, one.formWithout == nil else { return }
    if foreign { #expect(one.job.proof(for: entry, head: one.headRev) == (one.job.receipt.map { $0.jobId != id || $0.kind != one.job.kind } == true ? .open : .bad)) }
    try await world.station.storage.remember(entry, life: 0)
    try world.restart()
    await world.station.begin()
    await until { world.sockets.count == 2 }
    world.say(.snapshot(.init(headRev: one.headRev, eventNo: 100, power: .on, paused: false, jobs: [])), 1)
    world.jobs[id] = one.job
    // An answer about something else does not come through the door of the database. The machine can still say it.
    do { try await world.station.read(id) } catch is Unclear { world.say(.job(.init(headRev: one.headRev, job: one.job)), 2) }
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
    #expect(AnswerCase.all.count >= 25)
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

/// The shared table of previews: what does an answer of preview_undo say? See packages/contract/stories/README.md.
struct PreviewCase: Decodable, Sendable, CustomTestStringConvertible {
  struct Asked: Decodable, Sendable { var target_job_id: String, expected_head: Int }
  struct Add: Decodable, Sendable { var file: String, changedRowKey: String, fields: [ReceiptView.Line]? }
  var name: String, program: String?, asked: Asked, of: Add, answer: JSON, gives: String, why: String
  var testDescription: String { name }

  private static let file = try! JSONDecoder().decode([JSON].self, from: Data(contentsOf: Recorded.repo.appending(path: "packages/contract/stories/previews.json")))
  static let count = file.count
  /// The cases with "refused" are about the words that a person reads after a no. These are about the answer itself.
  static let all = file.filter { $0.keys.contains("answer") }.map { try! JSONDecoder().decode(PreviewCase.self, from: Contract.write($0)) }
}

@MainActor @Suite struct PreviewTableTests {
  @Test func no_case_is_lost() {
    #expect(PreviewCase.count >= 31 && PreviewCase.all.count >= 20)
    #expect(Set(PreviewCase.all.map(\.gives)) == ["making", "preview", "unclear"])
  }
  @Test(arguments: PreviewCase.all) func the_answer_says_what_stands_in_the_table(_ one: PreviewCase) async throws {
    let body = try Contract.write(one.answer), shop = Recorded.shopId
    let addresses = try #require(Addresses(url: "https://db.invalid", key: "publishable", gate: "https://gate.invalid"))
    let client = Backend(addresses, session: DoorRequest(shopId: shop, guestCredential: shop), send: { _ in (body, 200) })
    let said: String
    // The saved add, as its receipt names it, and the form of its program.
    let form = try one.program.map { try Contract.read(Form.self, from: Data(contentsOf: Recorded.repo.appending(path: "programs/\($0)/form.json"))) } ?? .sccvCustomer
    var add = try #require(Recorded.event("job-saved").job.job.receipt)
    (add.file, add.changedRowKey, add.fields) = (one.of.file, one.of.changedRowKey, one.of.fields ?? add.fields)
    do { said = try await client.previewUndo(one.asked.target_job_id, head: one.asked.expected_head).map { $0.takes(add, form) ? "preview" : "unclear" } ?? "making" } catch { said = "unclear" }
    #expect(said == one.gives, "\(one.why)")
  }
}

/// A complete request of every program, with the receipt that came of it. See packages/contract/stories/README.md.
struct ProgramCase: Decodable, Sendable, CustomTestStringConvertible {
  var program: String, sent: Vals, job: JobInSnapshot
  var testDescription: String { program }
  static let all = try! JSONDecoder().decode([ProgramCase].self, from: Data(contentsOf: Recorded.repo.appending(path: "packages/contract/stories/programs.json")))
}

@Suite struct ProgramTableTests {
  @Test func there_is_one_of_each_of_the_five_programs() { #expect(Set(ProgramCase.all.map(\.program)).count == 5) }
  @Test(arguments: ProgramCase.all) func the_whole_receipt_is_saved_and_without_any_one_of_its_boxes_it_is_not(_ one: ProgramCase) throws {
    let form = try Contract.read(Form.self, from: Data(contentsOf: Recorded.repo.appending(path: "programs/\(one.program)/form.json")))
    let entry = Entry(id: one.job.id, kind: .add, formId: form.id, formVersion: form.version, values: one.sent, send: one.sent, at: Date())
    func saved(without left: String) -> Bool {
      var job = one.job
      job.receipt!.fields.removeAll { $0.key == left }
      return job.proof(for: entry, form: form) == .good
    }
    #expect(one.job.receipt?.fields.count == form.fields.count)
    #expect(saved(without: ""))
    #expect(form.fields.map(\.key).filter(saved) == [])
  }
}
