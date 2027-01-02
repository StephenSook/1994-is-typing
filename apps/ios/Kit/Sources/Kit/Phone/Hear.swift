// Reads one message of the live line, entry by entry. A bad part is never thrown away in silence, because what stands on the screen could
// then stay wrong: docs/plan/CONTRACT.md, "Reading the live line". The same steps as apps/web/src/phone/hear.ts.
import Foundation

enum Heard {
  /// `jobs` = what it says about the entries. Of one that the contract refuses only the parts that can be read.
  case event(LiveEvent, jobs: [Hint], whole: Bool)
  /// Nobody can tell what it said, so what is on the screen may be wrong.
  case lost
  /// A word about another shop, or from a machine that is over.
  case notOurs
}

private extension JSON {
  subscript(_ key: String) -> JSON? { if case .object(let v) = self { v[key] } else { nil } }
  var words: String? { if case .text(let v) = self { v } else { nil } }
  var uuid: String? { words.flatMap { (try? Rule.uuid($0, "")) == nil ? nil : $0 } }
  var version: Int? { if case .number(let v) = self, v >= 1, v <= Double(JSON.largest), v == v.rounded() { Int(v) } else { nil } }
}

extension Hint {
  /// Its number, and whatever else can be read beside it (rule 17). nil = not even the number.
  init?(_ job: JSON) {
    guard let id = job["id"]?.uuid else { return nil }
    self.init(id: id, kind: job["kind"]?.words.flatMap(JobKind.init), state: job["state"]?.words.flatMap(JobState.init), version: job["stateVersion"]?.version,
              reason: job["reason"]?.words, position: job["queuePosition"]?.version, target: job["targetJobId"]?.uuid)
  }
}

extension Page {
  func hear(_ text: String) -> Heard {
    let data = Data(text.utf8)
    if let read = try? Contract.read(LiveEvent.self, from: data) {
      guard read.shopId == shopId else { return .notOurs }
      return switch read.body {
      case .job(let j): .event(read, jobs: [Hint(j.job)], whole: true)
      case .snapshot(let s): .event(read, jobs: s.jobs.map(Hint.init), whole: true)
      default: .event(read, jobs: [], whole: true)
      }
    }
    guard let said = try? Contract.json(from: data), case .object(var frame) = said else { return .lost }
    if let shop = said["shopId"]?.uuid, shop != shopId { return .notOurs }
    if let other = said["fence"]?.version, other < fence { return .notOurs }

    // The same message with nothing of the entries. What is around them has to be right.
    let found: [JSON]
    switch said["t"]?.words {
    case "job":
      found = [said]
      frame = frame.filter { ["shopId", "fence", "seq", "t", "headRev"].contains($0.key) }
      frame.merge(["id": .text(shopId), "kind": .text("add"), "state": .text("typing"), "stateVersion": .number(1)]) { $1 }
    case "snapshot":
      guard case .list(let entries) = said["jobs"] else { return .lost }
      found = entries
      frame["jobs"] = .list([])
    default: return .lost
    }
    let jobs = found.map(Hint.init)
    guard jobs.allSatisfy({ $0 != nil }), let event = try? Contract.read(LiveEvent.self, from: .object(frame)) else { return .lost }
    return .event(event, jobs: jobs.compactMap(\.self), whole: false)
  }
}
