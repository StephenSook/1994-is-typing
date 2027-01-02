import Foundation

/// What the runner and the checker say about one typed entry. The rules here are the meaning of "Saved".
public struct TypedPart: Codable, Sendable, Equatable {
  public var file: String, changedRowKey: String, fileRowKey: String, screenRowKey: String
  /// As the file must hold it: capitals, pattern and letters already applied and approved.
  public var asked: Vals
  /// What the reopened screen showed, with the box's readBack rule taken off.
  public var screenReadback: Vals
  /// What the file holds, without the spaces that fill the column.
  public var found: Vals
  public var askedBytes: [String: String], foundBytes: [String: String]
  /// Fields that the old screen could not show. They have no value in `screenReadback`, not even the right one.
  public var notSeenOnScreen: [String]
  public var reopenedSame: Bool, rowsBefore: Int, rowsAfter: Int

  func problems(adds: Bool) -> [String] {
    var out: [String] = []
    if !same(changedRowKey, fileRowKey) || !same(fileRowKey, screenRowKey) { out.append("the three row keys are not the same row") }
    if asked.isEmpty { out.append("nothing was asked") }
    for (name, part) in [("screenReadback", screenReadback), ("found", found), ("askedBytes", askedBytes), ("foundBytes", foundBytes)] {
      for key in asked.keys {
        let unseen = name == "screenReadback" && notSeenOnScreen.contains(key)
        if (part[key] != nil) == unseen { out.append("\(name).\(key): " + (unseen ? "the screen could not show it, so it has no value" : "a field is missing")) }
      }
      for key in part.keys where asked[key] == nil { out.append("\(name).\(key): a field nobody asked for") }
    }
    for key in notSeenOnScreen where asked[key] == nil { out.append("\(key): a field nobody asked for") }
    for (key, value) in asked {
      if let shown = screenReadback[key], !same(shown, value) { out.append("\(key): the screen shows something else") }
      if !value.isEmpty, askedBytes[key] == "" { out.append("\(key): a value without its bytes") }
      if let held = found[key], !same(held, value) { out.append("\(key): the file holds something else") }
      if let bytes = foundBytes[key], bytes != askedBytes[key] { out.append("\(key): the bytes are not the same") }
    }
    if rowsAfter != rowsBefore + (adds ? 1 : 0) { out.append("a wrong number of rows after") }
    return out
  }

  func check(adds: Bool) throws {
    for (v, n) in [(file, "file"), (changedRowKey, "changedRowKey"), (fileRowKey, "fileRowKey"), (screenRowKey, "screenRowKey")] { try Rule.text(v, n) }
    for (v, n) in [(asked, "asked"), (screenReadback, "screenReadback"), (found, "found")] { try Rule.values(v, n) }
    try Rule.hexes(askedBytes, "askedBytes", Rule.field)
    try Rule.hexes(foundBytes, "foundBytes", Rule.field)
    try need(reopenedSame, "it was not the same after opening it again")
    try Rule.count(rowsBefore, "rowsBefore")
    try Rule.count(rowsAfter, "rowsAfter")
    if let first = problems(adds: adds).first { throw ContractError(first) }
  }
}

public enum ReceiptBody: Sendable, Equatable {
  case add(TypedPart), edit(TypedPart), undo(goneRowKey: String), restore(sameAsRev: Int)
  case desk(changedRowKeys: [String]), `import`(changedRowKeys: [String], newPlaceVersion: Int)

  fileprivate enum Keys: CodingKey { case kind, oldRowsSame, otherRowsSame, goneRowKey, laterJobsSame, sameAsRev, changedRowKeys, newPlaceVersion }

  fileprivate init(from decoder: any Decoder) throws {
    let box = try decoder.container(keyedBy: Keys.self)
    func mustBeTrue(_ key: Keys) throws { try need(try box.decode(Bool.self, forKey: key), "\(key.stringValue) is not true") }
    switch try box.decode(JobKind.self, forKey: .kind) {
    case .add:
      try mustBeTrue(.oldRowsSame)
      self = .add(try TypedPart(from: decoder))
    case .edit:
      try mustBeTrue(.otherRowsSame)
      self = .edit(try TypedPart(from: decoder))
    case .undo:
      try mustBeTrue(.laterJobsSame)
      self = .undo(goneRowKey: try box.decode(String.self, forKey: .goneRowKey))
    case .restore: self = .restore(sameAsRev: try box.decode(Int.self, forKey: .sameAsRev))
    case .desk: self = .desk(changedRowKeys: try box.decode([String].self, forKey: .changedRowKeys))
    case .import: self = .import(changedRowKeys: try box.decode([String].self, forKey: .changedRowKeys), newPlaceVersion: try box.decode(Int.self, forKey: .newPlaceVersion))
    }
  }

