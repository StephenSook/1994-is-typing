// The form in the person's hand: what they wrote, what is wrong with it, and what goes out.
// The same steps as apps/web/src/app/{usePhone,entry}.ts.
import Foundation
import Observation

@MainActor @Observable public final class FormModel {
  public enum Trouble: Sendable, Equatable {
    case full, failed, elsewhere, undoSlow, undoCannot, tooWide, tooLarge, gone
    init(_ error: any Error) {
      if error as? Misuse == .noRecord { self = .gone; return }
      switch (error as? ServerError)?.tooMuch {
      case .search_too_wide: self = .tooWide
      case .answer_too_large: self = .tooLarge
      default: self = .failed
      }
    }
  }

  public let form: Form, program: Program, fields: [Field], reader: Reader, site: Site?
  public private(set) var values: Vals = [:]
  /// The record that is being changed. Without it the entry is a new one.
  public private(set) var row: RecordRow?
  /// The shop where that record is, or where these words were written. nil when there was none.
  @ObservationIgnored private(set) var wordsShop: String?
  /// The refused entry whose words these were.
  @ObservationIgnored private var replaces: String?
  /// Set when these words were in an entry before. Then they may be in a book already.
  @ObservationIgnored private var origin: Origin?
  /// Save was tapped on words that may be in already. Only `saveTwice` goes on, another tap on Save is no yes.
  public private(set) var doubt = false
  /// True while the disk holds these words too.
  @ObservationIgnored private var held = false
  /// The box that needs the person, after a tap on Save.
  public private(set) var ask: String?
  /// Save was tapped on a record where nothing is changed.
  public private(set) var nothingChanged = false
  /// Goes up with every Save that could not go, so that the keyboard returns to the box each time.
  public private(set) var asks = 0
  /// The entry whose answer is on the screen.
  public private(set) var shown: String? {
    didSet {
      guard shown != oldValue else { return }
      opened += 1
      station.shows(entry: shown)
      keepIt()
    }
  }
  /// Goes up with every other entry on the screen, so that a late answer about the one before neither takes its place nor says something there.
  @ObservationIgnored private var opened = 0
  /// The person tapped Undo, and what would go is not known yet.
  public private(set) var preparing = false
  /// What would go. The person still has to say yes.
  public private(set) var preview: UndoPreview?
  /// The record of a conflict as it is now. It stands beside the person's own words, and only this version goes out with "Keep mine".
  public private(set) var theirs: RecordRow?
  /// Goes up with every tap that starts or stops an undo, so that an answer to an older one is thrown away.
  @ObservationIgnored private var undos = 0
  /// Entries whose undo the person said yes to, as long as the shop has not answered. Nobody can say "keep it" any more.
  private var approved: Set<String> = []
  public var takingBack: Bool { shown.map(approved.contains) ?? false }
  public var trouble: Trouble?
  /// Why the record that is open here could not be read again. It lives with that reading, and goes when the next one works.
  private var unread: Trouble?
  /// The shop has no such record any more. What stands here stays to read and to copy, and only the person makes a new entry of it.
  private var recordGone = false
  /// The book in which the record that is open here was last seen.
  @ObservationIgnored private var lookedAt: Int?
  @ObservationIgnored private var looking = false
  /// What keeps Save from taking these words.
  public enum WhyNot: Sendable, Equatable {
    /// The shop is over.
    case over
    /// The words are of another shop.
    case elsewhere
    /// The record is not in the book any more.
    case gone
    /// The record has to be read again first. It could not be, or it is being read.
    case unread(Trouble?)
    /// The same words may be in already, and the person is asked.
    case doubt
    /// Nothing is changed.
    case same
  }
  public var whyNot: WhyNot? {
    let over = station.link == .ended
    if over, wordsShop != nil { return .over }
    if !isEmpty, wordsShop != nil || row != nil, !station.unread, wordsShop != station.shop?.shopId { return .elsewhere }
    if recordGone { return .gone }
    if bare { return .unread(unread) }
    return doubt ? .doubt : nothingChanged ? .same : over ? .over : nil
  }
  /// The lines over Save, from above. What keeps Save back always stands first. An error of something else never hides it, and is not lost either.
  /// `line` = what this phone and its line to the old computer say.
  public enum Note: Sendable, Equatable { case why(WhyNot), line, trouble(Trouble) }
  public var notes: [Note] { Self.notes(whyNot, trouble, lineTalks: station.phone.offline || station.link != .open) }
  static func notes(_ why: WhyNot?, _ trouble: Trouble?, lineTalks: Bool) -> [Note] {
    guard let why else { return trouble.map { [.trouble($0)] } ?? [] }
    var notes: [Note] = [.why(why)]
    if case .unread(let cause) = why, lineTalks {
      // Nothing failed yet, so the line is the whole reason. Else its state stands under the reason, because the next reading waits for it.
      if cause == nil { notes = [.line] } else { notes.append(.line) }
    }
    if let trouble, why != .unread(trouble), why != .elsewhere || trouble != .elsewhere { notes.append(.trouble(trouble)) }
    return notes
  }
  /// This would go away with the shop. The person is asked, and `lose` goes on.
  public var wouldLose: Leaving?
  /// The shop knows the number of the entry on the screen. Its words under a new number can stand in the book twice, so the person is asked.
  public var mayDouble = false
  @ObservationIgnored private let station: Station
  @ObservationIgnored private let now: () -> Date
  @ObservationIgnored private let numbers: JobNumbers
  @ObservationIgnored private var turn = 0
  @ObservationIgnored private var posting = false
  /// Entries whose words are being sent once more. Each takes its place before the shop is asked, so a second tap finds it taken.
  @ObservationIgnored private var retrying: Set<String> = []
  /// Steps under way that take the words out of the form. A draft that is written in the middle of one would bring the words back later.
  @ObservationIgnored private var taking = 0
  @ObservationIgnored private var waits: [CheckedContinuation<Void, Never>] = []

