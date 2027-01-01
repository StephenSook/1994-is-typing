// Everything the app knows about the old computer, in one place: the shop, the door, the open line and the entries
// that go out. It writes down what it hears and invents nothing. The same steps as apps/web/src/app/{line,now}.ts.
import Foundation
import Observation

/// Where the guest's shop is kept between two starts. The app uses the Keychain, because it holds a key.
@MainActor public protocol ShopKeeping {
  /// Two of them only while the phone goes from one shop into another. Storage.place says which one counts.
  func read() -> [KeptShop]
  func write(_ shops: [KeptShop]) throws
}
public struct KeptShop: Codable, Sendable, Equatable {
  public var shop: GuestShop
  /// True for somebody else's shop, by invitation. False for one that this phone opened for itself.
  public var joined: Bool
  public init(_ shop: GuestShop, joined: Bool) { (self.shop, self.joined) = (shop, joined) }
}
extension KeptPlace { init(_ kept: KeptShop) { self.init(shopId: kept.shop.shopId, joined: kept.joined, endsAt: kept.shop.endsAt) } }
/// One row of a search, with the shop where it was found. The same key is somebody else in another shop.
public struct Found: Sendable, Equatable, Identifiable {
  public let row: RecordRow, shopId: String
  /// The rights of this person when it was asked for (0 = nobody knew).
  let rights: Int
  public var id: String { row.id }
}

@MainActor @Observable public final class Station {
  public enum Link: Sendable, Equatable {
    /// This build has no address of an old computer.
    case off
    /// There is no shop on this phone yet.
    case resting
    case opening, open, lost, ended, busy, closed, old
  }

  public private(set) var link: Link
  public private(set) var shop: GuestShop?
  /// True when the shop is somebody else's.
  public private(set) var joined = false
  /// Entries that were written before this phone joined the shop. They go there only after the person says so.
  public private(set) var unasked = 0
  /// What the machine and the database said. Nothing until the shop is open.
  public private(set) var page: Page?
  /// Answers of the database about jobs that the machine did not speak about yet.
  public private(set) var answers: [String: JobInSnapshot] = [:]
  public private(set) var phone = PhoneState()
  /// Entries that the shop refused to take at all, with its code. They were never typed.
  public private(set) var failed: [String: String] = [:]
  /// Entries that never left this phone.
  public private(set) var waiting = 0
  /// These, and the ones that went out and have no answer yet. As long as there is one, the line has something to do.
  public private(set) var unanswered = 0
  /// Those of them that stand in the line of this shop, each with how far it is.
  private var line: [String: Step] = [:]
  /// Entries that are in no line yet.
  private var loose: Set<String> = []
  /// This phone's last entries, the newest first.
  public private(set) var mine: [Entry] = []
  /// False when this phone may not see the old screen.
  public private(set) var sees = true
  /// When the old computer was first asked for, while there is no picture yet.
  public private(set) var askedAt: Date?

  @ObservationIgnored public var onError: (any Error) -> Void = { _ in }
  /// Called with every state of an entry that is newer than the last one.
  @ObservationIgnored public var onNews: (JobInSnapshot) -> Void = { _ in }
  /// Called when a shop is left or everything is deleted, after nothing new can come from it: the lock screen and the files of the
  /// background send forget it too.
  @ObservationIgnored public var onForget: () async -> Void = {}

  @ObservationIgnored public let storage: Storage
  @ObservationIgnored public let backend: Backend?
  @ObservationIgnored private let keeper: any ShopKeeping
  @ObservationIgnored private let clock: Clock
  @ObservationIgnored private let connect: (Door) -> any LiveSocket
  @ObservationIgnored private let device: Device
  @ObservationIgnored private var live: Live?
  @ObservationIgnored public private(set) var outbox: Outbox?
  @ObservationIgnored private var cancel: Cancel?
  @ObservationIgnored private var failures = 0
  @ObservationIgnored private var seen = true
  /// See Storage: what began before "delete everything" writes nothing after it.
  @ObservationIgnored private var life = 0
  /// Goes up whenever this phone goes into a shop or out of one. Everything that waited for an answer meanwhile belongs to
  /// the shop before, so it looks here first and then does nothing.
  @ObservationIgnored private var turn = 0
  /// The turn in which a start is under way.
  @ObservationIgnored private var starting: Int?
  @ObservationIgnored private var joins = 0
  /// "Take it back" and "keep mine" that are under way.
  @ObservationIgnored private var wishes: [String: Task<String, any Error>] = [:]
  @ObservationIgnored private var deleting = false
  /// Nothing goes out while the phone is offline, or while the person deletes everything.
  private var mayGoOut: Bool { !phone.offline && !deleting }
  /// The entry that the person looked at last. When the book changes it is asked about again.
  @ObservationIgnored private var looked: String?
  /// Questions that got no answer and are asked again after a while.
  @ObservationIgnored private var asking: [String: Cancel] = [:]
  /// Entries whose news nobody was told, because a new snapshot was needed at that moment.
  @ObservationIgnored private var withheld: Set<String> = []
  /// Heard, but this phone had no room to write it down. The next time the shop says it, it is tried again.
  @ObservationIgnored private var unwritten: Set<String> = []
  /// The moment of the file that the lists show.
  @ObservationIgnored private var readAt = 0
  /// One change of shop at a time.
  @ObservationIgnored private var changing: Task<Void, Never>?
  @ObservationIgnored private var draftTurn = 0

