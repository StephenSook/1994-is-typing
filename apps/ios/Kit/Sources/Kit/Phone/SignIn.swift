// The number of one sign-in. The same as apps/web/src/phone/signIn.ts and apps/android/core/src/main/kotlin/typing1994/logic/SignIn.kt.
import Foundation

/// The database tells two phones of one person apart by this number (docs/plan/DATABASE.md, point 73). It gives no right, and a guest has none.
/// It stands in a file of this app that never goes into a backup, because on a second phone it would make one sign-in of two. Each call reads it
/// there. When the phone keeps nothing there is no number. Then the person can do everything but take the keyboard.
///
/// `begin` belongs right behind the answer to the person's own sign-in, and `end` to signing out. Nobody can sign in on this phone yet.
@MainActor public final class SignIn {
  /// The only place where the number stands in a call: never in an address, a body or an error.
  static let header = "x-sign-in"
  private let file: URL, next: () -> String
  public init(_ file: URL, next: @escaping () -> String = newNumber) { (self.file, self.next) = (file, next) }

  /// False: the phone did not keep it.
  @discardableResult public func begin() -> Bool {
    // Away with the old one first. That also works where there is no room for a new one.
    end()
    let number = next()
    try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
    try? Data(number.utf8).write(to: file, options: .atomic)
    return self.number == number
  }
  public func end() { try? FileManager.default.removeItem(at: file) }
  /// The database reads only this form. Of anything else nothing is sent.
  public var number: String? {
    guard let data = try? Data(contentsOf: file) else { return nil }
    let text = String(decoding: data, as: UTF8.self)
    return text.wholeMatch(of: /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/) == nil ? nil : text
  }
}