  public init(_ station: Station, form: Form = .sccvCustomer, program: Program = .sccv, reader: Reader = .here(), site: Site? = nil, numbers: JobNumbers? = nil, now: @escaping () -> Date = Date.init) {
    (self.station, self.form, self.program, self.reader, self.site, self.now) = (station, form, program, reader, site, now)
    self.numbers = numbers ?? JobNumbers()
    fields = form.fields(for: .guest)
    station.onRead = { [weak self] in await self?.takeUp() }
    station.onLetGo.append { [weak self] in self?.letGo() }
    station.onShow.append { [weak self] in
      guard let self, self.bare, !self.readRefused else { return }
      self.readFails = 0
      Task { await self.readAgain() }
    }
    station.onBook.append { [weak self] in self?.lookAgain() }
  }
  /// What came out of the book goes, at the moment when this person may not see it any more. Their own words stay.
  /// The record is read again when the shop says that they may.
  private func letGo() {
    (preview, theirs, recordGone) = (nil, nil, false)
    guard let old = row, !old.values.isEmpty else { return }
    values = values.filter { key, text in fields.contains { $0.key == key && differs(text, $0, of: old, form, reader) } }
    row?.values = [:]
    Task { if held { await hold() } }
  }
  /// The shop said no to the last reading that went out by itself. The next one is the person's own, with Save, so that no reading repeats
  /// because of its own no.
  @ObservationIgnored private var readRefused = false
  /// How often in a row nobody answered that reading, and the next one that waits.
  @ObservationIgnored private var readFails = 0
  @ObservationIgnored private var nextRead: (() -> Void)?
  /// Nobody answered, which says nothing about the record. So it is asked for again, a little later each time.
  private func readLater(_ error: any Error) {
    guard !(error is Misuse), (error as? ServerError).map({ Outcome.isNoAnswer($0.status) }) ?? true else { return }
    readFails += 1
    readAfter(max((error as? ServerError)?.after ?? 0, Times.wait(after: readFails)))
  }
  private func readAfter(_ seconds: TimeInterval) {
    nextRead?()
    nextRead = station.clock.later(seconds) { [weak self] in
      // Without the right to see nobody asks. When it is there again the reading begins by itself.
      guard let self, self.row != nil, self.station.mayShow else { return }
      if !self.station.mayAsk { self.readAfter(seconds) } else if self.bare { await self.readAgain() } else { self.lookAgain() }
    }
  }
  /// The book is another one, so somebody can have deleted the record that is open here, or brought it back. Nobody waits for this answer, so
  /// it says nothing when none comes.
  private func lookAgain() {
    guard let row, let head = station.page?.headRev, head != lookedAt, station.mayShow, station.mayAsk, !looking else { return }
    if bare {
      if recordGone { Task { await readAgain() } }
      return
    }
    looking = true
    Task {
      var answered = true
      do {
        _ = try await station.again(form.id, .init(row))
        if self.row == row { recordGone = false }
      } catch Misuse.noRecord {
        if self.row == row, !bare { recordGone = true }
      } catch {
        answered = false
        if self.row == row { readLater(error) }
      }
      looking = false
      if answered, self.row == row { (lookedAt, readFails) = (head, 0) }
      if answered || self.row != row { lookAgain() }
    }
  }
  /// Reads the record that is open here again, with what the person typed on top. It stays the version that they opened, so the shop can
  /// still tell when somebody else changed it. When nobody can be asked, the form says so and stays as it is.
  private func readAgain(tapped: Bool = false) async {
    guard let row, bare else { return }
    readRefused = false
    if tapped { unread = nil }
    // An entry can stand on the screen meanwhile, and nothing of this is said under it.
    if shown == nil { trouble = nil }
    let head = station.page?.headRev
    do {
      var now = try await station.again(form.id, .init(row))
      guard self.row == row else { return }
      (unread, recordGone, lookedAt) = (nil, false, head)
      (now.rowVersion, now.hash) = (row.rowVersion, row.hash)
      (values, self.row) = (asRead(now, form, for: reader.order).merging(values) { $1 }, now)
      // The question was about the record of before, so Save asks anew.
      doubt = false
    } catch Misuse.noRecord {
      guard self.row == row else { return }
      (unread, recordGone, lookedAt) = (nil, true, head)
    } catch {
      station.onError(error)
      guard self.row == row else { return }
      unread = Trouble(error)
      if shown == nil { trouble = unread }
      if !tapped, (error as? ServerError)?.isNo == true { readRefused = true }
      readLater(error)
    }
  }
  /// A change whose record nobody may show any more. Only the boxes are there that the person wrote in.
  public var bare: Bool { row?.values.isEmpty == true }