  public init(storage: Storage, backend: Backend?, keeper: any ShopKeeping, device: Device, clock: Clock = .real, connect: @escaping (Door) -> any LiveSocket = { WebSocket($0) }) {
    (self.storage, self.backend, self.keeper, self.device, self.clock, self.connect) = (storage, backend, keeper, device, clock, connect)
    link = backend == nil ? .off : .resting
  }

  // MARK: The shop

  /// Reads what this phone kept, and goes on with the shop that still runs.
  public func begin() async {
    guard shop == nil else { return }
    do {
      let keys = keeper.read()
      var place = try await storage.place()
      if place == nil, await storage.isOld, let kept = keys.first {
        try await storage.move(to: KeptPlace(kept), losing: Stake(), takesDraft: true, life: life)
        place = KeptPlace(kept)
      }
      guard shop == nil else { return }
      // The app can end in the middle of a change. Then there is a key that belongs to no shop of this phone.
      if keys.contains(where: { $0.shop.shopId != place?.shopId }) { try? keeper.write(keys.filter { $0.shop.shopId == place?.shopId }) }
      guard let place else { return await reread() }
      turn += 1
      let kept = keys.first { $0.shop.shopId == place.shopId }
      // Without its key this phone cannot ask the shop anything any more. Its entries still belong to it.
      (shop, joined) = (kept?.shop ?? GuestShop(shopId: place.shopId, guestCredential: "", endsAt: place.endsAt), place.joined)
      await reread()
      guard let backend else { return }
      if let kept, let ends = moment(kept.shop.endsAt), ends > clock.now() {
        backend.enter(kept.shop)
        await start()
      } else {
        // Its time ran out while the app was away. Everything of it stays until the person has seen what goes with it.
        end()
        let turn = turn
        if try await atStake().isNone, turn == self.turn, mine.allSatisfy({ $0.shopId != place.shopId }), try await storage.draft() == nil { try await forgetShop() }
      }
    } catch { onError(error) }
  }

  /// What would go away if the phone left its shop now. It throws when it cannot count, and then nothing may go.
  public func atStake() async throws -> Stake {
    guard let shop else { return Stake() }
    return try await storage.atStake(shop: shop.shopId)
  }

  /// All that this phone holds, also entries from before there was a shop. It throws when it cannot count.
  public func everything() async throws -> Stake { try await storage.everything() }

  /// A new shop of this visitor's own. Real, on a real machine, for a short time.
  /// `losing` is what the person agreed to lose with the shop before. With more it throws and changes nothing.
  public func openGuestShop(losing agreed: Stake = Stake(), takesDraft: Bool = true) async throws {
    guard let backend, !deleting, shop == nil || link == .ended else { return }
    guard shop != nil else { return await start() }
    let turn = turn, stake = try await atStake()
    guard turn == self.turn else { return }
    if stake.exceeds(agreed) { throw WouldLose(stake: stake) }
    let opened = try await backend.openGuestShop()
    guard try await change(to: KeptShop(opened, joined: false), losing: agreed, takesDraft: takesDraft, if: { turn == self.turn }) else { return await backend.end(opened) }
    await start()
  }

  /// Goes into the shop of an invitation. The function join_guest_shop is proposed, not yet part of the contract.
  /// `losing` as above. It is asked before the invitation is used, because an invitation works only once.
  /// Not public: the app reaches it only through FormModel.invite and a yes of the person.
  func join(_ invitation: String, losing agreed: Stake = Stake()) async throws {
    guard let backend, !deleting else { throw Misuse.noShop }
    joins += 1
    let ticket = joins, life = life
    func stillWanted() -> Bool { ticket == joins && life == self.life && !deleting }
    let stake = try await atStake()
    guard stillWanted() else { throw Misuse.anotherShop }
    if stake.exceeds(agreed) { throw WouldLose(stake: stake) }
    let next = try await backend.join(invitation)
    guard try await change(to: KeptShop(next, joined: true), losing: agreed, takesDraft: false, if: stillWanted) else {
      await backend.end(next)
      throw Misuse.anotherShop
    }
    await start()
  }

  /// How a shop of somebody else is called on this phone. The contract has no name for a shop yet, so it is the end of its number.
  public var joinedMark: String? { joined ? shop.map { String($0.shopId.suffix(4)).uppercased() } : nil }

  /// The only way into a shop. First the key, beside the one before. Then one write that changes the shop and takes away what belonged to
  /// the one before. A phone that dies at any moment is in one of the two shops, with all of its entries.
  /// False = nobody wants it any more. When it throws, the phone is still in the shop before.
  private func change(to next: KeptShop, losing agreed: Stake, takesDraft: Bool, if wanted: @escaping () -> Bool) async throws -> Bool {
    let before = changing
    let work = Task { () -> Result<Bool, any Error> in
      await before?.value
      guard wanted() else { return .success(false) }
      let old = shop?.shopId, keys = keeper.read(), life = life
      do {
        try keeper.write(keys.filter { $0.shop.shopId != next.shop.shopId } + [next])
        draftTurn += 1
        try await storage.move(to: KeptPlace(next), losing: agreed, takesDraft: takesDraft, life: life, turn: draftTurn)
      } catch {
        // The old key is still there, so a write that fails here loses nothing. The next start takes the other one away.
        try? keeper.write(keys)
        if let shop { backend?.enter(shop) } else { backend?.leave() }
        await backend?.end(next.shop)
        return .failure(error)
      }
      // Everything is being deleted meanwhile. That takes this shop off the phone too.
      guard life == self.life, !deleting else { return .success(false) }
      leave()
      (shop, joined) = (next.shop, next.joined)
      backend?.enter(next.shop)
      try? keeper.write([next])
      if old != nil, old != next.shop.shopId { await onForget() }
      await reread()
      return .success(true)
    }
    changing = Task { _ = await work.value }
    return try await work.value.get()
  }

