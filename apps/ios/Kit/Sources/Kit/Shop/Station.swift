// Everything the app knows about the old computer, in one place: the shop, the door, the open line and the entries
// that go out. It writes down what it hears and invents nothing. The same steps as apps/web/src/app/{line,now}.ts.
import CryptoKit
import Foundation
import Observation

/// Where the guest's shop is kept between two starts. The app uses the Keychain, because it holds a key.
@MainActor public protocol ShopKeeping {
  /// Two of them only while the phone goes from one shop into another. Storage.place says which one counts.
  /// It throws when it cannot be read now. That is never the same as nothing there: until the first unlock nobody can read it.
  func read() throws -> [KeptShop]
  func write(_ shops: [KeptShop]) throws
}
public struct KeptShop: Codable, Sendable, Equatable {
  public var shop: GuestShop
  /// True for somebody else's shop, by invitation. False for one that this phone opened for itself.
  public var joined: Bool
  public init(_ shop: GuestShop, joined: Bool) { (self.shop, self.joined) = (shop, joined) }
}
extension KeptPlace {
  init(_ kept: KeptShop) {
    // Nobody signs in on this phone yet, so the session is the person. The key itself never goes into the file.
    let person = Data(SHA256.hash(data: Data(kept.shop.guestCredential.utf8))).base64EncodedString()
    self.init(shopId: kept.shop.shopId, person: person, joined: kept.joined, endsAt: kept.shop.endsAt)
  }
}
/// One row of a search, with the shop where it was found. The same key is somebody else in another shop.
public struct Found: Sendable, Equatable, Identifiable {
  public let row: RecordRow, shopId: String
  /// The time of the phone in this shop when it was asked for. See Station.turn.
  let turn: Int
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
  @ObservationIgnored public var onNews: (JobInSnapshot, Date) -> Void = { _, _ in }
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
  /// Goes up with every sign-in and every shop. An answer from the session before is about somebody else, also in the same shop.
  @ObservationIgnored private var session = 0
  /// Goes up whenever this phone goes into a shop or out of one, when its shop is over, and when this person may see more or less than before.
  /// Everything that waited for an answer meanwhile belongs to the time before, so it looks here first and then does nothing.
  public private(set) var turn = 0
  /// What the door of this shop said last about the right to see. nil = it said nothing yet.
  @ObservationIgnored private var mayLook: Bool?
  /// May the shop's values stand there now? See Right. Whoever shows one of them asks here, and when this ends all of them go.
  public private(set) var mayShow = false
  @ObservationIgnored private var right = Right()
  @ObservationIgnored private var hides: Cancel?
  /// Every question and every line has a number, so that a no of the shop can say which of them began before it.
  @ObservationIgnored private var order = 0
  /// The number of the live line of now.
  @ObservationIgnored private var lineBegan = 0
  /// The records behind the entries of this phone, as the person opened them.
  @ObservationIgnored private var records: [String: RecordRow] = [:]
  /// Called at the moment when what came out of the book has to go, so that the form lets go of it too.
  @ObservationIgnored public var onLetGo: [@MainActor () -> Void] = []
  /// Called when the shop's values may stand there again.
  @ObservationIgnored public var onShow: [@MainActor () -> Void] = []
  /// The turn in which a start is under way.
  @ObservationIgnored private var starting: Int?
  @ObservationIgnored private var joins = 0
  /// "Take it back" and "keep mine" that are under way.
  @ObservationIgnored private var wishes: [String: Task<String, any Error>] = [:]
  @ObservationIgnored private var deleting = false
  /// What this phone kept could not be read. Until it can, nobody knows which shop is the phone's, so no other one is opened.
  @ObservationIgnored public private(set) var unread = false
  /// The preview of an undo that is not there yet.
  @ObservationIgnored private var undoing: UndoWait?
  /// Nothing goes out while the phone is offline, or while the person deletes everything.
  /// A shop that is over gets nothing more. What is left in it is for the person to decide.
  private var mayGoOut: Bool { !phone.offline && !deleting && link != .ended }
  /// The entry that the person looked at last. When the book changes it is asked about again.
  @ObservationIgnored private var looked: String?
  /// Questions that got no answer and are asked again after a while.
  @ObservationIgnored private var asking: [String: Cancel] = [:]
  /// Entries whose news nobody was told, because a new snapshot was needed at that moment.
  @ObservationIgnored private var withheld: Set<String> = []
  /// Heard, but this phone had no room to write it down. The next time the shop says it, it is tried again.
  @ObservationIgnored private var unwritten: Set<String> = []
  /// Saved entries of which the shop says that it does not know their number, with the picture and the version of that moment. Only a word
  /// from after the question brings Saved back.
  private var gone: [String: (picture: Int, version: Int)] = [:]
  /// Entries that are asked about again at the first picture, because what was known of them had to go.
  @ObservationIgnored private var again: Set<String> = []
  /// What waits until somebody looks again.
  @ObservationIgnored private var owed: (@MainActor () async -> Void)?
  /// The moment of the file that the lists show.
  @ObservationIgnored private var readAt = 0
  /// One change of shop at a time.
  @ObservationIgnored private var changing: Task<Void, Never>?
  @ObservationIgnored private var draftTurn = 0

  public init(storage: Storage, backend: Backend?, keeper: any ShopKeeping, device: Device, clock: Clock = .real, connect: @escaping (Door) -> any LiveSocket = { WebSocket($0) }) {
    (self.storage, self.backend, self.keeper, self.device, self.clock, self.connect) = (storage, backend, keeper, device, clock, connect)
    link = backend == nil ? .off : .resting
  }

  // MARK: The right to see

