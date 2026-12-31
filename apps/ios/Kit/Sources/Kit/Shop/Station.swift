// Everything the app knows about the old computer, in one place: the shop, the door, the open line and the entries
// that go out. It writes down what it hears and invents nothing. The same steps as apps/web/src/app/{line,now}.ts.
import Foundation
import Observation

/// Where the guest's shop is kept between two starts. The app uses the Keychain, because it holds a key.
@MainActor public protocol ShopKeeping {
  func read() -> GuestShop?
  func write(_ shop: GuestShop?)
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
  /// What the machine and the database said. Nothing until the shop is open.
  public private(set) var page: Page?
  /// Answers of the database about jobs that the machine did not speak about yet.
  public private(set) var answers: [String: JobInSnapshot] = [:]
  public private(set) var phone = PhoneState()
  /// Entries that the shop refused to take at all, with its code. They were never typed.
  public private(set) var failed: [String: String] = [:]
  /// Entries that are only on this phone.
  public private(set) var waiting = 0
  /// This phone's last entries, the newest first.
  public private(set) var mine: [Entry] = []
  /// False when this phone may not see the old screen.
  public private(set) var sees = true
  /// When the old computer was first asked for, while there is no picture yet.
  public private(set) var askedAt: Date?

  @ObservationIgnored public var onError: (any Error) -> Void = { _ in }
  /// Called with every state of an entry that is newer than the last one.
  @ObservationIgnored public var onNews: (JobInSnapshot) -> Void = { _ in }
  /// Called before everything is taken off this phone, so that other places can forget it too.
  @ObservationIgnored public var onForget: () async -> Void = {}

  @ObservationIgnored public let storage: Storage
  @ObservationIgnored public let backend: Backend?
  @ObservationIgnored private let keeper: any ShopKeeping
  @ObservationIgnored private let clock: Clock
  @ObservationIgnored private let connect: (Door) -> any LiveSocket
  @ObservationIgnored private let deviceId: String
  @ObservationIgnored private var live: Live?
  @ObservationIgnored public private(set) var outbox: Outbox?
  @ObservationIgnored private var cancel: Cancel?
  @ObservationIgnored private var failures = 0
  @ObservationIgnored private var seen = true
  @ObservationIgnored private var starting = false
  /// See Storage: what began before "delete everything" writes nothing after it.
  @ObservationIgnored private var life = 0

  public init(storage: Storage, backend: Backend?, keeper: any ShopKeeping, deviceId: String, clock: Clock = .real, connect: @escaping (Door) -> any LiveSocket = { WebSocket($0) }) {
    (self.storage, self.backend, self.keeper, self.deviceId, self.clock, self.connect) = (storage, backend, keeper, deviceId, clock, connect)
    link = backend == nil ? .off : .resting
  }

  // MARK: The shop

  /// Reads what this phone kept, and goes on with the shop that still runs.
  public func begin() async {
    mine = (try? await storage.mine()) ?? []
    await recount()
    guard let kept = keeper.read(), let backend else { return }
    if let ends = moment(kept.endsAt), ends > clock.now() {
      shop = kept
      backend.enter(kept)
      await start()
    } else { await forgetShop() }
  }

  /// A new shop of this visitor's own. Real, on a real machine, for a short time.
  public func openGuestShop() async {
    guard backend != nil, shop == nil || link == .ended else { return }
    if link == .ended { await forgetShop() }
    await start()
  }

  /// Goes into the shop of an invitation. The function join_shop is proposed, not yet part of the contract.
  public func join(_ invitation: String) async throws {
    guard let backend else { throw Misuse.noShop }
    let joined = try await backend.join(invitation)
    if shop?.shopId != joined.shopId { await forgetShop() }
    backend.enter(joined)
    await enter(joined)
    await start()
  }

  private func enter(_ next: GuestShop) async {
    shop = next
    keeper.write(next)
    await storage.enter(shop: next.shopId)
  }