  private func start() async {
    guard let backend, starting != turn else { return }
    let turn = turn
    starting = turn
    defer { if starting == turn { starting = nil } }
    cancel?()
    link = .opening
    askedAt = askedAt ?? clock.now()
    do {
      if shop == nil {
        let opened = try await backend.openGuestShop()
        // From here on the turn is another one, so this start hands over.
        guard try await change(to: KeptShop(opened, joined: false), losing: Stake(), takesDraft: true, if: { turn == self.turn }) else { return await backend.end(opened) }
        starting = nil
        return await start()
      }
      try await openEntries()
      guard turn == self.turn, link != .ended else { return }
      await open()
    } catch {
      guard turn == self.turn, link != .ended else { return }
      onError(error)
      if let status = (error as? ServerError)?.status, [401, 403, 404, 410].contains(status), shop != nil { return end() }
      link = .lost
      later(min(30, pow(2, Double(failures)))) { [weak self] in await self?.start() }
      failures += 1
    }
  }

  private func open() async {
    guard let shop, let backend else { return }
    live?.close()
    link = .opening
    if page?.screen == nil { askedAt = askedAt ?? clock.now() }
    // The versions that this phone knows go into the next connection, also after a new start. So nothing older comes back with it.
    let known = page?.reconnected() ?? remembered(shop.shopId)
    page = known
    let next = Live(shopId: shop.shopId, known: known, seen: seen, clock: clock, door: { [weak self] in try await self?.door() ?? .old_pc }, connect: connect,
                    onPage: { [weak self] in self?.heard($0) }, onDoor: { [weak self] in self?.answered($0) }, onError: { [weak self] in self?.onError($0) })
    live = next
    backend.wakeQuietly()
    await next.open()
  }

  private func remembered(_ shopId: String) -> Page {
    var page = Page(shopId: shopId)
    for entry in mine where entry.shopId == shopId { page.omitted[entry.id] = entry.last?.stateVersion }
    return page
  }

  private func door() async throws -> DoorAnswer {
    let turn = turn
    do {
      let answer = try await backend!.door()
      if turn == self.turn { failures = 0 }
      return answer
    } catch {
      if turn == self.turn {
        // A slow failure from before the end does not open the shop again.
        if let status = (error as? ServerError)?.status, [401, 403, 404, 410].contains(status) { end() } else if link != .ended { link = .lost }
      }
      throw error
    }
  }

  private func answered(_ door: DoorAnswer) {
    guard link != .ended else { return }
    var said = PhoneState(door: door)
    switch door {
    // There is no practice copy in this app. So it says why no computer is free, and never that one runs here.
    case .practice(let why): (said, link) = (PhoneState(machine: .wait), why == .full ? .busy : .closed)
    case .old_app: link = .old
    default: link = .opening
    }
    (said.offline, said.waiting) = (phone.offline, waiting)
    phone = said
    if case .aws(let door) = door { sees = door.sees == .everything } else { sees = true }
    if link == .busy { later(20) { [weak self] in await self?.open() } }
  }

  /// The entries in the last picture that nobody could read, just as the line gave them.
  private var marks: [String: JobInSnapshot] = [:]

  private func heard(_ said: Page) {
    guard link != .ended else { return }
    let seen = marks
    marks = said.early.merging(said.jobs) { $1 }.filter { $1.unread != nil }
    let fresh = Set(marks.filter { seen[$0]?.unread != $1.unread }.keys)
    var next = said
    for (id, job) in said.jobs where job.unread != nil { next.jobs[id]?.stateVersion = max(job.stateVersion, highest(id), answers[id]?.stateVersion ?? 0) }
    // What the database said before this counts no more. What it says from now on does.
    for id in fresh { answers[id] = nil }
    // A page that heard nothing yet has no power. Until its first picture nobody knows how the book stands, so every answer of the
    // database is only for the time being. An entry on its way goes on without a new book, so an answer about it counts until the next
    // picture. The entries that the picture leaves out, or knows less of, are asked about again.
    let first = page?.power == nil && next.power != nil, picture = first || page?.eventNo != next.eventNo
    // What was read under older rights can hold what this person may no longer see. This is the one place where it goes, so nothing that
    // reads an answer has to ask for the rights.
    let raised = page.map { $0.rights != 0 && $0.rights < next.rights } ?? false
    func old(_ job: JobInSnapshot) -> Bool { job.rights != 0 && job.rights < next.rights }
    let early = answers.filter { (first || old($1) || picture && !$1.state.isSettled) && (next.jobs[$0]?.stateVersion ?? 0) < $1.stateVersion }.map(\.key)
    // A book that went to another version can have undone an entry, so an old answer of the database counts no more.
    // One that is older than a state the machine once named does not come back either.
    let before = answers
    // Version 0 is the first one of a new book, so the head alone does not tell that there was a picture.
    answers = first || page?.headRev != next.headRev ? [:] : answers.filter { !old($1) && $1.stateVersion >= next.omitted[$0] ?? 0 && !(picture && !$1.state.isSettled) }
    page = next
    letGo(next.shopId, next.rights)
    for id in early where id != looked { askQuietly(id) }
    if let looked, before[looked] != nil || raised && line[looked] == nil, answers[looked] == nil, next.jobs[looked] == nil { askQuietly(looked) }
    if next.screen != nil || !sees { askedAt = nil }
    for job in Array(next.jobs.values) + Array(next.early.values) where job.unread == nil || fresh.contains(job.id) { news(job) }
    // Something that a full phone heard, and this picture leaves the entry out or knows less of it. There may be room again.
    for entry in mine where unwritten.contains(entry.id) && next.jobs[entry.id] == nil { if let last = entry.last { write(last, entry.lastAt ?? clock.now()) } }
    if !next.needSnapshot {
      link = .open
      for id in withheld { if let job = job(id) { tell(job) } }
    }
  }

