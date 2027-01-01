// The tests of store.test.ts and says.test.ts, under the same names.
import Foundation
import Testing
@testable import Kit

private let id = Recorded.add.job.id
private let t0 = Date(timeIntervalSince1970: 1_800_000_000)
private let fresh = Page(shopId: Recorded.shopId).receive(Recorded.snapshot, at: t0)
private let saved = Recorded.event("job-saved"), undone = Recorded.event("job-undone")
private let full = Recorded.event("screen-full"), part = Recorded.event("screen-part")
private func newId() -> String { UUID().uuidString.lowercased() }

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
      page = page.receive(event, at: t0)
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
    let gap = fresh.receive(saved, at: t0)
    #expect(saved.seq > 2 && gap.needSnapshot && gap.jobs[id]?.state == .waiting)
    #expect(!gap.receive(Recorded.snapshot.at(saved.seq + 1), at: t0).needSnapshot)
  }
  @Test func old_fence_is_ignored() {
    #expect(fresh.receive(saved.at(2, fence: fresh.fence - 1), at: t0 + 9) == fresh)
    #expect(fresh.receive(Recorded.snapshot.at(1, fence: fresh.fence + 1), at: t0).fence == fresh.fence + 1)
    var other = saved
    other.shopId = newId()
    #expect(fresh.receive(other, at: t0) == fresh)
  }
  @Test func late_success_after_restore_is_not_shown_as_saved() {
    let one = fresh.receive(saved.at(2), at: t0)
    #expect(one.jobs[id]?.state == .saved)
    let two = one.receive(undone.at(3).withJob { $0.headRev = 9 }, at: t0)
    #expect(two.receive(saved.at(4).withJob { $0.headRev = 9 }, at: t0).jobs[id]?.state == .undone)
    let late = two.reconnected().receive(Recorded.snapshot.withShot { $0.headRev = 9; $0.jobs = [saved.job.job] }, at: t0)
    #expect(late.jobs[id]?.state == .undone && late.headRev == 9)
  }
  /// Every pair of states, in both orders: the higher version always stays.
  @Test func an_older_version_never_wins() {
    let states = JobState.allCases.map { Recorded.event("job-" + $0.rawValue.replacingOccurrences(of: "_", with: "-")).job.job }
    for a in states { for b in states {
      var (low, high) = (a, b)
      (low.stateVersion, high.stateVersion) = (4, 5)
      #expect(Page.latest(high, low) == high && Page.latest(low, high) == high)
    } }
  }
  @Test func repeated_seq_changes_nothing() {
    let first = fresh.receive(saved.at(2), at: t0 + 10)
    #expect(first.receive(undone.at(2), at: t0 + 20) == first)
  }
  @Test func asks_for_a_snapshot_when_a_record_arrives_ahead_of_a_saved_job() {
    let checking = fresh.receive(Recorded.event("job-checking").at(2), at: t0)
    let ahead = checking.receive(Recorded.event("record-upsert").at(3).with { if case .record(var r) = $0 { r.rev = saved.job.headRev + 1; $0 = .record(r) } }, at: t0)
    let late = ahead.receive(saved.at(4), at: t0)
    #expect(late.needSnapshot && late.headRev == ahead.headRev && late.jobs[id]?.state == .checking)
    let now = late.receive(Recorded.snapshot.at(5).withShot { $0.headRev = ahead.headRev; $0.jobs = [saved.job.job] }, at: t0)
    #expect(!now.needSnapshot && now.jobs[id]?.state == .saved)
  }
  @Test func stale_screen_shows_its_age() {
    #expect(Page(shopId: Recorded.shopId).signalAge(at: t0) == nil)
    #expect(fresh.receive(full, at: t0).signalAge(at: t0 + 3) == 3)
  }
  @Test(arguments: [25, 43, 50]) func merges_text_and_colour_rows(_ rows: Int) throws {
    guard case .full(var f) = full.body, case .part(let p) = part.body else { return }
    let pad = Data(repeating: 32, count: rows * 80).base64EncodedString()
    (f.rows, f.cells, f.colours) = (rows, pad, pad)
    let first = fresh.receive(full.with { $0 = .full(f) }, at: t0), second = first.receive(part, at: t0)
    let row = try #require(p.changed.first), start = row.row * 80
    #expect(second.screen?.cells.count == rows * 80)
    #expect(second.screen.map { Data($0.cells[start..<start + 80]).base64EncodedString() } == row.cells)
    #expect(second.screen.map { Data($0.colours[start..<start + 80]).base64EncodedString() } == row.colours)
    #expect(second.screen?.cells[start - 1] == 32 && first.screen?.cells[start + 2] == 32)
    #expect([second.screen?.row, second.screen?.col] == p.cursor && second.screen?.frame == p.frame)
  }
  @Test func missed_change_asks_for_full_screen() {
    let first = fresh.receive(full, at: t0)
    let bad = first.receive(part.with { if case .part(var p) = $0 { (p.baseFrame, p.frame) = (8, 9); $0 = .part(p) } }, at: t0)
    #expect(bad.needFullScreen && bad.screen == first.screen)
    #expect(!bad.receive(full.at(4).with { if case .full(var f) = $0 { f.frame = 10; $0 = .full(f) } }, at: t0).needFullScreen)
    #expect(first.receive(part.with { if case .part(var p) = $0 { p.changed[0].row = 25; $0 = .part(p) } }, at: t0).needFullScreen)
  }
  @Test func tracks_boxes_keyboard_line_and_power() {
    let start = Recorded.event("box-started")
    guard case .box(let box) = start.body else { return }
    let one = fresh.receive(full, at: t0).receive(part, at: t0).receive(start, at: t0)
    #expect(one.latestBox[box.jobId] == box.key)
    let two = one.receive(Recorded.event("box-matched"), at: t0)
    let three = two.receive(start.at(6).with { $0 = .box(.init(jobId: "other", key: box.key, phase: .started)) }, at: t0)
    #expect(three.boxes[box.jobId]?[box.key] == .matched && three.boxes["other"]?[box.key] == .started)
    let four = three.receive(Recorded.event("keyboard-mine").at(7), at: t0)
    #expect(four.keyboard?.mine == true)
    let five = four.receive(Recorded.event("line-paused").at(8), at: t0)
    #expect(five.paused && five.lineReason == "closed_for_today")
    let stopped = five.receive(Recorded.event("power-stopped").at(9), at: t0)
    #expect(stopped.power == .stopped && stopped.needSnapshot)
  }
}

