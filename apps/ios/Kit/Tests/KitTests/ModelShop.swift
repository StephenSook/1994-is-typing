// The truth for RandomTests: a small shop that keeps jobs and records as the real one does, and remembers what it was sent.
// It judges nothing about the app. It only knows what it was asked, what it answered, and what stands in its book.
import Foundation
@testable import Kit

struct Dice: RandomNumberGenerator {
  private var state: UInt64
  init(_ seed: UInt64) { state = seed }
  mutating func next() -> UInt64 {
    state &+= 0x9e37_79b9_7f4a_7c15
    var z = state
    z = (z ^ (z >> 30)) &* 0xbf58_476d_1ce4_e5b9
    z = (z ^ (z >> 27)) &* 0x94d0_49bb_1331_11eb
    return z ^ (z >> 31)
  }
  mutating func roll(_ sides: Int) -> Int { Int.random(in: 0..<sides, using: &self) }
  mutating func chance(_ percent: Int) -> Bool { roll(100) < percent }
}

@MainActor final class ModelShop {
  struct Work { var job: JobInSnapshot, send: Vals, target: String?, key: String?, rowVersion: Int?, right = true }
  struct Row { var key: String, version: Int, words: Vals, by: String }
  struct Shot { var headRev: Int, eventNo: Int, jobs: [JobInSnapshot] }
  let shop: GuestShop, own: Bool
  var work: [String: Work] = [:], order: [String] = [], rows: [Row] = []
  var headRev = 1, eventNo = 1, over = false, nextKey = 100
  /// What it could have said at each moment before now.
  var before: [Shot] = []
  /// How many of the last jobs a picture has. A small one leaves some out that the phone knows.
  let lists: Int
  /// The machine also says when it has typed everything and reads it back.
  let checks: Bool
  init(_ shop: GuestShop, own: Bool, lists: Int = 30, checks: Bool = false) { (self.shop, self.own, self.lists, self.checks) = (shop, own, lists, checks) }

  var shot: Shot { Shot(headRev: headRev, eventNo: eventNo, jobs: order.suffix(lists).map { work[$0]!.job }) }
  private func changed() { before.append(shot); eventNo += 1 }

  func take(_ job: Job) -> JobInSnapshot {
    if let known = work[job.id] { return known.job }
    var send: Vals = [:], row: Job.Row?
    switch job.ask {
    case .add(let entry): send = entry.values
    case .edit(let entry, let it): (send, row) = (entry.values, it)
    default: break
    }
    return add(Work(job: JobInSnapshot(id: job.id, kind: job.kind, state: .waiting, stateVersion: 1, queuePosition: 0, reason: nil, receipt: nil), send: send, target: nil, key: row?.key, rowVersion: row?.rowVersion))
  }
  func undo(_ id: String, _ target: String) -> JobInSnapshot {
    if let known = work[id] { return known.job }
    return add(Work(job: JobInSnapshot(id: id, kind: .undo, state: .waiting, stateVersion: 1, queuePosition: 0, reason: nil, receipt: nil), send: [:], target: target, key: nil, rowVersion: nil))
  }
  private func add(_ one: Work) -> JobInSnapshot {
    changed()
    work[one.job.id] = one
    order.append(one.job.id)
    return one.job
  }
  private func set(_ id: String, _ state: JobState, _ receipt: ReceiptView? = nil) {
    work[id]!.job.state = state
    work[id]!.job.stateVersion += 1
    work[id]!.job.queuePosition = state == .waiting ? 0 : nil
    work[id]!.job.receipt = receipt
  }

  /// How the machine ends with a job. In the wrong ones the book holds other words and the machine still calls it saved: the check read
  /// something else, the machine was asked for something else, the box is not on the receipt at all, it is there twice, a box that nobody
  /// filled is there too, it is the receipt of another job, or there is no receipt at all.
  enum End: CaseIterable {
    case saved, refused, unsure, wrongFound, wrongAsked, missing, twice, extra, otherJob, noReceipt
    var wrong: Bool { ![.saved, .refused, .unsure].contains(self) }
  }
  /// The previews that a machine still has to make, by the entry and the book it was asked with: how many questions still get nothing.
  private var undoing: [String: Int] = [:]
  /// What the shop says to one question about an undo: the word of a refusal, "" = not yet, or nil = here it is.
  func mayUndo(_ target: String, _ head: Int, questions: () -> Int) -> String? {
    guard let job = work[target]?.job else { return "not_saved" }
    if job.kind != .add { return "only_an_add" }
    if job.state != .saved { return "not_saved" }
    if head != headRev { return "book_moved" }
    let key = "\(target) \(head)", left = undoing[key] ?? questions()
    undoing[key] = left - 1
    return left > 0 ? "" : nil
  }

