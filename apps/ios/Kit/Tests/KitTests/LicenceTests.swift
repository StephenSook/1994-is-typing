import Foundation
import Testing
@testable import Kit

/// What the app carries that is not ours stands with its notice in the settings. Today that is one set of letters and no package.
struct LicenceTests {
  private let ios = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
  private func text(_ name: String) throws -> String { try String(contentsOf: ios.appending(path: name), encoding: .utf8) }

  @Test func the_letters_of_the_old_screen_have_their_notice() { #expect(OldType.licence.contains("Copyright") && OldType.licence.contains("Redistributions in binary form")) }

  /// A package that comes in needs its notice on that screen first, and then its name here.
  @Test func no_package_comes_in_without_a_notice() throws {
    #expect(try !text("Kit/Package.swift").contains(".package("))
    let listed = try text("project.yml").components(separatedBy: "\npackages:\n")
    try #require(listed.count == 2)
    #expect(listed[1].split(separator: "\n").prefix { $0.hasPrefix(" ") } == ["  Kit: { path: Kit }"])
  }

  /// Files that hold letters or come from others, in both places where the app keeps files.
  @Test func no_font_comes_in_without_a_notice() throws {
    for folder in ["App", "Shared", "Kit/Sources"] {
      let files = try #require(FileManager.default.enumerator(at: ios.appending(path: folder), includingPropertiesForKeys: nil)).compactMap { $0 as? URL }
      #expect(!files.isEmpty)
      for file in files where ["ttf", "otf", "woff", "woff2", "a", "framework", "xcframework"].contains(file.pathExtension) || file.lastPathComponent.hasPrefix("spleen") {
        #expect(file.lastPathComponent.hasPrefix("spleen"), "\(file.lastPathComponent) has no notice in the settings")
      }
    }
  }
}
