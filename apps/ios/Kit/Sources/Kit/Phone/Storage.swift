// What must outlive the app: the line of jobs, the entries that no shop has yet, and this phone's last entries.
//
// Why SQLite and not SwiftData: the order of the line is a rule, one number must never have two bodies, and a job
// leaves the line in the same step that writes down why. Those are three plain SQL facts. The file is also opened
// from a background launch, where there is no view and no model container.
import CryptoKit
import Foundation
import SQLite3

/// One entry of this phone. The values stay here, so that "Change it" works later.
public struct Entry: Codable, Sendable, Equatable, Identifiable {
  public enum Noted: String, Codable, Sendable { case there, missing }
  public var id: String, kind: JobKind, formId: String, formVersion: Int
  /// As the person wrote them, and as they go to the old program.
  public var values: Vals, send: Vals
  /// Set for a change of a record that was already there.
  public var row: Job.Row?
  /// That record as it was opened, so that "Change it" goes on with the same record in the same version.
  public var record: RecordRow?
  /// What the person saw on the old screen when the check could not tell. It is a note and changes nothing.
  public var noted: Noted?
  public var at: Date
  /// The last thing the shop said about it, and when. Shown with that time, never as the present state.
  public var last: JobInSnapshot?
  public var lastAt: Date?
  public var shopId: String?

  public init(id: String, kind: JobKind = .add, formId: String, formVersion: Int, values: Vals, send: Vals, record: RecordRow? = nil, at: Date) {
    (self.id, self.kind, self.formId, self.formVersion, self.values, self.send, self.record, self.at) = (id, kind, formId, formVersion, values, send, record, at)
    row = record.map(Job.Row.init)
  }

  /// Can its words be changed or sent once more? What takes back another entry has no words of its own.
  public var mayChange: Bool { kind == .add || (kind == .edit && record != nil) }
  /// What goes to the old program under this number. It never changes.
  func sameJob(_ other: Entry) -> Bool {
    kind == other.kind && formId == other.formId && formVersion == other.formVersion && row == other.row && send.count == other.send.count
      && send.allSatisfy { key, value in other.send[key].map { same($0, value) } ?? false }
  }
}

extension Job.Row {
  init(_ record: RecordRow) { self.init(key: record.key, rowVersion: record.rowVersion, seenHash: record.hash) }
}

/// How far a job in the line is. new = it never went out. ask = the last answer was unclear, so the database is asked before anything
/// is sent again. sent = it went out at least once, and nobody knows whether it arrived. The numbers are on the disk.
public enum Step: Int64, Codable, Sendable { case new, ask, sent }
public struct Waiting: Sendable, Equatable {
  public var place: Int64, body: Data, step: Step
  public init(place: Int64, body: Data, step: Step) { (self.place, self.body, self.step) = (place, body, step) }
}
public struct Failed: Sendable, Equatable { public let id: String?, body: Data, reason: String }
public struct StorageError: Error { public let code: Int32 }

