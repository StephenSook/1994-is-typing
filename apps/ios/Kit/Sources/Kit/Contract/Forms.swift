// The forms and what the driver and the checker need to know about them. The same names as packages/contract/src/index.ts.
import Foundation

/// Values by field key. An empty box is "" and is never left out. Nothing here is trimmed or changed on the way.
public typealias Vals = [String: String]

public enum Role: String, Codable, Sendable { case owner, staff, guest }
public enum Place: String, Codable, Sendable { case cloud, old_pc, practice }

/// A letter table by name. Only a proven table names its evidence.
public struct LetterMap: Contracted, Equatable {
  public enum Proof: String, Codable, Sendable { case mark, words, person, none }
  public enum Order: String, Codable, Sendable { case logical, visual }
  public var table: String, tableSha: String, proof: Proof, evidenceId: String?, order: Order, shaped: Bool
  public func check() throws {
    try Rule.text(table, "table")
    try Rule.sha(tableSha, "tableSha")
    try need(proof == .none || evidenceId?.isEmpty == false, "a proven table names its evidence")
  }
}

/// Three maps, because a program can type, show and store letters differently. Only provenLetters may be typed.
public struct TextRule: Contracted, Equatable {
  public var input: LetterMap, screen: LetterMap, storage: LetterMap, keyboard: String, fontSha: String?, provenLetters: String
  public func check() throws {
    for map in [input, screen, storage] { try map.check() }
    if let fontSha { try Rule.sha(fontSha, "fontSha") }
  }
}

public struct DateRule: Contracted, Equatable {
  public enum Order: String, Codable, Sendable { case dmy, mdy, ymd }
  public enum Kind: String, Codable, Sendable { case gregory, persian, buddhist }
  public struct Century: Codable, Sendable, Equatable { public var from: Int, evidenceId: String }
  public var order: Order, yearDigits: Int
  @OrNull public var century: Century?
  public var calendar: Kind
  public func check() throws { try need(yearDigits == 2 || yearDigits == 4, "a year has 2 or 4 digits") }
}

/// stored = the exact number type in the file. An unknown type is refused, never guessed.
public struct NumberRule: Contracted, Equatable {
  public var decimal: String, places: Int, stored: String
  public func check() throws {
    try need(decimal == "." || decimal == ",", "decimal")
    try need((0...8).contains(places), "places")
    try Rule.text(stored, "stored")
  }
}

/// A mask is the box's own pattern. 9 = one digit, A = one letter, X = any one character. The program prints the rest.
public struct BoxRule: Contracted, Equatable {
  public enum Letters: String, Codable, Sendable { case as_typed, capitals }
  public enum ReadBack: String, Codable, Sendable { case same, trimmed, masked }
  public var key: String, screen: String
  /// Row, column, length. Rows and columns count from 0.
  public var at: [Int]
  public var column: String, required: Bool, maxBytes: Int, letters: Letters
  public var date: DateRule?, number: NumberRule?, choices: [String]?, mask: String?
  public var readBack: ReadBack
  public func check() throws {
    try Rule.field(key, "box.key")
    try span(at)
    try need((1...65_535).contains(maxBytes), "maxBytes")
    try date?.check()
    try number?.check()
    try need(choices?.isEmpty != true, "choices is empty")
  }
}
func span(_ at: [Int]) throws { try need(at.count == 3 && (0...255).contains(at[0]) && (0...255).contains(at[1]) && (1...255).contains(at[2]), "a place is row, column, length") }

public struct Field: Contracted, Equatable, Identifiable {
  public enum Kind: String, Codable, Sendable { case text, number, date, choice }
  public var key: String, label: String, oldLabel: String, hint: String?, kind: Kind, box: BoxRule, hiddenFor: [Role]
  /// What the server puts into this box of every new record. Nobody is asked for it and no client sends it.
  public var fixed: String?
  public var id: String { key }
  public func check() throws {
    try Rule.field(key, "key")
    try Rule.text(label, "label")
    if let fixed { try Rule.letters(fixed, 1...2000, "fixed") }
    try box.check()
  }
}

