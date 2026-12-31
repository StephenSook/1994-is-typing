import CoreGraphics
import Foundation
import Testing
@testable import Kit

@Suite struct LookTests {
  static func light(_ hex: UInt32) -> Double {
    let c = [16, 8, 0].map { Double(hex >> $0 & 255) / 255 }.map { $0 <= 0.04045 ? $0 / 12.92 : pow(($0 + 0.055) / 1.055, 2.4) }
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  static func contrast(_ a: UInt32, _ b: UInt32) -> Double {
    let (x, y) = (light(a), light(b))
    return (max(x, y) + 0.05) / (min(x, y) + 0.05)
  }
  @Test func all_words_can_be_read_by_day_and_by_night() {
    #expect(abs(Self.contrast(0xffffff, 0x000000) - 21) < 0.01 && Self.contrast(0x777777, 0xffffff) < 4.5)
    for (name, ink, paper) in Paint.pairs {
      #expect(Self.contrast(ink.light, paper.light) >= 4.5, "\(name) by day \(Self.contrast(ink.light, paper.light))")
      #expect(Self.contrast(ink.dark, paper.dark) >= 4.5, "\(name) by night \(Self.contrast(ink.dark, paper.dark))")
    }
    // The line under an open box is a part of the control: 3 to 1.
    #expect(Self.contrast(Paint.fieldLine.light, Paint.sheet.light) >= 3 && Self.contrast(Paint.fieldLine.dark, Paint.sheet.dark) >= 3)
  }
  @Test func letters_are_whole_dots_only() {
    #expect(OldType.sheets.count == 3)
    for dots in [CGFloat(2), 3] {
      for points in stride(from: CGFloat(4), through: 24, by: 0.7) {
        let cell = OldType.cell(points, dots: dots), wide = cell.width * dots
        #expect(abs(wide - wide.rounded()) < 0.001 && abs(wide - max(8, points * dots)) <= 4)
        #expect(OldType.cell(points, dots: dots, atMost: true).width <= max(8 / dots, points) + 0.001)
      }
    }
  }
  /// The picture of "A" is really there, and in its two colours.
  @Test func draws_the_letter_and_its_colours() throws {
    let screen = ScreenState(rows: 1, cols: 2, frame: 1, cells: [65, 32], colours: [0x1f, 0x4e], row: 0, col: 0, table: "cp860")
    let picture = try #require(OldType.draw(screen, rows: 1, cols: 2, cell: OldType.cell(8, dots: 1)))
    #expect(picture.width == 16 && picture.height == 16)
    let bytes = [UInt8](try #require(picture.dataProvider?.data) as Data)
    var dots: Set<[UInt8]> = []
    for i in 0..<256 { dots.insert(Array(bytes[(i * 4)..<(i * 4 + 3)])) }
    #expect(dots == [[255, 255, 255], [0, 0, 170], [170, 0, 0]]) // white on blue, and an empty red cell
  }
  @Test func words_without_a_picture_say_so() {
    #expect(OldType.glyphs("1994 is typing") != nil && OldType.glyphs("\u{939}") == nil)
  }
}
