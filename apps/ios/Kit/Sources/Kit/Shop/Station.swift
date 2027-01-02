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
  /// The number of the person's rights that was known then. 0 = nobody had named one.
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
  /// What the machine said, apart from what the entries are. Nothing until the shop is open.
  public private(set) var page: Page?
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
  /// Called whenever something else is to be said about an entry outside of the app.
  @ObservationIgnored public var onNews: (TypingState) -> Void = { _ in }
  /// Called when a shop is left or everything is deleted, after nothing new can come from it: the lock screen and the files of the
  /// background send forget it too.
  @ObservationIgnored public var onForget: () async -> Void = {}

  @ObservationIgnored public let storage: Storage
  @ObservationIgnored public let backend: Backend?
  @ObservationIgnored private let keeper: any ShopKeeping
  @ObservationIgnored let clock: Clock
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
  @ObservationIgnored private var hides: Cancel?
  /// What is known of the entries of this shop, what may be said of them, and when the shop is asked.
  public private(set) var book = Book(shopId: "")
  /// Who waits for an answer about an entry, the first one first.
  @ObservationIgnored var waiters: [(id: String, answer: CheckedContinuation<JobInSnapshot, any Error>)] = []
  /// Looks again when a question is due.
  @ObservationIgnored private var looks: Cancel?
  /// The entry on the screen, the rows of an open list, and the entry of a notice.
  @ObservationIgnored private var opened: String?
  @ObservationIgnored private var rows: Set<String> = []
  @ObservationIgnored public var noticed: String?
  /// Wishes that are being sent.
  @ObservationIgnored private var sending: Set<String> = []
  /// What was said of each entry outside of the app.
  @ObservationIgnored private var told: [String: TypingState] = [:]
  /// What was written of the book last, and the write that runs.
  @ObservationIgnored private var writing: Task<Void, Never>?
  @ObservationIgnored private var written: [String: Int] = [:]
  /// The shop itself is over, so nobody can ever be asked about its entries. False = only this session is.
  public private(set) var shopIsOver = false
  /// The records behind the entries of this phone, as the person opened them.
  @ObservationIgnored private var records: [String: RecordRow] = [:]
  /// Called at the moment when what came out of the book has to go, so that the form lets go of it too.
  @ObservationIgnored public var onLetGo: [@MainActor () -> Void] = []
  /// Called when it is known which shop is the phone's, and before anybody is asked. What was being written comes back now.
  @ObservationIgnored public var onRead: @MainActor () async -> Void = {}
  /// Called when the shop's values may stand there again.
  @ObservationIgnored public var onShow: [@MainActor () -> Void] = []
  /// Called when the book of the shop is another one than before.
  @ObservationIgnored var onBook: [@MainActor () -> Void] = []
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
  /// Heard, but this phone had no room to write it down. The next time the shop says it, it is tried again.
  @ObservationIgnored private var unwritten: Set<String> = []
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
    // Only the wakes of the session of now come here. A 401 or a 410 says the same there as everywhere.
    backend?.onWakeError = { [weak self] error in
      guard let self, let status = (error as? ServerError)?.status, Outcome.shopOver.contains(status) else { return }
      end(status)
    }
  }

  // MARK: The right to see

  /// Shows or hides the shop's values, as it is now. A timer of a sleeping app comes too late, so whoever comes back to the screen calls this
  /// before anything is drawn.
  public func lookAtRight() {
    hides?()
    hides = nil
    let left = book.right.left(at: clock.steady())
    if left > 0 {
      hides = clock.later(left) { [weak self] in self?.lookAtRight() }
      guard !mayShow else { return }
      mayShow = true
      // An answer to something else brings the values back. The line itself still stands at the no of the door.
      if link != .lost { saysNo = false }
      for run in onShow { run() }
    } else if mayShow { hide() }
  }
  /// The one place where the shop's values go. Versions, states, proofs and the person's own words stay.
  /// `line` = the live line is of the new rights already, so what it brought stays there.
  private func hide() {
    mayShow = false
    records = [:]
    page?.hide()
    live?.hide()
    for i in mine.indices { mine[i].letGo() }
    for run in onLetGo { run() }
  }
  /// The last word about the right to see was a no, so the line is not lost. The shop says that this person may not see it.
  public private(set) var saysNo = false
  /// Is the line open? Its first picture came, and it did not end since then.
  public var hasLine: Bool { book.line == .open }
  /// The old screen, while it may be shown.
  public var screen: ScreenState? { mayShow ? page?.screen : nil }
  /// Is there an old screen that can still come? Its place is kept free before the first picture, also while the line is lost.
  public var awaitsScreen: Bool { sees && ![.off, .ended, .closed, .old].contains(link) }
  /// The receipt of an entry, while it may be shown.
  public func receipt(_ id: String) -> ReceiptView? { mayShow ? book.receipt(id) : nil }
  /// Why the shop refused it, in its own words.
  public func reason(_ id: String) -> String? { mayShow ? book.reason(id) : nil }
  /// The box that the machine types into at this moment, and the job it is for.
  public var boxNow: (jobId: String, key: String)? {
    guard let page, !page.needSnapshot else { return nil }
    for (job, key) in page.latestBox where book.word(job) == .state(.typing) && page.boxes[job]?[key] == .started { return (job, key) }
    return nil
  }
  /// The shop said no to a question. What it gave goes at once, and what was asked before is from before the no.
  private func refused() {
    guard link != .ended else { return }
    turn += 1
    book.refused()
    stopUndo()
    hide()
    saysNo = true
    live?.giveUp()
  }

  // MARK: The shop

  /// Reads what this phone kept, and goes on with the shop that still runs. When it cannot be read, nothing is changed and nothing is
  /// taken away, and the next call tries again.
  public func begin() async {
    guard shop == nil else { return }
    unread = true
    guard !storage.isStandIn else { return await onRead() }
    do {
      let keys = try keeper.read()
      let place = try await storage.place()
      guard shop == nil else { return }
      unread = false
      // The app can end in the middle of a change. Then there is a key that belongs to no shop of this phone.
      func isKey(_ one: KeptShop) -> Bool { place?.isOf(KeptPlace(one)) == true }
      if !keys.allSatisfy(isKey) { try? keeper.write(keys.filter(isKey)) }
      guard let place else {
        await reread()
        return await onRead()
      }
      turn += 1
      let kept = keys.first(where: isKey)
      // Without its key this phone cannot ask the shop anything any more. Its entries still belong to it.
      (shop, joined) = (kept?.shop ?? GuestShop(shopId: place.shopId, guestCredential: "", endsAt: place.endsAt), place.joined)
      book = Book(shopId: place.shopId, after: book.order)
      await reread()
      await onRead()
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
      book = Book(shopId: next.shop.shopId, after: book.order)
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
    let (turn, session) = (turn, session)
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
      // A no or other rights in the meantime are no reason to stay without a line, unless somebody else opened one.
      guard session == self.session, turn == self.turn || live == nil, link != .ended else { return }
      await open()
    } catch {
      guard session == self.session, turn == self.turn || shop != nil && live == nil, link != .ended else { return }
      onError(error)
      if let status = (error as? ServerError)?.status, Outcome.shopOver.contains(status), shop != nil { return end(status) }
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
    let known = page?.reconnected() ?? Page(shopId: shop.shopId, rights: book.rights)
    page = known
    let next = Live(shopId: shop.shopId, known: known, seen: seen, clock: clock, door: { [weak self] in try await self?.door() ?? .old_pc }, connect: connect,
                    onWord: { [weak self] in self?.heard($0) }, onPage: { [weak self] in self?.heard($0) }, onDoor: { [weak self] in self?.answered($0) }, onError: { [weak self] in self?.onError($0) })
    live = next
    // A hidden app rings nobody. It does so when somebody looks.
    if seen { backend.wakeQuietly() } else { owed = { backend.wakeQuietly() } }
    await next.open()
  }

  private func door() async throws -> DoorAnswer {
    let (turn, session) = (turn, session)
    do {
      let answer = try await backend!.door()
      if turn == self.turn { failures = 0 }
      return answer
    } catch {
      if session == self.session {
        // A no counts also when it is late. A slow failure from before the last no says nothing about the line of now.
        let isLate = turn != self.turn, isNo = (error as? ServerError)?.isNo == true
        heardNo(error)
        if !isLate, link != .ended { (link, saysNo) = (.lost, isNo) }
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
      if mayLook.map({ $0 != sees }) ?? !sees { otherRights(line: true) }
      mayLook = sees
    } else { sees = true }
    if link == .busy { later(20) { [weak self] in await self?.open() } }
  }

  private func heard(_ next: Page) {
    guard link != .ended else { return }
    let moved = next.headRev != page?.headRev
    page = next
    if next.screen != nil || !sees { askedAt = nil }
    if !next.needSnapshot { (link, saysNo) = (.open, false) }
    if moved { for run in onBook { run() } }
  }
  private func heard(_ word: LineWord) {
    guard link != .ended else { return }
    let (time, date) = (clock.steady(), clock.now())
    switch word {
    case .knocks: book.knocks()
    case .opens:
      pictures = [lives]
      book.lineOpens()
    case .asks: pictures.append(lives)
    case .ends: book.lineEnds()
    case .lost: book.lost()
    case .job(let job): book.hint(job, time, date)
    case .speaks: book.speaks(time)
    case .picture(let jobs, let rights):
      // What was read under older rights can hold what this person may no longer see, so it goes before this picture counts.
      if book.rights > 0, rights > book.rights { otherRights(rights, line: true) }
      let before = pictures.isEmpty ? lives : pictures.removeFirst(), old = Set(jobs.map(\.id).filter { lost.contains($0) && lives[$0] != before[$0] })
      book.picture(jobs, before: old, rights: rights, time, date)
      for id in old { had(id) }
    }
    settle()
  }

  /// The shop of this visitor is gone. It stays remembered until the person opens another one, so that its entries are never without
  /// an owner. Nobody can be asked any more, so nothing that was known is said as the state of now.
  /// A 401 says that only this session is over. The shop can go on for the same person.
  private func end(_ status: Int = 410) {
    guard link != .ended else { return }
    live?.close()
    (link, askedAt, shopIsOver) = (.ended, nil, status != 401)
    turn += 1
    book.ends()
    page?.quiet()
    stopUndo()
    hide()
    nobodyAnswers()
    settle()
    let line = outbox
    Task {
      await line?.setOnline(false)
      await reread()
    }
  }

  /// The rights of this person are others now. `now` = their number, when somebody named it. `line` = the line of now is of the new ones
  /// already, so it stays. Every other line is given up. The entries on their way keep their numbers.
  private func otherRights(_ now: Int? = nil, line: Bool) {
    turn += 1
    book.newRights(now ?? book.rights)
    stopUndo()
    hide()
    sameRights()
    if !line { live?.giveUp() }
    keepRights()
  }
  /// The one place that tells the page and the line what the book knows, also for the first number that anybody names. So no picture under
  /// lower rights counts, wherever the higher number came from.
  private func sameRights() {
    page = page?.raised(to: book.rights)
    live?.raise(to: book.rights)
  }
  /// The one way to go on with something that was read before a wait. In between this person may have lost the right to see it, or the phone
  /// went into another shop, or the shop is over. Then nothing of it is written.
  private func since(_ turn: Int) throws {
    guard turn == self.turn, link != .ended else { throw Misuse.anotherShop }
  }

  private func leave() {
    for run in onLetGo { run() }
    stopUndo()
    nobodyAnswers()
    turn += 1
    cancel?()
    live?.close()
    outbox?.close()
    backend?.leave()
    (live, outbox, page, failed, line, loose, askedAt) = (nil, nil, nil, [:], [:], [], nil)
    (owed, mayLook, wiped, wiping, told, written, unwritten, sending) = (nil, nil, 0, 0, [:], [:], [], [])
    // The numbers go on, so nothing that began for the person before confirms anything for the next one.
    session += 1
    book = Book(shopId: "", after: book.order)
    (mayShow, saysNo, records, shopIsOver) = (false, false, [:], false)
    hides?()
    looks?()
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
    backend?.signIn?.end()
    await onForget()
    await reread()
  }

  // MARK: Entries

  /// Not private, so that a test can open the line a second time while an answer is on its way.
  func openEntries() async throws {
    guard let shop, let backend else { return }
    let session = session
    outbox?.close()
    let next = Outbox(storage, shopId: shop.shopId, life: life, online: false, now: clock.now, later: clock.later,
                      send: { [weak self] job in
                        guard let self else { return try await backend.addJob(job) }
                        // A forgotten one goes only when the person says so. The disk may still be busy with taking it out of this line.
                        // Looked at in the moment in which it goes: an old answer can have come since this line took it.
                        guard session == self.session else { throw Misuse.closed }
                        return try await send {
                          guard !self.isForgotten(job.job.id) else { throw Misuse.closed }
                          self.sentNow.insert(job.job.id)
                          return try await backend.addJob(job)
                        }
                      }, read: { [weak self] id, _ in
                        guard let self, session == self.session else { throw Misuse.closed }
                        if !sentNow.contains(id) { book.wentOutBefore(id) }
                        return try await question(id)
                      },
                      onChange: { [weak self] _, _ in Task { await self?.reread() } }, onError: { [weak self] in self?.onError($0) })
    outbox = next
    try await intoLine(next, shop.shopId)
    guard next === outbox else { return }
    await reread()
    // Looked up when it runs. The phone can go offline before that, or everything is being deleted.
    Task { await next.setOnline(mayGoOut) }
  }

  /// Entries that did not reach the line yet. The same number goes with them. Never one that was written for another shop.
  private func intoLine(_ line: Outbox, _ shopId: String) async throws {
    for entry in try await storage.unsent() where mayGo(entry) { try await line.enqueue(body(entry, shopId)) }
  }
  /// The disk can have failed when an entry was kept and had to go into the line. It goes as soon as somebody looks or the system wakes the app.
  private func bringsRest() async {
    guard let outbox, let shop, link != .ended, !deleting else { return }
    do { try await intoLine(outbox, shop.shopId) } catch { onError(error) }
    if outbox === self.outbox { await reread() }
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
    // It is kept. When it cannot go into the line now, it goes there as soon as somebody looks again.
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

  /// All lists from the disk at one moment, and never one from before something was taken away.
  private func reread() async {
    var turn = turn
    let life = life
    do {
      var kept = try await storage.all(shop: shop?.shopId)
      // Values had to go while the list was read, so this one can still have them. But nobody else reads it again.
      while turn != self.turn, life == self.life {
        turn = self.turn
        kept = try await storage.all(shop: shop?.shopId)
      }
      // Two reads can come back in another order than they were made.
      guard life == self.life, kept.moment > readAt else { return }
      readAt = kept.moment
      if let shop, book.shopId == shop.shopId {
        let now = clock.steady()
        // A picture can have come before the file was read, and then its number is not the newest one.
        if book.rights > 0, kept.rights > book.rights { otherRights(kept.rights, line: false) }
        book.remember(rights: kept.rights, operations: kept.operations)
        wiped = max(wiped, kept.rights)
        for entry in kept.mine where entry.shopId == shop.shopId && told[entry.id] == nil && entry.facts != nil && book.facts(entry.id) == nil && !beginning.contains(entry.id) {
          book.remember(entry.id, entry.kind, entry.facts, now)
          told[entry.id] = notice(entry)
        }
        written = written.merging(kept.operations) { max($0, $1) }
      }
      let before = Dictionary(mine.map { ($0.id, $0) }) { a, _ in a }
      mine = kept.mine.map { entry in
        var entry = entry
        entry.record = records[entry.id] ?? entry.record
        // What was heard a moment ago may still be on its way to the disk. Or the phone had no room for it at that moment.
        if let known = before[entry.id]?.facts { entry.facts = known }
        return entry
      }
      (failed, line, loose) = (kept.failed, kept.line, Set(kept.unsent.map(\.id)))
      (waiting, unanswered) = (kept.unsent.count + kept.fresh, kept.unsent.count + kept.places)
      phone.waiting = waiting
      unasked = joined ? kept.unsent.count { $0.shopId == nil } : 0
      // It went out, and its answer got lost with the app. The shop is asked under its own number.
      if link != .ended { for entry in mine where isHere(entry) && entry.facts == nil && line[entry.id] == nil && failed[entry.id] == nil && !loose.contains(entry.id) && !sending.contains(entry.id) && !book.knows(entry.id) { book.follow(entry.id, clock.steady()) } }
      settle()
    } catch { onError(error) }
  }

  /// Is it an entry of the shop of now? What this shop says under the same number is never about one of another shop.
  private func isHere(_ entry: Entry) -> Bool { shop != nil && entry.shopId == shop?.shopId }
  /// Between two shops the entries of the one before still stand in the list for a moment. Their numbers are nothing for the shop of now.
  private func isOfAnother(_ id: String) -> Bool { mine.contains { $0.id == id && $0.shopId != nil && !isHere($0) } }
  /// After every word and every answer: what is known now goes to the lists, the disk and the lock screen, and whatever is due is asked.
  private func settle() {
    sameRights()
    for i in mine.indices where isHere(mine[i]) {
      let id = mine[i].id
      guard let facts = book.facts(id) else { continue }
      if facts != mine[i].facts || unwritten.contains(id) {
        mine[i].facts = facts
        unwritten.insert(id)
        // The shop has it, so it does not wait on this phone any more.
        let waits = line[id] != nil || failed[id] != nil
        write(id) { try await $0.keep(id, facts) } then: { [weak self] in if waits { await self?.reread() } }
      }
      if let next = notice(mine[i]), next != told[id] {
        told[id] = next
        onNews(next)
      }
    }
    if let shop, book.operations != written {
      let all = book.operations
      written = all
      write(nil) { try await $0.keep(operations: all, shop: shop.shopId) }
    }
    keepRights()
    lookAtRight()
    ask()
  }
  /// One write after the other, in the order in which the words came.
  private func write(_ id: String?, _ run: @escaping @Sendable (Storage) async throws -> Void, then: @escaping @MainActor () async -> Void = {}) {
    let (before, storage, session) = (writing, storage, session)
    if let id { unwritten.remove(id) }
    writing = Task {
      await before?.value
      do { try await run(storage) } catch {
        if session == self.session, let id { unwritten.insert(id) }
        if session == self.session, id == nil { written = [:] }
        return onError(error)
      }
      await then()
    }
  }
  /// What may be said of an entry outside of the app.
  private func notice(_ entry: Entry) -> TypingState? {
    guard let facts = book.facts(entry.id) else { return nil }
    return TypingState(id: entry.id, kind: entry.kind, facts, word(entry.id), position: book.position(entry.id), rev: book.receipt(entry.id)?.rev)
  }

  /// The highest number of this person's rights in this shop that stands on the disk, and the write of it that runs.
  @ObservationIgnored private var wiped = 0
  @ObservationIgnored private var wiping = 0
  /// The disk has to know the newest one, so that nothing older counts after the next start. A phone that was full tries it again.
  private func keepRights() {
    let (session, rights, shop) = (session, book.rights, shop?.shopId)
    guard let shop, rights > max(wiped, wiping) else { return }
    wiping = rights
    Task {
      do {
        try await storage.raise(shop: shop, to: rights)
        if session == self.session { wiped = max(wiped, rights) }
      } catch { onError(error) }
      if session == self.session, wiping == rights { wiping = 0 }
    }
  }
  /// The one gate after every wait, for somebody who goes on with an entry. It gives the entry as this phone keeps it now. nil = the shop said
  /// something else about it meanwhile, for example that it was saved, so what the person wanted is not what they would want now.
  func still(_ entry: Entry, since turn: Int) throws -> Entry? {
    try since(turn)
    guard let now = mine.first(where: { $0.id == entry.id }), now.state == entry.state, now.facts?.gone == true || now.facts?.version == entry.facts?.version else { return nil }
    return now
  }
  /// The person deletes an entry of a shop that is over for this phone. As long as the shop can still say what became of it, it stays.
  public func throwAway(_ id: String) async throws {
    let said = said(id)
    guard said.over, ![.saved, .undone].contains(said.status.name) else { return }
    try await storage.throwAway(id)
    await reread()
  }
  public func note(_ noted: Entry.Noted, on id: String) async throws {
    try await storage.note(noted, on: id)
    await reread()
    live?.send(.need_snapshot)
  }

  // MARK: Asking

  public func find(_ formId: String, _ query: String) async throws -> [Found] {
    guard let backend, let shop else { throw Misuse.noShop }
    let (turn, session, rights) = (turn, session, book.rights), rows: [RecordRow]
    do { rows = try await backend.findRecords(formId, query) } catch {
      if session == self.session { heardNo(error) }
      throw error
    }
    try since(turn)
    return rows.map { Found(row: $0, shopId: shop.shopId, turn: turn, rights: rights) }
  }
  /// May this row still be shown? What was found in one shop is somebody else in another, and what was found before this person's rights
  /// changed can hold what they may no longer see.
  public func shows(_ found: Found) -> Bool { mayShow && found.shopId == shop?.shopId && found.turn == turn && found.rights == book.rights }
  /// What a no to a question about the book means: the session is over, or this person may not see it now.
  private func heardNo(_ error: any Error) {
    guard link != .ended, let error = error as? ServerError else { return }
    if Outcome.shopOver.contains(error.status) { end(error.status) } else if error.isNo { refused() }
  }
  /// One record as it is now.
  func again(_ formId: String, _ row: Job.Row) async throws -> RecordRow {
    let rights = book.rights, rows = try await find(formId, row.key)
    // What this person may not see is not gone.
    guard mayShow, rights == book.rights else { throw Misuse.wrongAnswer }
    guard let found = rows.first(where: { same($0.row.key, row.key) }) else { throw Misuse.noRecord }
    guard shows(found) else { throw Misuse.wrongAnswer }
    return found.row
  }
  /// The person sees this entry now, or none.
  public func shows(entry id: String?) {
    opened = id
    settle()
  }
  /// A row of a list came onto the screen, or left it.
  public func shows(row id: String, _ now: Bool) {
    if now { rows.insert(id) } else { rows.remove(id) }
    settle()
  }
  /// Every entry that somebody sees: the open one first, then the rows from above, then the one of a notice. An undo is seen with its entry.
  private var seenNow: [String] {
    let ids = [opened].compactMap(\.self) + mine.map(\.id).filter(rows.contains) + [noticed].compactMap(\.self)
    var all: [String] = []
    // Before a forgotten undo goes once more, the phone has to know what stands there of the entry that it takes back.
    func with(_ id: String) -> [String] { [id] + mine.filter { $0.kind == .undo && $0.over == id }.map(\.id) + (isForgotten(id) ? mine.filter { $0.id == id }.compactMap(\.over) : []) }
    for id in ids.flatMap(with) where !all.contains(id) {
      if let entry = mine.first(where: { $0.id == id }), isHere(entry), line[id] == nil { all.append(id) }
    }
    return all
  }
  /// Asks whatever is due. Questions of the line of this phone go first, also when nobody looks.
  private func ask() {
    looks?()
    looks = nil
    guard let backend, shop != nil, link != .ended, !deleting else { return }
    let now = clock.steady()
    for id in book.giveUp(now) { answer(id, .failure(Self.noAnswer)) }
    let must = waiters.map(\.id)
    while true {
      let (id, later) = book.next(seenNow, must: must, now)
      guard let id else {
        if let later { looks = clock.later(max(0.01, later - now)) { [weak self] in self?.settle() } }
        return
      }
      ask(id, backend)
    }
  }
  private func ask(_ id: String, _ backend: Backend) {
    let number = book.ask(id, clock.steady(), clock.now()), kind = mine.first { $0.id == id }?.kind, session = session
    Task {
      // It runs a moment later. The phone can be in the next shop by then, and would ask that one.
      guard session == self.session else { return }
      do { answered(number, id, try await backend.readJob(id, kind: kind), session) } catch Unclear.noSuchJob { answered(number, id, nil, session) } catch Unclear.damaged(let said) { answered(number, id, said, session) } catch {
        // Also when the entry went again meanwhile and nobody waits for this number: a no is about the person or the shop (rule 15).
        guard session == self.session, link != .ended else { return }
        if book.fails(number, clock.steady(), after: (error as? ServerError)?.after ?? 0) { answer(id, .failure(error)) }
        onError(error)
        heardNo(error)
        settle()
      }
    }
  }
  private func answered(_ number: Int, _ id: String, _ said: JobInSnapshot?, _ session: Int) {
    let meaning = book.answer(number, said, proves: said?.proves(mine.first { $0.id == id }) ?? false, clock.steady())
    switch meaning {
    // The shop said since then that it has no such number, so the job in it is from before (rule 18). But the rights that it names are of the
    // person who is here, and the shop once had the entry.
    case .nothing:
      guard let said, session == self.session, link != .ended else { return }
      heard(rights: said.rights)
      had(id)
    case .late: break
    case .otherRights: otherRights(line: false)
    case .good: answer(id, .success(said!))
    case .unknown:
      lives[id, default: 0] += 1
      if book.facts(id)?.gone == true { lost.insert(id) }
      answer(id, .failure(Unclear.noSuchJob))
    }
    settle()
  }
  /// Everybody who waits for an answer about this entry has it now.
  private func answer(_ id: String, _ result: Result<JobInSnapshot, any Error>) {
    let all = waiters.filter { $0.id == id }
    waiters.removeAll { $0.id == id }
    for one in all { one.answer.resume(with: result) }
  }
  private func nobodyAnswers(_ why: any Error = Misuse.anotherShop) {
    let all = waiters
    waiters = []
    for one in all { one.answer.resume(throwing: why) }
  }
  /// Asks about one entry as soon as the book allows it. Returns when an answer came that counts, and throws when none came.
  func question(_ id: String) async throws -> JobInSnapshot {
    guard backend != nil, shop != nil, link != .ended else { throw Misuse.noShop }
    guard !isOfAnother(id) else { throw Misuse.anotherShop }
    // Nobody is asked without a network, and that can take hours. Whoever wanted to know hears so at once.
    guard !phone.offline || woken else { throw Self.noAnswer }
    return try await withCheckedThrowingContinuation {
      waiters.append((id, $0))
      settle()
    }
  }
  static let noAnswer = Unclear.answer("No answer in time")
  /// Sends something for an entry, and gives it up after 25 seconds. What the shop says is a hint, and it counts also when it comes late.
  private func send(_ run: @escaping @MainActor () async throws -> JobInSnapshot) async throws -> JobInSnapshot {
    let session = session, lives = lives
    return try await withCheckedThrowingContinuation { answer in
      var waits: CheckedContinuation<JobInSnapshot, any Error>? = answer
      func done(_ result: Result<JobInSnapshot, any Error>) {
        waits?.resume(with: result)
        waits = nil
      }
      let stop = clock.later(Times.questionLimit) { done(.failure(Self.noAnswer)) }
      Task {
        var result: Result<JobInSnapshot, any Error>, said: JobInSnapshot?
        do {
          // It runs a moment later. What was meant for one shop never goes out to the next one.
          guard session == self.session else { throw Misuse.anotherShop }
          said = try await run()
          result = .success(said!)
        } catch {
          result = .failure(error)
          if case Unclear.damaged(let job) = error { said = job }
        }
        stop()
        if session == self.session, link != .ended {
          if let said { hinted(said, lives) } else if case .failure(let error) = result, let status = (error as? ServerError)?.status, Outcome.shopOver.contains(status) { end(status) }
        }
        done(result)
      }
    }
  }
  /// Somebody named the rights of this person. Lower ones say nothing.
  private func heard(rights: Int) {
    if book.rights > 0, rights > book.rights { otherRights(rights, line: false) } else if rights > book.rights { book.newRights(rights) }
  }
  /// `before` = the lives when it was sent. When the shop said since then that it has no such number, that answer is about the life before.
  private func hinted(_ job: JobInSnapshot, _ before: [String: Int]) {
    heard(rights: job.rights)
    guard lives[job.id] == before[job.id] else {
      had(job.id)
      return settle()
    }
    book.hint(Hint(job), clock.steady(), clock.now())
    // It says which number to follow, and that number is asked about.
    book.follow(job.id, clock.steady())
    settle()
  }
  /// "Try again" for an entry of which nobody knows the outcome. It asks with the same number, so nothing can be typed twice.
  public func ask(_ id: String) async throws {
    guard link != .ended else { throw Misuse.noShop }
    guard !isOfAnother(id) else { throw Misuse.anotherShop }
    book.tryAgain(id, clock.steady())
    guard line[id] != nil else {
      _ = try await question(id)
      return
    }
    guard let outbox else { throw Misuse.noShop }
    await outbox.setOnline(mayGoOut)
  }
  /// Did the shop have this entry once, and say since then that it has no such number?
  public func isForgotten(_ id: String) -> Bool { link != .ended && mine.contains { $0.id == id && isHere($0) } && book.facts(id)?.gone == true }
  /// The person says that a forgotten entry goes once more. The same words go under the same number (rule 18). An undo needs a new look at
  /// what would go, so that one goes through undo().
  public func sendAgain(_ id: String) async throws {
    guard isForgotten(id), let outbox, let shop, let entry = mine.first(where: { $0.id == id }), entry.mayChange else { throw Misuse.noShop }
    let turn = turn, job = try body(entry, shop.shopId)
    begins(id)
    do {
      defer { beginning.remove(id) }
      // What the disk still has to hear about the time before comes first.
      await writing?.value
      try since(turn)
      try await outbox.sendAgain(job)
    } catch {
      // It could not be kept. So it says again what the disk says of it.
      await reread()
      throw error
    }
    await reread()
  }
  /// Goes up when the shop says that it has no such number. What was sent before says nothing about its state then (rule 18).
  @ObservationIgnored private var lives: [String: Int] = [:]
  /// The lives when each picture that did not come yet was asked for. It can show the shop as it was then, so what it says of an entry that
  /// the shop did not know since is about the life before.
  @ObservationIgnored private var pictures: [[String: Int]] = []
  /// An answer to something from before the shop said that it has no such number. The person is asked then, also one who was asked before.
  /// An undo takes nothing back twice.
  private func had(_ id: String) {
    guard let entry = mine.first(where: { $0.id == id }), entry.kind != .undo else { return }
    lost.insert(id)
    book.had(id, clock.steady(), clock.now())
  }
  /// What the shop had once and did not know later. Of any other entry nobody knows that it was there before, and then a picture that names it
  /// says that it arrived by now.
  @ObservationIgnored private var lost: Set<String> = []
  /// What went out since the app was started. Of any other one the phone can have heard more than it could write down.
  @ObservationIgnored private var sentNow: Set<String> = []
  /// They begin anew, and the disk does not know it yet. So what it says of them is from the time before.
  @ObservationIgnored private var beginning: Set<String> = []
  /// Nothing that was heard of this number counts any more. Whoever calls it takes the number out of `beginning` when the disk knows.
  private func begins(_ id: String) {
    beginning.insert(id)
    book.forgets(id)
    unwritten.remove(id)
    told[id] = nil
    if let i = mine.firstIndex(where: { $0.id == id }) { mine[i].facts = nil }
  }
  /// Asks whether the shop knows this number at all. False only when the shop itself said that it does not.
  public func isThere(_ id: String) async throws -> Bool {
    // One that still waits on this phone goes out under its own number. The shop cannot know it yet, and that would mean nothing.
    guard backend != nil, shop != nil, link != .ended, line[id] == nil, !loose.contains(id) else { throw Misuse.noShop }
    let turn = turn
    do { _ = try await question(id) } catch Unclear.noSuchJob {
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
      switch word(id) {
      case .state(let state), .plain(let state), .timed(let state, _): state.isNotIn
      // Refused by the shop, or its shop was over before it went out.
      case .nothing: isSurelyOver(id)
      case .checking, .couldNotTell: false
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
    let first = try await askedBefore(.edit, entry.id)
    if let first, !isForgotten(first) { return first }
    guard var next = try still(entry, since: turn) else { throw Misuse.oldPreview }
    next.begin(as: first ?? number(for: "keep", entry.id, String(now.rowVersion), now.hash), .edit, at: clock.now())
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
      let found: UndoPreview?, session = session
      do { found = try await backend.previewUndo(id, head: page.headRev) } catch {
        if session == self.session { refusedUndo(of: id, error) }
        throw error
      }
      // One for a book that has moved meanwhile, or that shows nothing, is not one to ask the person about.
      if let found, !isOfNow(found) || !mayShow { throw ServerError(status: 409, word: .book_moved) }
      // It names another record than the saved entry. That one is never shown, and never taken back.
      if let found, let receipt = book.receipt(id), !found.takes(receipt) { throw UndoTrouble.cannot }
      return found
    }, ring: { backend.wakeQuietly() })
    undoing = wait
    defer { if undoing === wait { undoing = nil } }
    wait.look(seen)
    return try await wait.value()
  }
  /// The shop can say at that moment that the entry is not saved any more. Then that is asked about. Or the shop is over. Any other no is
  /// only the answer to this wish, and hides nothing.
  private func refusedUndo(of id: String, _ error: any Error) {
    guard let error = error as? ServerError, link != .ended else { return }
    if Outcome.shopOver.contains(error.status) { return end(error.status) }
    guard error.word == .not_saved else { return }
    book.notSaved(id)
    settle()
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
    let first = try await askedBefore(.undo, entry.id)
    if let first, !isForgotten(first) { return first }
    // Asked last, because the book can move while the shop answers.
    guard link != .ended, entry.shopId == shop?.shopId, page?.needSnapshot == false, isOfNow(preview), let receipt = book.receipt(entry.id), preview.takes(receipt), var next = try still(entry, since: turn) else { throw Misuse.oldPreview }
    next.begin(as: first ?? number(for: "undo", preview.previewId), .undo, at: clock.now())
    (next.over, next.goneRow) = (entry.id, receipt.changedRowKey)
    (next.replaces, next.kin, next.heirs, next.record) = (nil, nil, nil, nil)
    let id = next.id
    do { return try await asked(next, turn) { try await backend.requestUndo(id, previewId: preview.previewId) } } catch let error as ServerError {
      // The shop says why. Either a new preview can stand, or nothing can take this entry back.
      guard let word = error.word else { throw error }
      refusedUndo(of: entry.id, error)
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
    // The shop had it and forgot it. The person says it once more, and it goes under the same number (rule 18).
    if isForgotten(first.id) { return first.id }
    if let state = first.state { return state.isNotIn ? nil : first.id }
    if try await isThere(first.id) || isForgotten(first.id) { return first.id }
    return nil
  }
  /// `began` = the turn when the person said it, before the shop was asked anything.
  private func asked(_ entry: Entry, _ began: Int, _ run: @escaping @MainActor () async throws -> JobInSnapshot) async throws -> String {
    let turn = began
    try since(turn)
    let life = life, before = mine.contains { $0.id == entry.id }
    if isForgotten(entry.id) { begins(entry.id) }
    // Written down first: when the answer gets lost, the shop may have taken it, and the phone still knows its number.
    remember(entry)
    sending.insert(entry.id)
    defer { sending.remove(entry.id) }
    do {
      defer { beginning.remove(entry.id) }
      try await storage.remember(entry, life: life)
    }
    await reread()
    do { try since(turn) } catch {
      // Nothing went out, so there is nothing to remember.
      if !before, life == self.life { try? await storage.drop(entry.id); await reread() }
      throw error
    }
    do {
      do { _ = try await send(run) } catch let error as Unclear {
        // Nobody knows what became of it. It is followed under its own number.
        guard life == self.life, entry.shopId == shop?.shopId, link != .ended else { throw Misuse.anotherShop }
        onError(error)
        book.follow(entry.id, clock.steady())
        settle()
      }
      guard life == self.life, entry.shopId == shop?.shopId else { throw Misuse.anotherShop }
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
    if offline { book.offline() }
    rest()
    if offline, !woken { nobodyAnswers(Self.noAnswer) }
    await outbox?.setOnline(mayGoOut)
    if !offline, link == .lost { await again() }
  }

  /// The app is not on the screen, and the server answers again. So there is a way to it, whatever the phone said about its signal
  /// before it slept. One round for everything that waits.
  public func sendWaiting() async {
    guard !deleting, link != .ended else { return }
    let session = session
    woken = !seen // The person can be back by now. Then the phone itself knows its signal.
    await bringsRest()
    guard session == self.session else { return }
    await outbox?.setOnline(woken || mayGoOut)
    guard let backend, let left = try? await outbox?.count(), left > 0, session == self.session, link != .ended else { return }
    // Something is left. When the shop is over, no wake helps it, and only the door knows that for sure.
    do { _ = try await backend.door() } catch let error as ServerError where Outcome.shopOver.contains(error.status) {
      if session == self.session { end(error.status) }
    } catch { }
  }
  /// The app is on the screen again, so the line goes on.
  public func sendAgain() async {
    await bringsRest()
    await outbox?.setOnline(mayGoOut)
  }
  /// The system woke the app to send, so there is a way to the server.
  @ObservationIgnored private var woken = false
  /// Without a network and with the app away nobody asks, and every wait stands still.
  private func rest() {
    book.rests(phone.offline || !seen, clock.steady())
    settle()
  }
  /// Is there something that goes out without the person, when there is a way to the server?
  public var sendsLater: Bool { outbox != nil && unanswered > 0 && link != .ended }

  /// Without a network and with the app away nobody asks.
  var mayAsk: Bool { seen && !phone.offline }
  /// The phone was unlocked, or the app is back. Nothing old may be on the first picture that the app draws, so this waits for nobody.
  public func wakes() {
    live?.wakes()
    lookAtRight()
  }
  /// Is the app on the screen?
  public func look(_ now: Bool) async {
    seen = now
    if now {
      // The person has the app before them, so what the phone says about its signal counts again.
      woken = false
      wakes()
    }
    rest()
    // First the book of now, and only then the question what would go from it.
    if !now { undoing?.look(false) }
    if now, let run = owed {
      owed = nil
      await run()
      // The person can have left meanwhile.
      guard seen else { return }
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

  /// The one word about an entry, for the form, the list, the history and the lock screen.
  func word(_ id: String) -> Book.Word {
    let entry = mine.first { $0.id == id }, here = entry.map(isHere) ?? true
    let word = here ? book.word(id) : entry?.facts.map { Book.word($0) } ?? .nothing
    // Nobody can ever be asked about it, and it can stand in the file.
    guard !here || shopIsOver else { return word }
    switch word {
    case .checking: return .couldNotTell
    case .state(let state) where !state.isSettled: return .couldNotTell
    default: return word
    }
  }
  /// The state that stands there now. nil = nobody can say.
  public func state(_ id: String) -> JobState? {
    switch word(id) {
    case .state(let state), .plain(let state), .timed(let state, _): state
    case .nothing, .checking, .couldNotTell: nil
    }
  }

  /// The one thing to say about an entry.
  public func said(_ id: String) -> Said {
    var said = tell(id)
    said.over = mine.contains { $0.id == id && $0.shopId != nil && (link == .ended || !isHere($0)) }
    return said
  }
  private func tell(_ id: String) -> Said {
    let entry = mine.first { $0.id == id }, word = word(id), here = entry.map(isHere) ?? true
    // Nobody can be asked about an entry of another shop either.
    let over = !here || link == .ended, ends = !here || shopIsOver, silent = here && !over && book.isSilent(id)
    var phone = phone
    let went = line[id]?.wentOut == true
    // The others wait on this phone. This one does not when it went out, or when the shop has spoken about it.
    if went || line[id] == nil && word != .nothing { phone.waiting = 0 }
    func say(_ name: Status.Name, asks: Bool = false, sent: Bool = false) -> Said {
      Said(status: Status(name: name, offline: phone.offline, waiting: phone.waiting), why: link == .ended ? .ended : nil, asks: !over && (asks || silent), sent: sent, silent: silent)
    }
    // Nobody can read what this phone kept of it, so there is nothing that an answer could be compared with.
    if let entry, entry.formId.isEmpty { return say(.unsure) }
    switch word {
    case .couldNotTell: return say(.unsure, asks: true)
    case .plain(let state) where page?.needSnapshot == false && !over:
      var said = say(state == .saved ? .saved : .undone)
      if state == .saved, let receipt = receipt(id) { said.status.line = savedLine(receipt) }
      return said
    case .plain(let state), .timed(let state, _):
      var said = say(state == .saved ? .saved : .undone)
      let at = if case .timed(_, let at) = word { at } else { book.facts(id)?.proven ?? clock.now() }
      (said.why, said.known) = (link, .init(state: state, at: at, kind: entry?.kind ?? .add))
      return said
    case .checking(let again): return say(again ? .refreshing : .checking)
    case .state(let state) where state.isSettled: return Said(status: says(state, nil, page ?? Page(shopId: ""), phone), why: nil, asks: silent, silent: silent)
    case .state, .nothing: break
    }
    let state: JobState? = if case .state(let state) = word { state } else { nil }
    if failed[id] != nil { return say(.dropped) }
    // It was asked for, and the answer got lost.
    if state == nil, entry != nil, line[id] == nil, !loose.contains(id) { return say(.unsure, asks: true, sent: true) }
    if ends {
      // An entry that went out can stand in the file, also when nobody can be asked any more.
      if state != nil || went { return say(.unsure) }
      if line[id] != nil || entry?.shopId != nil { return say(.dropped) }
    }
    // It went out and no answer came. While that answer can still come there is nothing for the person to do.
    if state == nil, went, phone.machine != .old_app { return say(.unsure, asks: line[id] != .sent, sent: true) }
    let status = says(state, book.position(id), page ?? Page(shopId: ""), phone), why = status.name == .waiting_on_phone && !phone.offline || status.name == .machine_wait
    return Said(status: status, why: why && !(link == .lost && saysNo) || link == .ended ? link : nil, asks: silent, silent: silent)
  }
}

public struct Said: Sendable, Equatable {
  public struct Known: Sendable, Equatable { public var state: JobState, at: Date, kind = JobKind.add }
  public var status: Status
  /// Set when the line itself is the reason for what is said.
  public var why: Station.Link? = nil
  /// Saved or Undone at this time, because no open line would say when it changes.
  public var known: Known? = nil
  /// Nobody knows the outcome yet, and the shop can be asked again.
  public var asks = false
  /// It went out, and the shop never said a word about it.
  public var sent = false
  /// The shop did not answer three times in a row.
  public var silent = false
  /// Its shop is over for this phone: that one ended, or the phone is in another one now. So nobody can be asked about it.
  public var over = false
}
