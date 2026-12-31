// The letters of the old screen, drawn from their own pictures and only in whole dots.
import CoreGraphics
import Foundation
import ImageIO
import SwiftUI

/// One size of the Spleen font: white letters on nothing, 32 beside each other.
struct Sheet: Sendable {
  let width: Int, height: Int, across: Int, stride: Int, ink: [Bool]

  init?(_ name: String, width: Int, height: Int, across: Int) {
    guard let url = Bundle.module.url(forResource: name, withExtension: "png"), let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let picture = CGImageSourceCreateImageAtIndex(source, 0, nil) else { return nil }
    let (w, h) = (picture.width, picture.height)
    var bytes = [UInt8](repeating: 0, count: w * h * 4)
    let drawn = bytes.withUnsafeMutableBytes { place in
      guard let context = CGContext(data: place.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(),
                                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
      context.draw(picture, in: CGRect(x: 0, y: 0, width: w, height: h))
      return true
    }
    guard drawn else { return nil }
    (self.width, self.height, self.across, stride) = (width, height, across, w)
    ink = (0..<w * h).map { bytes[$0 * 4] > 127 && bytes[$0 * 4 + 3] > 127 }
  }
  func has(_ glyph: Int, _ x: Int, _ y: Int) -> Bool {
    let at = (glyph / across * height + y) * stride + glyph % across * width + x
    return at < ink.count && ink[at]
  }
}

public enum OldType {
  public static let letters: OldLetters? = Bundle.module.url(forResource: "letters", withExtension: "json").flatMap { try? OldLetters(Data(contentsOf: $0)) }
  /// The terms of the Spleen font, which go with every copy of it.
  public static let licence = Bundle.module.url(forResource: "SPLEEN-LICENSE", withExtension: "txt").flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""
  static let sheets: [Sheet] = {
    let across = letters?.across ?? 32
    return [(8, 16), (12, 24), (16, 32)].compactMap { Sheet("spleen-\($0)x\($1)", width: $0, height: $1, across: across) }
  }()

  /// The size of one letter in dots of this phone's screen: a sheet, and how many dots for each of its dots.
  public struct Cell: Sendable, Equatable {
    let sheet: Int, times: Int, dots: CGFloat
    public var width: CGFloat { CGFloat(OldType.sheets[sheet].width * times) / dots }
    public var height: CGFloat { width * 2 }
  }
  /// The nearest size that is made of whole dots. Among equals the finer letters win. `atMost` never goes over the width.
  public static func cell(_ points: CGFloat, dots: CGFloat, atMost: Bool = false) -> Cell {
    let want = max(8, points * dots)
    var best = Cell(sheet: 0, times: 1, dots: dots), miss = CGFloat.infinity
    for (i, sheet) in sheets.enumerated() {
      for times in 1...12 {
        let size = CGFloat(sheet.width * times)
        if atMost, size > want { continue }
        if abs(size - want) <= miss { (best, miss) = (Cell(sheet: i, times: times, dots: dots), abs(size - want)) }
      }
    }
    return best
  }

  /// nil when one letter has no picture. Then the words are shown in the phone's own letters.
  static func glyphs(_ text: String) -> [Int]? {
    let all = text.precomposedStringWithCanonicalMapping.unicodeScalars.filter { !(0x2066...0x2069).contains($0.value) }.map { letters?.glyph(String($0)) }
    return all.contains { $0 == nil } ? nil : all.compactMap { $0 }
  }

  /// A picture with one dot for each dot of the letters. It is made larger in whole steps when it is shown.
  static func draw(_ glyphs: [Int], cols: Int, sheet: Sheet, ink: (Int) -> UInt32, paper: (Int) -> UInt32?) -> CGImage? {
    let rows = (glyphs.count + cols - 1) / max(1, cols), (w, h) = (cols * sheet.width, rows * sheet.height)
    guard w > 0, h > 0 else { return nil }
    var dots = [UInt32](repeating: 0, count: w * h)
    func rgba(_ c: UInt32) -> UInt32 { (c << 8 | 0xff).bigEndian }
    for (i, glyph) in glyphs.enumerated() {
      let front = rgba(ink(i)), back = paper(i).map(rgba) ?? 0
      for y in 0..<sheet.height {
        let start = (i / cols * sheet.height + y) * w + i % cols * sheet.width
        for x in 0..<sheet.width { dots[start + x] = sheet.has(glyph, x, y) ? front : back }
      }
    }
    let data = dots.withUnsafeBytes { Data($0) }
    guard let provider = CGDataProvider(data: data as CFData), let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
    return CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: space,
                   bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue), provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)
  }

  /// A part of the old screen in its own colours.
  public static func draw(_ screen: ScreenState, from corner: Corner = Corner(row: 0, col: 0), rows: Int, cols: Int, cell: Cell) -> CGImage? {
    guard let table = letters?.table(screen.table), screen.cells.count == screen.rows * screen.cols, screen.colours.count == screen.cells.count,
          corner.row >= 0, corner.col >= 0, corner.row < screen.rows, corner.col < screen.cols else { return nil }
    let (rows, cols) = (min(rows, screen.rows - corner.row), min(cols, screen.cols - corner.col))
    let places = (0..<rows).flatMap { r in (0..<cols).map { (corner.row + r) * screen.cols + corner.col + $0 } }
    return draw(places.map { table.glyphs[Int(screen.cells[$0])] }, cols: cols, sheet: sheets[cell.sheet],
                ink: { VGA.colours[Int(screen.colours[places[$0]] & 15)] }, paper: { VGA.colours[Int(screen.colours[places[$0]] >> 4 & 7)] })
  }
}