public struct Form: Contracted, Equatable, Identifiable {
  /// The box that holds the key of a record. picked: the program finds the key of a new record, and no client sends it.
  /// No box: the program never shows it.
  public struct RowKey: Codable, Sendable, Equatable { public var picked: Bool, box: String? }
  public var id: String, programId: String, version: Int, name: String, oldLanguage: String, text: TextRule
  /// The file that a save of this form changes.
  public var file: String
  public var rowKey: RowKey, fields: [Field]
  public func check() throws {
    try Rule.id(id, "form.id")
    try Rule.id(programId, "programId")
    try Rule.positive(version, "version")
    try Rule.text(name, "name")
    try need(oldLanguage.unicodeScalars.count >= 2, "oldLanguage")
    try text.check()
    try need(!fields.isEmpty, "a form without fields")
    try fields.check()
    try need(Set(fields.map(\.key)).count == fields.count, "two fields have the same key")
    try need(fields.allSatisfy { same($0.key, $0.box.key) }, "a field and its box need the same key")
    try Rule.text(file, "file")
    if let box = rowKey.box { try Rule.field(box, "rowKey.box") }
    let key = rowKey.box.map { box in fields.contains { same($0.key, box) && $0.fixed == nil } } ?? rowKey.picked
    try need(key, "the key has a box that somebody fills, or the program picks it")
    try need(!fields.contains { field in rowKey.box.map { same(field.key, $0) } == true && !field.hiddenFor.isEmpty }, "the box of the key is hidden from nobody")
  }
}

/// One named key, or text typed letter by letter through the program's own letter table.
public struct Key: Contracted, Equatable {
  public enum Named: String, Codable, Sendable {
    case Enter, Esc, Tab, BackTab, Backspace, Insert, Delete, Home, End, PageUp, PageDown, Up, Down, Left, Right
    case F1, F2, F3, F4, F5, F6, F7, F8, F9, F10, CtrlW, CtrlEnter, CtrlEnd
  }
  public var key: Named?, text: String?
  public func check() throws {
    try need((key == nil) != (text == nil), "a named key or text, not both")
    if let text { try Rule.letters(text, 1...80, "text") }
  }
}
/// The whole line of a question: its first letter, how wide its place is, and every word with one space between.
public struct QuestionLine: Codable, Sendable, Equatable {
  public var row: Int, col: Int, width: Int, text: String
  func check(cue: String?) throws {
    try need((0...49).contains(row) && (0...79).contains(col) && (1...80).contains(width) && col + width <= 80, "the question runs off the screen")
    let words = text.unicodeScalars.split(separator: " ", omittingEmptySubsequences: false)
    try need(words.allSatisfy { word in !word.isEmpty && !word.contains { $0.properties.isWhitespace } }, "words with one space between")
    try need(text.unicodeScalars.count <= width, "the question is wider than its area")
    let named = cue.map { !$0.unicodeScalars.allSatisfy(\.properties.isWhitespace) && text.range(of: $0, options: .literal) != nil } ?? false
    try need(named, "the question must contain its cue")
  }
}

/// waitFor: words that must be on the screen before the key goes in.
public struct KeyStep: Contracted, Equatable {
  public var press: Key, waitFor: String?, line: QuestionLine?
  public func check() throws { try press.check(); try line?.check(cue: waitFor) }
}

public struct SideChange: Contracted, Equatable {
  public enum Kind: String, Codable, Sendable { case counter, index, memo, date, header }
  public var file: String, kind: Kind, column: String?, note: String
  public func check() throws { try Rule.text(file, "file") }
}

public struct FormMap: Contracted, Equatable {
  public struct AfterSave: Codable, Sendable, Equatable { public var whenShown: String, press: [Key], line: QuestionLine? }
  public struct Title: Codable, Sendable, Equatable { public var row: Int, col: Int, text: String }
  public struct OpenRow: Codable, Sendable, Equatable {
    public enum By: String, Codable, Sendable { case key, column, last }
    public var by: By, column: String?, keys: [KeyStep]
  }
  public struct Danger: Codable, Sendable, Equatable { public var label: String, press: Key }
  public var formId: String, programId: String, version: Int
  public var startKeys: [KeyStep], pathKeys: [KeyStep], boxes: [BoxRule], endKeys: [KeyStep], leaveKeys: [KeyStep]
  public var afterSaveAnswers: [AfterSave], expectTitle: Title, screenPrint: String, maskedCells: [[Int]]
  public var file: String, keyColumn: String, openRow: OpenRow, sideChanges: [SideChange], text: TextRule, dangerKeys: [Danger], handFixes: Int
  public func check() throws {
    try Rule.id(formId, "formId")
    try Rule.id(programId, "programId")
    try Rule.positive(version, "version")
    try need(!boxes.isEmpty && !endKeys.isEmpty && !openRow.keys.isEmpty, "boxes, endKeys and openRow.keys are never empty")
    for keys in [startKeys, pathKeys, endKeys, leaveKeys, openRow.keys] { try keys.check() }
    try boxes.check()
    for a in afterSaveAnswers {
      try Rule.text(a.whenShown, "whenShown")
      try need(!a.press.isEmpty, "press is empty")
      try a.press.check()
      try a.line?.check(cue: a.whenShown)
    }
    try Rule.byte(expectTitle.row)
    try Rule.byte(expectTitle.col)
    try Rule.text(expectTitle.text, "expectTitle.text")
    try Rule.sha(screenPrint, "screenPrint")
    for cells in maskedCells { try span(cells) }
    try Rule.text(file, "file")
    try Rule.text(keyColumn, "keyColumn")
    try need(openRow.column.map { !$0.isEmpty } ?? (openRow.by != .column), "which column")
    try sideChanges.check()
    try text.check()
    for d in dangerKeys { try d.press.check() }
    try Rule.count(handFixes, "handFixes")
  }
}