  /// The machine takes the next job and goes one step on. It returns the jobs that have a new state.
  func step(_ end: End) -> [JobInSnapshot] {
    guard !over, let id = order.first(where: { [.waiting, .typing, .checking].contains(work[$0]!.job.state) }) else { return [] }
    changed()
    let one = work[id]!
    if one.job.state == .waiting { set(id, .typing); return [work[id]!.job] }
    if checks, one.job.state == .typing { set(id, .checking); return [work[id]!.job] }
    if let target = one.target {
      guard work[target]?.job.state == .saved else { set(id, .refused); return [work[id]!.job] }
      headRev += 1
      let gone = rows.first { $0.by == target }?.key
      rows.removeAll { $0.by == target }
      set(target, .undone)
      var proof = receipt(id, [], key: nil)
      (proof.targetJobId, proof.goneRowKey, proof.laterJobsSame) = (target, gone, true)
      set(id, .saved, proof)
      return [work[target]!.job, work[id]!.job]
    }
    var end = end
    if let key = one.key, rows.first(where: { $0.key == key })?.version != one.rowVersion { end = .refused }
    // A change says nothing about the rest of an old record, so another box beside it is no fault.
    if end == .extra, one.key != nil { end = .twice }
    switch end {
    case .refused: set(id, .refused)
    case .unsure: set(id, .unsure)
    default:
      headRev += 1
      var words = one.send
      if end.wrong { (words["name"], work[id]!.right) = ((words["name"] ?? "") + "X", false) }
      if let key = one.key, let i = rows.firstIndex(where: { $0.key == key }) {
        rows[i].version += 1
        rows[i].words.merge(words) { $1 }
        rows[i].by = id
      } else {
        rows.append(Row(key: String(nextKey), version: 1, words: words, by: id))
        nextKey += 1
      }
      var lines: [ReceiptView.Line] = one.send.sorted { $0.key < $1.key }.filter { end != .missing || $0.key != "name" }.map { key, value in
        // The last three look right in each box, so only the count of the boxes and the number of the job tell.
        if [.twice, .extra, .otherJob].contains(end) { return .init(key: key, asked: value, shown: value, found: value, notSeenOnScreen: nil) }
        return end == .wrongAsked ? .init(key: key, asked: words[key], shown: value, found: words[key], notSeenOnScreen: nil) : .init(key: key, asked: value, shown: words[key], found: words[key], notSeenOnScreen: nil)
      }
      if end == .twice, let name = words["name"] { lines.append(.init(key: "name", asked: name, shown: name, found: name, notSeenOnScreen: nil)) }
      if end == .extra { lines.append(.init(key: "obs1", asked: "X", shown: "X", found: "X", notSeenOnScreen: nil)) }
      var proof = receipt(id, lines, key: one.key ?? String(nextKey - 1))
      if end == .otherJob { proof.jobId = newNumber() }
      set(id, .saved, end == .noReceipt ? nil : proof)
    }
    return [work[id]!.job]
  }
  private func receipt(_ id: String, _ lines: [ReceiptView.Line], key: String?) -> ReceiptView {
    let kind = work[id]!.job.kind
    // The program picks the number of a new customer, and the database fills in the group.
    let filled = kind == .add ? [.init(key: "code", asked: nil, shown: key, found: key, notSeenOnScreen: nil), line("group", "N")] : []
    return ReceiptView(jobId: id, place: .cloud, kind: kind, rev: headRev, device: "yard", file: Form.sccvCustomer.file, changedRowKey: key, targetJobId: nil, goneRowKey: nil, laterJobsSame: nil, sameAsRev: nil, rowsBefore: 22, rowsAfter: kind == .add ? 23 : kind == .edit ? 22 : 21, ms: 1, fields: filled + lines, hidden: [])
  }
  /// The book holds exactly these words now, because of this job.
  func holds(_ id: String) -> Bool { work[id].map { $0.job.state == .saved && $0.right } ?? false }
}

/// A phone that can die after any write. Its storage, its drawer and its calls all ask here.
final class Fuse: @unchecked Sendable {
  private let lock = NSLock()
  private var left: Int?, gone = false, count = 0
  func light(_ writes: Int?) { lock.withLock { left = writes } }
  func blow() { lock.withLock { gone = true } }
  var dead: Bool { lock.withLock { gone } }
  var writes: Int { lock.withLock { count } }
  func wrote() {
    lock.withLock {
      count += 1
      guard !gone, let now = left else { return }
      left = now - 1
      if now <= 1 { gone = true }
    }
  }
}
