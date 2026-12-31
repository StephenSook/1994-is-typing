// The form in the person's hand: what they wrote, what is wrong with it, and what goes out.
// The same steps as apps/web/src/app/{usePhone,entry}.ts.
import Foundation
import Observation

@MainActor @Observable public final class FormModel {
  public enum Trouble: Sendable, Equatable { case full, failed }

  public let form: Form, program: Program, fields: [Field], reader: Reader, site: Site?
  public private(set) var values: Vals = [:]
  /// The record that is being changed. Without it the entry is a new one.
  public private(set) var row: RecordRow?
  /// The shop where that record is.
  @ObservationIgnored private var rowShop: String?
  /// The box that needs the person, after a tap on Save.
  public private(set) var ask: String?
  /// Save was tapped on a record where nothing is changed.
  public private(set) var nothingChanged = false
  /// Goes up with every Save that could not go, so that the keyboard returns to the box each time.
  public private(set) var asks = 0
  /// The entry whose answer is on the screen.
  public private(set) var shown: String?
  public var trouble: Trouble?
  /// So many unsent entries would go away with the shop. The person is asked, and `lose` goes on.
  public var wouldLose: Int?
  @ObservationIgnored private var afterLosing: ((Int) async -> Void)?
  @ObservationIgnored private let station: Station
  @ObservationIgnored private let now: () -> Date
  @ObservationIgnored private let numbers: JobNumbers
  @ObservationIgnored private var turn = 0
  @ObservationIgnored private var posting = false

  public init(_ station: Station, form: Form = .sccvCustomer, program: Program = .sccv, reader: Reader = .here(), site: Site? = nil, numbers: JobNumbers? = nil, now: @escaping () -> Date = Date.init) {
    (self.station, self.form, self.program, self.reader, self.site, self.now) = (station, form, program, reader, site, now)
    self.numbers = numbers ?? JobNumbers()
    fields = form.fields(for: .guest)
  }

  /// The question before a phone goes into another shop.
  public struct Invited: Equatable, Sendable {
    public let invitation: String
    /// So many entries of the present shop were never sent and go with it.
    public internal(set) var unsent: Int
  }
  public private(set) var invited: Invited?
  public private(set) var joining = false

  public var entry: Entry? { shown.flatMap { id in station.mine.first { $0.id == id } } }
  public var isEmpty: Bool { row == nil && values.values.allSatisfy(\.isEmpty) }

  /// The boxes this entry sends. Of an old record only the changed ones go, so nothing else in it can be touched.
  private var sends: [Field] { fields.filter { row == nil || !same(values[$0.key] ?? "", row?.values[$0.key] ?? "") } }
  public func checked(_ field: Field) -> Checked? {
    sends.contains { $0.key == field.key } ? check(field, form.text, values[field.key] ?? "", reader) : nil
  }

  public func change(_ field: Field, to raw: String) {
    let before = values[field.key] ?? ""
    var next = field.keys == .text ? raw : latinDigits(raw)
    if field.kind == .date { next = dateTyped(before: before, now: next, order: reader.order ?? .dmy) }
    if same(next, before), same(next, raw) { return }
    values[field.key] = next
    if ask == field.key { ask = nil }
    nothingChanged = false
  }

  public func save() async {
    if posting { return }
    if let bad = fields.first(where: { checked($0)?.problems.isEmpty == false }) {
      (ask, asks) = (bad.key, asks + 1)
      return
    }
    // What nobody is asked for goes only into a new record.
    var written: Vals = [:], send = row == nil ? program.fixed : [:]
    for field in sends {
      let raw = values[field.key] ?? ""
      // An emptied box of an old record is a change too. An empty box of a new one is nothing.
      if raw.trimmed.isEmpty, row == nil { continue }
      written[field.key] = raw
      send[field.key] = checked(field)?.send ?? ""
    }
    if row != nil, send.isEmpty {
      (nothingChanged, asks) = (true, asks + 1)
      return
    }
    var entry = Entry(id: numbers.save(), kind: row == nil ? .add : .edit, formId: form.id, formVersion: form.version, values: written, send: send, record: row, at: now())
    entry.shopId = rowShop
    await post(entry)
  }

  private func post(_ entry: Entry) async {
    posting = true
    defer { posting = false }
    trouble = nil
    do {
      try await station.post(entry)
      gone(entry)
    } catch {
      // Not kept on this phone, so the form stays as it is and says so.
      station.onError(error)
      if station.mine.contains(where: { $0.id == entry.id && $0.sameJob(entry) }) { gone(entry) } else { trouble = error is StorageError ? .full : .failed }
    }
  }