  private func began() -> Int {
    order += 1
    return order
  }
  private func confirm(_ began: Int, at: TimeInterval) {
    right.confirm(began, at: at)
    lookAtRight()
  }
  /// Shows or hides the shop's values, as it is now. A timer of a sleeping app comes too late, so whoever comes back to the screen calls this
  /// before anything is drawn.
  public func lookAtRight() {
    hides?()
    hides = nil
    let left = right.left(at: clock.steady())
    if left > 0 {
      hides = clock.later(left) { [weak self] in self?.lookAtRight() }
      guard !mayShow else { return }
      mayShow = true
      for run in onShow { run() }
    } else if mayShow { hide() }
  }
  /// The one place where the shop's values go. Versions, states, proofs and the person's own words stay.
  /// `line` = the live line is of the new rights already, so what it brought stays there.
  private func hide(line: Bool = false) {
    mayShow = false
    records = [:]
    page?.hide()
    if !line { live?.hide() }
    for i in mine.indices { mine[i].letGo() }
    for run in onLetGo { run() }
  }
  /// The old screen, while it may be shown.
  public var screen: ScreenState? { mayShow ? page?.screen : nil }
  /// The receipt of an entry, while it may be shown.
  public func receipt(_ id: String) -> ReceiptView? { mayShow ? job(id)?.receipt : nil }
  /// The shop said no to a question. What it gave goes at once, and what was asked before is from before the no.
  private func refused() {
    guard link != .ended else { return }
    turn += 1
    right.refuse(order)
    stopUndo()
    hide()
    live?.giveUp()
  }

  // MARK: The shop

  /// Reads what this phone kept, and goes on with the shop that still runs. When it cannot be read, nothing is changed and nothing is
  /// taken away, and the next call tries again.
  public func begin() async {
    guard shop == nil else { return }
    unread = true
    guard !storage.isStandIn else { return }
    do {
      let keys = try keeper.read()
      let place = try await storage.place()
      guard shop == nil else { return }
      unread = false
      // The app can end in the middle of a change. Then there is a key that belongs to no shop of this phone.
      func isKey(_ one: KeptShop) -> Bool { place?.isOf(KeptPlace(one)) == true }
      if !keys.allSatisfy(isKey) { try? keeper.write(keys.filter(isKey)) }
      guard let place else { return await reread() }
      turn += 1
      let kept = keys.first(where: isKey)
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
    } catch {
      onError(error)
      // Its entries are still shown as far as they can be read.
      if unread { await reread() }
    }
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
      let place = KeptPlace(next), old = (try? await storage.place()) ?? nil, other = old?.shopId == place.shopId && old?.isOf(place) == false, life = life, keys: [KeptShop]
      do { keys = try keeper.read() } catch {
        await backend?.end(next.shop)
        return .failure(error)
      }
      do {
        try keeper.write(keys.filter { !KeptPlace($0).isOf(place) } + [next])
        draftTurn += 1
        try await storage.move(to: place, losing: agreed, takesDraft: takesDraft, life: life, next: other ? life + 1 : nil, turn: draftTurn)
      } catch {
        // The old key is still there, so a write that fails here loses nothing. The next start takes the other one away.
        try? keeper.write(keys)
        if let shop { backend?.enter(shop) } else { backend?.leave() }
        await backend?.end(next.shop)
        return .failure(error)
      }
      // Everything is being deleted meanwhile. That takes this shop off the phone too.
      guard life == self.life, !deleting else { return .success(false) }
      if other { self.life += 1 }
      leave()
      (shop, joined) = (next.shop, next.joined)
      backend?.enter(next.shop)
      try? keeper.write([next])
      if let old, !old.isOf(place) { await onForget() }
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
        if unread {
          await begin()
          if unread { throw Misuse.unread }
          guard turn == self.turn else { return }
        }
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
      if let status = (error as? ServerError)?.status, Outcome.shopOver.contains(status), shop != nil { return end() }
      link = .lost
      failures += 1
      later(Times.wait(after: failures)) { [weak self] in await self?.start() }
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
    let next = Live(shopId: shop.shopId, known: known, seen: seen, clock: clock, words: words, door: { [weak self] in try await self?.door() ?? .old_pc }, connect: connect,
                    onWord: { [weak self] in self.map { $0.confirm($0.lineBegan, at: $0.clock.steady()) } }, onPage: { [weak self] in self?.heard($0) }, onDoor: { [weak self] in self?.answered($0) }, onError: { [weak self] in self?.onError($0) })
    live = next
    // A hidden app rings nobody. It does so when somebody looks.
    if seen { backend.wakeQuietly() } else { owed = { backend.wakeQuietly() } }
    await next.open()
  }

  private func remembered(_ shopId: String) -> Page {
    let marks = mine.filter { $0.shopId == shopId }.compactMap { entry in entry.mark.map { (entry.id, $0) } }
    let proofs = Proofs(shopId: shopId, rights: rights, marks: Dictionary(marks) { a, _ in a })
    return Page(proofs)
  }