  /// What is in the form at this moment: nothing, the words of a new entry, or a change of a record. A record never goes into another shop.
  public enum Writing: Sendable, Equatable { case nothing, words, change }
  public var writing: Writing { row != nil ? .change : isEmpty ? .nothing : .words }
  /// All that goes away with a shop.
  public struct Leaving: Equatable, Sendable {
    public internal(set) var stake: Stake, writing: Writing
    var isNone: Bool { stake.isNone && writing == .nothing }
    /// More than the person has seen.
    func exceeds(_ agreed: Leaving) -> Bool { stake.exceeds(agreed.stake) || (writing != .nothing && writing != agreed.writing) }
  }
  /// The question before a phone goes into another shop.
  public struct Invited: Equatable, Sendable {
    public let invitation: String
    public internal(set) var leaving: Leaving
  }
  public private(set) var invited: Invited?
  public private(set) var joining = false

  public var entry: Entry? { shown.flatMap { id in station.mine.first { $0.id == id } } }
  public var isEmpty: Bool { row == nil && values.values.allSatisfy(\.isEmpty) }

  /// Four boxes first. The others when the person wants them, or when something is in them or wrong with them. One that
  /// was written in stays when its last letter goes, because the finger and the keyboard are still there.
  public func seen(_ more: Bool) -> [Field] {
    let first = fields.first
    if bare { return fields.filter { values[$0.key] != nil } }
    return more || row != nil ? fields : fields.filter { f in first.contains { $0.key == f.key } || values[f.key] != nil || ask == f.key }
  }
  /// The boxes this entry sends. Of an old record only the changed ones go, so nothing else in it can be touched.
  private var sends: [Field] { fields.filter { field in row.map { $0.values.isEmpty ? values[field.key] != nil : differs(values[field.key] ?? "", field, of: $0, form, reader) } ?? true } }
  public func checked(_ field: Field) -> Checked? {
    sends.contains { $0.key == field.key } ? check(field, form.text, values[field.key] ?? "", reader) : nil
  }

