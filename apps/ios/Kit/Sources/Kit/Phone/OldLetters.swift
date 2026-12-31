// What each byte of the old screen looks like, by the name of its letter table.
// letters.json is the web's own file (apps/web/src/look/crt), made from the machine's tables.
import Foundation

public struct LetterTable: Sendable {
  public let name: String
  /// False: nobody proved this table. Bytes above 126 then show an empty box, never a guess.
  public let known: Bool
  public let letters: [String?]
  /// Number of the picture for each byte. 0 is the empty box.
  public let glyphs: [Int]
}

public struct OldLetters: Sendable {
  private struct File: Decodable { var across: Int, letters: String, low: String, tables: [String: Table] }
  private struct Table: Decodable { var high: String, other: [String: String]? }
  /// How many pictures stand side by side in the font's picture.
  public let across: Int
  private let glyphs: [String: Int]
  private let tables: [String: LetterTable]
  private let low: [String]

  public init(_ data: Data) throws {
    let file = try JSONDecoder().decode(File.self, from: data)
    across = file.across
    // Picture 0 is the empty box, so the first letter is picture 1.
    glyphs = Dictionary(file.letters.unicodeScalars.enumerated().map { (String($1), $0 + 1) }) { a, _ in a }
    low = file.low.unicodeScalars.map { String($0) }
    var all: [String: LetterTable] = [:]
    for (name, table) in file.tables { all[name] = Self.make(name, table, low, glyphs) }
    tables = all
  }

  public func table(_ name: String) -> LetterTable { tables[name] ?? Self.make(name, nil, low, glyphs) }
  public func glyph(_ letter: String) -> Int? { glyphs[letter] }

  private static func make(_ name: String, _ table: Table?, _ low: [String], _ glyphs: [String: Int]) -> LetterTable {
    let high = table.map { Array($0.high.unicodeScalars) }
    let letters: [String?] = (0..<256).map { byte in
      switch byte {
      case ..<32: return low[byte]
      case ..<127: return table?.other?[String(byte)] ?? String(Unicode.Scalar(UInt8(byte)))
      case 127: return "\u{2302}"
      default:
        guard let c = high?[byte - 128], c != "\u{fffd}" else { return nil }
        return String(c)
      }
    }
    return LetterTable(name: name, known: table != nil, letters: letters, glyphs: letters.map { $0.flatMap { glyphs[$0] } ?? 0 })
  }
}

/// Which part of the old screen a narrow phone shows. It moves in whole letters, and only when it must.
public struct Corner: Sendable, Equatable {
  public var row: Int, col: Int
  public init(row: Int, col: Int) { (self.row, self.col) = (row, col) }
}

public func follow(_ s: ScreenState, _ table: LetterTable, cols: Int, rows: Int, from now: Corner?, box: [Int]?) -> Corner {
  let lastCol = max(0, s.cols - cols), lastRow = max(0, s.rows - rows)
  let target = box ?? [min(s.row, s.rows - 1), min(s.col, s.cols - 1), 1]
  let start = labelStart(s, table, target[0], target[1]), end = min(s.cols, target[1] + target[2])

  var col = now?.col ?? .max
  if end - start <= cols {
    if start < col || end > col + cols { col = start }
  } else {
    // Too wide for the phone: begin at the label, then keep the cursor two letters from the edge.
    let at = s.row == target[0] && (target[1]...end).contains(s.col) ? s.col : target[1]
    col = at + 3 <= start + cols ? start : at + 3 - cols
  }
  let margin = min(2, (rows - 1) / 2)
  var row = now?.row ?? .max
  // A third from the top, because a form is filled downwards.
  if target[0] - margin < row || target[0] > row + rows - 1 - margin { row = target[0] - rows / 3 }
  return Corner(row: min(lastRow, max(0, row)), col: min(lastCol, max(0, col)))
}

/// The first column of the words before a box: back to a frame line or three free places.
private func labelStart(_ s: ScreenState, _ table: LetterTable, _ row: Int, _ col: Int) -> Int {
  var start = col, free = 0, x = col - 1
  while x >= 0, free < 3 {
    let c = table.letters[Int(s.cells[row * s.cols + x])]
    if let c, ("\u{2500}"..."\u{259f}").contains(c) { return max(0, start - 1) } // the frame line shows where the form begins
    if c == nil || c == " " { free += 1 } else { (free, start) = (0, x) }
    x -= 1
  }
  return start
}
