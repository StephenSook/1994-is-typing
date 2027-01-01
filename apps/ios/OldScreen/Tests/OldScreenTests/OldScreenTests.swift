// The real Rust library, called from Swift. All pictures are drawn by crates/mobile/examples/pictures.rs, none is from a camera.
import CoreGraphics
import Foundation
import ImageIO
import Kit
import Testing
@testable import OldScreenReader

private struct Script: Decodable {
  struct Step: Decodable {
    let picture: String, lines: [String], press: [String: String]?
  }
  struct Field: Decodable { let key: String, shown: String }
  let table: String, tableSha: String, letters: [UInt8], inks: [[UInt8]], map: String, job: String, cloudJob: String, pictures: String
  let passAfter: [String], steps: [Step], fields: [Field]

  static let folder = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../build/pictures").standardized
  static func read() throws -> Script {
    try JSONDecoder().decode(Script.self, from: Data(contentsOf: folder.appending(path: "script.json")))
  }
  func picture(_ name: String) throws -> CGImage {
    let url = Self.folder.appending(path: name.replacingOccurrences(of: ".grey", with: ".png"))
    let source = try #require(CGImageSourceCreateWithURL(url as CFURL, nil))
    return try #require(CGImageSourceCreateImageAtIndex(source, 0, nil))
  }
  func reader(longestGap: Duration = .seconds(1)) throws -> CameraReader {
    let inks = inks.map { InkLevels(attribute: $0[0], foreground: $0[1], background: $0[2]) }
    return try CameraReader(table: table, tableSha: tableSha, rows: 25, letters: .drawn(bytes: Data(letters)), inks: inks, longestGap: longestGap)
  }
  func session(_ job: String, _ mode: WriteMode = .oldPc) throws -> Session {
    try Session.start(map: map, job: job, mode: mode, walk: WalkRules(fullBoxMovesOn: true, passAfter: passAfter), pictures: pictures)
  }
}

@Suite struct OldScreenTests {
  private let script: Script
  init() throws { script = try Script.read() }

  @Test func one_job_from_pictures_to_read_back() async throws {
    let (eye, session) = (try script.reader(), try script.session(script.job))
    #expect(script.steps.count > 20)
    var captureID: UInt64 = 0
    for step in script.steps {
      let picture = try script.picture(step.picture)
      var action = Action.wait
      for _ in 0..<20 where action == .wait {
        captureID += 1
        let seen = try await eye.see(picture, captureID: captureID)
        if case .clear(let screen) = seen { #expect(screen.lines() == step.lines) }
        action = try session.see(seen: seen)
      }
      switch action {
      case .send(.named(let key)): #expect(step.press == ["key": key])
      case .send(.text(let text)): #expect(step.press == ["text": text])
      case .readBack(let says, let fields):
        #expect(says == "Read back on the screen")
        #expect(step.press == nil)
        #expect(fields.map(\.key) == script.fields.map(\.key) && fields.map(\.shown) == script.fields.map(\.shown))
      default: Issue.record("\(step.picture) gave \(action)"); return
      }
      if step.press != nil { try session.keySent(at: captureID) }
      try await eye.startAgain()
    }
  }

  /// Two good pictures before a pause and one after it are not three equal ones in a row.
  @Test func the_preview_counts_again_after_a_pause() async throws {
    let picture = try script.picture("00.grey")
    for restart in [true, false] {
      let eye = try script.reader(longestGap: restart ? .seconds(60) : .milliseconds(300))
      let letters = { try await eye.read(picture)?.cells.compactMap { $0 }.count ?? 0 }
      for _ in 0..<2 { #expect(try await letters() == 0) }
      if restart { try await eye.startAgain() } else { try await Task.sleep(for: .milliseconds(600)) }
      #expect(try await letters() == 0)
      _ = try await letters()
      #expect(try await letters() == 2000)
    }
  }

  @Test func the_person_is_asked_for_one_screen() {
    #expect(setupWords().contains("Only one screen may be in the picture."))
  }

  @Test func capture_ids_survive_a_restart() async throws {
    let eye = try script.reader()
    let picture = try script.picture("00.grey")
    _ = try await eye.see(picture, captureID: 7)
    try await eye.startAgain()
    for captureID in [UInt64(7), 6] {
      await #expect(throws: CoreError.OldPicture) {
        _ = try await eye.see(picture, captureID: captureID)
      }
    }
  }

  @Test func the_preview_finds_the_screen_again_after_a_move() async throws {
    let eye = try script.reader()
    let picture = try script.picture("00.grey")
    let (width, height) = (picture.width, picture.height)
    let page = try #require(CGContext(
      data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0))
    page.setFillColor(gray: 7 / 255, alpha: 1)
    page.fill(CGRect(x: 0, y: 0, width: width, height: height))
    page.draw(picture, in: CGRect(x: 8, y: 0, width: width, height: height))
    let moved = try #require(page.makeImage())
    for shown in [picture, moved, picture] {
      var letters = 0
      for _ in 0..<4 { letters = try await eye.read(shown)?.cells.compactMap { $0 }.count ?? 0 }
      #expect(letters == 2000)
      try await eye.startAgain()
    }
  }

  @Test func glare_gives_the_cells_and_no_key() async throws {
    let (eye, session) = (try script.reader(), try script.session(script.job))
    let picture = try script.picture("glare.grey")
    for captureID in UInt64(1)...8 {
      let seen = try await eye.see(picture, captureID: captureID)
      guard case .notSure(let doubt, let cells, _, _, _) = seen else { Issue.record("glare was read"); return }
      #expect(doubt == .cells && cells.contains(Place(row: 12, col: 41)))
      #expect(try session.see(seen: seen) == .unsure)
    }
  }

  @Test func the_place_in_the_kit_gets_letters_or_nothing() async throws {
    let eye: any Kit.ScreenReader = try script.reader()
    let picture = try script.picture("00.grey")
    #expect(try await eye.read(picture)?.cells.allSatisfy { $0 == nil } == true)
    _ = try await eye.read(picture)
    let reading = try #require(try await eye.read(picture))
    #expect(reading.cells.count == 2000)
    #expect(String(reading.cells.compactMap { $0 }) == script.steps[0].lines.joined())
    let empty = try #require(CGContext(
      data: nil, width: 800, height: 600, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0)?.makeImage())
    #expect(try await eye.read(empty) == nil)
  }

  @Test func a_size_that_lies_throws() throws {
    let inks = [InkLevels(attribute: 7, foreground: 177, background: 44)]
    let eye = try ScreenReader(table: script.table, tableSha: script.tableSha, rows: 25, letters: .drawn(bytes: Data(script.letters)), inks: inks)
    for (width, height, row) in [(UInt32.max, UInt32.max, UInt32.max), (1440, 960, 1440), (0, 0, 0), (1440, 960, 1)] {
      #expect(throws: CoreError.BadPicture) {
        _ = try eye.look(picture: GreyPicture(bytes: Data(count: 100), width: width, height: height, rowLength: row), taken: 1)
      }
    }
  }

  @Test func only_a_job_for_an_old_computer_starts() throws {
    #expect(throws: CoreError.NotForAnOldPc) { _ = try script.session(script.cloudJob) }
    #expect(throws: CoreError.NotForAnOldPc) { _ = try script.session(script.job, .cloud) }
    #expect(throws: CoreError.self) { _ = try script.session("{") }
  }
}
