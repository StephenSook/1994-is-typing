// Everything the app knows about the old computer, in one place: the shop, the door, the open line and the entries
// that go out. It writes down what it hears and invents nothing. The same steps as apps/web/src/app/{line,now}.ts.
import Foundation
import Observation

/// Where the guest's shop is kept between two starts. The app uses the Keychain, because it holds a key.
@MainActor public protocol ShopKeeping {
  func read() -> KeptShop?
  func write(_ shop: KeptShop?)
}
public struct KeptShop: Codable, Sendable, Equatable {
  public var shop: GuestShop
  /// True for somebody else's shop, by invitation. False for one that this phone opened for itself.
  public var joined: Bool
  public init(_ shop: GuestShop, joined: Bool) { (self.shop, self.joined) = (shop, joined) }
}
/// Leaving the shop would take away entries that were never sent. The person has to agree to this number first.
public struct WouldLose: Error, Equatable { public let entries: Int }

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
  /// Entries that are only on this phone.
  public private(set) var waiting = 0
  /// Those of them that stand in the line of this shop, each with how far it is.
  private var line: [String: Step] = [:]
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
  @ObservationIgnored private var deleting = false
  /// The entry that the person looked at last. When the book changes it is asked about again.
  @ObservationIgnored private var looked: String?

  public init(storage: Storage, backend: Backend?, keeper: any ShopKeeping, device: Device, clock: Clock = .real, connect: @escaping (Door) -> any LiveSocket = { WebSocket($0) }) {
    (self.storage, self.backend, self.keeper, self.device, self.clock, self.connect) = (storage, backend, keeper, device, clock, connect)
    link = backend == nil ? .off : .resting
  }

  // MARK: The shop

  /// Reads what this phone kept, and goes on with the shop that still runs.
  public func begin() async {
    await reread()
    await recount()
    guard shop == nil, let kept = keeper.read(), let backend else { return }
    turn += 1
    (shop, joined) = (kept.shop, kept.joined)
    if let ends = moment(kept.shop.endsAt), ends > clock.now() {
      backend.enter(kept.shop)
      await start()
    } else {
      // Its time ran out while the app was away. What was never sent stays until the person has seen how many.
      end()
      let turn = turn
      if await atStake() == 0, turn == self.turn { await forgetShop() } else { await recount() }
    }
  }

  /// How many entries would never be sent if the phone left its shop now.
  public func atStake() async -> Int {
    guard let shop else { return 0 }
    return (try? await storage.atStake(shop: shop.shopId)) ?? 0
  }

  /// A new shop of this visitor's own. Real, on a real machine, for a short time.
  /// `losing` is the number of unsent entries of the shop before that the person agreed to lose. With more of them it throws and changes nothing.
  public func openGuestShop(losing agreed: Int = 0) async throws {
    guard backend != nil, !deleting, shop == nil || link == .ended else { return }
    if link == .ended {
      let turn = turn, stake = await atStake()
      guard turn == self.turn else { return }
      if stake > agreed { throw WouldLose(entries: stake) }
      let life = life
      await forgetShop()
      guard life == self.life, shop == nil else { return }
    }
    await start()
  }

  /// Goes into the shop of an invitation. The function join_guest_shop is proposed, not yet part of the contract.
  /// `losing` as above. It is asked before the invitation is used, because an invitation works only once.
  /// Not public: the app reaches it only through FormModel.invite and a yes of the person.
  func join(_ invitation: String, losing agreed: Int = 0) async throws {
    guard let backend, !deleting else { throw Misuse.noShop }
    joins += 1
    let ticket = joins, life = life
    func stillWanted() -> Bool { ticket == joins && life == self.life && !deleting }
    var stake = await atStake()
    guard stillWanted() else { throw Misuse.anotherShop }
    if stake > agreed { throw WouldLose(entries: stake) }
    let next = try await backend.join(invitation)
    if stillWanted(), shop?.shopId != next.shopId {
      stake = await atStake()
      if stillWanted(), stake > agreed {
        await backend.end(next)
        throw WouldLose(entries: stake)
      }
      if stillWanted() { await forgetShop() }
    }
    guard stillWanted() else {
      await backend.end(next)
      throw Misuse.anotherShop
    }
    turn += 1
    backend.enter(next)
    await enter(next, joined: true)
    await start()
  }

  /// How a shop of somebody else is called on this phone. The contract has no name for a shop yet, so it is the end of its number.
  public var joinedMark: String? { joined ? shop.map { String($0.shopId.suffix(4)).uppercased() } : nil }

  /// Everything that must be together is written before the first wait.
  private func enter(_ next: GuestShop, joined: Bool) async {
    (shop, self.joined) = (next, joined)
    keeper.write(KeptShop(next, joined: joined))
    await storage.enter(shop: next.shopId)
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
        guard turn == self.turn else { return await backend.end(opened) }
        await enter(opened, joined: false)
        guard turn == self.turn else { return }
      }
      try await openEntries()
      guard turn == self.turn else { return }
      await open()
    } catch {
      guard turn == self.turn else { return }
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
    let next = Live(shopId: shop.shopId, seen: seen, clock: clock, door: { [weak self] in try await self?.door() ?? .old_pc }, connect: connect,
                    onPage: { [weak self] in self?.heard($0) }, onDoor: { [weak self] in self?.answered($0) }, onError: { [weak self] in self?.onError($0) })
    live = next
    backend.wakeQuietly()
    await next.open()
  }

  private func door() async throws -> DoorAnswer {
    let turn = turn
    do {
      let answer = try await backend!.door()
      if turn == self.turn { failures = 0 }
      return answer
    } catch {
      if turn == self.turn {
        if let status = (error as? ServerError)?.status, [401, 403, 404, 410].contains(status) { end() } else { link = .lost }
      }
      throw error
    }
  }

  private func answered(_ door: DoorAnswer) {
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

  private func heard(_ next: Page) {
    // A book that went to another version can have undone an entry, so an old answer of the database counts no more.
    // One that is older than a state the machine once named does not come back either.
    let before = answers
    answers = page != nil && page?.headRev != next.headRev ? [:] : answers.filter { $1.stateVersion >= next.omitted[$0] ?? 0 }
    page = next
    if let looked, before[looked] != nil, answers[looked] == nil, next.jobs[looked] == nil { readQuietly(looked) }
    if next.screen != nil || !sees { askedAt = nil }
    if !next.needSnapshot {
      link = .open
      for job in next.jobs.values { news(job) }
    }
  }

  /// The shop of this visitor is gone. What waited for it was never typed in. It stays remembered until the person opens
  /// another one, so that its unsent entries are never without an owner.
  private func end() {
    live?.close()
    (link, askedAt) = (.ended, nil)
    Task { await recount() }
  }

  private func leave() {
    turn += 1
    cancel?()
    live?.close()
    outbox?.close()
    backend?.leave()
    (live, outbox, page, answers, failed, line, looked, askedAt) = (nil, nil, nil, [:], [:], [:], nil, nil)
    phone = PhoneState(offline: phone.offline)
  }
  private func forgetShop() async {
    let old = shop?.shopId ?? keeper.read()?.shop.shopId
    leave()
    (shop, joined) = (nil, false)
    keeper.write(nil)
    link = backend == nil ? .off : .resting
    if let old { do { try await storage.forget(shop: old) } catch { onError(error) } }
    await onForget()
    await reread()
    await recount()
  }

  /// Ends the shop on the server first and then takes everything off this phone. When the server cannot be reached nothing is
  /// taken away, so that the person is never told that something is gone when it is not.
  public func deleteEverything() async throws {
    guard !deleting else { return }
    deleting = true
    defer { deleting = false }
    // An invitation that is still being answered is not wanted any more.
    joins += 1
    if shop != nil, link != .ended, let backend {
      do { try await backend.endGuestSession() } catch let error as ServerError where Outcome.shopOver.contains(error.status) {
        // It was gone already, or it does not know this phone any more.
      }
    }
    life += 1
    await forgetShop()
    mine = []
    device.forget()
    try await storage.forgetEverything(life: life)
    await reread()
    await recount()
  }

  // MARK: Entries

  private func openEntries() async throws {
    guard let shop, let backend else { return }
    outbox?.close()
    let next = Outbox(storage, shopId: shop.shopId, life: life, online: false, later: clock.later,
                      send: { try await backend.addJob($0) }, read: { try await backend.readJob($0, shopId: $1) },
                      onChange: { [weak self] _, answer in
                        // A result can be the repeat of an old one. Reading it beside the present book tells whether it still holds.
                        if let answer { if answer.state.isSettled { self?.readQuietly(answer.id) } else { self?.took(answer) } }
                        Task { await self?.recount() }
                      }, onError: { [weak self] in self?.onError($0) })
    outbox = next
    // Entries that did not reach the line yet. The same number goes with them. Never one that was written for another shop.
    for entry in try await storage.unsent() where mayGo(entry) { try await next.enqueue(body(entry, shop.shopId)) }
    guard next === outbox else { return }
    await reread()
    await recount()
    let online = !phone.offline
    Task { await next.setOnline(online) }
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
    await recount()
  }

  /// First on this phone, then to the shop. So a phone that dies now has lost nothing. Throws when this phone is full.
  public func post(_ entry: Entry) async throws {
    var entry = entry
    let life = life
    switch entry.kind {
    // A shop that is over takes nothing, so a new entry waits for the next one.
    case .add: entry.shopId = link == .ended ? nil : shop?.shopId
    // A record belongs to the shop where it was opened. The same key is somebody else in another shop.
    case .edit: guard link != .ended, entry.shopId == shop?.shopId else { throw Misuse.anotherShop }
    default: throw Misuse.wrongForm
    }
    try await storage.keep(entry, life: life)
    await reread()
    await recount()
    guard life == self.life else { throw Misuse.closed }
    guard let outbox, let shop, link != .ended, mayGo(entry) else { return }
    try await outbox.enqueue(body(entry, shop.shopId))
    await recount()
  }

  /// The guest's shop has never moved to another computer, so its place is still the first one. The contract has no call that says so.
  private static let firstPlace = 1
  private func body(_ entry: Entry, _ shopId: String) throws -> CloudJob {
    let what = Job.Entry(formId: entry.formId, formVersion: entry.formVersion, values: entry.send)
    return try CloudJob(Job(id: entry.id, deviceId: device.id, shopId: shopId, placeVersion: Self.firstPlace, place: .cloud, ask: entry.row.map { .edit(what, $0) } ?? .add(what)))
  }

  /// The list from the disk, unless something was taken away while it was read.
  private func reread() async {
    let (turn, life) = (turn, life)
    guard let next = try? await storage.mine(), turn == self.turn, life == self.life else { return }
    mine = next
  }

  private func recount() async {
    let (turn, life) = (turn, life)
    let unsent = (try? await storage.unsent()) ?? []
    var all = unsent.count
    var codes: [String: String] = [:], line: [String: Step] = [:]
    if let shop {
      line = (try? await storage.line(shop: shop.shopId)) ?? [:]
      all += (try? await storage.count(shop: shop.shopId)) ?? 0
      let refused = (try? await storage.failed(shop: shop.shopId)) ?? []
      codes = Dictionary(refused.compactMap { one in one.id.map { ($0, one.reason) } }) { _, b in b }
    }
    guard turn == self.turn, life == self.life else { return }
    (waiting, phone.waiting, failed, self.line) = (all, all, codes, line)
    unasked = joined ? unsent.count { $0.shopId == nil } : 0
  }

  /// An answer of the database about one job. One that is older than anything known about it changes nothing, also when the snapshot
  /// does not list the job any more.
  private func took(_ job: JobInSnapshot) {
    let known = max(page?.jobs[job.id]?.stateVersion ?? 0, page?.omitted[job.id] ?? 0, answers[job.id]?.stateVersion ?? 0)
    guard job.stateVersion >= known else { return }
    answers[job.id] = Page.latest(answers[job.id], job)
    news(job)
  }

  /// Keeps the newest state beside the entry, with its time.
  private func news(_ job: JobInSnapshot) {
    guard let i = mine.firstIndex(where: { $0.id == job.id }) else { return }
    let job = job.believed(for: mine[i]), newest = Page.latest(mine[i].last, job)
    let changed = newest != mine[i].last
    if newest == job { mine[i].lastAt = clock.now() }
    guard changed else { return }
    mine[i].last = newest
    let entry = mine[i]
    Task { do { try await storage.update(entry) } catch { onError(error) } }
    onNews(newest)
  }

  public func note(_ noted: Entry.Noted, on id: String) async throws {
    guard let i = mine.firstIndex(where: { $0.id == id }) else { return }
    mine[i].noted = noted
    try await storage.update(mine[i])
    live?.send(.need_snapshot)
  }

  // MARK: Asking

  public func find(_ formId: String, _ query: String) async throws -> [RecordRow] {
    guard let backend, shop != nil else { throw Misuse.noShop }
    let turn = turn, rows = try await backend.findRecords(formId, query)
    guard turn == self.turn else { throw Misuse.anotherShop }
    return rows
  }
  /// Reads one job from the database, for an entry that the machine did not list.
  public func read(_ id: String) async throws {
    guard let backend, shop != nil else { throw Misuse.noShop }
    let turn = turn
    looked = id
    // The book can change while the answer is on its way. Then the answer may be about the time before, and it is asked for again.
    for _ in 0..<4 {
      let head = page?.headRev, answer = try await backend.readJob(id)
      guard turn == self.turn else { return }
      if head == page?.headRev { return took(answer) }
    }
    throw Unclear.answer("The book changes too fast")
  }
  private func readQuietly(_ id: String) { Task { do { try await read(id) } catch { onError(error) } } }
  /// "Try again" for an entry of which nobody knows the outcome. It asks with the same number, so nothing can be typed twice.
  public func ask(_ id: String) async throws {
    guard line[id] != nil else { return try await read(id) }
    guard let outbox, link != .ended else { throw Misuse.noShop }
    await outbox.setOnline(!phone.offline)
  }
  /// The person saw the other change and still wants their own. The record is read again, so that they answer the newest one.
  public func keepMine(_ entry: Entry) async throws -> String {
    guard let backend, let row = entry.row, entry.shopId == shop?.shopId else { throw Misuse.noShop }
    let turn = turn
    guard let now = try await backend.findRecords(entry.formId, row.key).first(where: { same($0.key, row.key) }) else { throw Misuse.wrongAnswer }
    guard turn == self.turn else { throw Misuse.anotherShop }
    var next = entry
    (next.id, next.kind, next.last, next.lastAt, next.noted, next.at) = (number(for: "keep", entry.id, String(now.rowVersion), now.hash), .edit, nil, nil, nil, clock.now())
    (next.record, next.row) = (now, .init(now))
    let id = next.id
    return try await asked(next) { try await backend.keepMine(id, over: entry.id, rowVersion: now.rowVersion, seenHash: now.hash) }
  }
  public func previewUndo(_ id: String) async throws -> UndoPreview {
    guard let backend, let page else { throw Misuse.noShop }
    let turn = turn, preview = try await backend.previewUndo(id, head: page.headRev)
    guard turn == self.turn else { throw Misuse.anotherShop }
    return preview
  }
  public func undo(_ preview: UndoPreview, of entry: Entry) async throws -> String {
    guard let backend, entry.shopId == shop?.shopId else { throw Misuse.noShop }
    var next = entry
    (next.id, next.kind, next.last, next.lastAt, next.noted, next.at) = (number(for: "undo", preview.previewId), .undo, nil, nil, nil, clock.now())
    let id = next.id
    return try await asked(next) { try await backend.requestUndo(id, previewId: preview.previewId) }
  }
  private func asked(_ entry: Entry, _ run: () async throws -> JobInSnapshot) async throws -> String {
    let (turn, life) = (turn, life), before = mine.contains { $0.id == entry.id }
    // Written down first: when the answer gets lost, the shop may have taken it, and the phone still knows its number.
    if !before {
      try await storage.remember(entry, life: life)
      await reread()
    }
    guard turn == self.turn else { throw Misuse.anotherShop }
    do {
      let answer = try await run()
      guard turn == self.turn else { throw Misuse.anotherShop }
      took(answer)
      return entry.id
    } catch {
      // A clear no to the first try: there is nothing to remember.
      if !before, case .failed = Outcome(error, step: .new) {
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
    await outbox?.setOnline(!offline)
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

  private func told(_ id: String) -> JobInSnapshot? {
    if let said = page?.jobs[id] { return Page.latest(answers[id], said) }
    return answers[id]
  }
  /// One job as we know it now, as far as its own evidence agrees with the entry that this phone sent. What the machine says goes
  /// before what the database once answered.
  public func job(_ id: String) -> JobInSnapshot? { told(id)?.believed(for: mine.first { $0.id == id }) }

  /// The one thing to say about an entry. Only the live page and the database's own answers decide it.
  public func said(_ id: String) -> Said {
    var page = self.page ?? Page(shopId: shop?.shopId ?? "")
    let job = job(id), entry = mine.first { $0.id == id }, settled = job?.state.isSettled == true
    page.jobs[id] = job
    var phone = phone
    // The others wait on this phone, and this one does not: the shop has spoken about it.
    if line[id] == nil, entry?.last != nil { phone.waiting = 0 }
    let status = says(page, id, phone)
    func unsure(asks: Bool) -> Said { Said(status: Status(name: .unsure, offline: phone.offline, waiting: phone.waiting), why: link == .ended ? .ended : nil, asks: asks) }
    if job?.state == .unsure, told(id)?.state == .saved { return unsure(asks: link != .ended) }
    if !settled, failed[id] == nil, link == .ended, entry?.last?.state.isSettled != true {
      // An entry that went out can stand in the file, also when nobody can be asked any more.
      if job != nil || entry?.last != nil || line[id].map({ $0 != .new }) == true { return unsure(asks: false) }
    }
    if !settled, job == nil, failed[id] == nil, line[id] == .ask { return unsure(asks: true) }
    if !settled, failed[id] != nil || (link == .ended && phone.waiting == 0 && entry?.last == nil) {
      return Said(status: Status(name: .dropped, offline: phone.offline, waiting: phone.waiting), why: link == .ended ? .ended : nil)
    }
    if status.name == .waiting_on_phone, !phone.offline { return Said(status: status, why: link) }
    if status.name == .machine_wait { return Said(status: status, why: link) }
    // Nobody can be asked now. What was known is shown with its time, and never as the present state.
    if [.refreshing, .offline, .idle].contains(status.name), let last = entry?.last, let at = entry?.lastAt {
      return Said(status: status, why: link, known: .init(state: last.state, at: at))
    }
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
}