  private func door() async throws -> DoorAnswer {
    let (turn, session) = (turn, session)
    lineBegan = began()
    do {
      let answer = try await backend!.door()
      if turn == self.turn { failures = 0 }
      return answer
    } catch {
      if turn == self.turn, session == self.session {
        // A slow failure from before the end does not open the shop again.
        let status = (error as? ServerError)?.status ?? 0
        if Outcome.shopOver.contains(status) { end() } else if link != .ended {
          if Outcome.isNo(status) { refused() }
          link = .lost
        }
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
    if case .aws(let door) = door {
      sees = door.sees == .everything
      if mayLook.map({ $0 != sees }) ?? !sees { otherRights() }
      mayLook = sees
    } else { sees = true }
    if link == .busy { later(20) { [weak self] in await self?.open() } }
  }

  /// The entries in the last picture that nobody could read, just as the line gave them.
  private var marks: [String: JobInSnapshot] = [:]

  private func heard(_ said: Page) {
    guard link != .ended else { return }
    // What was read under older rights can hold what this person may no longer see. So it goes before anything of this picture counts.
    let before = answers, raised = said.rights > rights
    if raised { raise(to: said.rights, line: true) }
    let seen = marks
    // Before a new picture an entry can stand in both lists: as the old picture had it, and as the line named it since.
    marks = said.jobs.filter { $1.unread != nil }.merging(said.early.filter { $1.unread != nil }) { $1 }
    let fresh = Set(marks.filter { seen[$0]?.unread != $1.unread }.keys)
    var next = said
    for (id, job) in said.jobs where job.dark { next.jobs[id]?.stateVersion = max(job.stateVersion, highest(id), answers[id]?.stateVersion ?? 0) }
    // What the database said before this counts no more. What it says from now on does.
    for id in fresh { answers[id] = nil }
    // A page that heard nothing yet has no power. Until its first picture nobody knows how the book stands, so every answer of the
    // database is only for the time being. An entry on its way goes on without a new book, so an answer about it counts until the next
    // picture. The entries that the picture leaves out, or knows less of, are asked about again.
    let first = page?.power == nil && next.power != nil, picture = first || page?.eventNo != next.eventNo
    // The machine and the database said two different things under one version. That is written down before the answer goes away.
    for (id, answer) in answers where next.jobs[id]?.stateVersion == answer.stateVersion {
      if next.weigh(answer, nil)?.torn == true { live?.weigh(answer, nil) }
    }
    let early = before.filter { (first || raised || picture && !$1.state.isSettled) && (next.jobs[$0]?.stateVersion ?? 0) < $1.stateVersion }.map(\.key)
    // A book that went to another version can have undone an entry, so an old answer of the database counts no more.
    // One that is older than a state the machine once named does not come back either.
    // Version 0 is the first one of a new book, so the head alone does not tell that there was a picture.
    answers = first || page?.headRev != next.headRev ? [:] : answers.filter { $1.stateVersion >= next.omitted[$0] ?? 0 && !(picture && !$1.state.isSettled) }
    page = next
    answers = Dictionary(uniqueKeysWithValues: answers.map { id, answer in (id, next.jobs[id].map { Self.now($0, answer) } ?? answer) })
    gone = gone.filter { id, then in next.jobs[id].map { $0.stateVersion <= then.version && next.eventNo <= then.picture } ?? true }
    // A phone that was full at the change still owes the number of the rights.
    if max(wiped, wiping) < rights { wipe() }
    for id in early where id != looked { askQuietly(id) }
    if let looked, before[looked] != nil || raised && line[looked] == nil, answers[looked] == nil, next.jobs[looked] == nil { askQuietly(looked) }
    if first {
      for id in again where next.jobs[id] == nil { askQuietly(id) }
      again = []
    }
    if next.screen != nil || !sees { askedAt = nil }
    for job in Array(next.jobs.values) + Array(next.early.values) where job.unread == nil || fresh.contains(job.id) { news(job) }
    mark()
    // Something that a full phone heard, and this picture leaves the entry out or knows less of it. There may be room again.
    for entry in mine where unwritten.contains(entry.id) && next.jobs[entry.id] == nil { catchUp(entry) }
    if !next.needSnapshot {
      link = .open
      for id in withheld { if let job = job(id) { tell(job) } }
    }
  }

  /// The shop of this visitor is gone. It stays remembered until the person opens another one, so that its entries are never without
  /// an owner. Nobody can be asked any more, so nothing that was known is said as the state of now.
  private func end() {
    live?.close()
    (link, askedAt) = (.ended, nil)
    right.end()
    letGo()
    let line = outbox
    Task {
      await line?.setOnline(false)
      await reread()
    }
  }

  /// Another right to see in the same shop. Everything is asked for again, and the entries on their way keep their numbers.
  private func otherRights() {
    again.formUnion(Set(answers.keys).union(page?.jobs.keys.map { $0 } ?? []).filter { id in mine.contains { $0.id == id } })
    if let looked { again.insert(looked) }
    live?.letGo(answers)
    letGo()
    Task { await reread() }
  }
  /// The rights of this person are others now, or the shop is over. `raised` = they went up, and the picture of now was made under the new
  /// ones, so that one stays.
  private func letGo(raised: Bool = false, line: Bool = false) {
    turn += 1
    right.refuse(order)
    if !raised { (page, answers, withheld) = (page?.emptied(answers), [:], []) }
    stopUndo()
    hide(line: line)
    wipe()
  }
  /// The one way to go on with something that was read before a wait. In between this person may have lost the right to see it, or the phone
  /// went into another shop, or the shop is over. Then nothing of it is written.
  private func since(_ turn: Int) throws {
    guard turn == self.turn, link != .ended else { throw Misuse.anotherShop }
  }

  private func leave() {
    for run in onLetGo { run() }
    stopUndo()
    turn += 1
    cancel?()
    live?.close()
    outbox?.close()
    backend?.leave()
    for stop in asking.values { stop() }
    asking = [:]
    (live, outbox, page, answers, failed, line, loose, looked, askedAt, withheld) = (nil, nil, nil, [:], [:], [:], [], nil, nil, [])
    (gone, owed, again, mayLook, rights, wiped, wiping) = ([:], nil, [], nil, 0, 0, 0)
    // The numbers go on, so nothing that began for the person before confirms anything for the next one.
    session += 1
    right = Right()
    right.refuse(order)
    (mayShow, records) = (false, [:])
    hides?()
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
    stopUndo()
    // An invitation that is still being answered is not wanted any more, and one that was just used is in the shop that is ended here.
    joins += 1
    await changing?.value
    // Nothing more goes out for a shop that is over.
    await outbox?.setOnline(false)
    // As long as there is a key, the server is asked. That the shop is over may be only what this phone thinks: its clock can be wrong,
    // and the server can have moved the time.
    var keys = try keeper.read()
    if let shop, !shop.guestCredential.isEmpty, !keys.contains(where: { $0.shop.guestCredential == shop.guestCredential }) { keys.append(KeptShop(shop, joined: joined)) }
    if let backend {
      for key in keys {
        do { try await backend.endGuest(key.shop, joined: key.joined) } catch let error as ServerError where Outcome.shopOver.contains(error.status) {
          // It was gone already, or it does not know this phone any more.
        } catch {
          let line = outbox
          Task { await line?.setOnline(mayGoOut) }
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
                      send: { [weak self] job in
                        do {
                          guard let self else { return try await backend.addJob(job) }
                          let said = try await inTime(job.job.id, in: shop.shopId) { try await backend.addJob(job) }
                          return try counts(said, in: shop.shopId)
                        } catch Unclear.damaged(let said) { try self?.keepFacts(said, in: shop.shopId); throw Unclear.damaged(said) } catch let error as Unclear where error == Self.late {
                          self?.askBesideLine(job.job.id, in: shop.shopId)
                          throw error
                        }
                      }, read: { [weak self] id, kind in
                        guard let self else { return try await backend.readJob(id, shopId: shop.shopId, kind: kind) }
                        return try await readNow(backend, id, shop.shopId, kind)
                      },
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
    remember(entry)
    try await storage.keep(entry, life: life, turn: draftTurn)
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
  /// Can this phone keep anything now? Asked before the person types, not only at Save.
  public func keeps() async -> Bool { (try? await storage.probe()) != nil }
  /// Never one from another shop.
  public func draft() async -> Draft? {
    guard let draft = try? await storage.draft(), draft.shopId == nil || draft.shopId == shop?.shopId else { return nil }
    return draft
  }
  private func remember(_ entry: Entry) {
    if mayShow, let record = entry.record, !record.isBare { records[entry.id] = record }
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
        entry.record = records[entry.id] ?? entry.record
        // What was heard a moment ago may still be on its way to the disk.
        guard let newer = before[entry.id], let mark = newer.mark, mark.version > entry.mark?.version ?? 0 || mark.version == entry.mark?.version && mark.torn && entry.mark?.torn == false else { return entry }
        entry.take(newer)
        // Or the phone had no room for it at that moment. Without it an old answer could count again after the next start.
        catchUp(newer)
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
    // Nobody can be asked any more, so it is only what was known, with its time.
    guard link != .ended else { return news(job) }
    guard job.stateVersion >= highest(job.id), var page = page ?? shop.map({ remembered($0.shopId) }), let now = page.weigh(job, answers[job.id]) else {
      // It is older than what is known, so it settles nothing.
      if self.job(job.id) == nil { askLater(job.id, after: Unclear.answer("Older than what is known")) }
      return
    }
    live?.weigh(job, answers[job.id])
    let job = now
    gone[job.id] = nil
    (self.page, answers[job.id]) = (page, job)
    news(job)
    mark()
  }
  /// Writes down which entries are proven now, so that a new connection, or a right that goes, does not take the word Saved away.
  private func mark() {
    guard page?.needSnapshot == false, link != .ended else { return }
    for i in mine.indices {
      guard case .now(let job) = known(mine[i].id) else { continue }
      let proven = job.state != .saved ? nil : mine[i].proven ?? mine[i].lastAt ?? clock.now(), id = mine[i].id
      if proven == mine[i].proven { continue }
      mine[i].proven = proven
      Task { do { try await storage.prove(id, proven) } catch { onError(error) } }
    }
  }
  /// The highest number of this person's rights in this shop that a picture or an answer ever named, also before the app was closed. Nothing
  /// that was said under a lower one counts. 0 = nobody named one yet.
  @ObservationIgnored private var rights = 0
  /// The same for the disk. It goes up only after the wipe worked.
  @ObservationIgnored private var wiped = 0
  /// The wipe that runs now.
  @ObservationIgnored private var wiping = 0
  /// The rights of this person went up, so what was read before can hold what they may no longer see.
  private func raise(to now: Int, line: Bool = false) {
    rights = now
    (page, answers) = (page?.raised(to: now), [:])
    live?.raise(to: now)
    letGo(raised: true, line: line)
    // The picture itself was made under the new ones. Every other line is given up.
    if line {
      lineBegan = began()
      confirm(lineBegan, at: clock.steady())
    }
  }
  /// The one gate for every answer of the database, before anything of it is shown or written. Under lower rights it does not count. Higher
  /// ones first take away what was read before.
  private func counts(_ job: JobInSnapshot, in shopId: String) throws -> JobInSnapshot {
    guard shopId == shop?.shopId else { return job }
    guard job.rights >= rights else { throw Unclear.answer("From before the rights of this person changed") }
    if job.rights > rights { raise(to: job.rights) }
    words.one(job.id)
    return job
  }
  /// An answer that came after a newer word. It gives nothing. Higher rights count all the same. A version that nobody named here is kept,
  /// without anything of its content, so nothing older can say Saved any more.
  private func late(_ job: JobInSnapshot, in shopId: String?) {
    guard shopId == shop?.shopId, link != .ended, job.rights >= rights else { return }
    if job.rights > rights { raise(to: job.rights) }
    let marks = [mine.first { $0.id == job.id }?.mark, page?.proofs.marks[job.id]].compactMap(\.self)
    guard marks.allSatisfy({ Proofs.speaksAgainst($0, job) }) else { return }
    words.one(job.id)
    var facts = job
    (facts.named, facts.unread) = (job.claim, UUID())
    (facts.reason, facts.receipt, facts.receiptTooLarge) = (nil, nil, nil)
    note(facts)
  }
  /// Keeps the version and the state, and nothing else.
  private func note(_ job: JobInSnapshot) {
    page?.note(job)
    live?.note(job)
    if let i = mine.firstIndex(where: { $0.id == job.id }) {
      mine[i].noted(job)
      // Saved without its receipt: the lock screen says that it is being checked.
      if var last = mine[i].last, last.state == .saved, self.job(job.id)?.state != .saved, withheld.insert(job.id).inserted {
        last.receipt = nil
        onNews(last, clock.now())
      }
    }
    Task { do { try await storage.noted(job) } catch { onError(error) } }
  }
  /// An answer whose receipt nobody can read stays unclear, but the version and the state that it names are kept.
  private func keepFacts(_ job: JobInSnapshot, in shopId: String) throws {
    guard shopId == shop?.shopId, link != .ended else { return }
    _ = try counts(job, in: shopId)
    note(job)
  }
  /// The shop says that it has no such job, and that counts. It ends the history of this number, and a Saved from before is an open question.
  private func ended(_ id: String) async {
    words.one(id)
    let own = mine.firstIndex { $0.id == id }
    // The list in memory can be a moment behind the file, and what was known last decides what can still be in the book.
    if let own, let word = page?.jobs[id] ?? answers[id] { mine[own].hear(word, at: clock.now()) }
    if own != nil { gone[id] = (page?.eventNo ?? 0, max(page?.jobs[id]?.stateVersion ?? 0, highest(id), answers[id]?.stateVersion ?? 0, gone[id]?.version ?? 0)) }
    answers[id] = nil
    page?.ended(id)
    live?.ended(id)
    if let own {
      mine[own].ended()
      // What the lock screen still says of it is not so any more.
      if let last = mine[own].last, last.state == .saved { onNews(Page.neither(last), clock.now()) }
    }
    do { try await storage.ended(id) } catch { onError(error) }
    await reread()
  }
  /// How many words about each entry were taken in, over every connection.
  private let words = WordCount()
  /// How a job stands now. An answer to a question from before the newest word about it says nothing, so the question goes out again.
  private func readNow(_ backend: Backend, _ id: String, _ shopId: String, _ kind: JobKind?) async throws -> JobInSnapshot {
    let session = session
    for _ in 0..<4 {
      let before = words.of(id), number = began(), asked = clock.steady()
      let said: JobInSnapshot
      do {
        said = try await backend.readJob(id, shopId: shopId, kind: kind)
        guard session == self.session else { throw Misuse.anotherShop }
      } catch let error as Unclear {
        guard session == self.session else { throw Misuse.anotherShop }
        if before != words.of(id) {
          if case .damaged(let job) = error { late(job, in: shopId) }
          continue
        }
        if case .damaged(let job) = error { try keepFacts(job, in: shopId) }
        if error == .noSuchJob, shopId == shop?.shopId, link != .ended { await ended(id) }
        throw error
      } catch {
        if session == self.session { heardNo(error) }
        throw error
      }
      if before == words.of(id) {
        let now = try counts(said, in: shopId)
        if shopId == shop?.shopId { confirm(number, at: asked) }
        return now
      }
      late(said, in: shopId)
    }
    throw Unclear.answer("New words come too fast")
  }
  /// A newer word about the entry came while the call was on its way, so what the answer says of the entry is worth nothing.
  private static let late = Unclear.answer("A newer word came first")
  /// The answer to a call that sends something for an entry. When a newer word about the entry came first it says nothing, and the caller asks
  /// how the entry stands. A clear no goes through: it is about the call and not about the entry.
  private func inTime(_ id: String, in shopId: String?, _ send: () async throws -> JobInSnapshot) async throws -> JobInSnapshot {
    let before = words.now()
    func isLate(_ said: JobInSnapshot) -> Bool {
      guard [id, said.id].contains(where: { before($0) != words.of($0) }) else { return false }
      late(said, in: shopId)
      return true
    }
    do {
      let said = try await send()
      if isLate(said) { throw Self.late }
      return said
    } catch Unclear.damaged(let said) { throw isLate(said) ? Self.late : .damaged(said) }
  }
  /// A newer word can have taken an entry out of the line already, and then the line asks nobody about it any more.
  private func askBesideLine(_ id: String, in shopId: String) {
    Task {
      await reread()
      if shopId == shop?.shopId, line[id] == nil { askQuietly(id) }
    }
  }
  /// The one gate after every wait, for somebody who goes on with an entry. It gives the entry as this phone keeps it now. nil = the shop said
  /// something else about it meanwhile, for example that it was saved, so what the person wanted is not what they would want now.
  func still(_ entry: Entry, since turn: Int) throws -> Entry? {
    try since(turn)
    guard let now = mine.first(where: { $0.id == entry.id }), now.last?.stateVersion == entry.last?.stateVersion, now.last?.state == entry.last?.state else { return nil }
    return now
  }
  private func wipe() {
    let (turn, rights, shop) = (turn, rights, shop?.shopId)
    wiping = rights
    Task {
      do {
        if let shop, rights > 0 { try await storage.raise(shop: shop, to: rights) }
        if turn == self.turn { wiped = max(wiped, rights) }
      } catch { onError(error) }
      if turn == self.turn, wiping == rights { wiping = 0 }
      // The list can have been read a moment before.
      await reread()
    }
  }
  /// What counts of the word of the machine and that of the database. An answer that is still there beside a word that nobody could read came later.
  private static func now(_ said: JobInSnapshot, _ answer: JobInSnapshot?) -> JobInSnapshot {
    if said.unread != nil, let answer { return Page.latest(said, answer) }
    return Page.latest(answer, said)
  }
  /// The highest version of a job that this phone ever heard of, also when nothing says so any more.
  private func highest(_ id: String) -> Int { max(page?.omitted[id] ?? 0, page?.proofs.version(id) ?? 0, mine.first { $0.id == id }?.mark?.version ?? 0) }

  /// Keeps the newest state beside the entry, with its time.
  private func news(_ job: JobInSnapshot) {
    // The list in memory can be a moment behind the file. Whether the entry is ours is then for the file to say.
    guard let i = mine.firstIndex(where: { $0.id == job.id }) else { return write(job, clock.now()) }
    let before = mine[i].last, at = clock.now()
    mine[i].hear(job, at: at)
    guard let newest = mine[i].last else { return }
    if newest == before {
      if unwritten.contains(job.id) { catchUp(mine[i]) }
      if withheld.contains(job.id) { tell(newest) }
      return
    }
    write(job, at)
    tell(newest)
  }
  private func catchUp(_ entry: Entry) {
    Task { do { try await storage.catchUp(entry); unwritten.remove(entry.id) } catch { unwritten.insert(entry.id); onError(error) } }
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
    // The list keeps no receipt, and without one the lock screen says that the entry is being checked.
    let entry = mine.first { $0.id == job.id }
    onNews(job.state == .saved ? self.job(job.id) ?? job : job, entry?.proven ?? entry?.lastAt ?? clock.now())
  }

  public func note(_ noted: Entry.Noted, on id: String) async throws {
    try await storage.note(noted, on: id)
    await reread()
    live?.send(.need_snapshot)
  }

  // MARK: Asking

  public func find(_ formId: String, _ query: String) async throws -> [Found] {
    guard let backend, let shop else { throw Misuse.noShop }
    let (turn, session) = (turn, session), rows: [RecordRow]
    do { rows = try await backend.findRecords(formId, query) } catch {
      if session == self.session { heardNo(error) }
      throw error
    }
    try since(turn)
    return rows.map { Found(row: $0, shopId: shop.shopId, turn: turn) }
  }
  /// May this row still be shown? What was found in one shop is somebody else in another, and what was found before this person's rights
  /// changed can hold what they may no longer see.
  public func shows(_ found: Found) -> Bool { mayShow && found.shopId == shop?.shopId && found.turn == turn }
  /// What a no to a question about the book means: the session is over, or this person may not see it now.
  private func heardNo(_ error: any Error) {
    guard link != .ended, let status = (error as? ServerError)?.status else { return }
    if Outcome.shopOver.contains(status) { end() } else if Outcome.isNo(status) { refused() }
  }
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
    var turn = turn
    let (at, session) = (shop?.shopId, session)
    // The book can change while the answer is on its way. Then the answer may be about the time before, and it is asked for again.
    for _ in 0..<4 {
      let before = words.of(id), number = began(), asked = clock.steady()
      let (head, seen) = (page?.headRev, page?.power != nil)
      var answer: JobInSnapshot
      do { answer = try await backend.readJob(id, kind: mine.first { $0.id == id }?.kind) } catch Unclear.noSuchJob {
        guard turn == self.turn else {
          guard session == self.session, link != .ended else { return }
          turn = self.turn
          continue
        }
        // Something was said about it while the question was on its way. That counts more, and the shop is asked again.
        if before != words.of(id) { continue }
        await ended(id)
        throw Unclear.noSuchJob
      } catch Unclear.damaged(let said) {
        guard let at, session == self.session, link != .ended else { return }
        if turn != self.turn || before != words.of(id) {
          late(said, in: at)
          turn = self.turn
          continue
        }
        try keepFacts(said, in: at)
        throw Unclear.damaged(said)
      } catch {
        if session == self.session { heardNo(error) }
        throw error
      }
      // It is an answer for somebody who could see something else. The number stays, and the question goes out again.
      if turn != self.turn, session == self.session, link != .ended, let at {
        late(answer, in: at)
        turn = self.turn
        continue
      }
      guard turn == self.turn, let at else { return }
      // It was asked before the newest word about this entry came in, so it gives nothing.
      if before != words.of(id) {
        late(answer, in: at)
        turn = self.turn
        continue
      }
      // A late one from before the rights changed. The next one is of now.
      do { answer = try counts(answer, in: at) } catch { continue }
      confirm(number, at: asked)
      turn = self.turn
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
    // One that still waits on this phone goes out under its own number. The shop cannot know it yet, and that would mean nothing.
    guard backend != nil, shop != nil, link != .ended, line[id] == nil, !loose.contains(id) else { throw Misuse.noShop }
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
  /// The record of a conflict as it stands in the book now, for the person to see beside their own words.
  public func theirs(_ entry: Entry) async throws -> RecordRow {
    guard let row = entry.row, entry.shopId == shop?.shopId, link != .ended else { throw Misuse.noShop }
    let now = try await again(entry.formId, row)
    // The old program gives a number again when its customer was deleted. Then this is somebody else, and the words were never meant for them.
    // Without its old boxes nobody can tell that here. Then the person sees every box of it, so they can.
    guard let before = entry.record, before.isBare ? now.rowVersion >= before.rowVersion : now.goesOn(before, Form.of(entry)) else { throw Misuse.anotherRecord }
    return now
  }
  /// The person saw the other change and still wants their own. What goes out is the version that stood on the screen, never a newer one.
  /// When there is a newer one the shop says that, and the person is asked again.
  public func keepMine(_ entry: Entry, over theirs: RecordRow) async throws -> String {
    let turn = turn
    return try await once("keep " + entry.id) { try await self.keep(entry, theirs, turn) }
  }
  private func keep(_ entry: Entry, _ now: RecordRow, _ turn: Int) async throws -> String {
    guard let backend, let row = entry.row, entry.shopId == shop?.shopId else { throw Misuse.noShop }
    guard same(now.key, row.key) else { throw Misuse.anotherRecord }
    if let first = try await askedBefore(.edit, entry.id) { return first }
    guard var next = try still(entry, since: turn) else { throw Misuse.oldPreview }
    next.begin(as: number(for: "keep", entry.id, String(now.rowVersion), now.hash), .edit, at: clock.now())
    (next.record, next.row, next.over, next.replaces, next.kin, next.heirs) = (now, .init(now), entry.id, nil, nil, nil)
    let id = next.id
    return try await asked(next, turn) { try await backend.keepMine(id, over: entry.id, rowVersion: now.rowVersion, seenHash: now.hash) }
  }
  /// What would go. A machine has to make it, so this waits and asks again, at most two minutes. nil = it was stopped: by the person, or
  /// because the shop is another one or over.
  public func previewUndo(_ id: String) async throws -> UndoPreview? {
    if let undoing, undoing.id == id { return try await undoing.value() }
    guard let backend, page != nil, link != .ended, !deleting else { throw Misuse.noShop }
    stopUndo()
    let wait = UndoWait(id, clock: clock, ask: { [weak self] in
      // The book as this phone knows it now. It can have moved since the last question.
      guard let self, let page else { return nil }
      // A new picture is on its way. The head of the old one brings nothing, so the next question waits for it. Without a line the old
      // head is the best that there is.
      if page.needSnapshot, page.seq > 0 { throw ServerError(status: 409, word: .book_moved) }
      let found = try await backend.previewUndo(id, head: page.headRev)
      // One for a book that has moved meanwhile, or that shows nothing, is not one to ask the person about.
      if let found, !isOfNow(found) || !mayShow { throw ServerError(status: 409, word: .book_moved) }
      // It names another record than the saved entry. That one is never shown, and never taken back.
      if let found, let receipt = job(id)?.receipt, !found.takes(receipt) { throw UndoTrouble.cannot }
      return found
    }, ring: { backend.wakeQuietly() })
    undoing = wait
    defer { if undoing === wait { undoing = nil } }
    wait.look(seen)
    return try await wait.value()
  }
  /// The person wants no undo any more, or has left the entry. An answer that is still on its way changes nothing.
  public func stopUndo() {
    undoing?.end(.success(nil))
    undoing = nil
  }
  /// Is it still about the book of now, and is there something to see in it?
  private func isOfNow(_ preview: UndoPreview) -> Bool {
    guard let ends = moment(preview.endsAt), ends > clock.now(), preview.showsARow else { return false }
    return page?.headRev == preview.expectedHead
  }
  /// The person said yes to exactly this preview. When it does not stand any more it throws Misuse.oldPreview, and nothing went out.
  public func undo(_ preview: UndoPreview, of entry: Entry) async throws -> String {
    let turn = turn
    return try await once("undo " + entry.id) { try await self.takeBack(preview, entry, turn) }
  }
  private func takeBack(_ preview: UndoPreview, _ entry: Entry, _ turn: Int) async throws -> String {
    guard let backend, entry.shopId == shop?.shopId else { throw Misuse.noShop }
    guard preview.targetJobId == entry.id else { throw Misuse.oldPreview }
    if let first = try await askedBefore(.undo, entry.id) { return first }
    // Asked last, because the book can move while the shop answers.
    guard link != .ended, entry.shopId == shop?.shopId, page?.needSnapshot == false, isOfNow(preview), let receipt = job(entry.id)?.receipt, preview.takes(receipt), var next = try still(entry, since: turn) else { throw Misuse.oldPreview }
    next.begin(as: number(for: "undo", preview.previewId), .undo, at: clock.now())
    (next.over, next.goneRow) = (entry.id, receipt.changedRowKey)
    (next.replaces, next.kin, next.heirs, next.record) = (nil, nil, nil, nil)
    let id = next.id
    do { return try await asked(next, turn) { try await backend.requestUndo(id, previewId: preview.previewId) } } catch let error as ServerError {
      // The shop says why. Either a new preview can stand, or nothing can take this entry back.
      guard let word = error.word else { throw error }
      if word.isFinal { throw UndoTrouble.cannot }
      throw Misuse.oldPreview
    }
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
  /// `began` = the turn when the person said it, before the shop was asked anything.
  private func asked(_ entry: Entry, _ began: Int, _ run: () async throws -> JobInSnapshot) async throws -> String {
    var turn = began
    try since(turn)
    let life = life, before = mine.contains { $0.id == entry.id }
    // Written down first: when the answer gets lost, the shop may have taken it, and the phone still knows its number.
    remember(entry)
    try await storage.remember(entry, life: life)
    await reread()
    do { try since(turn) } catch {
      // Nothing went out, so there is nothing to remember.
      if !before, life == self.life { try? await storage.drop(entry.id); await reread() }
      throw error
    }
    do {
      var answer: JobInSnapshot
      do { answer = try await inTime(entry.id, in: entry.shopId, run) } catch let error as Unclear where error == Self.late {
        // Somebody said something newer of it meanwhile. That stands while the shop is asked.
        guard life == self.life else { throw Misuse.anotherShop }
        askQuietly(entry.id)
        return entry.id
      }
      if turn == self.turn, let at = entry.shopId {
        answer = try counts(answer, in: at)
        turn = self.turn
      }
      guard turn == self.turn else {
        // The same shop, and another right to see. The number stays, and the shop is asked about it.
        guard entry.shopId == shop?.shopId, link != .ended else { throw Misuse.anotherShop }
        askQuietly(entry.id)
        return entry.id
      }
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

  /// The app is not on the screen, and the server answers again. So there is a way to it, whatever the phone said about its signal
  /// before it slept. One round for everything that waits.
  public func sendWaiting() async {
    guard !deleting, link != .ended else { return }
    let turn = turn
    await outbox?.setOnline(true)
    guard let backend, let left = try? await outbox?.count(), left > 0, turn == self.turn, link != .ended else { return }
    // Something is left. When the shop is over, no wake helps it, and only the door knows that for sure.
    do { _ = try await backend.door() } catch let error as ServerError where Outcome.shopOver.contains(error.status) {
      if turn == self.turn { end() }
    } catch { }
  }
  /// The app is on the screen again, so the line goes on.
  public func sendAgain() async { await outbox?.setOnline(mayGoOut) }
  /// Is there something that goes out without the person, when there is a way to the server?
  public var sendsLater: Bool { outbox != nil && unanswered > 0 && link != .ended }

  /// Is the app on the screen?
  public func look(_ now: Bool) async {
    seen = now
    if now { lookAtRight() }
    // First the book of now, and only then the question what would go from it.
    if !now { undoing?.look(false) }
    if now, let run = owed {
      owed = nil
      await run()
    }
    await live?.look(now)
    undoing?.look(seen)
  }

  private func later(_ seconds: TimeInterval, _ run: @escaping @MainActor () async -> Void) {
    cancel?()
    owed = nil
    cancel = clock.later(seconds) { [weak self] in
      guard let self else { return }
      if seen { await run() } else { owed = run }
    }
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
    // What this shop says under the same number is about its own entry, never about one of another shop.
    if let of = entry?.shopId, of != shop?.shopId { return entry?.last.map { .before($0, entry?.lastAt ?? clock.now()) } ?? .nothing }
    if let live = live(id), live.stateVersion >= highest(id) {
      // Two different things were said under this version, perhaps before the app was closed. Only a higher one can settle it.
      if [entry?.mark, page?.proofs.marks[id]].contains(where: { $0?.torn == true && $0?.version == live.stateVersion }) { return .now(Page.neither(live)) }
      let job = live.believed(for: entry)
      let open = live.state == .saved && live.proof(for: entry) == .open
      // A book that this phone has not seen can have undone it.
      if open || job.state == .saved && (page?.needSnapshot != false || link == .ended || gone[id] != nil) { return .before(job, entry?.lastAt ?? clock.now()) }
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
    // Nobody can read what this phone kept of it, so there is nothing that an answer could be compared with.
    if let entry, entry.formId.isEmpty { return say(.unsure) }
    // It was saved once, and now the shop does not know its number. Nobody can say what is in the book.
    if gone[id] != nil, (job ?? before?.0)?.state == .saved { return say(.unsure, asks: !over) }
    if !settled, failed[id] != nil { return say(.dropped) }
    if !settled, job == nil, before == nil, entry != nil, line[id] == nil, !loose.contains(id) { return say(.unsure, asks: !over, sent: true) } // asked for, and the answer got lost
    if !settled, over {
      // An entry that went out can stand in the file, also when nobody can be asked any more.
      if job != nil || before != nil || went { return say(.unsure) }
      if line[id] != nil || entry?.shopId != nil { return say(.dropped) }
    }
    // It went out and no answer came. While that answer can still come there is nothing for the person to do.
    if !settled, job == nil, before == nil, went, phone.machine != .old_app { return say(.unsure, asks: line[id] != .sent, sent: true) }
    // What was proven stays what it is while only the connection is new, the phone is offline or the shop is over. The line speaks for itself.
    // A word that got lost is something else: it can have said anything.
    if let job, job.state.isSettled, !page.needSnapshot {
      var open = page
      open.power = .on
      let status = says(open, id, PhoneState(machine: .aws))
      if status.name != .refreshing { return Said(status: Status(name: status.name, offline: phone.offline, waiting: phone.waiting, line: status.line), why: nil) }
    }
    if let before, before.0.state == .saved ? entry?.proven != nil : before.0.state == .undone, over || highest(id) <= before.0.stateVersion && page.needSnapshot && !page.doubt {
      return Said(status: Status(name: before.0.state == .saved ? .saved : .undone, offline: phone.offline, waiting: phone.waiting), why: link, known: .init(state: before.0.state, at: entry?.proven ?? before.1, kind: before.0.kind))
    }
    let status = says(page, id, phone)
    if let before, over || [.refreshing, .offline, .idle].contains(status.name) {
      // What was known is shown with its time, and never as the present state.
      return Said(status: Status(name: status.name == .offline ? .offline : .refreshing, offline: phone.offline, waiting: phone.waiting), why: link, known: .init(state: before.0.state, at: before.1, kind: before.0.kind))
    }
    if status.name == .waiting_on_phone, !phone.offline { return Said(status: status, why: link) }
    if status.name == .machine_wait { return Said(status: status, why: link) }
    return Said(status: status, why: nil)
  }
}

public struct Said: Sendable, Equatable {
  public struct Known: Sendable, Equatable { public var state: JobState, at: Date, kind = JobKind.add }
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
