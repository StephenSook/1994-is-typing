// How the app opens what it kept. After a restart of the phone nothing of the app can be read until the phone was unlocked once, and the
// system may start the app before that. So "cannot be read" is never taken for "nothing there".
import Foundation

@MainActor public enum Opening {
  /// The file with the entries and the line. It throws when that file is there and cannot be read now: then nothing was changed, and the
  /// app tries again later.
  public static func storage(in folder: URL, keeper: any ShopKeeping) throws -> Storage {
    let file = folder.appending(path: "line.db")
    // The Keychain outlives the app. A new install has no file, and only then is the key from before taken away.
    if try isNew(file) { try keeper.write([]) }
    do { return try Storage(file) } catch {
      // Full, and not locked: then it can still be read, and the person sees what waits. It throws the first reason when that fails too.
      if let old = try? Storage(reading: file) { return old }
      throw error
    }
  }

  /// True only when the phone says that there is no such file. Any other answer is no answer.
  static func isNew(_ file: URL) throws -> Bool {
    do { return try !file.checkResourceIsReachable() } catch CocoaError.fileReadNoSuchFile, CocoaError.fileNoSuchFile { return true }
  }
}