  public func change(_ field: Field, to raw: String) {
    let before = values[field.key] ?? ""
    var next = field.keys == .text ? raw : latinDigits(raw)
    if field.kind == .date { next = dateTyped(before: before, now: next, order: reader.order ?? .dmy) }
    if same(next, before), same(next, raw) { return }
    // The first word tells the shop. When it is over, the words wait for the next one.
    if isEmpty { wordsShop = station.link == .ended ? nil : station.shop?.shopId }
    // A box that is empty because its record is not there is not one that the person emptied.
    values[field.key] = next.isEmpty && bare ? nil : next
    if ask == field.key { ask = nil }
    (nothingChanged, doubt) = (false, false)
  }

  public func save() async { await save(sure: false) }
  /// The person read that there may be two.
  public func saveTwice() async {
    if doubt { await save(sure: true) }
  }
  private func save(sure: Bool) async {
    if posting { return }
    doubt = false
    // These words were written for a shop that is over. The person says whether they come along, before they go anywhere.
    if station.link == .ended, wordsShop != nil { return await openShop() }
    // A change needs its record. The form says that there is none, with the way to a new entry.
    if recordGone { return asks += 1 }
    // The person sees the record before a change of it goes out.
    if bare { return await readAgain(tapped: true) }
    if let bad = fields.first(where: { checked($0)?.problems.isEmpty == false }) {
      (ask, asks) = (bad.key, asks + 1)
      return
    }
    var written: Vals = [:], send: Vals = [:]
    for field in sends {
      let raw = values[field.key] ?? ""
      // Every box goes out, also an empty one, so that the shop knows that the person left it empty. In the list of words it is nothing.
      send[field.key] = checked(field)?.send ?? ""
      if row != nil || !raw.trimmed.isEmpty { written[field.key] = raw }
    }
    if row != nil, send.isEmpty {
      (nothingChanged, asks) = (true, asks + 1)
      return
    }
    var entry = Entry(id: numbers.save(), kind: row == nil ? .add : .edit, formId: form.id, formVersion: form.version, values: written, send: send, record: row, at: now())
    (entry.shopId, entry.replaces, entry.order) = (wordsShop, replaces, reader.order)
    if let origin {
      let rest = station.mayBeIn(origin).filter { $0 != entry.id }
      if !rest.isEmpty, !sure {
        (doubt, asks) = (true, asks + 1)
        return
      }
      (entry.kin, entry.heirs) = (origin.kin, rest + [entry.id])
    }
    await post(entry)
  }

  private func post(_ entry: Entry) async {
    posting = true
    begin()
    defer { posting = false; end() }
    trouble = nil
    do {
      try await station.post(entry)
      gone(entry)
    } catch {
      // Not kept on this phone, so the form stays as it is and says so.
      station.onError(error)
      if station.mine.contains(where: { $0.id == entry.id && $0.sameJob(entry) }) { gone(entry) } else { trouble = error is StorageError ? .full : error as? Misuse == .anotherShop ? .elsewhere : .failed }
    }
  }

  /// The entry is on its way, and the draft went away with the same write. The form keeps nothing of it, so other words can never go under its number.
  private func gone(_ entry: Entry) {
    held = false
    fresh()
    shown = entry.id
  }

  /// The record is not in the book any more, and the person makes a new entry of what stands here. Nothing goes out by that.
  public func asNew() {
    guard recordGone, !posting else { return }
    numbers.start()
    (row, recordGone, doubt, nothingChanged, trouble, unread) = (nil, false, false, false, nil, nil)
    Task { if held { await hold() } }
  }

  private func begin() { taking += 1 }
  private func end() {
    taking -= 1
    guard taking == 0 else { return }
    for one in waits { one.resume() }
    waits = []
  }

  private func fresh(_ next: Vals = [:], row: RecordRow? = nil, of shop: String? = nil) {
    numbers.start()
    (values, self.row, shown, ask, nothingChanged, trouble, replaces, mayDouble) = (next, row, nil, nil, false, nil, nil, false)
    (origin, doubt, unread, recordGone, lookedAt) = (nil, false, nil, false, row == nil ? nil : station.page?.headRev)
    wordsShop = isEmpty ? nil : shop ?? (station.link == .ended ? nil : station.shop?.shopId)
    if held { Task { await hold() } }
  }