  /// The shop of this visitor is gone. It stays remembered until the person opens another one, so that its entries are never without
  /// an owner. Nobody can be asked any more, so nothing that was known is said as the state of now.
  private func end() {
    live?.close()
    (link, askedAt, page) = (.ended, nil, page?.reconnected())
    Task { await reread() }
  }

  private func leave() {
    turn += 1
    cancel?()
    live?.close()
    outbox?.close()
    backend?.leave()
    for stop in asking.values { stop() }
    asking = [:]
    (live, outbox, page, answers, failed, line, loose, looked, askedAt, withheld) = (nil, nil, nil, [:], [:], [:], [], nil, nil, [])
    (rights, wiped, wiping) = (0, 0, 0)
    phone = PhoneState(offline: phone.offline)
  }
  /// A shop that is over, and nothing of it is left.
  private func forgetShop() async throws {
    if let shop { try await storage.forget(shop: shop.shopId) }
    leave()
    (shop, joined) = (nil, false)
    try? keeper.write([])
    link = backend == nil ? .off : .resting
    await onForget()
    await reread()
  }

  /// Ends the shop on the server first and then takes everything off this phone. When the server cannot be reached nothing is
  /// taken away, so that the person is never told that something is gone when it is not. `losing` = what `everything` said, nil = the
  /// person was not asked.
  public func deleteEverything(losing agreed: Stake? = nil) async throws {
    guard !deleting else { return }
    if let agreed {
      let stake = try await everything()
      if stake.exceeds(agreed) { throw WouldLose(stake: stake) }
    }
    guard !deleting else { return }
    deleting = true
    defer { deleting = false }
    // An invitation that is still being answered is not wanted any more, and one that was just used is in the shop that is ended here.
    joins += 1
    await changing?.value
    // Nothing more goes out for a shop that is over.
    await outbox?.setOnline(false)
    // As long as there is a key, the server is asked. That the shop is over may be only what this phone thinks: its clock can be wrong,
    // and the server can have moved the time.
    var keys = keeper.read().map(\.shop)
    if let shop, !shop.guestCredential.isEmpty, !keys.contains(where: { $0.guestCredential == shop.guestCredential }) { keys.append(shop) }
    if let backend {
      for key in keys {
        do { try await backend.endGuestSession(key) } catch let error as ServerError where Outcome.shopOver.contains(error.status) {
          // It was gone already, or it does not know this phone any more.
        } catch {
          let line = outbox
          if link != .ended { Task { await line?.setOnline(mayGoOut) } }
          throw error
        }
      }
    }
    outbox?.close()
    live?.close()
    outbox = nil
    life += 1
    do { try await storage.forgetEverything(life: life) } catch {
      // The shop is over, but its entries are still on this phone, and the app goes on saying so.
      life -= 1
      if shop != nil { end() }
      throw error
    }
    leave()
    (shop, joined, mine) = (nil, false, [])
    try? keeper.write([])
    link = backend == nil ? .off : .resting
    device.forget()
    await onForget()
    await reread()
  }

  // MARK: Entries

  /// Not private, so that a test can open the line a second time while an answer is on its way.
  func openEntries() async throws {
    guard let shop, let backend else { return }
    outbox?.close()
    let next = Outbox(storage, shopId: shop.shopId, life: life, online: false, now: clock.now, later: clock.later,
                      send: { try await backend.addJob($0) }, read: { try await backend.readJob($0, shopId: $1) },
                      onChange: { [weak self] _, answer in
                        // A result can be the repeat of an old one. Reading it beside the present book tells whether it still holds.
                        if let answer { if answer.state.isSettled { self?.news(answer); self?.readQuietly(answer.id) } else { self?.took(answer) } }
                        Task { await self?.reread() }
                      }, onLate: { [weak self] in self?.news($0) }, onError: { [weak self] in self?.onError($0) })
    outbox = next
    // Entries that did not reach the line yet. The same number goes with them. Never one that was written for another shop.
    for entry in try await storage.unsent() where mayGo(entry) { try await next.enqueue(body(entry, shop.shopId)) }
    guard next === outbox else { return }
    await reread()
    // Looked up when it runs. The phone can go offline before that, or everything is being deleted.
    Task { await next.setOnline(mayGoOut) }
  }

  /// An entry goes to the shop it was written for. One from before there was a shop goes by itself only into the visitor's own.
  private func mayGo(_ entry: Entry) -> Bool {
    guard let shop else { return false }
    return entry.shopId.map { $0 == shop.shopId } ?? !joined
  }

  /// The person said yes: what was written before goes to the joined shop too.
  public func sendUnasked() async throws {
    guard let shop, let outbox, joined, link != .ended else { throw Misuse.noShop }
    for entry in try await storage.unsent() where entry.shopId == nil { try await outbox.enqueue(body(entry, shop.shopId)) }
    await reread()
  }