public struct FixedLayout: Contracted, Equatable {
  public struct Column: Codable, Sendable, Equatable { public var name: String, at: Int, len: Int, type: String, places: Int? }
  public var recordBytes: Int, headerBytes: Int, columns: [Column]
  public func check() throws {
    try Rule.positive(recordBytes, "recordBytes")
    try Rule.count(headerBytes, "headerBytes")
    try need(!columns.isEmpty, "no columns")
    for c in columns {
      try Rule.text(c.name, "column.name")
      try Rule.text(c.type, "column.type")
      try Rule.count(c.at, "column.at")
      try Rule.positive(c.len, "column.len")
      try Rule.byte(c.places)
      let (end, over) = c.at.addingReportingOverflow(c.len)
      try need(!over && end <= recordBytes, "a column runs past the end of its record")
    }
  }
}

public struct BookTable: Contracted, Equatable {
  public enum Reader: String, Codable, Sendable { case dbf, fixed }
  public var file: String, reader: Reader, keyColumn: String, layout: FixedLayout?
  public func check() throws {
    try Rule.text(file, "file")
    try Rule.text(keyColumn, "keyColumn")
    try layout?.check()
    try need(reader != .fixed || layout != nil, "a fixed-size table needs its layout")
  }
}

/// programs/<id>/manifest.json
public struct ProgramManifest: Contracted, Equatable {
  public struct Start: Codable, Sendable, Equatable { public var command: String, dosCountry: Int, keyboard: String, machine: String, conf: Vals }
  public enum Typing: String, Codable, Sendable { case scan_code, zero_scan_code, space_scan_code, screen_keys }
  public var id: String, version: Int, name: String, maker: String
  @OrNull public var year: Int?
  public var yearProof: String, country: String, language: String, licence: String, source: String
  public var mayShare: Bool, mayHost: Bool, mayFilm: Bool, start: Start, typing: Typing
  public var fixedFiles: [String: String], bookFiles: [String], bookFolders: [String], tables: [BookTable], originalSha: String, cleanBookSha: String
  public func check() throws {
    try Rule.id(id, "id")
    try Rule.positive(version, "version")
    for (v, n) in [(name, "name"), (maker, "maker"), (licence, "licence"), (start.command, "command")] { try Rule.text(v, n) }
    if let year { try need((1975...2015).contains(year), "year") }
    try need(country.unicodeScalars.count == 2 && language.unicodeScalars.count >= 2, "country or language")
    try Rule.address(source, ["http", "https"], "source")
    try need((0...65_535).contains(start.dosCountry), "dosCountry")
    try Rule.named(start.conf, "conf")
    for (name, sha) in fixedFiles {
      try Rule.id(name, "fixedFiles")
      try Rule.sha(sha, name)
    }
    try need(!bookFiles.isEmpty && !tables.isEmpty, "a book has files and tables")
    for name in bookFolders { try Rule.dosName(name, "bookFolders") }
    try need(Set(bookFolders).count == bookFolders.count, "the same folder twice")
    // For DOS a and A are one letter in a name. By their bytes: Swift finds a K and a Kelvin sign equal, and no other side does.
    let files = Set((bookFiles + fixedFiles.keys).map { $0.utf8.map { (97...122).contains($0) ? $0 - 32 : $0 } })
    try need(!bookFolders.contains { files.contains(Array($0.utf8)) }, "a folder has the name of a file")
    try tables.check()
    try Rule.sha(originalSha, "originalSha")
    try Rule.sha(cleanBookSha, "cleanBookSha")
  }
}