@Suite struct SaysTests {
  func job(_ state: JobState) -> LiveEvent { Recorded.event("job-" + state.rawValue.replacingOccurrences(of: "_", with: "-")) }
  func page(_ state: JobState) -> Page { fresh.receive(job(state).at(2), at: t0) }
  func shot(_ change: (inout LiveEvent.Snapshot) -> Void) -> Page { fresh.receive(Recorded.snapshot.at(2).withShot(change), at: t0) }

  @Test(arguments: JobState.allCases) func recorded(_ state: JobState) {
    let said = says(page(state), id)
    #expect(said.name.rawValue == state.rawValue)
    #expect(said.position == (state == .waiting ? 3 : nil))
    #expect((said.line != nil) == (state == .saved))
  }
  @Test func old_refusal_stays_in_its_language() { #expect(page(.refused).jobs[id]?.reason == "CODIGO JA CADASTRADO") }
  @Test func offline_never_says_saved() {
    #expect(says(page(.saved), id, PhoneState(offline: true)) == Status(name: .offline, offline: true, waiting: 0))
    #expect(says(page(.typing), id, PhoneState(offline: true)).name == .typing)
    #expect(says(page(.saved), "new", PhoneState(waiting: 3, offline: true)) == Status(name: .waiting_on_phone, offline: true, waiting: 3))
    #expect(says(page(.saved).reconnected(), id).name == .refreshing)
  }
  @Test func waking_has_its_own_words() {
    #expect(says(fresh, id, PhoneState(databaseAsleep: true)).name == .database_asleep)
    #expect(says(fresh, id, PhoneState(machine: .starting)).name == .machine_starting)
    #expect(says(fresh, id, PhoneState(machine: .wait)).name == .machine_wait)
    #expect(says(fresh.receive(Recorded.event("power-stopped").at(2), at: t0), id).name == .power_cut)
    #expect(says(fresh.receive(Recorded.event("line-paused").at(2), at: t0), id).name == .line_paused)
    #expect(says(fresh.receive(Recorded.event("keyboard-other").at(2), at: t0), id).name == .keyboard_taken)
  }
  @Test(arguments: [Place.cloud, .practice, .old_pc]) func only_a_matching_phone_uses_a_receipt(_ place: Place) {
    var row = page(.saved).jobs[id]!
    row.receipt!.place = place
    let now = shot { $0.headRev = row.receipt!.rev; $0.jobs = [row] }
    for mode in [Place.cloud, .practice, .old_pc] {
      let said = says(now, id, PhoneState(mode: mode))
      let good: Status.Name = [.cloud: .saved, .practice: .practice, .old_pc: .read_back][mode]!
      #expect(said.name == (mode == place ? good : .refreshing))
      #expect((said.line != nil) == (mode == .cloud && place == .cloud))
    }
  }
  @Test(arguments: JobKind.allCases) func receipt_line_comes_from_this_job(_ kind: JobKind) {
    var row = page(.saved).jobs[id]!
    (row.kind, row.receipt!.kind, row.receipt!.rowsBefore, row.receipt!.rowsAfter) = (kind, kind, 45, kind == .add ? 46 : 45)
    // An undo has its own evidence: the entry and the record that it took back, and one row less.
    if kind == .undo { (row.receipt!.changedRowKey, row.receipt!.fields, row.receipt!.targetJobId, row.receipt!.goneRowKey, row.receipt!.laterJobsSame, row.receipt!.rowsBefore) = (nil, [], newId(), "23", true, 46) }
    let head = row.receipt!.rev
    #expect(says(shot { $0.headRev = head; $0.jobs = [row] }, id).line == (kind == .add ? .init(kind: kind, added: 1, unchanged: 45) : .init(kind: kind)))
    row.receipt!.jobId = newId()
    #expect(says(shot { $0.jobs = [row] }, id).name != .saved)
  }
  @Test func restore_makes_other_receipts_old_until_the_next_snapshot() {
    let other = newId()
    let now = page(.saved).receive(job(.saved).at(3).withJob { j in
      (j.headRev, j.job.id, j.job.kind) = (9, other, .restore)
      (j.job.receipt!.jobId, j.job.receipt!.kind, j.job.receipt!.rev) = (other, .restore, 9)
    }, at: t0)
    #expect(says(now, id).name == .refreshing)
  }
  @Test func leaving_out_an_undone_job_cannot_bring_back_a_late_receipt() {
    let gone = page(.saved).receive(undone.at(3).withJob { $0.headRev = 9 }, at: t0)
    let omitted = gone.receive(Recorded.snapshot.at(4).withShot { $0.headRev = 9; $0.jobs = [] }, at: t0)
    #expect(says(omitted.receive(job(.saved).at(5).withJob { $0.headRev = 9 }, at: t0), id).name != .saved)
  }
  @Test(arguments: [("aws", Status.Name.waiting), ("starting", .machine_starting), ("database", .database_asleep), ("wait", .machine_wait), ("practice", .waiting), ("old-app", .old_app)])
  func the_door_decides_the_words(_ answer: String, _ name: Status.Name) {
    #expect(says(page(.waiting), id, PhoneState(door: Recorded.read(DoorAnswer.self, "requests/door-answer-" + answer))).name == name)
  }
}