  /// First on this phone, then to the shop. So a phone that dies now has lost nothing. Throws when this phone is full.
  public func post(_ entry: Entry) async throws {
    var entry = entry
    let life = life
    // Words belong to the shop where they were written, and a record to the one where it was opened. The same key is somebody else in another shop.
    // A shop that is over takes nothing.
    if entry.shopId != nil || entry.kind == .edit, entry.shopId != shop?.shopId || link == .ended { throw Misuse.anotherShop }
    guard entry.kind == .add || entry.kind == .edit else { throw Misuse.wrongForm }
    // What was written after the end of a shop waits for the next one.
    if link != .ended { entry.shopId = shop?.shopId }
    draftTurn += 1
    let before = raises
    try await storage.keep(entry, life: life, turn: draftTurn)
    raised(since: before)
    await reread()
    guard life == self.life else { throw Misuse.closed }
    guard let outbox, let shop, link != .ended, mayGo(entry) else { return }
    // It is kept. When it cannot go into the line now, the next start puts it there.
    do { try await outbox.enqueue(body(entry, shop.shopId)) } catch { onError(error) }
    await reread()
  }

  /// What the person is writing, for a phone that closes the app. It throws when it cannot be kept, so that nobody relies on it.
  public func hold(_ draft: Draft?) async throws {
    draftTurn += 1
    try await storage.hold(draft, life: life, turn: draftTurn)
  }
  /// Never one from another shop.
  public func draft() async -> Draft? {
    guard let draft = try? await storage.draft(), draft.shopId == nil || draft.shopId == shop?.shopId else { return nil }
    return draft
  }

  /// The guest's shop has never moved to another computer, so its place is still the first one. The contract has no call that says so.
  private static let firstPlace = 1
  private func body(_ entry: Entry, _ shopId: String) throws -> CloudJob {
    let what = Job.Entry(formId: entry.formId, formVersion: entry.formVersion, values: entry.send)
    return try CloudJob(Job(id: entry.id, deviceId: try device.kept(), shopId: shopId, placeVersion: Self.firstPlace, place: .cloud, ask: entry.row.map { .edit(what, $0) } ?? .add(what)))
  }

  /// All lists from the disk at one moment, unless something was taken away while they were read.
  private func reread() async {
    let (turn, life) = (turn, life)
    do {
      let kept = try await storage.all(shop: shop?.shopId)
      // Two reads can come back in another order than they were made.
      guard turn == self.turn, life == self.life, kept.moment > readAt else { return }
      readAt = kept.moment
      (rights, wiped) = (max(rights, kept.rights), max(wiped, kept.rights))
      let before = Dictionary(mine.map { ($0.id, $0) }) { a, _ in a }
      mine = kept.mine.map { entry in
        var entry = entry
        // The disk still owes the wipe, so what it gives back goes here again.
        if kept.rights < rights { entry.letGo(under: rights) }
        // What was heard a moment ago may still be on its way to the disk.
        guard let last = before[entry.id]?.last, last.stateVersion > entry.last?.stateVersion ?? 0 else { return entry }
        (entry.last, entry.lastAt) = (last, before[entry.id]?.lastAt)
        // Or the phone had no room for it at that moment. Without it an old answer could count again after the next start.
        write(last, entry.lastAt ?? clock.now())
        return entry
      }
      (failed, line, loose) = (kept.failed, kept.line, Set(kept.unsent.map(\.id)))
      (waiting, unanswered) = (kept.unsent.count + kept.fresh, kept.unsent.count + kept.places)
      phone.waiting = waiting
      unasked = joined ? kept.unsent.count { $0.shopId == nil } : 0
    } catch { onError(error) }
  }

  /// An answer of the database about one job. One that is older than anything known about it changes nothing, also when the snapshot
  /// does not list the job any more.
  private func took(_ job: JobInSnapshot) {
    let known = max(page?.jobs[job.id]?.stateVersion ?? 0, answers[job.id]?.stateVersion ?? 0, highest(job.id))
    // What was said before the rights of this person changed says nothing any more.
    guard job.stateVersion >= known, job.rights == 0 || job.rights >= page?.rights ?? 0 else { return }
    answers[job.id] = Page.latest(answers[job.id], job)
    news(job)
  }
  /// What counts of the word of the machine and that of the database. An answer that is still there beside a word that nobody could read came later.
  /// The rights of this person in this shop, as the last picture said, also the last one before the app was closed.
  private var rights = 0
  /// The same for the disk. It goes up only after the wipe worked.
  private var wiped = 0
  /// The wipe that runs now.
  private var wiping = 0
  /// Goes up each time when the rights do. Whoever reads a record and writes it down looks if it did in between.
  private(set) var raises = 0
  /// The open forms. They let the record go too.
  var onRaise: [() -> Void] = []
  /// When the rights of this person went up, every copy of a record that this phone read goes, in memory and on the disk, and every receipt.
  /// Each picture asks. So a wipe that found no room is tried again, and the open forms hear it only once.
  private func letGo(_ shop: String, _ rights: Int) {
    if self.rights < rights {
      (self.rights, raises) = (rights, raises + 1)
      for i in mine.indices where mine[i].shopId == shop { mine[i].letGo(under: rights) }
      for form in onRaise { form() }
    }
    if max(wiped, wiping) < rights { wipe(shop, rights) }
  }
  private func wipe(_ shop: String, _ rights: Int) {
    let turn = turn
    wiping = rights
    Task {
      do {
        try await storage.letGo(shop: shop, under: rights)
        if turn == self.turn { wiped = max(wiped, rights) }
      } catch { onError(error) }
      if turn == self.turn, wiping == rights { wiping = 0 }
      // The list can have been read a moment before.
      await reread()
    }
  }
  /// An entry was written down with a record that was read before the rights went up.
  private func raised(since before: Int) { if before != raises, let shop { wipe(shop.shopId, rights) } }
  private static func now(_ said: JobInSnapshot, _ answer: JobInSnapshot?) -> JobInSnapshot {
    if said.unread != nil, let answer { return Page.latest(said, answer) }
    return Page.latest(answer, said)
  }
  /// The highest version of a job that this phone ever heard of, also when nothing says so any more.
  private func highest(_ id: String) -> Int { max(page?.omitted[id] ?? 0, mine.first { $0.id == id }?.last?.stateVersion ?? 0) }