  fileprivate func encode(to encoder: any Encoder) throws {
    var box = encoder.container(keyedBy: Keys.self)
    switch self {
    case .add(let typed):
      try box.encode(JobKind.add, forKey: .kind)
      try box.encode(true, forKey: .oldRowsSame)
      try typed.encode(to: encoder)
    case .edit(let typed):
      try box.encode(JobKind.edit, forKey: .kind)
      try box.encode(true, forKey: .otherRowsSame)
      try typed.encode(to: encoder)
    case .undo(let gone):
      try box.encode(JobKind.undo, forKey: .kind)
      try box.encode(gone, forKey: .goneRowKey)
      try box.encode(true, forKey: .laterJobsSame)
    case .restore(let rev):
      try box.encode(JobKind.restore, forKey: .kind)
      try box.encode(rev, forKey: .sameAsRev)
    case .desk(let keys):
      try box.encode(JobKind.desk, forKey: .kind)
      try box.encode(keys, forKey: .changedRowKeys)
    case .import(let keys, let version):
      try box.encode(JobKind.import, forKey: .kind)
      try box.encode(keys, forKey: .changedRowKeys)
      try box.encode(version, forKey: .newPlaceVersion)
    }
  }

  fileprivate func check() throws {
    switch self {
    case .add(let typed): try typed.check(adds: true)
    case .edit(let typed): try typed.check(adds: false)
    case .undo(let gone): try Rule.text(gone, "goneRowKey")
    case .restore(let rev): try Rule.count(rev, "sameAsRev")
    case .desk: break
    case .import(_, let version): try need((2...JSON.largest).contains(version), "newPlaceVersion")
    }
  }
}

/// The whole proof. A visitor never gets this one, only a ReceiptView.
public struct Receipt: Contracted, Equatable {
  struct Seen: Codable, Sendable, Equatable { var jobId: String, shopId: String, place: Place, rev: Int, parentRev: Int, sha: String, ms: Int, otherFilesChanged: [String] }
  let seen: Seen
  public let body: ReceiptBody
  public init(from decoder: any Decoder) throws { (seen, body) = (try Seen(from: decoder), try ReceiptBody(from: decoder)) }
  public func encode(to encoder: any Encoder) throws {
    try seen.encode(to: encoder)
    try body.encode(to: encoder)
  }
  public func check() throws {
    try Rule.uuid(seen.jobId, "jobId")
    try Rule.uuid(seen.shopId, "shopId")
    try Rule.count(seen.parentRev, "parentRev")
    try Rule.sha(seen.sha, "sha")
    try Rule.count(seen.ms, "ms")
    try need(seen.rev >= 1 && seen.rev > seen.parentRev, "a revision comes after its parent")
    try body.check()
  }
}

/// From the runner. It has no revision, because the database gives it.
public struct ReceiptDraft: Contracted, Equatable {
  struct Seen: Codable, Sendable, Equatable { var jobId: String, place: Place, parentRev: Int, sha: String, ms: Int, otherFilesChanged: [String] }
  let seen: Seen
  public let body: ReceiptBody
  public init(from decoder: any Decoder) throws { (seen, body) = (try Seen(from: decoder), try ReceiptBody(from: decoder)) }
  public func encode(to encoder: any Encoder) throws {
    try seen.encode(to: encoder)
    try body.encode(to: encoder)
  }
  public func check() throws {
    try Rule.uuid(seen.jobId, "jobId")
    try Rule.count(seen.parentRev, "parentRev")
    try Rule.sha(seen.sha, "sha")
    try Rule.count(seen.ms, "ms")
    try body.check()
  }
}

