// The number of this phone. It ties the entries of one phone together, so it goes with them when everything is deleted.
import Foundation

@MainActor public final class Device {
  private let file: URL
  private var known: String?
  public init(_ file: URL) { self.file = file }

  /// Read again for each entry. After forget() the next one gets a new number, without a new start of the app.
  /// It throws when a new number cannot be kept: the same entry with another phone's number would be another body under one number.
  public func kept() throws -> String {
    if let known { return known }
    // A file that is there and cannot be read throws too.
    if try !Opening.isNew(file), case let old = String(decoding: try Data(contentsOf: file), as: UTF8.self), UUID(uuidString: old) != nil {
      known = old
      return old
    }
    let id = newNumber()
    try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
    try Data(id.utf8).write(to: file, options: .atomic)
    known = id
    return id
  }
  public func forget() {
    known = nil
    try? FileManager.default.removeItem(at: file)
  }
}
