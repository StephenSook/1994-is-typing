// Reads one message of the live line, entry by entry. A bad part is never thrown away in silence, because what stands on the screen could
// then stay wrong: docs/plan/CONTRACT.md, "Reading the live line". The same steps as apps/web/src/phone/hear.ts.
import Foundation

enum Heard {
  /// An entry in it that nobody can read is there as a mark that nobody can tell: `unread`.
  case event(LiveEvent, whole: Bool)
  /// Nobody can tell what it said, so what is on the screen may be wrong.
  case lost
  /// A word about another shop, or from a machine that is over.
  case notOurs
}

/// The server says that the receipt did not fit, so nobody can tell. It counts like an entry that nobody could read.
private func noRoom(_ jobs: [JobInSnapshot]) -> Bool { jobs.contains { $0.receiptTooLarge == true } }

private extension JSON {
  subscript(_ key: String) -> JSON? { if case .object(let v) = self { v[key] } else { nil } }
  var words: String? { if case .text(let v) = self { v } else { nil } }
  var uuid: String? { words.flatMap { (try? Rule.uuid($0, "")) == nil ? nil : $0 } }
  var version: Int? { if case .number(let v) = self, v >= 1, v <= Double(JSON.largest), v == v.rounded() { Int(v) } else { nil } }
}

extension Page {
  func hear(_ text: String) -> Heard {
    let data = Data(text.utf8)
    let read = try? Contract.read(LiveEvent.self, from: data)
    let large = switch read?.body {
    case .job(let j): noRoom([j.job])
    case .snapshot(let s): noRoom(s.jobs)
    default: false
    }
    if let read, !large || read.shopId != shopId { return read.shopId == shopId ? .event(read, whole: true) : .notOurs }
    guard let said = try? Contract.json(from: data), case .object(var frame) = said else { return .lost }
    if let shop = said["shopId"]?.uuid, shop != shopId { return .notOurs }
    if let other = said["fence"]?.version, other < fence { return .notOurs }

    if said["t"]?.words == "job" {
      guard let mark = noWord(said) else { return .lost }
      // The same message with nothing of the entry but the mark. What is around it has to be right.
      frame = frame.filter { ["shopId", "fence", "seq", "t", "headRev"].contains($0.key) }
      frame.merge(["id": .text(mark.id), "kind": .text(mark.kind.rawValue), "state": .text("unsure"), "stateVersion": .number(Double(mark.stateVersion))]) { $1 }
      guard var event = try? Contract.read(LiveEvent.self, from: .object(frame)), case .job(var job) = event.body else { return .lost }
      job.job = mark
      event.body = .job(job)
      return .event(event, whole: large)
    }
    guard said["t"]?.words == "snapshot", case .list(let entries) = said["jobs"] else { return .lost }
    func picture(_ jobs: [JSON]) -> (LiveEvent, LiveEvent.Snapshot)? {
      frame["jobs"] = .list(jobs)
      guard let event = try? Contract.read(LiveEvent.self, from: .object(frame)), case .snapshot(let snapshot) = event.body else { return nil }
      return (event, snapshot)
    }
    guard case (var event, var snapshot)? = picture([]) else { return .lost }
    var marks: [JobInSnapshot] = [], good: [JobInSnapshot] = []
    for one in entries {
      if let alone = picture([one]), !noRoom(alone.1.jobs) { good += alone.1.jobs } else if let mark = noWord(one) {
        if let i = marks.firstIndex(where: { $0.id == mark.id }) { marks[i] = Self.both(marks[i], mark) } else { marks.append(mark) }
      } else { return .lost }
    }
    // A damaged copy takes away what stands beside it, but never the highest version that was named.
    for i in marks.indices { for job in good where job.id == marks[i].id { marks[i] = Self.both(marks[i], job) } }
    snapshot.jobs = good.filter { job in !marks.contains { $0.id == job.id } } + marks
    event.body = .snapshot(snapshot)
    return .event(event, whole: large)
  }

  /// One picture named an entry twice, and not both can be read. The higher version stays, and two different states under one version tear it.
  private static func both(_ mark: JobInSnapshot, _ other: JobInSnapshot) -> JobInSnapshot {
    var mark = mark
    if mark.stateVersion < other.stateVersion { (mark.stateVersion, mark.named, mark.torn) = (other.stateVersion, other.claim, other.torn); return mark }
    guard mark.stateVersion == other.stateVersion, other.claim != nil || other.torn else { return mark }
    if mark.claim == nil, !mark.torn { (mark.named, mark.torn) = (other.claim, other.torn) } else { mark.torn = mark.torn || other.torn || mark.claim != other.claim }
    return mark
  }
  /// What is left of an entry that nobody can read: its number, and that nobody can tell. The state and its version are kept whenever both can
  /// be read, also when the receipt beside them is missing, too large or damaged. Without them it never goes back behind a version that was known.
  private func noWord(_ job: JSON) -> JobInSnapshot? {
    guard let id = job["id"]?.uuid else { return nil }
    let old = jobs[id], version = job["stateVersion"]?.version
    let named = version == nil ? nil : job["state"]?.words.flatMap(JobState.init)
    return JobInSnapshot(id: id, kind: old?.kind ?? job["kind"]?.words.flatMap(JobKind.init) ?? .add, state: .unsure,
                         stateVersion: named == nil ? max(1, omitted[id] ?? 0, proofs.version(id), version ?? 0) : version!, unread: UUID(), named: named)
  }
}
