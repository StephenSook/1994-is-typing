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
  /// That record as it was opened, so that "Change it" goes on with the same record in the same version. Its boxes go when the rights of this
  /// person go up, and then "Change it" reads the record again.
  public var record: RecordRow?
  /// What the person saw on the old screen when the check could not tell. It is a note and changes nothing.
  public var noted: Noted?
  /// The order of day, month and year in which the person wrote the dates of `values`.
  public var order: DateRule.Order?
  public var at: Date
  /// The last thing the shop said about it, and when. Shown with that time, never as the present state.
  public var last: JobInSnapshot?
  public var lastAt: Date?
  /// Since when the form could say Saved, with a good receipt beside a picture of the book. Any newer word takes it away.
  public var proven: Date?
  /// Its version, its rights, and whether two different things were said. So the next start goes on from there.
  public var mark: Proofs.Mark?
  public var shopId: String?
  /// The refused entry whose words the person took up again in this one. It makes room for this one in the same step.
  public var replaces: String?
  /// The entry that this one takes back or insists on. So a second tap finds the first try, also under another number.
  public var over: String?
  /// The key of the record that goes away with the entry it takes back, from the preview that the person said yes to.
  public var goneRow: String?
  /// The first entry with these words, and every number under which they may be in a book. Set when they were taken up again.
  public var kin: String?
  public var heirs: [String]?

  /// Something stands on the disk under this number, and nobody can read it. So nobody can tell, and it stays in the list.
  init(unreadable id: String, shop: String?, at: Date) {
    self.init(id: id, formId: "", formVersion: 0, values: [:], send: [:], at: at)
    (shopId, last, lastAt) = (shop, JobInSnapshot(id: id, kind: .add, state: .unsure, stateVersion: 1), at)
  }
  public init(id: String, kind: JobKind = .add, formId: String, formVersion: Int, values: Vals, send: Vals, record: RecordRow? = nil, at: Date) {
    (self.id, self.kind, self.formId, self.formVersion, self.values, self.send, self.record, self.at) = (id, kind, formId, formVersion, values, send, record, at)
    row = record.map(Job.Row.init)
  }

  /// The same words under a new number. Nothing that was heard under the old one is about this one.
  mutating func begin(as number: String, _ kind: JobKind, at now: Date) {
    (id, self.kind, at, noted, last, lastAt, mark, proven) = (number, kind, now, nil, nil, nil, nil, nil)
  }
  /// Keeps the newest thing the shop said, as far as its own evidence agrees with these words. The highest version stays, whatever comes late.
  mutating func hear(_ job: JobInSnapshot, at now: Date) {
    guard var next = Proofs.weigh(mark, job) else { return }
    // The receipt holds what stands in the book. What stays on this phone is only the word about the entry, and when it was said.
    var word = job.believed(for: self)
    (word.receipt, word.receiptTooLarge) = (nil, nil)
    if let mark, let last, mark.version == next.version, last.stateVersion == mark.version, mark.rights == next.rights, last.unread == nil, last.receiptTooLarge != true, job.unread == nil, mark.state == job.state {
      // The same state once more. Another reason, or a receipt that proves it no more, is a second content of one version.
      if last.reason != word.reason || last.state != .unsure && word.state == .unsure { next.torn = true }
    }
    if next.torn, word.unread == nil { word = Page.neither(word) }
    word.stateVersion = next.version
    (last, lastAt, mark) = (word, now, next)
    if word.state != .saved { proven = nil }
  }
  /// Only the version and the state of an answer whose receipt nobody can read. The last word stays as it is, but Saved is proven no more by an
  /// older one, or by one that another speaks against.
  mutating func noted(_ job: JobInSnapshot) {
    guard let next = Proofs.weigh(mark, job) else { return }
    mark = next
    if next.torn || next.version != last?.stateVersion { proven = nil }
  }
  /// The shop does not know this number any more. Its last word stays as what was known, but nothing that comes now is weighed against it.
  mutating func ended() { (mark, proven) = (nil, nil) }
  /// What this phone knows already, for a disk that had no room before.
  mutating func take(_ newer: Entry) {
    guard newer.mark?.version ?? 0 >= mark?.version ?? 0 else { return }
    (last, lastAt, mark, proven) = (newer.last, newer.lastAt, newer.mark, newer.proven)
  }

  /// The right to see the book is gone, and with it what the record held. The person's own words stay.
  mutating func letGo() {
    record?.values = [:]
    forget()
  }
  /// Of the last word of the shop only the state and its time stay. Its reason can be a line of the old screen.
  mutating func forget() {
    guard var word = last, word.receipt != nil || word.reason != nil else { return }
    // So that the next answer of the same version counts, and is not one that speaks against this.
    (word.receipt, word.reason, word.receiptTooLarge) = (nil, nil, true)
    last = word
  }

  /// Did this phone send that box? The machine fills some by itself, for example the number of a new customer.
  public func sent(_ key: String) -> Bool { send[key] != nil }

  /// The machine had it in its hands, by the last word of the shop. So it can stand in the book, whatever the shop says about its number now.
  public var mayBeTyped: Bool { last.map { [.typing, .checking, .saved, .unsure].contains($0.state) } ?? false }

  /// Can its words be changed or sent once more? What takes back another entry has no words of its own.
  public var mayChange: Bool { !formId.isEmpty && kind == .add || (kind == .edit && row != nil) }
  /// What goes to the old program under this number. It never changes.
  func sameJob(_ other: Entry) -> Bool {
    kind == other.kind && formId == other.formId && formVersion == other.formVersion && row == other.row && send.count == other.send.count
      && send.allSatisfy { key, value in other.send[key].map { same($0, value) } ?? false }
  }
}

