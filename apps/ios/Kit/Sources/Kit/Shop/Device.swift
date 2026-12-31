// The number of this phone. It ties the entries of one phone together, so it goes with them when everything is deleted.
import Foundation

@MainActor public final class Device {
  private let file: URL
  /// Kept here too, so that a full phone does not get a new number for each entry.
  private var known: String?
  public init(_ file: URL) { self.file = file }

  /// Read again for each entry. After forget() the next one gets a new number, without a new start of the app.
  public var id: String {
    if let known { return known }
    let id = (try? String(contentsOf: file, encoding: .utf8)).flatMap { UUID(uuidString: $0) == nil ? nil : $0 } ?? newNumber()
    try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
    try? Data(id.utf8).write(to: file, options: .atomic)
    known = id
    return id
  }
  public func forget() {
    known = nil
    try? FileManager.default.removeItem(at: file)
  }
}