  /// Keeps the newest state beside the entry, with its time.
  private func news(_ job: JobInSnapshot) {
    // The list in memory can be a moment behind the file. Whether the entry is ours is then for the file to say.
    guard let i = mine.firstIndex(where: { $0.id == job.id }) else { return write(job, clock.now()) }
    let before = mine[i].last, at = clock.now()
    mine[i].hear(job, at: at)
    guard let newest = mine[i].last else { return }
    if newest == before {
      if unwritten.contains(job.id) { write(newest, at) }
      if withheld.contains(job.id) { tell(newest) }
      return
    }
    write(job, at)
    tell(newest)
  }
  private func write(_ job: JobInSnapshot, _ at: Date) {
    Task {
      do {
        let ours = try await storage.hear(job, at: at)
        unwritten.remove(job.id)
        // The shop has it, so it does not wait on this phone any more. The list can also have been read a moment before this was written.
        if ours && mine.first(where: { $0.id == job.id })?.last?.stateVersion ?? 0 < job.stateVersion || line[job.id] != nil || failed[job.id] != nil { await reread() }
      } catch { unwritten.insert(job.id); onError(error) }
    }
  }
  /// The lock screen says Saved only when the form would say so too, and a Saved without its proof is no news there.
  private func tell(_ job: JobInSnapshot) {
    if [.saved, .unsure].contains(job.state), self.job(job.id)?.state != job.state { withheld.insert(job.id); return }
    withheld.remove(job.id)
    onNews(job)
  }

  public func note(_ noted: Entry.Noted, on id: String) async throws {
    try await storage.note(noted, on: id)
    await reread()
    live?.send(.need_snapshot)
  }

  // MARK: Asking