  /// Keeps what the person is writing, before the app leaves the screen. False = this phone has no room, and the form says so.
  @discardableResult public func hold() async -> Bool {
    while taking > 0 { await withCheckedContinuation { waits.append($0) } }
    let draft = writing == .nothing ? nil : Draft(values: values, record: row, replaces: replaces, shopId: wordsShop, origin: origin, order: reader.order)
    if draft == nil, !held { return true }
    do {
      try await station.hold(draft)
      held = draft != nil
      return true
    } catch {
      station.onError(error)
      trouble = .full
      return false
    }
  }
  /// The words from before the app was closed, in the shop where they were written.
  public func restore() async {
    await takeUp()
    if bare { await readAgain() }
  }
  /// Only what the phone itself knows, and only once. So the words stand there before the shop is asked, and no box comes up under the finger.
  private func takeUp() async {
    guard !tookUp else { return }
    tookUp = !station.unread
    if !(await station.keeps()) { trouble = .full }
    guard let draft = await station.draft(), isEmpty, shown == nil else { return }
    (values, row, wordsShop, replaces, origin, held) = (turned(draft.values, from: draft.order), draft.record, draft.shopId, draft.replaces, draft.origin, true)
  }
  @ObservationIgnored private var tookUp = false

  /// The words of an entry as its person wrote them, with the dates in the order of now.
  public func words(of entry: Entry) -> Vals { turned(entry.values, from: entry.order) }
  /// Dates from before, in the order of the language of now.
  private func turned(_ words: Vals, from order: DateRule.Order?) -> Vals {
    var words = words
    for field in fields where field.kind == .date {
      if let text = words[field.key] { words[field.key] = dateTurned(text, from: order, to: reader.order) }
    }
    return words
  }

