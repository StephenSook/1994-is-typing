// The place for the camera reader (crates/eye), for a shop that types on its own old computer.
// Nothing here reads anything yet. The Rust reader comes in through UniFFI, gets one conformance to this protocol,
// and only then a button for it may be shown.
import CoreGraphics

/// What a camera saw on a real old screen. "Read back on the screen" can come from this, "Saved" never can.
public struct ScreenReading: Sendable, Equatable {
  /// One letter for each cell, or nil where the reader is not sure. It never guesses.
  public var cells: [Character?], rows: Int, cols: Int

  public init(cells: [Character?], rows: Int, cols: Int) { (self.cells, self.rows, self.cols) = (cells, rows, cols) }
}
public protocol ScreenReader: Sendable {
  /// nil when there is no old screen in the picture.
  func read(_ picture: CGImage) async throws -> ScreenReading?
}
