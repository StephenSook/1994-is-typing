// May this phone show what it keeps of a book? It stands in a small file of its own, beside the entries.
import Foundation

/// To take the right away that file is deleted. That needs no room, so it also works on a full phone, and it holds after the next start.
/// Without the file the answer is no. Everybody can ask at any moment, without waiting for the file with the entries.
public final class Sight: @unchecked Sendable {
  private let lock = NSLock(), mark: URL?
  /// The answer when there is no file: for tests, or when the mark could be neither deleted nor emptied.
  private var here = false, hidden = false
  private var ends = 0

  /// nil = only in memory.
  init(_ entries: URL?) { mark = entries.map { $0.deletingLastPathComponent().appending(path: $0.lastPathComponent + ".shows") } }

  /// Goes up each time the right ends. Who reads something of a book keeps this number, and says it again when writing.
  public var turn: Int { lock.withLock { ends } }
  public var may: Bool { lock.withLock { stands } }
  private var stands: Bool {
    guard let mark else { return here }
    return !hidden && ((try? FileManager.default.attributesOfItem(atPath: mark.path)[.size]) as? Int ?? 0) > 0
  }
  func end() {
    lock.withLock {
      ends += 1
      guard let mark else { here = false; return }
      if (try? FileManager.default.removeItem(at: mark)) == nil, FileManager.default.fileExists(atPath: mark.path) { hidden = (try? Data().write(to: mark)) == nil }
    }
  }
  /// Only for what was read since the right ended last.
  func allow(_ seen: Int) {
    lock.withLock {
      guard seen == ends else { return }
      guard let mark else { here = true; return }
      if (try? Data("1".utf8).write(to: mark)) != nil { hidden = false }
    }
  }
}