  public func find(_ formId: String, _ query: String) async throws -> [Found] {
    guard let backend, let shop else { throw Misuse.noShop }
    let turn = turn, rights = page?.rights ?? 0, rows = try await backend.findRecords(formId, query)
    guard turn == self.turn else { throw Misuse.anotherShop }
    return rows.map { Found(row: $0, shopId: shop.shopId, rights: rights) }
  }
  /// May this row still be shown? What was found in one shop is somebody else in another, and what was found under older rights can hold
  /// what this person may no longer see.
  public func shows(_ found: Found) -> Bool { found.shopId == shop?.shopId && found.rights >= page?.rights ?? 0 }
  /// One record as it is now.
  func again(_ formId: String, _ row: Job.Row) async throws -> RecordRow {
    guard let found = try await find(formId, row.key).first(where: { same($0.row.key, row.key) }), shows(found) else { throw Misuse.wrongAnswer }
    return found.row
  }
  /// Reads one job from the database, for an entry that the machine did not list.
  public func read(_ id: String) async throws {
    guard backend != nil, shop != nil else { throw Misuse.noShop }
    looked = id
    try await check(id)
  }
  private func check(_ id: String) async throws {
    do { try await checkNow(id) } catch {
      askLater(id, after: error)
      throw error
    }
  }
  /// A question that got no answer is asked again, as long as nobody knows how the entry stands. Else the app would say for ever that it is checking.
  private func askLater(_ id: String, after error: any Error) {
    if case Unclear.noSuchJob = error { return }
    if let status = (error as? ServerError)?.status, Outcome.shopOver.contains(status) { return }
    guard let at = shop?.shopId, asking[id] == nil else { return }
    asking[id] = clock.later(9) { [weak self] in
      guard let self, shop?.shopId == at else { return }
      asking[id] = nil
      guard link != .ended, job(id) == nil, line[id] == nil else { return }
      // Nobody looks, or there is no network: later.
      if !seen || phone.offline { return askLater(id, after: error) }
      askQuietly(id)
    }
  }
  private func checkNow(_ id: String) async throws {
    guard let backend else { throw Misuse.noShop }
    let turn = turn
    // The book can change while the answer is on its way. Then the answer may be about the time before, and it is asked for again.
    for _ in 0..<4 {
      let (head, seen) = (page?.headRev, page?.power != nil), answer = try await backend.readJob(id)
      guard turn == self.turn else { return }
      if answer.rights != 0, answer.rights < page?.rights ?? 0 { continue }
      if head == page?.headRev, seen == (page?.power != nil) { return took(answer) }
      // It does not count as the state of now, but its version stays known, also when the next question gets lost.
      news(answer)
    }
    throw Unclear.answer("The book changes too fast")
  }
  private func readQuietly(_ id: String) { Task { do { try await read(id) } catch { onError(error) } } }
  /// The same, and the entry that the person looks at stays the one it was.
  private func askQuietly(_ id: String) { Task { do { try await check(id) } catch { onError(error) } } }
  /// "Try again" for an entry of which nobody knows the outcome. It asks with the same number, so nothing can be typed twice.
  public func ask(_ id: String) async throws {
    guard line[id] != nil else { return try await read(id) }
    guard let outbox, link != .ended else { throw Misuse.noShop }
    await outbox.setOnline(mayGoOut)
  }
  /// Asks whether the shop knows this number at all. False only when the shop itself said that it does not.
  public func isThere(_ id: String) async throws -> Bool {
    guard backend != nil, shop != nil, link != .ended, line[id] == nil else { throw Misuse.noShop }
    let turn = turn
    do { try await read(id) } catch Unclear.noSuchJob {
      guard turn == self.turn else { throw Misuse.anotherShop }
      return false
    }
    guard turn == self.turn else { throw Misuse.anotherShop }
    return true
  }
  /// Nothing of it can stand in the book, so its words may be used for another entry: it was refused, or it left the line before its turn.
  public func isSurelyOver(_ id: String) -> Bool { [.refused, .dropped].contains(said(id).status.name) }
  /// The numbers under which these words may be in the book, or may still get there. One that fell out of the list counts: nobody can
  /// say what became of it.
  public func mayBeIn(_ origin: Origin) -> [String] {
    let all = mine.family(origin.kin)
    func isOut(_ id: String) -> Bool {
      switch known(id) {
      case .now(let job), .before(let job, _): job.state.isNotIn
      // Refused by the shop, or its shop was over before it went out.
      case .nothing: isSurelyOver(id)
      }
    }
    let missing = (origin.heirs + all.flatMap { $0.heirs ?? [] }).filter { id in !mine.contains { $0.id == id } }
    var seen: Set<String> = []
    return (all.map(\.id).filter { !isOut($0) } + missing).filter { seen.insert($0).inserted }
  }
  /// The person saw the other change and still wants their own. The record is read again, so that they answer the newest one.
  public func keepMine(_ entry: Entry) async throws -> String { try await once("keep " + entry.id) { try await self.keep(entry) } }
  private func keep(_ entry: Entry) async throws -> String {
    guard let backend, let row = entry.row, entry.shopId == shop?.shopId else { throw Misuse.noShop }
    if let first = try await askedBefore(.edit, entry.id) { return first }
    let now = try await again(entry.formId, row)
    var next = entry
    (next.id, next.kind, next.last, next.lastAt, next.noted, next.at) = (number(for: "keep", entry.id, String(now.rowVersion), now.hash), .edit, nil, nil, nil, clock.now())
    (next.record, next.row, next.over, next.replaces, next.kin, next.heirs) = (now, .init(now), entry.id, nil, nil, nil)
    let id = next.id
    return try await asked(next) { try await backend.keepMine(id, over: entry.id, rowVersion: now.rowVersion, seenHash: now.hash) }
  }
  public func previewUndo(_ id: String) async throws -> UndoPreview {
    guard let backend, let page else { throw Misuse.noShop }
    let turn = turn, preview = try await backend.previewUndo(id, head: page.headRev)
    guard turn == self.turn else { throw Misuse.anotherShop }
    guard let preview else { throw Unclear.answer("The preview is still being made") }
    return preview
  }
  public func undo(_ preview: UndoPreview, of entry: Entry) async throws -> String { try await once("undo " + entry.id) { try await self.takeBack(preview, entry) } }
  private func takeBack(_ preview: UndoPreview, _ entry: Entry) async throws -> String {
    guard let backend, entry.shopId == shop?.shopId else { throw Misuse.noShop }
    if let first = try await askedBefore(.undo, entry.id) { return first }
    var next = entry
    (next.id, next.kind, next.last, next.lastAt, next.noted, next.at) = (number(for: "undo", preview.previewId), .undo, nil, nil, nil, clock.now())
    (next.over, next.goneRow) = (entry.id, preview.gone.first { row in Form.of(entry).map { same($0.file, row.file) } ?? false }?.key)
    (next.replaces, next.kin, next.heirs, next.record) = (nil, nil, nil, nil)
    let id = next.id
    return try await asked(next) { try await backend.requestUndo(id, previewId: preview.previewId) }
  }
  /// Two taps at the same moment are one wish.
  private func once(_ wish: String, _ run: @escaping @MainActor () async throws -> String) async throws -> String {
    if let going = wishes[wish] { return try await going.value }
    let work = Task { try await run() }
    wishes[wish] = work
    defer { wishes[wish] = nil }
    return try await work.value
  }
  /// The same wish went out before. When the shop has it and did not say no, it is that one. When its answer got lost the shop is asked
  /// about it first, and only when the shop does not know its number the wish goes out again. The first one goes away in the same write
  /// that remembers the next.
  private func askedBefore(_ kind: JobKind, _ over: String) async throws -> String? {
    guard let first = mine.first(where: { $0.kind == kind && $0.over == over }) else { return nil }
    if let last = first.last { return last.state.isNotIn ? nil : first.id }
    if try await isThere(first.id) { return first.id }
    return nil
  }
  private func asked(_ entry: Entry, _ run: () async throws -> JobInSnapshot) async throws -> String {
    let (turn, life, raise) = (turn, life, raises), before = mine.contains { $0.id == entry.id }
    // Written down first: when the answer gets lost, the shop may have taken it, and the phone still knows its number.
    try await storage.remember(entry, life: life)
    raised(since: raise)
    await reread()
    guard turn == self.turn else { throw Misuse.anotherShop }
    do {
      let answer = try await run()
      guard turn == self.turn else { throw Misuse.anotherShop }
      took(answer)
      return entry.id
    } catch {
      // A clear no to the first try: there is nothing to remember. The words of one that went out before stay, because that first one can
      // still be on its way. An undo has none.
      if case .failed = Outcome(error, step: .new), !(before && entry.kind == .edit) {
        try await storage.drop(entry.id)
        await reread()
      }
      throw error
    }
  }