  public func useExample() {
    turn += 1
    fresh(Example.values(form, fields, turn: turn, reader))
  }
  /// Back to the form. Words that were not saved yet are still in it.
  public func another() { if shown != nil, !isEmpty { (shown, trouble, mayDouble) = (nil, nil, false) } else { fresh() } }
  /// The words of an entry that is surely not in the book, for a new try. A change stays a change of the same record in the version that
  /// the person saw. The refused one makes room when the new one is kept.
  public func changeIt() {
    guard let entry, entry.mayChange else { return }
    // Nobody can say any more whether this one is in. Its words can go into the next shop, and its number goes with them, so Save asks.
    let said = station.said(entry.id), unknown = said.over && entry.kind == .add && [.unsure, .set_aside].contains(said.status.name)
    guard unknown || station.isSurelyOver(entry.id) else { return }
    guard let row = entry.row, entry.record?.isBare ?? true, station.link != .ended else { return take(entry, entry.record, unknown) }
    let turn = station.turn
    Task {
      await about {
        var now = try await self.station.again(entry.formId, row)
        guard self.shown == entry.id, let entry = try self.station.still(entry, since: turn) else { return }
        (now.rowVersion, now.hash) = (row.rowVersion, row.seenHash)
        self.take(entry, now, false)
      }
    }
  }
  private func take(_ entry: Entry, _ record: RecordRow?, _ unknown: Bool) {
    fresh((record.map { asRead($0, form, for: reader.order) } ?? [:]).merging(words(of: entry)) { $1 }, row: record, of: entry.kind == .edit ? entry.shopId : nil)
    if unknown { origin = Origin(kin: entry.origin.kin, heirs: station.mayBeIn(entry.origin)); return }
    replaces = entry.id
    // This one is surely not in, and it goes off the list when the next one is kept.
    let (kin, heirs) = (entry.origin.kin, entry.origin.heirs.filter { $0 != entry.id })
    origin = Origin(kin: kin, heirs: station.mayBeIn(Origin(kin: kin, heirs: heirs)))
  }
  /// Not into another shop than the one where it was found, and not what was found under older rights.
  public func open(_ found: Found) {
    guard found.shopId == station.shop?.shopId, station.link != .ended, station.shows(found) else { trouble = .elsewhere; return }
    fresh(asRead(found.row, form, for: reader.order), row: found.row, of: found.shopId)
  }
  /// The same words under a new number. The shop is asked first. When it knows or knew the number, the person has to say that they
  /// want it twice.
  public func tryAgain() async {
    guard let entry, entry.mayChange, retrying.insert(entry.id).inserted else { return }
    defer { retrying.remove(entry.id) }
    let turn = station.turn
    await about {
      if try await !self.station.isThere(entry.id) {
        // The shop can have said something newer while this older answer was on its way.
        guard let kept = try self.station.still(entry, since: turn) else { return }
        // It never said a word about this one, and its words went out under no other number. So they go without a question. One that it had and
        // forgot can have been typed before.
        if kept.facts == nil, self.station.mayBeIn(kept.origin).allSatisfy({ $0 == kept.id }) { return await self.again(kept) }
      }
      // The answer can have settled it. Then there is nothing to try again.
      if self.shown == entry.id, [.unsure, .set_aside].contains(self.station.said(entry.id).status.name) { self.mayDouble = true }
    }
  }
  /// "Try again" for an entry that says that nobody can tell. The shop is asked about its number. An entry that the shop had and then forgot
  /// goes once more instead, and keeps its number (rule 18): asking about that one would only bring the same answer again. The machine can have
  /// typed it before the shop forgot it, whatever this phone heard last. So the person is always asked whether it may stand in the book twice.
  public func ask() async {
    guard let entry else { return }
    guard station.isForgotten(entry.id) else { return await about { try await self.station.ask(entry.id) } }
    // Nothing is taken back that the person did not see first.
    if entry.kind == .undo, let over = entry.over { if !preparing, preview == nil, !takingBack { await prepare(over) } } else if !entry.mayChange { await about { try await self.station.ask(entry.id) } }
    else { mayDouble = true }
  }
  private func sendAgain(_ entry: Entry) async {
    guard retrying.insert(entry.id).inserted else { return }
    defer { retrying.remove(entry.id) }
    await about { try await self.station.sendAgain(entry.id) }
  }
  /// The person saw the warning.
  public func typeTwice(_ id: String) async {
    guard let entry, entry.id == id, entry.mayChange, [.unsure, .set_aside].contains(station.said(id).status.name) else { return }
    // One from an older app without a box that 1994 needs never goes out as it is.
    if station.isForgotten(id), missing(entry) == nil {
      mayDouble = false
      return await sendAgain(entry)
    }
    guard retrying.insert(id).inserted else { return }
    defer { retrying.remove(id) }
    mayDouble = false
    await again(entry)
  }
  private func again(_ entry: Entry) async {
    guard shown == entry.id else { return }
    // Written by an older app that did not ask for a box that 1994 needs. So the words go into the form, with that box asking.
    if let box = missing(entry) { return await comesBack(entry, asking: box.key) }
    var entry = entry
    let kin = entry.origin.kin, rest = station.mayBeIn(entry.origin)
    numbers.start()
    entry.begin(as: numbers.save(), entry.kind, at: now())
    (entry.kin, entry.heirs, entry.replaces, entry.over) = (kin, rest + [entry.id], nil, nil)
    await post(entry)
  }
  /// The first box that the old program needs and that this entry would leave empty. Nil = it can be typed.
  /// A change of a record sends only some boxes, so there only an emptied one counts.
  private func missing(_ entry: Entry) -> Field? {
    fields.first { $0.box.required && (entry.send[$0.key].map { $0.trimmed.isEmpty } ?? (entry.kind == .add)) }
  }
  /// It can be in already, so its number goes with its words, and Save asks.
  private func comesBack(_ entry: Entry, asking box: String) async {
    guard let row = entry.row, entry.record?.isBare ?? true else {
      take(entry, entry.record, true)
      return (ask, asks) = (box, asks + 1)
    }
    let turn = station.turn
    await about {
      var now = try await self.station.again(entry.formId, row)
      guard self.shown == entry.id, let entry = try self.station.still(entry, since: turn) else { return }
      (now.rowVersion, now.hash) = (row.rowVersion, row.seenHash)
      self.take(entry, now, true)
      (self.ask, self.asks) = (box, self.asks + 1)
    }
  }
  /// Opens one entry of this phone again, with its answer.
  public func show(_ id: String) async {
    // What was said about the one before is not about this one.
    if shown != id { (trouble, mayDouble) = (nil, false) }
    shown = id
  }
  /// First what stands there now. Nothing goes out before the person has seen it beside their own words.
  public func askMine() async {
    guard let entry, entry.kind == .edit, station.said(entry.id).status.name == .conflict, theirs == nil else { return }
    let (here, turn) = (opened, station.turn)
    await about {
      let now = try await self.station.theirs(entry)
      if here == self.opened, turn == self.station.turn { self.theirs = now }
    }
  }
  /// The person saw both. Only the version that stood on the screen goes out.
  public func keepMine(over theirs: RecordRow) async {
    guard let entry, theirs == self.theirs else { return }
    let here = opened
    self.theirs = nil
    await about {
      let id = try await self.station.keepMine(entry, over: theirs)
      if here == self.opened { self.shown = id }
    }
  }
  /// Both answers, box by box: what this person wrote, and every box that the other one changed.
  public func compared(_ theirs: RecordRow) -> [Compared] {
    guard let entry else { return [] }
    let now = asRead(theirs, form, for: reader.order), before = entry.record.map { asRead($0, form, for: reader.order) } ?? [:], mine = words(of: entry)
    return fields.compactMap { field in
      let there = now[field.key] ?? ""
      guard mine[field.key] != nil || !same(there, before[field.key] ?? "") else { return nil }
      return Compared(field: field, theirs: there, mine: mine[field.key])
    }
  }
  public struct Compared: Identifiable, Equatable {
    public let field: Field, theirs: String
    /// nil = this person did not touch that box, so what the other one wrote stays.
    public let mine: String?
    public var id: String { field.key }
  }
  /// A receipt without the boxes that this person is not asked for. Those are not theirs to see, and only the checks count them.
  public func seen(_ receipt: ReceiptView) -> ReceiptView {
    var receipt = receipt
    receipt.fields = receipt.fields.filter { box in fields.contains { $0.key == box.key } }
    return receipt
  }
  /// The person deletes an entry of a shop that is over for this phone.
  public func throwAway() async {
    guard let entry else { return }
    await about {
      try await self.station.throwAway(entry.id)
      if self.shown == entry.id, !self.station.mine.contains(where: { $0.id == entry.id }) { self.another() }
    }
  }
  public func note(_ noted: Entry.Noted) async {
    guard let entry else { return }
    await about { try await self.station.note(noted, on: entry.id) }
  }
  /// Only an entry that was added can be taken back. A change has an old record under it.
  public var mayUndo: Bool { 
    guard let entry, entry.kind == .add else { return false }
    let said = station.said(entry.id)
    return said.status.name == .saved && said.known == nil && !said.status.offline
  }
  /// First what would go. A second tap while it waits changes nothing.
  public func askUndo() async {
    guard mayUndo, let id = shown, !preparing, preview == nil, !takingBack else { return }
    await prepare(id)
  }
  private func prepare(_ id: String) async {
    undos += 1
    let mine = undos, turn = station.turn
    (preparing, trouble) = (true, nil)
    do {
      let found = try await station.previewUndo(id)
      guard mine == undos else { return }
      // Between the answer and this line the right to see it can have gone.
      preview = turn == station.turn && station.mayShow ? found : nil
    } catch {
      guard mine == undos else { return }
      if let why = error as? UndoTrouble { trouble = why == .slow ? .undoSlow : .undoCannot } else {
        station.onError(error)
        trouble = .failed
      }
    }
    preparing = false
  }
  /// "Keep it", also while it still waits.
  public func keepIt() {
    undos += 1
    if preparing { station.stopUndo() }
    (preparing, preview, theirs) = (false, nil, nil)
  }
  public func undo(_ preview: UndoPreview) async {
    // On the screen is the entry itself, or an undo of it that the shop forgot.
    guard let shown = self.entry, preview == self.preview, let entry = station.mine.first(where: { $0.id == preview.targetJobId }), shown.id == entry.id || shown.over == entry.id else { return }
    let here = opened
    (self.preview, trouble) = (nil, nil)
    approved.formUnion([entry.id, shown.id])
    defer { approved.subtract([entry.id, shown.id]) }
    do {
      let id = try await station.undo(preview, of: entry)
      if here == opened { self.shown = id }
    } catch Misuse.oldPreview {
      // The book moved, or the time of the preview is over. So the person sees what would go now, and is asked again.
      approved.subtract([entry.id, shown.id])
      if here == opened { await prepare(entry.id) }
    } catch UndoTrouble.cannot {
      if here == opened { trouble = .undoCannot }
    } catch {
      station.onError(error)
      guard here == opened else { return }
      // Without an answer nobody knows whether the shop has it. It is an entry of its own, and that one is asked about.
      if let wish = station.mine.first(where: { $0.kind == .undo && $0.over == entry.id && $0.state?.isNotIn != true }) { self.shown = wish.id } else { trouble = .failed }
    }
  }
  /// A shop of one's own. When something of the shop before would go away, nothing happens until the person has seen what.
  public func openShop() async { await openShop(agreed: nil, taking: true) }
  private func openShop(agreed: Leaving?, taking: Bool) async {
    begin()
    defer { end() }
    await run {
      do {
        guard self.station.link == .ended else { return try await self.station.openGuestShop() }
        // Words that belong to no shop yet go along by themselves.
        let now = Leaving(stake: try await self.station.atStake(), writing: self.wordsShop == nil ? .nothing : self.writing)
        if agreed.map(now.exceeds) ?? !now.isNone { self.wouldLose = now; return }
        let takes = taking && self.row == nil
        try await self.station.hold(takes && !self.isEmpty ? Draft(values: self.values, record: nil, replaces: self.replaces, shopId: self.wordsShop, origin: self.origin, order: self.reader.order) : nil)
        self.held = takes && !self.isEmpty
        try await self.station.openGuestShop(losing: now.stake, takesDraft: takes)
        if !takes { self.fresh() } else if !self.isEmpty { self.wordsShop = self.station.shop?.shopId }
      } catch let more as WouldLose { self.wouldLose = Leaving(stake: more.stake, writing: self.writing) }
    }
  }
  /// The person has seen what goes. `taking` = the words in the form come along.
  public func lose(_ agreed: Leaving, taking: Bool = false) async {
    wouldLose = nil
    await openShop(agreed: agreed, taking: taking)
  }
  /// An invitation that was read, from a scan, from typed letters or later from a link. This is the only way in, and it uses nothing:
  /// no call goes out and nothing changes before the person says yes to a question that stays as it was asked.
  public func invite(_ invitation: String) async {
    guard invited == nil else { return }
    await run {
      let stake = try await self.station.atStake()
      if self.invited == nil { self.invited = Invited(invitation: invitation, leaving: Leaving(stake: stake, writing: self.writing)) }
    }
  }
  public func accept() async {
    guard let asked = invited, !joining else { return }
    joining = true
    begin()
    defer { joining = false; end() }
    await run {
      if self.writing != .nothing, self.writing != asked.leaving.writing { self.invited?.leaving.writing = self.writing; return }
      do {
        try await self.station.join(asked.invitation, losing: asked.leaving.stake)
        // The change of shop took the draft off the disk too.
        (self.invited, self.held) = (nil, false)
        self.fresh()
      } catch let more as WouldLose { self.invited?.leaving.stake = more.stake }
    }
  }
  public func decline() {
    if !joining { (invited, trouble) = (nil, nil) }
  }
  /// What goes with "delete everything". nil when it cannot be counted, and then nothing is deleted.
  public func leaving() async -> Leaving? {
    var now: Leaving?
    await run { now = Leaving(stake: try await self.station.everything(), writing: self.writing) }
    return now
  }
  /// Everything is deleted, so the form holds nothing either. False = more would go than the person has seen, or it did not work.
  @discardableResult public func deleteEverything(losing agreed: Leaving? = nil) async -> Bool {
    begin()
    defer { end() }
    await run {
      if let agreed, self.writing != .nothing, self.writing != agreed.writing { throw WouldLose(stake: Stake()) }
      try await self.station.deleteEverything(losing: agreed?.stake)
      (self.invited, self.held) = (nil, false)
      self.fresh()
    }
    return trouble == nil
  }

  /// The same as `run`, for the entry on the screen. When another one is there meanwhile, nothing is said on it.
  private func about(_ work: () async throws -> Void) async {
    let here = opened
    trouble = nil
    do { try await work() } catch {
      station.onError(error)
      if here == opened { trouble = Trouble(error) }
    }
  }
  /// Runs something that needs the old computer. When it fails the app says so, once, in words.
  public func run(_ work: () async throws -> Void) async {
    trouble = nil
    do { try await work() } catch {
      station.onError(error)
      trouble = Trouble(error)
    }
  }
}