extension Job.Row {
  init(_ record: RecordRow) { self.init(key: record.key, rowVersion: record.rowVersion, seenHash: record.hash) }
}

/// How far a job in the line is. new = it never went out. sent = it went out, and nobody knows whether it arrived. ask = its last answer
/// was unclear. again = it went out before, and since then the shop said that it does not know the number. The numbers are on the disk.
public enum Step: Int64, Codable, Sendable {
  case new, ask, sent, again
  /// May it be sent now? Only these two may. Every other one is asked about first, also after the app was closed.
  public var maySend: Bool { self == .new || self == .again }
  /// Was it ever sent? Then the shop can have it, whatever was said since, and it does not wait on this phone any more.
  public var wentOut: Bool { self != .new }
}
public struct Waiting: Sendable, Equatable {
  public var place: Int64, body: Data, step: Step
  public init(place: Int64, body: Data, step: Step) { (self.place, self.body, self.step) = (place, body, step) }
}

/// What goes away with a shop. Three numbers, because they mean three things to the person.
public struct Stake: Sendable, Equatable {
  /// Never left the phone. Went out, and nobody knows what became of it. Refused by the shop.
  public var never = 0, unknown = 0, refused = 0
  public init(never: Int = 0, unknown: Int = 0, refused: Int = 0) { (self.never, self.unknown, self.refused) = (never, unknown, refused) }
  public var isNone: Bool { self == Stake() }
  /// More than the person agreed to, in any of the three.
  func exceeds(_ agreed: Stake) -> Bool { never > agreed.never || unknown > agreed.unknown || refused > agreed.refused }
}
/// Leaving the shop would take these entries away. The person has to agree to the numbers first.
public struct WouldLose: Error, Equatable { public let stake: Stake }

/// The shop that this phone is in. Its key is not here, that one is in the Keychain.
public struct KeptPlace: Sendable, Equatable {
  public var shopId: String, joined: Bool, endsAt: String
  public init(shopId: String, joined: Bool, endsAt: String) { (self.shopId, self.joined, self.endsAt) = (shopId, joined, endsAt) }
}
/// The words that nobody saved yet, with the shop where they were written.
public struct Draft: Codable, Sendable, Equatable {
  /// Of a change only the boxes stay that the person wrote in.
  mutating func letGo() {
    guard let old = record, !old.values.isEmpty else { return }
    let there = asRead(old, .sccvCustomer, for: order)
    values = values.filter { !same($1, there[$0] ?? "") }
    record?.values = [:]
  }
  public var values: Vals, record: RecordRow?, replaces: String?
  /// The column beside it is the one that counts, because a change of shop writes only there.
  public var shopId: String?
  /// Set when the words were in an entry before.
  public var origin: Origin?
  /// The order of day, month and year in which the dates are written.
  public var order: DateRule.Order?
}
extension RecordRow {
  /// Which record it is, without one box of it. It has to be read again before anything is done with it.
  var isBare: Bool { values.isEmpty }
}
/// Everything about the entries at one moment, so that no two lists can speak about different ones.
public struct Kept: Sendable {
  public var mine: [Entry] = [], unsent: [Entry] = [], line: [String: Step] = [:], failed: [String: String] = [:]
  /// Every read of the file has a higher one than the read before.
  public var moment = 0
  /// All places in the line, also those that nobody can read, and those of them that never went out.
  public var places = 0, fresh = 0
  /// The rights of this person in this shop, as the last picture said.
  public var rights = 0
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
  /// May what came out of a book be shown?
  public nonisolated let sight: Sight
  private var db: OpaquePointer { handle.db }
  private static let keep = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
  private static let lastEntries = 40
  /// Goes up with every "delete everything". A write that puts something new on the disk says in which life it began,
  /// so a slow one cannot bring back what the person took away.
  private var life = 0
  /// Shops that this phone left. Nothing more goes into their line.
  private var left: Set<String> = []
  /// The number of the last word about the draft. A slow one from before never overwrites it.
  private var draftTurn = 0