  // MARK: The phone itself

  /// Starts again after "lost", "busy" or "closed". After the end of a shop only openGuestShop or join goes on.
  public func again() async {
    failures = 0
    if link == .ended { return } else if shop != nil, outbox == nil { await start() } else { await open() }
  }

  public func setOffline(_ offline: Bool) async {
    guard phone.offline != offline else { return }
    phone.offline = offline
    await outbox?.setOnline(mayGoOut)
    if !offline, link == .lost { await again() }
  }

  /// Is the app on the screen?
  public func look(_ now: Bool) async {
    seen = now
    await live?.look(now)
  }

  private func later(_ seconds: TimeInterval, _ run: @escaping @MainActor () async -> Void) {
    cancel?()
    cancel = clock.later(seconds, run)
  }

  // MARK: Saying

  /// What is known about one job. This is the only place that decides it, and the form, the list, the history and the lock screen all ask here.
  private enum Known {
    /// The machine or the database speaks for it now.
    case now(JobInSnapshot)
    /// It was so once. Nobody can say at this moment whether it still is.
    case before(JobInSnapshot, Date)
    case nothing
  }
  /// The word of the machine and that of the database as one. Only what was said under the rights of now is still there.
  private func live(_ id: String) -> JobInSnapshot? { page?.jobs[id].map { Self.now($0, answers[id]) } ?? answers[id] }
  private func known(_ id: String) -> Known {
    let entry = mine.first { $0.id == id }
    if let live = live(id), live.stateVersion >= highest(id) {
      let job = live.believed(for: entry)
      let open = live.state == .saved && live.proof(for: entry, head: page?.headRev) == .open
      // A book that this phone has not seen can have undone it.
      if open || job.state == .saved && (page?.needSnapshot != false || link == .ended) { return .before(job, entry?.lastAt ?? clock.now()) }
      return .now(job)
    }
    if let last = entry?.last, let at = entry?.lastAt { return .before(last, at) }
    return .nothing
  }
  /// One job as it is now, as far as its own evidence agrees with the entry that this phone sent.
  public func job(_ id: String) -> JobInSnapshot? { if case .now(let job) = known(id) { job } else { nil } }

  /// The one thing to say about an entry.
  public func said(_ id: String) -> Said {
    var page = self.page ?? Page(shopId: shop?.shopId ?? "")
    let known = known(id), entry = mine.first { $0.id == id }
    var job: JobInSnapshot?, before: (JobInSnapshot, Date)?
    switch known {
    case .now(let one): job = one
    case .before(let one, let at): before = (one, at)
    case .nothing: break
    }
    page.jobs[id] = job
    var phone = phone
    let went = line[id]?.wentOut == true
    // The others wait on this phone. This one does not when it went out, or when the shop has spoken about it.
    if went || line[id] == nil && entry?.last != nil { phone.waiting = 0 }
    func say(_ name: Status.Name, asks: Bool = false, sent: Bool = false) -> Said { Said(status: Status(name: name, offline: phone.offline, waiting: phone.waiting), why: link == .ended ? .ended : nil, asks: asks, sent: sent) }
    let settled = (job ?? before?.0)?.state.isSettled == true, over = link == .ended
    // The shop calls it saved, and its receipt does not hold these words.
    if job?.state == .unsure, live(id)?.state == .saved { return say(.unsure, asks: !over) }
    if !settled, failed[id] != nil { return say(.dropped) }
    if !settled, job == nil, before == nil, entry != nil, line[id] == nil, !loose.contains(id) { return say(.unsure, asks: !over, sent: true) } // asked for, and the answer got lost
    if !settled, over {
      // An entry that went out can stand in the file, also when nobody can be asked any more.
      if job != nil || before != nil || went { return say(.unsure) }
      if line[id] != nil || entry?.shopId != nil { return say(.dropped) }
    }
    // It went out and no answer came. While that answer can still come there is nothing for the person to do.
    if !settled, job == nil, before == nil, went, phone.machine != .old_app { return say(.unsure, asks: line[id] != .sent, sent: true) }
    let status = says(page, id, phone)
    if let before, over || [.refreshing, .offline, .idle].contains(status.name) {
      // What was known is shown with its time, and never as the present state.
      return Said(status: Status(name: status.name == .offline ? .offline : .refreshing, offline: phone.offline, waiting: phone.waiting), why: link, known: .init(state: before.0.state, at: before.1))
    }
    if status.name == .waiting_on_phone, !phone.offline { return Said(status: status, why: link) }
    if status.name == .machine_wait { return Said(status: status, why: link) }
    return Said(status: status, why: nil)
  }
}

public struct Said: Sendable, Equatable {
  public struct Known: Sendable, Equatable { public var state: JobState, at: Date }
  public var status: Status
  /// Set when the line itself is the reason for what is said.
  public var why: Station.Link? = nil
  /// The last thing the shop said, when nobody can be asked now.
  public var known: Known? = nil
  /// Nobody knows the outcome yet, and the shop can be asked again.
  public var asks = false
  /// It went out, and the shop never said a word about it.
  public var sent = false
}
