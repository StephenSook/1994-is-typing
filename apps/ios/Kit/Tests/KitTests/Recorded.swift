import Foundation
@testable import Kit

/// The example files that TypeScript and Rust read too: packages/contract/recorded.
enum Recorded {
  struct Example: CustomTestStringConvertible, Sendable {
    var name: String, schema: String, why: String?, value: JSON
    var testDescription: String { name + (why.map { ": " + $0 } ?? "") }
    var data: Data { get throws { try Contract.write(value) } }
  }
  static let repo = URL(filePath: #filePath).appending(path: "../../../../../..").standardizedFileURL
  static let root = repo.appending(path: "packages/contract/recorded")

  static func load(_ folder: String) -> [Example] {
    let files = (try? FileManager.default.contentsOfDirectory(at: root.appending(path: folder), includingPropertiesForKeys: nil)) ?? []
    return files.filter { $0.pathExtension == "json" }.sorted { $0.path < $1.path }.map { file in
      guard case .object(let o)? = try? JSONDecoder().decode(JSON.self, from: Data(contentsOf: file)),
            case .text(let schema)? = o["schema"], let value = o["value"] else { fatalError("cannot read \(file.lastPathComponent)") }
      var why: String?
      if case .text(let text)? = o["why"] { why = text }
      return Example(name: "\(folder)/\(file.deletingPathExtension().lastPathComponent)", schema: schema, why: why, value: value)
    }
  }
  static let good = ["events", "requests", "shapes"].flatMap(load)
  static let bad = load("bad")

  static func value(_ name: String) -> JSON { good.first { $0.name == name }!.value }
  static func read<T: Contracted>(_ type: T.Type, _ name: String) -> T { try! Contract.read(type, from: value(name)) }
  static func event(_ name: String) -> LiveEvent { read(LiveEvent.self, "events/" + name) }

  static let form = read(Form.self, "shapes/form")
  static let add = read(CloudJob.self, "requests/add")
  static let snapshot = event("snapshot")
  static let shopId = add.job.shopId
}
import Testing

extension LiveEvent {
  /// The same event later in the connection.
  func at(_ seq: Int, fence: Int? = nil) -> LiveEvent { LiveEvent(shopId: shopId, fence: fence ?? self.fence, seq: seq, body: body) }
  func with(_ change: (inout Body) -> Void) -> LiveEvent {
    var copy = self
    change(&copy.body)
    return copy
  }
  var job: JobEvent { if case .job(let j) = body { j } else { fatalError("not a job event") } }
  var shot: Snapshot { if case .snapshot(let s) = body { s } else { fatalError("not a snapshot") } }
  func withJob(_ change: (inout JobEvent) -> Void) -> LiveEvent {
    var j = job
    change(&j)
    return with { $0 = .job(j) }
  }
  func withShot(_ change: (inout Snapshot) -> Void) -> LiveEvent {
    var s = shot
    change(&s)
    return with { $0 = .snapshot(s) }
  }
}