public actor Storage {
  /// Opened with SQLite's own lock, and only this actor uses it.
  private final class Handle: @unchecked Sendable {
    let db: OpaquePointer
    init(_ db: OpaquePointer) { self.db = db }
    deinit { sqlite3_close(db) }
  }
  private let handle: Handle
  private var db: OpaquePointer { handle.db }
  private static let keep = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
  private static let lastEntries = 40
  /// Goes up with every "delete everything". A write that puts something new on the disk says in which life it began,
  /// so a slow one cannot bring back what the person took away.
  private var life = 0
  /// Shops that this phone left. Nothing more goes into their line.
  private var left: Set<String> = []

  /// nil = only in memory, for tests and previews.
  public init(_ file: URL?) throws {
    if let file { try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true) }
    var handle: OpaquePointer?
    var flags = SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX
    #if os(iOS)
    // Readable after the first unlock, so that a send in the background can read it while the phone is locked.
    flags |= SQLITE_OPEN_FILEPROTECTION_COMPLETEUNTILFIRSTUSERAUTHENTICATION
    #endif
    let opened = sqlite3_open_v2(file?.path ?? ":memory:", &handle, flags, nil)
    guard opened == SQLITE_OK, let handle else {
      sqlite3_close(handle)
      throw StorageError(code: opened)
    }
    self.handle = Handle(handle)
    let ready = sqlite3_exec(handle, """
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA fullfsync = ON;
      PRAGMA secure_delete = ON;
      CREATE TABLE IF NOT EXISTS line (place INTEGER PRIMARY KEY AUTOINCREMENT, shop TEXT NOT NULL, body BLOB NOT NULL, checking INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS ids (shop TEXT NOT NULL, id TEXT NOT NULL, digest BLOB NOT NULL, PRIMARY KEY (shop, id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS failed (place INTEGER PRIMARY KEY, shop TEXT NOT NULL, id TEXT, body BLOB NOT NULL, reason TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS unsent (place INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, shop TEXT, entry BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS mine (id TEXT PRIMARY KEY, at REAL NOT NULL, shop TEXT, entry BLOB NOT NULL);
      """, nil, nil, nil)
    guard ready == SQLITE_OK else { throw StorageError(code: ready) }
    if var folder = file?.deletingLastPathComponent() {
      // The folder never goes into a backup: another phone would send the same line again.
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try? folder.setResourceValues(values)
    }
  }

  // MARK: The line

  /// Puts a job at the end of the line. The same number with the same body is the same job. With another body it is an error, also after it was sent.
  public func enqueue(_ job: CloudJob, life: Int) throws {
    let body = try Contract.write(job), digest = Data(SHA256.hash(data: body))
    let (shop, id) = (job.job.shopId, job.job.id)
    guard life == self.life, !left.contains(shop) else { throw Misuse.closed }
    try inOneStep {
      if let known = try rows("SELECT digest FROM ids WHERE shop = ? AND id = ?", [.text(shop), .text(id)]).first {
        guard known.data(0) == digest else { throw Misuse.sameNumberOtherBody }
        return
      }
      try run("INSERT INTO ids VALUES (?, ?, ?)", [.text(shop), .text(id), .data(digest)])
      try run("INSERT INTO line (shop, body) VALUES (?, ?)", [.text(shop), .data(body)])
      try run("DELETE FROM unsent WHERE id = ?", [.text(id)])
      // From now on the entry belongs to this shop, and goes away with it.
      try run("UPDATE mine SET shop = ? WHERE id = ?", [.text(shop), .text(id)])
    }
  }
  public func first(shop: String) throws -> Waiting? {
    try rows("SELECT place, body, checking FROM line WHERE shop = ? ORDER BY place LIMIT 1", [.text(shop)]).first.map { Waiting(place: $0.int(0), body: $0.data(1), step: Step(rawValue: $0.int(2)) ?? .ask) }
  }
  public func count(shop: String) throws -> Int { Int(try rows("SELECT count(*) FROM line WHERE shop = ?", [.text(shop)])[0].int(0)) }
  /// The numbers of the jobs in the line, each with how far it is.
  public func line(shop: String) throws -> [String: Step] {
    Dictionary(try rows("SELECT \(Self.number), checking FROM line WHERE shop = ?", [.text(shop)]).compactMap { row in row.optionalText(0).map { ($0, Step(rawValue: row.int(1)) ?? .ask) } }) { _, b in b }
  }
  /// The number inside a body, or nothing for a damaged one.
  private static let number = "CASE WHEN json_valid(CAST(body AS TEXT)) THEN json_extract(CAST(body AS TEXT), '$.id') END"
  public func mark(_ place: Int64, _ step: Step) throws { try run("UPDATE line SET checking = ? WHERE place = ?", [.int(step.rawValue), .int(place)]) }
  public func finish(_ place: Int64) throws { try run("DELETE FROM line WHERE place = ?", [.int(place)]) }
  /// Copies the job from the line in the same step. When the line was wiped or the job is settled there is nothing to copy, and nothing is written.
  public func fail(_ place: Int64, id: String?, reason: String) throws {
    try inOneStep {
      try run("INSERT OR REPLACE INTO failed SELECT place, shop, ?, body, ? FROM line WHERE place = ?", [id.map(Value.text) ?? .null, .text(reason), .int(place)])
      try run("DELETE FROM line WHERE place = ?", [.int(place)])
    }
  }
  public func failed(shop: String) throws -> [Failed] {
    try rows("SELECT id, body, reason FROM failed WHERE shop = ? ORDER BY place", [.text(shop)]).map { Failed(id: $0.optionalText(0), body: $0.data(1), reason: $0.text(2)) }
  }
  /// Only for tests: something in the line that no version of the app wrote.
  func damage(shop: String, body: Data) throws { try run("INSERT INTO line (shop, body) VALUES (?, ?)", [.text(shop), .data(body)]) }

  func damage(entry: Data, shop: String) throws { try run("INSERT INTO mine VALUES ('damaged', 0, ?, ?)", [.text(shop), .data(entry)]) }

  // MARK: Entries

  /// Entries that are in no line yet, the oldest first. The shop they were written for stands in each, or nil when there was none.
  public func unsent() throws -> [Entry] { try rows("SELECT entry, shop FROM unsent ORDER BY place", []).compactMap(Self.entry) }
  /// How many entries of this shop would never be sent if the phone left it now.
  public func atStake(shop: String) throws -> Int {
    try count(shop: shop) + Int(try rows("SELECT count(*) FROM unsent WHERE shop = ?", [.text(shop)])[0].int(0))
  }
  /// Kept on this phone before anything goes out, in both lists in one step. The same entry again changes nothing, and other words under
  /// a number that is taken are refused.
  public func keep(_ entry: Entry, life: Int) throws {
    try mayWrite(entry, life)
    try inOneStep {
      if let known = try rows("SELECT entry, shop FROM mine WHERE id = ?", [.text(entry.id)]).first.flatMap(Self.entry) {
        guard known.sameJob(entry) else { throw Misuse.sameNumberOtherBody }
        return
      }
      try run("INSERT INTO unsent (id, shop, entry) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING", [.text(entry.id), Self.shop(entry), .data(try JSONEncoder().encode(entry))])
      try write(entry)
    }
  }
  /// This phone's last entries, the newest first.
  public func mine() throws -> [Entry] { try rows("SELECT entry, shop FROM mine ORDER BY at DESC", []).compactMap(Self.entry) }
  public func remember(_ entry: Entry, life: Int) throws {
    try mayWrite(entry, life)
    try inOneStep { try write(entry) }
  }
  /// Takes away one that was only remembered, because the shop refused what it asked for.
  public func drop(_ id: String) throws { try run("DELETE FROM mine WHERE id = ?", [.text(id)]) }
  /// Changes an entry that is still here. One that was taken away stays away.
  public func update(_ entry: Entry) throws { try run("UPDATE mine SET entry = ? WHERE id = ?", [.data(try JSONEncoder().encode(entry)), .text(entry.id)]) }
  private func mayWrite(_ entry: Entry, _ life: Int) throws {
    guard life == self.life, entry.shopId.map({ !left.contains($0) }) ?? true else { throw Misuse.closed }
  }
  private static func shop(_ entry: Entry) -> Value { entry.shopId.map(Value.text) ?? .null }
  private func write(_ entry: Entry) throws {
    try run("INSERT INTO mine VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET entry = excluded.entry", [.text(entry.id), .real(entry.at.timeIntervalSince1970), Self.shop(entry), .data(try JSONEncoder().encode(entry))])
    // Never one that did not reach the shop: its words are nowhere else.
    try run("""
      DELETE FROM mine WHERE id NOT IN (SELECT id FROM mine ORDER BY at DESC LIMIT ?) AND id NOT IN (SELECT id FROM unsent)
        AND NOT EXISTS (SELECT 1 FROM line WHERE \(Self.number) = mine.id) AND NOT EXISTS (SELECT 1 FROM failed WHERE failed.id = mine.id)
      """, [.int(Int64(Self.lastEntries))])
  }
  private static func entry(_ row: Row) -> Entry? {
    var entry = try? JSONDecoder().decode(Entry.self, from: row.data(0))
    entry?.shopId = row.optionalText(1)
    return entry
  }

  /// Takes one shop and all its entries off this phone, for good. What is still under way for it writes nothing more.
  public func forget(shop: String) throws {
    left.insert(shop)
    try inOneStep { for table in ["line", "ids", "failed", "unsent", "mine"] { try run("DELETE FROM \(table) WHERE shop = ?", [.text(shop)]) } }
    _ = try rows("PRAGMA wal_checkpoint(TRUNCATE)", [])
  }
  /// The phone goes into a shop again, for example by the same invitation.
  public func enter(shop: String) { left.remove(shop) }

  /// Everything on this phone is gone after this, also from the free pages of the file. `life` is the number of the life that begins now.
  public func forgetEverything(life: Int) throws {
    self.life = life
    try inOneStep { for table in ["line", "ids", "failed", "unsent", "mine"] { try run("DELETE FROM \(table)", []) } }
    try run("VACUUM", [])
    _ = try rows("PRAGMA wal_checkpoint(TRUNCATE)", [])
  }

  // MARK: SQLite

  private enum Value { case int(Int64), real(Double), text(String), data(Data), null }
  private struct Row {
    var values: [Value]
    func int(_ i: Int) -> Int64 { if case .int(let v) = values[i] { v } else { 0 } }
    func text(_ i: Int) -> String { optionalText(i) ?? "" }
    func optionalText(_ i: Int) -> String? { if case .text(let v) = values[i] { v } else { nil } }
    func data(_ i: Int) -> Data { if case .data(let v) = values[i] { v } else { Data() } }
  }

  /// Only for tests: called when something stands on the disk for good. A phone can die at each of these moments.
  private var written: @Sendable () -> Void = {}
  func onWrite(_ run: @escaping @Sendable () -> Void) { written = run }

  private func inOneStep(_ work: () throws -> Void) throws {
    try run("BEGIN IMMEDIATE", [])
    do {
      try work()
      try run("COMMIT", [])
    } catch {
      try? run("ROLLBACK", [])
      throw error
    }
  }
  private func run(_ sql: String, _ values: [Value]) throws {
    _ = try rows(sql, values)
    if sqlite3_get_autocommit(db) != 0 { written() }
  }
  private func rows(_ sql: String, _ values: [Value]) throws -> [Row] {
    var statement: OpaquePointer?
    let prepared = sqlite3_prepare_v2(db, sql, -1, &statement, nil)
    guard prepared == SQLITE_OK else { throw StorageError(code: prepared) }
    defer { sqlite3_finalize(statement) }
    for (i, value) in values.enumerated() {
      let at = Int32(i + 1)
      switch value {
      case .int(let v): sqlite3_bind_int64(statement, at, v)
      case .real(let v): sqlite3_bind_double(statement, at, v)
      case .text(let v): sqlite3_bind_text(statement, at, v, -1, Self.keep)
      case .data(let v): _ = v.withUnsafeBytes { sqlite3_bind_blob(statement, at, $0.baseAddress, Int32($0.count), Self.keep) }
      case .null: sqlite3_bind_null(statement, at)
      }
    }
    var out: [Row] = []
    while true {
      let step = sqlite3_step(statement)
      if step == SQLITE_DONE { return out }
      guard step == SQLITE_ROW else { throw StorageError(code: step) }
      out.append(Row(values: (0..<sqlite3_column_count(statement)).map { i in
        switch sqlite3_column_type(statement, i) {
        case SQLITE_INTEGER: .int(sqlite3_column_int64(statement, i))
        case SQLITE_FLOAT: .real(sqlite3_column_double(statement, i))
        case SQLITE_TEXT: .text(String(cString: sqlite3_column_text(statement, i)))
        case SQLITE_BLOB: .data(Data(bytes: sqlite3_column_blob(statement, i), count: Int(sqlite3_column_bytes(statement, i))))
        default: .null
        }
      }))
    }
  }
}