/// Words in the letters of the old screen. They wrap between words, and always run from left to right.
public struct PixelText: View {
  private let text: String, tint: Tint
  @ScaledMetric private var size: CGFloat
  @Environment(\.displayScale) private var dots
  @Environment(\.colorScheme) private var scheme

  /// `size` is the width of one letter in points.
  public init(_ text: String, _ tint: Tint = Paint.text, size: CGFloat = 8, relativeTo style: Font.TextStyle = .body) {
    (self.text, self.tint) = (text, tint)
    _size = ScaledMetric(wrappedValue: size, relativeTo: style)
  }

  public var body: some View {
    let words = text.split(separator: " ", omittingEmptySubsequences: false).map(String.init)
    let pictures = words.map(OldType.glyphs)
    if pictures.contains(where: { $0 == nil }) {
      Text(verbatim: text).font(.system(size: min(size, 20) * 1.7, weight: .medium)).foregroundStyle(tint)
    } else {
      let cell = OldType.cell(min(size, 20), dots: dots), ink = scheme == .dark ? tint.dark : tint.light
      Flow(gap: cell.width, line: cell.height * 0.15) {
        ForEach(words.indices, id: \.self) { i in
          if let glyphs = pictures[i], let picture = OldType.draw(glyphs, cols: glyphs.count, sheet: OldType.sheets[cell.sheet], ink: { _ in ink }, paper: { _ in nil }) {
            Image(decorative: picture, scale: 1).interpolation(.none).resizable().frame(width: cell.width * CGFloat(glyphs.count), height: cell.height)
          } else { Color.clear.frame(width: 0, height: cell.height) }
        }
      }
      .environment(\.layoutDirection, .leftToRight)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(Text(verbatim: text))
      .accessibilityAddTraits(.isStaticText)
    }
  }
}

/// Things beside each other that go on in a new line when there is no more room.
public struct Flow: Layout {
  var gap: CGFloat, line: CGFloat
  public init(gap: CGFloat, line: CGFloat) { (self.gap, self.line) = (gap, line) }

  private func places(_ width: CGFloat, _ parts: Subviews) -> ([CGPoint], CGSize) {
    var at = CGPoint.zero, tall: CGFloat = 0, size = CGSize.zero, out: [CGPoint] = []
    for part in parts {
      let s = part.sizeThatFits(ProposedViewSize(width: width.isFinite ? width : nil, height: nil))
      if at.x > 0, at.x + s.width > width + 0.5 { (at, tall) = (CGPoint(x: 0, y: at.y + tall + line), 0) }
      out.append(at)
      (size.width, size.height, tall) = (max(size.width, at.x + s.width), max(size.height, at.y + s.height), max(tall, s.height))
      at.x += s.width + gap
    }
    return (out, size)
  }
  public func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize { places(proposal.width ?? .infinity, subviews).1 }
  public func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    for (part, at) in zip(subviews, places(bounds.width, subviews).0) {
      part.place(at: CGPoint(x: bounds.minX + at.x, y: bounds.minY + at.y), proposal: ProposedViewSize(width: bounds.width, height: nil))
    }
  }
}

/// The chat bubble of the old computer, with corners made of dots and a little tail of steps.
public struct BubbleShape: Shape {
  var dot: CGFloat, tail: Bool
  public init(dot: CGFloat = 4, tail: Bool = true) { (self.dot, self.tail) = (dot, tail) }
  public func path(in r: CGRect) -> Path {
    var p = Path()
    p.addRect(CGRect(x: r.minX + dot, y: r.minY, width: r.width - 2 * dot, height: r.height))
    p.addRect(CGRect(x: r.minX, y: r.minY + dot, width: r.width, height: r.height - 2 * dot))
    if tail {
      for step in 0..<3 { p.addRect(CGRect(x: r.minX - CGFloat(step + 1) * dot, y: r.maxY - CGFloat(4 - step) * dot + dot, width: dot * CGFloat(step + 1), height: dot)) }
    }
    return p
  }
}
