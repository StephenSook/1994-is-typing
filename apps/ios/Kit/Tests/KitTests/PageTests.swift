// The tests of store.test.ts and says.test.ts, under the same names.
import Foundation
import Testing
@testable import Kit

private let id = Recorded.add.job.id
private let fresh = Page(shopId: Recorded.shopId).receive(Recorded.snapshot)
private let saved = Recorded.event("job-saved"), undone = Recorded.event("job-undone")
private let full = Recorded.event("screen-full"), part = Recorded.event("screen-part")
private func newId() -> String { UUID().uuidString.lowercased() }

/// The page and what is known of the entries, fed like the app feeds them.
private struct Both {
  var page = Page(shopId: Recorded.shopId), book = Book(shopId: Recorded.shopId), time = 100.0
  private var date: Date { Date(timeIntervalSince1970: time) }
  func receive(_ e: LiveEvent) -> Both {
    var next = self, told: [Page.Told]
    next.time += 1
    if next.book.line == .none { next.book.knocks(); next.book.lineOpens() }
    (next.page, told) = page.hear(e)
    for one in told {
      switch one {
      case .lost: next.book.lost()
      case .oldRights: break
      case .job: next.book.hint(Hint(e.job.job), next.time, next.date)
      case .picture(let rights):
        guard case .snapshot(let shot) = e.body else { break }
        next.book.picture(shot.jobs.map(Hint.init), rights: rights, next.time, next.date)
      }
    }
    return next
  }
  /// The shop is asked about it and says this, in time.
  func answer(_ job: JobInSnapshot?) -> Both {
    var next = self
    var job = job
    job?.rights = book.rights
    let number = next.book.ask(job?.id ?? id, time, date)
    _ = next.book.answer(number, job, proves: job?.proves(nil) ?? false, time)
    return next
  }
  func reconnected() -> Both {
    var next = self
    next.page = page.reconnected()
    next.book.lineEnds()
    return next
  }
  var word: Book.Word { book.word(id) }
}
private let begun = Both().receive(Recorded.snapshot)