  private func start() async {
    guard let backend, !starting else { return }
    starting = true
    defer { starting = false }
    let life = life
    cancel?()
    link = .opening
    askedAt = askedAt ?? clock.now()
    do {
      if shop == nil {
        let opened = try await backend.openGuestShop()
        guard life == self.life else { return }
        await enter(opened)
      }
      try await openEntries()
      guard life == self.life else { return }
      await open()
    } catch {
      guard life == self.life else { return }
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
    let life = life
    do {
      let answer = try await backend!.door()
      failures = 0
      return answer
    } catch {
      if life == self.life {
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
    if let page, page.headRev != next.headRev { answers = [:] }
    page = next
    if next.screen != nil || !sees { askedAt = nil }
    if !next.needSnapshot {
      link = .open
      for job in next.jobs.values { news(job) }
    }
  }

  /// The shop of this visitor is gone. What waited for it was never typed in.
  private func end() {
    live?.close()
    keeper.write(nil)
    (link, askedAt) = (.ended, nil)
  }

  private func leave() {
    cancel?()
    live?.close()
    outbox?.close()
    backend?.stopWakes()
    (live, outbox, page, answers, failed, askedAt) = (nil, nil, nil, [:], [:], nil)
    phone = PhoneState(offline: phone.offline)
  }
  private func forgetShop() async {
    let old = shop?.shopId ?? keeper.read()?.shopId
    leave()
    shop = nil
    keeper.write(nil)
    link = backend == nil ? .off : .resting
    if let old { do { try await storage.forget(shop: old) } catch { onError(error) } }
    await recount()
  }

  /// Ends the shop on the server first and then takes everything off this phone. When the server cannot be reached nothing is
  /// taken away, so that the person is never told that something is gone when it is not.
  public func deleteEverything() async throws {
    if shop != nil, link != .ended, let backend {
      do { try await backend.endGuestSession() } catch let error as ServerError where [401, 410].contains(error.status) {
        // It was gone already.
      }
    }
    life += 1
    await onForget()
    await forgetShop()
    mine = []
    try await storage.forgetEverything(life: life)
    await recount()
  }

  // MARK: Entries

  private func openEntries() async throws {
    guard let shop, let backend else { return }
    outbox?.close()
    let next = Outbox(storage, shopId: shop.shopId, life: life, online: false, later: clock.later,
                      send: { try await backend.addJob($0) }, read: { try await backend.readJob($0, shopId: $1) },
                      onChange: { [weak self] _, answer in
                        if let answer { self?.took(answer) }
                        Task { await self?.recount() }
                      }, onError: { [weak self] in self?.onError($0) })
    outbox = next
    // Entries that were written before there was a shop. The same number goes with them.
    for entry in try await storage.unsent() { try await next.enqueue(body(entry, shop.shopId)) }
    await recount()
    let online = !phone.offline
    Task { await next.setOnline(online) }
  }

  /// First on this phone, then to the shop. So a phone that dies now has lost nothing. Throws when this phone is full.
  public func post(_ entry: Entry) async throws {
    var entry = entry
    entry.shopId = shop?.shopId
    try await storage.keep(entry, life: life)
    mine = try await storage.mine()
    await recount()
    guard let outbox, let shop, link != .ended else { return }
    try await outbox.enqueue(body(entry, shop.shopId))
    await recount()
  }

  /// The guest's shop has never moved to another computer, so its place is still the first one. The contract has no call that says so.
  private static let firstPlace = 1
  private func body(_ entry: Entry, _ shopId: String) throws -> CloudJob {
    let what = Job.Entry(formId: entry.formId, formVersion: entry.formVersion, values: entry.send)
    return try CloudJob(Job(id: entry.id, deviceId: deviceId, shopId: shopId, placeVersion: Self.firstPlace, place: .cloud, ask: entry.row.map { .edit(what, $0) } ?? .add(what)))
  }

  private func recount() async {
    var all = (try? await storage.unsent().count) ?? 0
    var codes: [String: String] = [:]
    if let shop {
      all += (try? await storage.count(shop: shop.shopId)) ?? 0
      let refused = (try? await storage.failed(shop: shop.shopId)) ?? []
      codes = Dictionary(refused.compactMap { one in one.id.map { ($0, one.reason) } }) { _, b in b }
    }
    (waiting, phone.waiting, failed) = (all, all, codes)
  }

  /// An answer of the database about one job.
  private func took(_ job: JobInSnapshot) {
    answers[job.id] = Page.latest(answers[job.id], job)
    news(job)
  }

  /// Keeps the newest state beside the entry, with its time.
  private func news(_ job: JobInSnapshot) {
    guard let i = mine.firstIndex(where: { $0.id == job.id }) else { return }
    let newest = Page.latest(mine[i].last, job)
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
    return try await backend.findRecords(formId, query)
  }
  /// Reads one job from the database, for an entry that the machine did not list.
  public func read(_ id: String) async throws {
    guard let backend, shop != nil else { throw Misuse.noShop }
    let life = life
    let answer = try await backend.readJob(id)
    if life == self.life { took(answer) }
  }
  /// The person saw the other change and still wants their own. The record is read again, so that they answer the newest one.
  public func keepMine(_ entry: Entry) async throws -> String {
    guard let backend, let row = entry.row else { throw Misuse.noShop }
    let life = life
    guard let now = try await backend.findRecords(entry.formId, row.key).first(where: { same($0.key, row.key) }) else { throw Misuse.wrongAnswer }
    var next = entry
    (next.id, next.row, next.last, next.lastAt, next.noted, next.at) = (newNumber(), .init(key: now.key, rowVersion: now.rowVersion, seenHash: now.hash), nil, nil, nil, clock.now())
    let id = next.id
    return try await asked(next, life) { try await backend.keepMine(id, over: entry.id, rowVersion: now.rowVersion, seenHash: now.hash) }
  }
  public func previewUndo(_ id: String) async throws -> UndoPreview {
    guard let backend, let page else { throw Misuse.noShop }
    return try await backend.previewUndo(id, head: page.headRev)
  }
  public func undo(_ preview: UndoPreview, of entry: Entry) async throws -> String {
    guard let backend else { throw Misuse.noShop }
    var next = entry
    (next.id, next.kind, next.last, next.lastAt, next.noted, next.at) = (newNumber(), .undo, nil, nil, nil, clock.now())
    let id = next.id
    return try await asked(next, life) { try await backend.requestUndo(id, previewId: preview.previewId) }
  }
  private func asked(_ entry: Entry, _ life: Int, _ run: () async throws -> JobInSnapshot) async throws -> String {
    let answer = try await run()
    try await storage.remember(entry, life: life)
    mine = try await storage.mine()
    took(answer)
    return entry.id
  }

  // MARK: The phone itself

  /// Starts again after "lost", "busy", "closed" or the end of the shop.
  public func again() async {
    failures = 0
    if link == .ended { await openGuestShop() } else if shop != nil, outbox == nil { await start() } else { await open() }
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

  /// One job as we know it now. What the machine says goes before what the database once answered.
  public func job(_ id: String) -> JobInSnapshot? {
    if let said = page?.jobs[id] { return Page.latest(answers[id], said) }
    return answers[id]
  }

  /// The one thing to say about an entry. Only the live page and the database's own answers decide it.
  public func said(_ id: String) -> Said {
    var page = self.page ?? Page(shopId: shop?.shopId ?? "")
    for id in answers.keys { page.jobs[id] = job(id) }
    let status = says(page, id, phone), settled = job(id)?.state.isSettled == true
    if !settled, failed[id] != nil || (link == .ended && phone.waiting == 0) {
      return Said(status: Status(name: .dropped, offline: phone.offline, waiting: phone.waiting), why: link == .ended ? .ended : nil)
    }
    if status.name == .waiting_on_phone, !phone.offline { return Said(status: status, why: link) }
    if status.name == .machine_wait { return Said(status: status, why: link) }
    // Nobody can be asked now. What was known is shown with its time, and never as the present state.
    if [.refreshing, .offline, .idle].contains(status.name), let entry = mine.first(where: { $0.id == id }), let last = entry.last, let at = entry.lastAt {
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
}