  /// A phone that cannot open its file keeps nothing. So this one takes nothing either, and Save says that there is no room.
  public static func refusing() -> Storage {
    let storage = try! Storage(nil, isStandIn: true)
    sqlite3_exec(storage.handle.db, "PRAGMA query_only = ON", nil, nil, nil)
    return storage
  }
  /// True for refusing(). That it is empty says nothing about what the phone has.
  public let isStandIn: Bool

  /// nil = only in memory, for tests and previews.
  public init(_ file: URL?) throws { try self.init(file, isStandIn: false) }
  /// A phone that is full, or a folder that takes nothing more: what it kept can still be read, and every new write says that there is no room.
  public init(reading file: URL) throws {
    (isStandIn, sight) = (false, Sight(file))
    // With the small file beside it SQLite may need to write before it can read. Without one the file itself has everything.
    let beside = (try? file.deletingLastPathComponent().appending(path: file.lastPathComponent + "-wal").resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
    for option in beside == 0 ? ["", "?immutable=1"] : [""] {
      var handle: OpaquePointer?
      let opened = sqlite3_open_v2(file.absoluteString + option, &handle, SQLITE_OPEN_READONLY | SQLITE_OPEN_URI | SQLITE_OPEN_FULLMUTEX, nil)
      if opened == SQLITE_OK, let handle, sqlite3_exec(handle, "SELECT refusal FROM line; SELECT one FROM place; SELECT id FROM mine; SELECT id FROM unsent", nil, nil, nil) == SQLITE_OK {
        self.handle = Handle(handle)
        return
      }
      sqlite3_close(handle)
    }
    throw StorageError(code: SQLITE_CANTOPEN)
  }
  private init(_ file: URL?, isStandIn: Bool) throws {
    (self.isStandIn, sight) = (isStandIn, Sight(file))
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
      CREATE TABLE IF NOT EXISTS line (place INTEGER PRIMARY KEY AUTOINCREMENT, shop TEXT NOT NULL, body BLOB NOT NULL, checking INTEGER NOT NULL DEFAULT 0, refusal TEXT);
      CREATE TABLE IF NOT EXISTS ids (shop TEXT NOT NULL, id TEXT NOT NULL, digest BLOB NOT NULL, PRIMARY KEY (shop, id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS failed (place INTEGER PRIMARY KEY, shop TEXT NOT NULL, id TEXT, body BLOB NOT NULL, reason TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS unsent (place INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, shop TEXT, entry BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS mine (id TEXT PRIMARY KEY, at REAL NOT NULL, shop TEXT, entry BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS place (one INTEGER PRIMARY KEY CHECK (one = 1), shop TEXT NOT NULL, joined INTEGER NOT NULL, ends TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS rights (shop TEXT PRIMARY KEY, n INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS draft (one INTEGER PRIMARY KEY CHECK (one = 1), shop TEXT, words BLOB NOT NULL);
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
  /// `besides` = the places that wait for a while, and the others go past them.
  public func first(shop: String, besides: Set<Int64> = []) throws -> Waiting? {
    try rows("SELECT place, body, checking FROM line WHERE shop = ? ORDER BY place", [.text(shop)]).first { !besides.contains($0.int(0)) }.map { Waiting(place: $0.int(0), body: $0.data(1), step: Step(rawValue: $0.int(2)) ?? .ask) }
  }
  public func count(shop: String) throws -> Int { Int(try rows("SELECT count(*) FROM line WHERE shop = ?", [.text(shop)])[0].int(0)) }
  /// The numbers of the jobs in the line, each with how far it is.
  public func line(shop: String) throws -> [String: Step] {
    Dictionary(try rows("SELECT \(Self.number), checking FROM line WHERE shop = ?", [.text(shop)]).compactMap { row in row.optionalText(0).map { ($0, Step(rawValue: row.int(1)) ?? .ask) } }) { _, b in b }
  }
  /// The number inside a body, or nothing for a damaged one.
  static let number = "CASE WHEN json_valid(CAST(body AS TEXT)) THEN json_extract(CAST(body AS TEXT), '$.id') END"
  public func mark(_ place: Int64, _ step: Step) throws { try run("UPDATE line SET checking = ? WHERE place = ?", [.int(step.rawValue), .int(place)]) }
  /// Refused, but an earlier try could have arrived. It is final only when the shop then says that it does not know the number.
  public func refusal(_ place: Int64) throws -> String? { try rows("SELECT refusal FROM line WHERE place = ?", [.int(place)]).first?.optionalText(0) }
  public func doubt(_ place: Int64, reason: String) throws { try run("UPDATE line SET checking = ?, refusal = ? WHERE place = ?", [.int(Step.ask.rawValue), .text(reason), .int(place)]) }
  /// The shop has it. What it said goes to the entry in the same step, so that no entry is ever in no list at all.
  /// Two phones can send one draft, and then the shop answers with the job that came first, under another number. This entry is followed under
  /// that one. Its receipt says whether these words are what stands in the book.
  public func finish(_ place: Int64, _ answer: JobInSnapshot, at: Date) throws {
    try inOneStep {
      guard let sent = try rows("SELECT \(Self.number) FROM line WHERE place = ?", [.int(place)]).first else { return }
      if let id = sent.optionalText(0), id != answer.id {
        try change(id) { $0.id = answer.id }
        try run("DELETE FROM mine WHERE id = ? AND EXISTS (SELECT 1 FROM mine WHERE id = ?)", [.text(answer.id), .text(id)])
        try run("UPDATE mine SET id = ? WHERE id = ?", [.text(answer.id), .text(id)])
      }
      try write(news: answer, at)
      try run("DELETE FROM line WHERE place = ?", [.int(place)])
    }
  }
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
  public func unsent() throws -> [Entry] { try rows("SELECT entry, shop FROM unsent ORDER BY place", []).compactMap(Self.entry).map(shown) }
  /// What would go away if the phone left this shop now. It throws when it cannot count, and then nothing may be deleted.
  public func atStake(shop: String) throws -> Stake {
    func count(_ sql: String) throws -> Int {
      guard let row = try rows(sql, [.text(shop)]).first else { throw StorageError(code: SQLITE_ERROR) }
      return Int(row.int(0))
    }
    let out = "checking <> \(Step.new.rawValue)"
    return Stake(
      never: try count("SELECT count(*) FROM unsent WHERE shop = ?") + count("SELECT count(*) FROM line WHERE shop = ? AND NOT \(out)"),
      // Also a wish to take something back, or to insist on it, whose answer got lost. It stands only among the last entries.
      unknown: try count("SELECT count(*) FROM line WHERE shop = ? AND \(out)") + count("""
        SELECT count(*) FROM mine WHERE shop = ? AND CASE WHEN json_valid(CAST(entry AS TEXT)) THEN json_extract(CAST(entry AS TEXT), '$.last') IS NULL ELSE 0 END
          AND id NOT IN (SELECT id FROM unsent) AND NOT EXISTS (SELECT 1 FROM line WHERE \(Self.number) = mine.id) AND NOT EXISTS (SELECT 1 FROM failed WHERE failed.id = mine.id)
        """),
      refused: try count("SELECT count(*) FROM failed WHERE shop = ?"))
  }
  /// What goes with "delete everything": also the entries that no shop has yet.
  public func everything() throws -> Stake {
    var stake = try place().map { try atStake(shop: $0.shopId) } ?? Stake()
    guard let row = try rows("SELECT count(*) FROM unsent WHERE shop IS NULL", []).first else { throw StorageError(code: SQLITE_ERROR) }
    stake.never += Int(row.int(0))
    return stake
  }
  private var reads = 0
  public func all(shop: String?) throws -> Kept {
    reads += 1
    try? erase()
    var kept = Kept(mine: try mine(), unsent: try unsent())
    kept.moment = reads
    guard let shop else { return kept }
    kept.rights = try rights(shop)
    (kept.line, kept.places) = (try line(shop: shop), try count(shop: shop))
    kept.fresh = Int(try rows("SELECT count(*) FROM line WHERE shop = ? AND checking = ?", [.text(shop), .int(Step.new.rawValue)])[0].int(0))
    kept.failed = Dictionary(try failed(shop: shop).compactMap { one in one.id.map { ($0, one.reason) } }) { _, b in b }
    return kept
  }
  /// Kept on this phone before anything goes out, in both lists in one step. The same entry again changes nothing, and other words under
  /// a number that is taken are refused. The draft with the same words goes away in the same step, or it would come back as a second entry.
  /// Every entry with these words learns the new number in this step too, so before that number goes out.
  public func keep(_ entry: Entry, life: Int, turn: Int = 0, seen: Int? = nil) throws {
    try mayWrite(entry, life)
    var entry = entry
    if try !mayKeep(entry.record, seen) { entry.letGo() }
    try inOneStep {
      try run("DELETE FROM draft", [])
      if let known = try rows("SELECT entry, shop FROM mine WHERE id = ?", [.text(entry.id)]).first.flatMap(Self.entry) {
        guard known.sameJob(entry) else { throw Misuse.sameNumberOtherBody }
        return
      }
      try run("INSERT INTO unsent (id, shop, entry) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING", [.text(entry.id), Self.shop(entry), .data(try JSONEncoder().encode(entry))])
      // Its words live on in this one. But never one that can have reached the shop.
      if let old = entry.replaces, try rows("SELECT 1 FROM line WHERE \(Self.number) = ? AND checking <> ?", [.text(old), .int(Step.new.rawValue)]).isEmpty {
        let waits = try !rows("SELECT id FROM failed WHERE id = ?1 UNION ALL SELECT id FROM unsent WHERE id = ?1 UNION ALL SELECT '' FROM line WHERE \(Self.number) = ?1", [.text(old)]).isEmpty
        if waits { for table in ["failed", "unsent", "mine"] { try run("DELETE FROM \(table) WHERE id = ?", [.text(old)]) } }
        try run("DELETE FROM line WHERE \(Self.number) = ?", [.text(old)])
      }
      try write(entry)
      if let kin = entry.kin { for one in try mine().family(kin) where one.id != entry.id { try change(one.id) { ($0.kin, $0.heirs) = (kin, entry.heirs) } } }
    }
    draftTurn = max(draftTurn, turn)
  }
  /// This phone's last entries, the newest first.
  public func mine() throws -> [Entry] {
    try rows("SELECT entry, shop, id, at FROM mine ORDER BY at DESC", []).map { row in Self.entry(row).map(shown) ?? Entry(unreadable: row.text(2), shop: row.optionalText(1), at: row.time(3)) }
  }
  public func remember(_ entry: Entry, life: Int, seen: Int? = nil) throws {
    try mayWrite(entry, life)
    var entry = entry
    if try !mayKeep(entry.record, seen) { entry.letGo() }
    let older = try mine().filter { $0.kind == entry.kind && $0.over != nil && $0.over == entry.over && $0.last == nil && $0.id != entry.id }
    try inOneStep { for one in older { try drop(one.id) }; try write(entry) }
  }
  /// Takes away one that was only remembered, because the shop refused what it asked for.
  public func drop(_ id: String) throws { try run("DELETE FROM mine WHERE id = ?", [.text(id)]) }
  /// The two things that change in an entry later. Each writes only its own part of what stands on the disk at that moment, so neither
  /// can take the other back. One that was taken away stays away.
  /// False = no entry of this phone.
  @discardableResult public func hear(_ job: JobInSnapshot, at: Date) throws -> Bool {
    guard try !rows("SELECT 1 FROM mine WHERE id = ?", [.text(job.id)]).isEmpty else { return false }
    try inOneStep { try write(news: job, at) }
    return true
  }
  /// The same for what this phone had no room for before. Its receipt is gone, so weighing it once more would take Saved away.
  public func catchUp(_ entry: Entry) throws {
    try inOneStep {
      try change(entry.id) { $0.take(entry) }
      if entry.last != nil { try settled(entry.id) }
    }
  }
  /// Nobody could read the receipt, so the entry stays where it is, and only the version and the state are kept.
  public func noted(_ job: JobInSnapshot) throws { try inOneStep { try change(job.id) { $0.noted(job) } } }
  public func ended(_ id: String) throws { try inOneStep { try change(id) { $0.ended() } } }
  public func prove(_ id: String, _ at: Date?) throws { try inOneStep { try change(id) { $0.proven = at } } }
  public func note(_ noted: Entry.Noted, on id: String) throws { try inOneStep { try change(id) { $0.noted = noted } } }
  /// Erases what came out of a book when this person may not see it any more. Until that is done no read shows it, and every read of the lists
  /// tries again, also after the next start: a full phone owes it. The person's own words stay.
  public func erase() throws {
    guard !sight.may else { return }
    var less: [(String, [Value])] = []
    for table in ["mine", "unsent"] {
      for row in try rows("SELECT entry, shop, id FROM \(table)", []) {
        guard let entry = Self.entry(row) else {
          // Nobody can tell what stands in it, so all of it goes. That there was an entry stays.
          less.append(("UPDATE \(table) SET entry = '{}' WHERE id = ? AND entry <> '{}'", [.text(row.text(2))]))
          continue
        }
        var next = entry
        next.letGo()
        if next != entry { less.append(("UPDATE \(table) SET entry = ? WHERE id = ?", [.data(try JSONEncoder().encode(next)), .text(row.text(2))])) }
      }
    }
    if let draft = try kept() {
      var next = draft
      next.letGo()
      if next != draft { less.append(("UPDATE draft SET words = ?", [.data(try JSONEncoder().encode(next))])) }
    }
    let turn = sight.turn
    if less.isEmpty, swept == turn { return }
    if !less.isEmpty { try inOneStep { for (sql, values) in less { try run(sql, values) } } }
    // Else the old pages would stay in the other file until it is full. Also when a newer write had already taken the words away.
    if let done = try? rows("PRAGMA wal_checkpoint(TRUNCATE)", []).first, done.int(0) == 0 { swept = turn }
  }
  /// The turn of the sight whose old pages are gone from the other file too.
  private var swept: Int?
  /// The one way in for something of a book. `seen` = the turn of the sight when it was read. True = it may be written as it is.
  /// What had to go is erased first, or it could be seen again together with the new one. Never inside of a step: the mark of the sight is a
  /// file of its own, so it would stay when the step fails and the erased words come back.
  private func mayKeep(_ record: RecordRow?, _ seen: Int?) throws -> Bool {
    guard record?.values.isEmpty == false else { return true }
    let seen = seen ?? sight.turn
    guard seen == sight.turn, sight.may || sqlite3_get_autocommit(db) != 0 else { return false }
    if !sight.may { try erase(); sight.allow(seen) }
    return sight.may
  }
  private func shown(_ entry: Entry) -> Entry {
    var entry = entry
    if !sight.may { entry.letGo() }
    return entry
  }
  private func change(_ id: String, _ change: (inout Entry) -> Void) throws {
    guard var entry = try rows("SELECT entry, shop FROM mine WHERE id = ?", [.text(id)]).first.flatMap(Self.entry) else { return }
    change(&entry)
    try run("UPDATE mine SET entry = ? WHERE id = ?", [.data(try JSONEncoder().encode(entry)), .text(id)])
  }
  private func rights(_ shop: String) throws -> Int { try rows("SELECT n FROM rights WHERE shop = ?", [.text(shop)]).first.map { Int($0.int(0)) } ?? 0 }
  /// This person may see more or less than before, and the sight has ended. First the number of the rights, so that nothing older counts after
  /// the next start. What the erase still owes the missing mark of the sight says.
  public func letGo(shop: String?, under rights: Int) throws {
    if let shop, rights > 0, try place()?.shopId == shop { try run("INSERT OR REPLACE INTO rights VALUES (?, max(?, coalesce((SELECT n FROM rights WHERE shop = ?), 0)))", [.text(shop), .int(Int64(rights)), .text(shop)]) }
    try erase()
  }
  /// The highest version stays, whatever comes late.
  private func write(news job: JobInSnapshot, _ at: Date) throws {
    let now = try rows("SELECT n FROM mine JOIN rights ON rights.shop = mine.shop WHERE id = ?", [.text(job.id)]).first.map { Int($0.int(0)) } ?? 0
    try change(job.id) {
      $0.hear(job, at: at)
      // It can have been on its way to the disk while the rights changed.
      if let mark = $0.mark, mark.rights < now { $0.forget() }
    }
    try settled(job.id)
  }
  /// Whatever the shop says about it: it has it. So it waits for nothing here, and an earlier refusal was not the last word.
  private func settled(_ id: String) throws { for table in ["line", "failed"] { try run("DELETE FROM \(table) WHERE \(Self.number) = ?", [.text(id)]) } }
  private func mayWrite(_ entry: Entry, _ life: Int) throws {
    guard life == self.life, entry.shopId.map({ !left.contains($0) }) ?? true else { throw Misuse.closed }
  }
  private static func shop(_ entry: Entry) -> Value { entry.shopId.map(Value.text) ?? .null }
  private func write(_ entry: Entry) throws {
    try run("INSERT INTO mine VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET entry = excluded.entry", [.text(entry.id), .real(entry.at.timeIntervalSince1970), Self.shop(entry), .data(try JSONEncoder().encode(entry))])
    // Never one that did not reach the shop, or of which nobody knows whether it did: its words can be nowhere else.
    try run("""
      DELETE FROM mine WHERE id NOT IN (SELECT id FROM mine ORDER BY at DESC LIMIT ?) AND id NOT IN (SELECT id FROM unsent)
        AND NOT EXISTS (SELECT 1 FROM line WHERE \(Self.number) = mine.id) AND NOT EXISTS (SELECT 1 FROM failed WHERE failed.id = mine.id)
        AND CASE WHEN json_valid(CAST(entry AS TEXT)) THEN json_extract(CAST(entry AS TEXT), '$.last') IS NOT NULL ELSE 0 END
      """, [.int(Int64(Self.lastEntries))])
  }
  private static func entry(_ row: Row) -> Entry? {
    var entry = try? JSONDecoder().decode(Entry.self, from: row.data(0))
    entry?.shopId = row.optionalText(1)
    if let mark = entry?.mark, var last = entry?.last {
      (last.rights, last.torn) = (mark.rights, mark.torn)
      entry?.last = last
    }
    return entry
  }

  /// Takes one shop and all its entries off this phone, for good. What is still under way for it writes nothing more.
  public func forget(shop: String) throws {
    try inOneStep { try wipe(shop) }
    left.insert(shop)
    _ = try? rows("PRAGMA wal_checkpoint(TRUNCATE)", [])
  }
  private func wipe(_ shop: String) throws {
    for table in ["line", "ids", "failed", "unsent", "mine", "draft", "place", "rights"] { try run("DELETE FROM \(table) WHERE shop = ?", [.text(shop)]) }
  }

  // MARK: The shop

  public func place() throws -> KeptPlace? {
    try rows("SELECT shop, joined, ends FROM place", []).first.map { KeptPlace(shopId: $0.text(0), joined: $0.int(1) != 0, endsAt: $0.text(2)) }
  }
  /// The change of shop, and what becomes of everything that belongs to the shop before, in one step. It counts once more inside of it:
  /// with more than the person agreed to, it throws and nothing is changed. `takesDraft` = the person takes along what they are writing.
  public func move(to next: KeptPlace, losing agreed: Stake, takesDraft: Bool, life: Int, turn: Int = 0) throws {
    guard life == self.life else { throw Misuse.closed }
    let old = try place()
    try inOneStep {
      if let old, old.shopId != next.shopId {
        let stake = try atStake(shop: old.shopId)
        if stake.exceeds(agreed) { throw WouldLose(stake: stake) }
        if takesDraft { try run("UPDATE draft SET shop = ?", [.text(next.shopId)]) }
        try wipe(old.shopId)
      }
      // What was written before any shop goes by itself only into one of the person's own.
      if takesDraft { try run("UPDATE draft SET shop = ?", [.text(next.shopId)]) } else { try run("DELETE FROM draft WHERE shop IS NULL OR shop <> ?", [.text(next.shopId)]) }
      try run("INSERT OR REPLACE INTO place VALUES (1, ?, ?, ?)", [.text(next.shopId), .int(next.joined ? 1 : 0), .text(next.endsAt)])
    }
    if let old, old.shopId != next.shopId { left.insert(old.shopId) }
    left.remove(next.shopId)
    draftTurn = max(draftTurn, turn)
    _ = try? rows("PRAGMA wal_checkpoint(TRUNCATE)", [])
  }

  // MARK: The draft

  public func draft() throws -> Draft? {
    var draft = try kept()
    if !sight.may { draft?.letGo() }
    return draft
  }
  private func kept() throws -> Draft? {
    guard let row = try rows("SELECT words, shop FROM draft", []).first, var draft = try? JSONDecoder().decode(Draft.self, from: row.data(0)) else { return nil }
    draft.shopId = row.optionalText(1)
    return draft
  }
  /// One small real write, so that a phone without room is found before somebody types. The number means nothing.
  public func probe() throws { try run("PRAGMA user_version = 1", []) }
  /// nil = nobody is writing anything.
  public func hold(_ draft: Draft?, life: Int, turn: Int, seen: Int? = nil) throws {
    guard life == self.life, turn > draftTurn, draft?.shopId.map({ !left.contains($0) }) ?? true else { return }
    var draft = draft
    if try !mayKeep(draft?.record, seen) { draft?.letGo() }
    if let draft { try run("INSERT OR REPLACE INTO draft VALUES (1, ?, ?)", [draft.shopId.map(Value.text) ?? .null, .data(try JSONEncoder().encode(draft))]) } else { try run("DELETE FROM draft", []) }
    draftTurn = turn
  }

  /// Everything on this phone is gone after this, also from the free pages of the file. `life` is the number of the life that begins now.
  public func forgetEverything(life: Int) throws {
    try inOneStep { for table in ["line", "ids", "failed", "unsent", "mine", "draft", "place", "rights"] { try run("DELETE FROM \(table)", []) } }
    self.life = life
    sight.end()
    // The rows are overwritten already. This only makes the file small again, and it needs room that a full phone does not have.
    try? run("VACUUM", [])
    _ = try? rows("PRAGMA wal_checkpoint(TRUNCATE)", [])
  }

  // MARK: SQLite

  private enum Value { case int(Int64), real(Double), text(String), data(Data), null }
  private struct Row {
    var values: [Value]
    func time(_ i: Int) -> Date { if case .real(let v) = values[i] { Date(timeIntervalSince1970: v) } else { .distantPast } }
    func int(_ i: Int) -> Int64 { if case .int(let v) = values[i] { v } else { 0 } }
    func text(_ i: Int) -> String { optionalText(i) ?? "" }
    func optionalText(_ i: Int) -> String? { if case .text(let v) = values[i] { v } else { nil } }
    func data(_ i: Int) -> Data { if case .data(let v) = values[i] { v } else { Data() } }
  }

  /// Only for tests: called when something stands on the disk for good. A phone can die at each of these moments.
  private var written: @Sendable () -> Void = {}
  func onWrite(_ run: @escaping @Sendable () -> Void) { written = run }
  /// Only for tests: a phone that is dead reads and writes nothing more.
  private var dead: @Sendable () -> Bool = { false }
  func dies(_ dead: @escaping @Sendable () -> Bool) { self.dead = dead }
  /// Only for tests: no write has room any more, or it has again.
  func full(_ now: Bool) { sqlite3_exec(db, "PRAGMA query_only = \(now ? "ON" : "OFF")", nil, nil, nil) }
  /// Only for tests: nothing can be counted.
  func uncountable(_ now: Bool) { sqlite3_exec(db, now ? "ALTER TABLE failed RENAME TO gone" : "ALTER TABLE gone RENAME TO failed", nil, nil, nil) }
  /// Only for tests: the disk fails at this statement, counted from now, and that can be in the middle of a step. nil = it does not fail.
  func stumble(at statement: Int?) { stumbles = statement }
  private var stumbles: Int?
  /// How often that happened.
  private(set) var stumbled = 0
  /// Only for tests that stop the app thousands of times: they do not wait for the disk itself.
  func quick() { sqlite3_exec(db, "PRAGMA synchronous = OFF; PRAGMA fullfsync = OFF", nil, nil, nil) }

  private func inOneStep(_ work: () throws -> Void) throws {
    try run("BEGIN IMMEDIATE", [])
    do {
      try work()
      try run("COMMIT", [])
    } catch {
      sqlite3_exec(db, "ROLLBACK", nil, nil, nil)
      throw error
    }
  }
  private func run(_ sql: String, _ values: [Value]) throws {
    _ = try rows(sql, values)
    if sqlite3_get_autocommit(db) != 0 { written() }
  }
  private func rows(_ sql: String, _ values: [Value]) throws -> [Row] {
    if dead() { throw StorageError(code: SQLITE_ABORT) }
    if let left = stumbles {
      stumbles = left > 0 ? left - 1 : nil
      if left == 0 { stumbled += 1; throw StorageError(code: SQLITE_FULL) }
    }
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
