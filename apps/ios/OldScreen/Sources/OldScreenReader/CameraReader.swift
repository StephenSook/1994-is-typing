// One picture in, one answer out. Pictures stay in memory: nothing is written, sent or logged.
import CoreGraphics
import Foundation
import Kit
@_exported import OldScreenCore

/// The Rust reader for one shop. An actor, so the reading is never on the main thread and the pictures come one by one.
public actor CameraReader: Kit.ScreenReader {
  private let eye: OldScreenCore.ScreenReader
  private let rows: Int
  // Kit supplies no capture ID. Its display-only readings must never count toward a key.
  private let preview: OldScreenCore.ScreenReader
  private var previewCount: UInt64 = 0
  private var lastPreview: ContinuousClock.Instant?
  private let longestGap: Duration

  /// After `longestGap` without a picture the preview counts from the start. What it saw before the pause says nothing about now.
  public init(
    table: String, tableSha: String, rows: UInt32, letters: ShopLetters, inks: [InkLevels], longestGap: Duration = .seconds(1)
  ) throws {
    self.longestGap = longestGap
    eye = try OldScreenCore.ScreenReader(table: table, tableSha: tableSha, rows: rows, letters: letters, inks: inks)
    preview = try OldScreenCore.ScreenReader(table: table, tableSha: tableSha, rows: rows, letters: letters, inks: inks)
    self.rows = Int(rows)
  }

  /// Pass the original camera timestamp in one fixed unit, including on retries.
  public func see(_ picture: CGImage, captureID: UInt64) throws -> Seen {
    try eye.look(picture: Self.grey(picture), taken: captureID)
  }

  /// After every key or pause. From the first call on the camera must stay where it is. If it moves, the session stops.
  /// The preview counts from the start too, but it types nothing, so it goes on finding the screen after a move.
  public func startAgain() throws {
    try eye.startAgain()
    try preview.countAgain()
  }

  /// nil: no old screen in the picture. Empty cells: a screen, but not sure yet.
  public func read(_ picture: CGImage) throws -> ScreenReading? {
    if let last = lastPreview, last.duration(to: .now) > longestGap { try preview.countAgain() }
    defer { lastPreview = .now }
    previewCount += 1
    switch try preview.look(picture: Self.grey(picture), taken: previewCount) {
    case .clear(let screen):
      let cells = screen.lines().flatMap { $0.map(Character?.some) }
      guard cells.count == rows * 80 else { throw CoreError.Broken }
      return ScreenReading(cells: cells, rows: rows, cols: 80)
    case .notSure(.noScreen, _, _, _, _): return nil
    case .notSure: return ScreenReading(cells: Array(repeating: nil, count: rows * 80), rows: rows, cols: 80)
    }
  }

  static func grey(_ picture: CGImage) throws -> GreyPicture {
    let (width, height) = (picture.width, picture.height)
    // The core checks the size again. This stops a huge picture before it takes memory.
    guard (1...8192).contains(width), (1...8192).contains(height), width * height <= 16 << 20,
      let page = CGContext(
        data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceGray(),
        bitmapInfo: CGImageAlphaInfo.none.rawValue)
    else { throw CoreError.BadPicture }
    page.draw(picture, in: CGRect(x: 0, y: 0, width: width, height: height))
    guard let data = page.data else { throw CoreError.BadPicture }
    return GreyPicture(bytes: Data(bytes: data, count: page.bytesPerRow * height), width: UInt32(width), height: UInt32(height), rowLength: UInt32(page.bytesPerRow))
  }
}