@Suite struct PageTests {
  /// One whole save that was recorded from the real program: every event in its order, from the empty form to the receipt.
  @Test func a_real_save_from_the_first_key_to_the_receipt() throws {
    let flow = try #require(Recorded.load("flows").first { $0.name == "flows/sccv-add-customer" })
    guard case .list(let list) = flow.value else { Issue.record("no events"); return }
    let events = try list.map { try Contract.read(LiveEvent.self, from: $0) }
    #expect(events.count >= 150)
    let form = Form.sccvCustomer, table = try #require(OldType.letters?.table("cp860"))
    var page = Page(shopId: events[0].shopId), states: [JobState] = [], typed: [String: String] = [:], receipt: ReceiptView?
    for event in events {
      page = page.receive(event)
      #expect(!page.needSnapshot && !page.needFullScreen)
      if case .job(let news) = event.body { (states, receipt) = (states + [news.job.state], news.job.receipt) }
      if case .box(let box) = event.body, box.phase == .matched, let field = form.fields.first(where: { $0.key == box.key }), let screen = page.screen {
        typed[box.key] = typedSoFar(screen, table, at: field.box.at)
      }
    }
    #expect(states == [.waiting, .typing, .checking, .saved])
    let proof = try #require(receipt), checks = ReceiptChecks(proof)
    #expect(checks.screenRight && checks.fileRight && checks.rowsRight == true)
    // Nobody sent the number of the customer. The machine found it, and the receipt shows it.
    #expect(proof.fields.filter { $0.asked == nil }.map { [$0.key, $0.shown, $0.found] } == [["code", "23", "23"]])
    // Every box that the machine called right is right in the picture that the phone draws too.
    #expect(typed.count == proof.fields.count)
    for line in proof.fields { #expect(typed[line.key]?.trimmed == line.shown?.trimmed, "\(line.key)") }
    let boxes = Set(form.fields.map(\.key))
    #expect(proof.fields.allSatisfy { boxes.contains($0.key) })
  }
  @Test func seq_gap_asks_for_snapshot() {
    let gap = begun.receive(saved)
    #expect(saved.seq > 2 && gap.page.needSnapshot && begun.word == .state(.waiting))
    #expect(gap.word == .checking(again: false), "its version and its state count all the same, and nothing is proven by it")
    #expect(!gap.receive(Recorded.snapshot.at(saved.seq + 1)).page.needSnapshot)
  }
  @Test func old_fence_is_ignored() {
    #expect(fresh.receive(saved.at(2, fence: fresh.fence - 1)) == fresh)
    #expect(fresh.receive(Recorded.snapshot.at(1, fence: fresh.fence + 1)).fence == fresh.fence + 1)
    var other = saved
    other.shopId = newId()
    #expect(fresh.receive(other) == fresh)
  }
  @Test func late_success_after_restore_is_not_shown_as_saved() {
    let one = begun.receive(saved.at(2)).answer(saved.job.job)
    #expect(one.word == .plain(.saved))
    let two = one.receive(undone.at(3).withJob { $0.headRev = 9 })
    #expect(two.receive(saved.at(4).withJob { $0.headRev = 9 }).word == .checking(again: true))
    let late = two.reconnected().receive(Recorded.snapshot.withShot { $0.headRev = 9; $0.jobs = [saved.job.job] })
    #expect(late.word == .checking(again: true) && late.page.headRev == 9)
    #expect(late.answer(saved.job.job).word == .checking(again: true) && late.answer(undone.job.job).word == .plain(.undone))
  }
  /// Every pair of states, in both orders: the higher version always stays.
  @Test func an_older_version_never_wins() {
    let states = JobState.allCases.map { Recorded.event("job-" + $0.rawValue.replacingOccurrences(of: "_", with: "-")).job.job }
    for a in states { for b in states {
      var (low, high) = (a, b)
      (low.stateVersion, high.stateVersion) = (4, 5)
      for order in [[low, high], [high, low]] {
        var book = Book(shopId: Recorded.shopId)
        for job in order { book.hint(Hint(job), 1, Date(timeIntervalSince1970: 1)) }
        #expect(book.facts(high.id)?.version == 5 && book.facts(high.id)?.state == high.state)
      }
    } }
  }
  @Test func repeated_seq_changes_nothing() {
    let first = fresh.receive(saved.at(2))
    #expect(first.receive(undone.at(2)) == first)
  }
  @Test func asks_for_a_snapshot_when_a_record_arrives_ahead_of_a_saved_job() {
    let checking = begun.receive(Recorded.event("job-checking").at(2))
    let ahead = checking.receive(Recorded.event("record-upsert").at(3).with { if case .record(var r) = $0 { r.rev = saved.job.headRev + 1; $0 = .record(r) } })
    let late = ahead.receive(saved.at(4))
    // The book of now is the later one, and nobody believes the word alone.
    #expect(late.page.headRev == ahead.page.headRev && late.word == .checking(again: false))
    let now = late.receive(Recorded.snapshot.at(5).withShot { $0.headRev = ahead.page.headRev; $0.jobs = [saved.job.job] })
    #expect(!now.page.needSnapshot && now.word == .checking(again: false) && now.answer(saved.job.job).word == .plain(.saved))
  }
  @Test(arguments: [25, 43, 50]) func merges_text_and_colour_rows(_ rows: Int) throws {
    guard case .full(var f) = full.body, case .part(let p) = part.body else { return }
    let pad = Data(repeating: 32, count: rows * 80).base64EncodedString()
    (f.rows, f.cells, f.colours) = (rows, pad, pad)
    let first = fresh.receive(full.with { $0 = .full(f) }), second = first.receive(part)
    let row = try #require(p.changed.first), start = row.row * 80
    #expect(second.screen?.cells.count == rows * 80)
    #expect(second.screen.map { Data($0.cells[start..<start + 80]).base64EncodedString() } == row.cells)
    #expect(second.screen.map { Data($0.colours[start..<start + 80]).base64EncodedString() } == row.colours)
    #expect(second.screen?.cells[start - 1] == 32 && first.screen?.cells[start + 2] == 32)
    #expect([second.screen?.row, second.screen?.col] == p.cursor && second.screen?.frame == p.frame)
  }
  @Test func missed_change_asks_for_full_screen() {
    let first = fresh.receive(full)
    let bad = first.receive(part.with { if case .part(var p) = $0 { (p.baseFrame, p.frame) = (8, 9); $0 = .part(p) } })
    #expect(bad.needFullScreen && bad.screen == first.screen)
    #expect(!bad.receive(full.at(4).with { if case .full(var f) = $0 { f.frame = 10; $0 = .full(f) } }).needFullScreen)
    #expect(first.receive(part.with { if case .part(var p) = $0 { p.changed[0].row = 25; $0 = .part(p) } }).needFullScreen)
  }
  @Test func tracks_boxes_keyboard_line_and_power() {
    let start = Recorded.event("box-started")
    guard case .box(let box) = start.body else { return }
    let one = fresh.receive(full).receive(part).receive(start)
    #expect(one.latestBox[box.jobId] == box.key)
    let two = one.receive(Recorded.event("box-matched"))
    let three = two.receive(start.at(6).with { $0 = .box(.init(jobId: "other", key: box.key, phase: .started)) })
    #expect(three.boxes[box.jobId]?[box.key] == .matched && three.boxes["other"]?[box.key] == .started)
    let four = three.receive(Recorded.event("keyboard-mine").at(7))
    #expect(four.keyboard?.mine == true)
    let five = four.receive(Recorded.event("line-paused").at(8))
    #expect(five.paused && five.lineReason == "closed_for_today")
    let stopped = five.receive(Recorded.event("power-stopped").at(9))
    #expect(stopped.power == .stopped && stopped.needSnapshot)
  }
}

@Suite struct SaysTests {
  func job(_ state: JobState) -> LiveEvent { Recorded.event("job-" + state.rawValue.replacingOccurrences(of: "_", with: "-")) }