  /// The entry is on its way. The form keeps nothing of it, so other words can never go under its number.
  private func gone(_ entry: Entry) {
    fresh()
    shown = entry.id
  }

  private func fresh(_ next: Vals = [:], row: RecordRow? = nil) {
    numbers.start()
    rowShop = row == nil ? nil : station.shop?.shopId
    (values, self.row, shown, ask, nothingChanged, trouble) = (next, row, nil, nil, false, nil)
  }

  public func useExample() {
    turn += 1
    fresh(Example.values(form, fields, turn: turn, reader))
  }
  public func another() { fresh() }
  /// The words of the entry again, for a new try. A change stays a change of the same record in the version that the person saw.
  public func changeIt() {
    guard let entry, entry.mayChange else { return }
    fresh((entry.record?.values ?? [:]).merging(entry.values) { $1 }, row: entry.record)
    if entry.kind == .edit { rowShop = entry.shopId }
  }
  public func open(_ row: RecordRow) { fresh(row.values, row: row) }
  /// A new number for the same words. The first try is over and will not be typed any more.
  public func tryAgain() async {
    guard var entry, entry.mayChange else { return }
    numbers.start()
    (entry.id, entry.noted, entry.last, entry.lastAt, entry.at) = (numbers.save(), nil, nil, nil, now())
    await post(entry)
  }
  /// Opens one entry of this phone again, with its answer.
  public func show(_ id: String) async {
    shown = id
    if station.job(id) == nil, station.shop != nil { try? await station.read(id) }
  }
  /// Asks once more what became of the entry on the screen, with its own number.
  public func ask() async {
    guard let entry else { return }
    await run { try await self.station.ask(entry.id) }
  }
  public func keepMine() async {
    guard let entry else { return }
    await run { self.shown = try await self.station.keepMine(entry) }
  }
  public func note(_ noted: Entry.Noted) async {
    guard let entry else { return }
    await run { try await self.station.note(noted, on: entry.id) }
  }
  public func undo(_ preview: UndoPreview) async {
    guard let entry else { return }
    await run { self.shown = try await self.station.undo(preview, of: entry) }
  }
  /// A shop of one's own. When unsent entries would be lost, nothing happens until the person has seen how many.
  public func openShop(losing agreed: Int = 0) async {
    await run(asking: { [weak self] in await self?.openShop(losing: $0) }) {
      try await self.station.openGuestShop(losing: agreed)
      // A record of the shop before is not in the new one.
      if self.row != nil, self.rowShop != self.station.shop?.shopId { self.fresh() }
    }
  }
  /// An invitation that was read, from a scan, from typed letters or later from a link. This is the only way in, and it uses nothing:
  /// no call goes out and nothing changes before the person says yes to a question that stays as it was asked.
  public func invite(_ invitation: String) async {
    guard invited == nil else { return }
    let unsent = await station.atStake()
    guard invited == nil else { return }
    (trouble, invited) = (nil, Invited(invitation: invitation, unsent: unsent))
  }
  public func accept() async {
    guard let asked = invited, !joining else { return }
    joining = true
    defer { joining = false }
    await run {
      do {
        try await self.station.join(asked.invitation, losing: asked.unsent)
        self.invited = nil
        self.fresh()
      } catch let more as WouldLose { self.invited?.unsent = more.entries }
    }
  }
  public func decline() {
    if !joining { (invited, trouble) = (nil, nil) }
  }
  public func lose() {
    guard let count = wouldLose, let go = afterLosing else { return }
    (wouldLose, afterLosing) = (nil, nil)
    Task { await go(count) }
  }
  private func run(asking again: @escaping (Int) async -> Void, _ work: () async throws -> Void) async {
    await run {
      do { try await work() } catch let would as WouldLose { (wouldLose, afterLosing) = (would.entries, again) }
    }
  }
  /// Everything is deleted, so the form holds nothing either.
  public func deleteEverything() async {
    await run {
      try await self.station.deleteEverything()
      self.invited = nil
      self.fresh()
    }
  }

  /// Runs something that needs the old computer. When it fails the app says so, once, in words.
  public func run(_ work: () async throws -> Void) async {
    trouble = nil
    do { try await work() } catch {
      station.onError(error)
      trouble = .failed
    }
  }
}