/// What a visitor may see. place says where it was typed: a practice receipt is never called saved.
/// An add and an edit name the record that changed, and its file. An undo names the entry it took back, the record that is gone and its file.
/// A restore names the revision that the book is equal to now.
public struct ReceiptView: Contracted, Equatable {
  public struct Line: Codable, Sendable, Equatable { public var key: String, asked: String?, shown: String?, found: String?, notSeenOnScreen: Bool? }
  /// The old program lists the name of `key` only once in this index, and it lists `sameAs`. A note and no proof: it never makes an entry Saved
  /// and never takes that away.
  public struct NotInIndex: Codable, Sendable, Equatable { public var file: String, key: String, index: String, sameAs: String }
  public var jobId: String, place: Place, kind: JobKind, rev: Int, device: String, file: String?, changedRowKey: String?
  public var targetJobId: String?, goneRowKey: String?, laterJobsSame: Bool?, sameAsRev: Int?, rowsBefore: Int?, rowsAfter: Int?, ms: Int, fields: [Line]
  /// The edit changed a box that this person may not see.
  public var restricted: Bool?
  /// The boxes of this entry that this person may not see.
  public var hidden: [String]
  public var notInIndex: [NotInIndex]?, notInIndexMore: Int?
  public func check() throws {
    try Rule.uuid(jobId, "jobId")
    try Rule.positive(rev, "rev")
    try Rule.count(rowsBefore, "rowsBefore")
    try Rule.count(rowsAfter, "rowsAfter")
    try Rule.count(ms, "ms")
    try Rule.letters(device, 0...80, "device")
    for key in fields.map(\.key) + hidden { try Rule.field(key, "a box") }
    try need(Set(fields.map(\.key) + hidden).count == fields.count + hidden.count, "a box is there once, or hidden once")
    try need(restricted == nil || restricted == true && kind == .edit, "only an edit can change a part that this person cannot see")
    try checkNotes()
    if let changedRowKey { try Rule.text(changedRowKey, "changedRowKey") }
    let typed = kind == .add || kind == .edit
    // Only the camera in front of the shop's own old computer sees neither the key nor the file nor the number of rows.
    let whole = typed && place != .old_pc
    try need(typed ? changedRowKey != nil || !whole : changedRowKey == nil, "an add and an edit name the record that changed, and nothing else does")
    if let file { try Rule.text(file, "file") }
    try need(file != nil || !(kind == .undo || whole), "it names the file")
    try need(!whole || rowsBefore != nil && rowsAfter == rowsBefore.map { $0 + (kind == .add ? 1 : 0) }, "an add makes one row more, and an edit none")
    try need(!whole || !fields.isEmpty || restricted == true, "it shows a box of the entry")
    try need(!(whole && kind == .edit && !hidden.isEmpty) || restricted == true, "a change of a hidden box says that a part is hidden")
    try need(!fields.contains { $0.notSeenOnScreen == true && $0.shown != nil }, "the screen could not show it, so it has no value")
    try need((sameAsRev != nil) == (kind == .restore), "a restore, and nothing else, names the revision that it is equal to")
    try Rule.count(sameAsRev, "sameAsRev")
    try need(sameAsRev ?? 0 < rev, "a restore is equal to an older revision")
    guard kind == .undo else { return try need(targetJobId == nil && goneRowKey == nil && laterJobsSame == nil, "only an undo takes something back") }
    try Rule.uuid(targetJobId ?? "", "targetJobId")
    try Rule.text(goneRowKey ?? "", "goneRowKey")
    try need(laterJobsSame == true, "the later entries are not the same")
    try need(fields.isEmpty && hidden.isEmpty, "an undo shows no box and names none")
    try need(rowsAfter.map { $0 + 1 } == rowsBefore && rowsBefore != nil, "an undo leaves one row less")
  }
  private func checkNotes() throws {
    let notes = notInIndex ?? []
    try need(notInIndex == nil || (1...20).contains(notes.count) && kind != .restore, "from 1 to 20 notes, and none for a restore")
    for n in notes {
      for (v, name) in [(n.file, "file"), (n.key, "key"), (n.index, "index"), (n.sameAs, "sameAs")] { try Rule.text(v, name) }
      try need(!same(n.key, n.sameAs) && !(kind == .undo && goneRowKey.map { same($0, n.key) } == true), "the note names two records, and the first is in the book")
    }
    for (i, n) in notes.enumerated() { try need(!notes[..<i].contains { same($0.file, n.file) && same($0.key, n.key) && same($0.index, n.index) }, "one note for a record and an index") }
    if let notInIndexMore {
      try Rule.positive(notInIndexMore, "notInIndexMore")
      try need(notes.count == 20, "more only after a full list")
    }
  }
}

/// One record as it stands in the head book. rev = the revision that last changed it.
public struct RecordRow: Contracted, Equatable, Hashable, Identifiable {
  public var rev: Int, formId: String, key: String, rowVersion: Int, hash: String, values: Vals, copy: String
  public var id: String { key }
  public func check() throws {
    try Rule.count(rev, "rev")
    try Rule.id(formId, "formId")
    try Rule.text(key, "key")
    try Rule.positive(rowVersion, "rowVersion")
    try Rule.sha(hash, "hash")
    try Rule.values(values, "values")
    try Rule.sha(copy, "copy")
  }
}