  @Test(arguments: JobState.allCases) func recorded(_ state: JobState) {
    let now = begun.receive(job(state).at(2)), said = says(now.book.facts(id)?.state, now.book.position(id), now.page)
    // Only an answer says that it is saved or undone.
    #expect(said.name.rawValue == ([.saved, .undone].contains(state) ? "checking" : state.rawValue))
    #expect(said.position == (state == .waiting ? 3 : nil) && said.line == nil)
  }
  @Test func old_refusal_stays_in_its_language() { #expect(begun.receive(job(.refused).at(2)).book.reason(id) == "CODIGO JA CADASTRADO") }
  @Test func offline_never_says_saved() {
    #expect(says(.waiting, 0, fresh, PhoneState(offline: true)) == Status(name: .offline, offline: true, waiting: 0))
    #expect(says(.typing, nil, fresh, PhoneState(offline: true)).name == .typing)
    #expect(says(nil, nil, fresh, PhoneState(waiting: 3, offline: true)) == Status(name: .waiting_on_phone, offline: true, waiting: 3))
    // What is proven stays true, and it says when that was.
    let good = begun.receive(saved.at(2)).answer(saved.job.job), at = Date(timeIntervalSince1970: good.time)
    #expect(good.word == .plain(.saved) && good.reconnected().word == .timed(.saved, at))
    var off = good
    off.book.offline()
    #expect(off.word == .timed(.saved, at))
  }
  @Test func waking_has_its_own_words() {
    func says(_ page: Page, _ phone: PhoneState = PhoneState()) -> Status.Name { Kit.says(.waiting, 0, page, phone).name }
    #expect(says(fresh, PhoneState(databaseAsleep: true)) == .database_asleep)
    #expect(says(fresh, PhoneState(machine: .starting)) == .machine_starting)
    #expect(says(fresh, PhoneState(machine: .wait)) == .machine_wait)
    #expect(says(fresh.receive(Recorded.event("power-stopped").at(2))) == .power_cut)
    #expect(says(fresh.receive(Recorded.event("line-paused").at(2))) == .line_paused)
    #expect(says(fresh.receive(Recorded.event("keyboard-other").at(2))) == .keyboard_taken)
  }
  @Test(arguments: [Place.cloud, .practice, .old_pc]) func only_a_matching_place_uses_a_receipt(_ place: Place) {
    var row = saved.job.job
    row.receipt!.place = place
    for mode in [Place.cloud, .practice, .old_pc] { #expect((row.proof(for: nil, place: mode) == .good) == (mode == place)) }
    // This app asks only about the shop in the cloud.
    #expect(row.proves(nil) == (place == .cloud))
    #expect(begun.receive(saved.at(2)).answer(row).word == (place == .cloud ? .plain(.saved) : .couldNotTell))
  }
  @Test(arguments: JobKind.allCases) func receipt_line_comes_from_this_job(_ kind: JobKind) {
    var row = saved.job.job
    (row.kind, row.receipt!.kind, row.receipt!.rowsBefore, row.receipt!.rowsAfter) = (kind, kind, 45, kind == .add ? 46 : 45)
    // An undo has its own evidence: the entry and the record that it took back, and one row less.
    if kind == .undo { (row.receipt!.changedRowKey, row.receipt!.fields, row.receipt!.targetJobId, row.receipt!.goneRowKey, row.receipt!.laterJobsSame, row.receipt!.rowsBefore) = (nil, [], newId(), "23", true, 46) }
    #expect(row.proves(nil) && savedLine(row.receipt!) == (kind == .add ? .init(kind: kind, added: 1, unchanged: 45) : .init(kind: kind)))
    row.receipt!.jobId = newId()
    #expect(!row.proves(nil) && begun.answer(row).word != .plain(.saved))
  }
  @Test func restore_makes_other_proofs_old_until_the_next_answer() {
    let now = begun.receive(saved.at(2)).answer(saved.job.job).receive(job(.saved).at(3).withJob { j in
      (j.headRev, j.job.id, j.job.kind) = (9, newId(), .restore)
      (j.job.receipt!.jobId, j.job.receipt!.kind, j.job.receipt!.rev) = (j.job.id, .restore, 9)
    })
    #expect(now.word == .checking(again: true) && now.answer(saved.job.job).word == .plain(.saved))
  }
  @Test func leaving_out_an_undone_job_cannot_bring_back_a_late_receipt() {
    let gone = begun.receive(saved.at(2)).answer(saved.job.job).receive(undone.at(3).withJob { $0.headRev = 9 })
    let omitted = gone.receive(Recorded.snapshot.at(4).withShot { $0.headRev = 9; $0.jobs = [] }).receive(saved.at(5).withJob { $0.headRev = 9 })
    #expect(omitted.word == .checking(again: true) && omitted.answer(saved.job.job).word == .checking(again: true))
  }
  @Test(arguments: [("aws", Status.Name.waiting), ("starting", .machine_starting), ("database", .database_asleep), ("wait", .machine_wait), ("practice", .waiting), ("old-app", .old_app)])
  func the_door_decides_the_words(_ answer: String, _ name: Status.Name) {
    #expect(says(.waiting, 0, fresh, PhoneState(door: Recorded.read(DoorAnswer.self, "requests/door-answer-" + answer))).name == name)
  }
}
