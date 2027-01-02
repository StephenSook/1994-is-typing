// The open line to the old computer. The same rules as apps/web/src/phone/live.ts.
import Foundation

@MainActor public protocol LiveSocket: AnyObject {
  var onMessage: ((String) -> Void)? { get set }
  var onClose: (() -> Void)? { get set }
  /// Throws when the socket is already known to be dead.
  func send(_ text: String) throws
  func close()
}

/// What the live line means for the entries, in the order in which it happened.
enum LineWord: Sendable, Equatable {
  /// The door is asked. There is a line now. It is gone, or there will be none.
  case knocks, opens, ends
  /// A new picture was asked for. The first one of a line comes without that.
  case asks
  /// A word never came, or nobody could read it.
  case lost
  case picture([Hint], rights: Int)
  case job(Hint)
  /// Any message that counts, also one that changes nothing.
  case speaks
}

@MainActor public final class Live {
  /// After a longer absence what was known is old, also when the socket still looks well.
  static let shortLook: TimeInterval = 5

  public private(set) var page: Page
  public private(set) var badMessages = 0
  private let shopId: String, door: () async throws -> DoorAnswer, connect: (Door) -> any LiveSocket, clock: Clock
  private let onWord: (LineWord) -> Void
  private let onPage: (Page) -> Void, onDoor: (DoorAnswer) -> Void, onError: (any Error) -> Void

  private var socket: (any LiveSocket)?
  private var closed = false, seen: Bool
  /// Hidden with no socket: wait until somebody looks.
  private var resting = false
  /// Since when nobody looks.
  private var away: TimeInterval?
  /// When the machine last said a word.
  private var heardAt: TimeInterval = 0
  /// Since when this line owes a picture: its first one, or one that the phone asked for.
  private var owedSince: TimeInterval?
  private var askedFullScreen = false
  private var asksTheDoor = false
  private var failures = 0, generation = 0
  private var cancel: Cancel?, cancelConnect: Cancel?, cancelHere: Cancel?
  /// Set while a new snapshot is on its way.
  private var cancelAsk: Cancel?

  /// `known` = what the connection before knew of the same shop. Without it an old snapshot would bring old states back.
  init(shopId: String, known: Page? = nil, seen: Bool = true, clock: Clock = .real, door: @escaping () async throws -> DoorAnswer, connect: @escaping (Door) -> any LiveSocket = { WebSocket($0) },
              onWord: @escaping (LineWord) -> Void = { _ in }, onPage: @escaping (Page) -> Void = { _ in }, onDoor: @escaping (DoorAnswer) -> Void = { _ in }, onError: @escaping (any Error) -> Void = { _ in }) {
    page = known.flatMap { $0.shopId == shopId ? $0.reconnected() : nil } ?? Page(shopId: shopId)
    (self.shopId, self.seen, self.clock, self.door, self.connect, self.onPage, self.onDoor, self.onError) = (shopId, seen, clock, door, connect, onPage, onDoor, onError)
    self.onWord = onWord
  }

  public func open() async {
    disconnect()
    let id = generation
    if page.seq > 0 { update(page.reconnected()) }
    resting = !seen
    if resting { return }
    asksTheDoor = true
    onWord(.knocks)
    do {
      let answer = try await door()
      if closed || id != generation { return }
      asksTheDoor = false
      onDoor(answer)
      if closed || id != generation { return }
      switch answer {
      case .practice, .old_pc, .old_app: onWord(.ends)
      case .starting(_, let seconds), .wait(let seconds):
        onWord(.ends)
        schedule(TimeInterval(seconds))
      case .aws(let door): connected(door)
      }
    } catch {
      if closed || id != generation { return }
      retry()
      onError(error)
    }
  }

  private func connected(_ door: Door) {
    let endsAt = moment(door.endsAt) ?? .distantPast, remaining = endsAt.timeIntervalSince(clock.now())
    if remaining <= 0 {
      // The door answered, and nobody can use what it said.
      onWord(.ends)
      return retry()
    }
    let current = connect(door)
    socket = current
    owedSince = clock.steady()
    onWord(.opens)
    current.onMessage = { [weak self, unowned current] text in
      guard let self, self.socket === current else { return }
      // A sleeping phone may receive buffered messages before the renewal timer runs.
      if self.clock.now() >= endsAt || self.isSilent { return self.retry() }
      self.heard(text, from: current)
    }
    current.onClose = { [weak self, unowned current] in
      guard let self, self.socket === current else { return }
      self.retry()
    }
    schedule(remaining - min(30, remaining / 2))
    cancelConnect = clock.later(Times.pictureLimit) { [weak self, weak current] in
      guard let self, let current, self.socket === current, self.cancelConnect != nil else { return }
      self.retry()
    }
  }

  /// Nothing came for so long, or the picture that it owes, that this line counts as gone, also when the timer that looks for that slept with
  /// the phone.
  private var isSilent: Bool {
    guard socket != nil else { return false }
    return cancelConnect == nil && clock.steady() - heardAt >= Times.lostAfter || owedSince.map { clock.steady() - $0 >= Times.pictureLimit } ?? false
  }
  /// The phone wakes up. A line that was silent for too long is gone before anything is drawn, and the next one opens as soon as somebody looks.
  func wakes() {
    guard !closed else { return }
    if isSilent {
      disconnect()
      update(page.reconnected())
      resting = true
    } else if slept, page.seq > 0 { old() }
  }
  /// Nobody looked for longer than a moment.
  private var slept: Bool { away.map { clock.steady() - $0 > Self.shortLook } ?? false }
  /// Nothing old is shown as the present until the machine has told it all again.
  private func old() {
    var old = page
    old.needSnapshot = true
    update(old)
  }

  /// Is the app on the screen? A hidden app says nothing and does not come back by itself, so the machine may sleep.
  public func look(_ now: Bool) async {
    seen = now
    if closed { return }
    guard now else { return away = away ?? clock.steady() }
    let slept = slept
    away = nil
    if resting {
      failures = 0
      await open()
    } else if page.seq > 0, send(.here) {
      sayHere()
      guard slept else { return }
      old()
      askSnapshot()
    }
  }

  /// false = it did not go out. A dead line starts again by itself.
  @discardableResult public func send(_ message: ClientMessage) -> Bool {
    guard let socket else { return false }
    do {
      try message.check()
      try socket.send(String(decoding: Contract.write(message), as: UTF8.self))
      return true
    } catch {
      retry()
      return false
    }
  }

  public func close() {
    closed = true
    disconnect()
  }

  private func heard(_ text: String, from current: any LiveSocket) {
    let event: LiveEvent, jobs: [Hint]
    switch page.hear(text) {
    case .event(let said, let all, let whole):
      (event, jobs) = (said, all)
      if !whole { badMessages += 1 }
    case .notOurs:
      badMessages += 1
      return
    case .lost:
      badMessages += 1
      // What it said can be anything, so nothing good is said any more until the machine has told it all again.
      onWord(.lost)
      var next = page
      next.needSnapshot = true
      update(next)
      if socket === current { askSnapshot() }
      return
    }
    let (next, told) = page.hear(event)
    if next == page { return }
    heardAt = clock.steady()
    for one in told {
      switch one {
      case .lost: onWord(.lost)
      // The machine behind it knows nothing newer.
      case .oldRights: return retry()
      case .job: for job in jobs { onWord(.job(job)) }
      case .picture(let rights): onWord(.picture(jobs, rights: rights))
      }
    }
    onWord(.speaks)
    update(next)
    guard socket === current else { return }
    // A machine that is going down cannot answer. Ask the door for the next one.
    if case .power(let power) = event.body, power != .on { return retry() }
    if next.needSnapshot { return askSnapshot() }
    if case .snapshot = event.body {
      failures = 0
      cancelAsk?()
      cancelConnect?()
      (cancelAsk, cancelConnect, owedSince) = (nil, nil, nil)
      sayHere()
    }
    if !next.needFullScreen { askedFullScreen = false } else if !askedFullScreen { askedFullScreen = send(.need_full_screen) }
  }

  func hide() { page.hide() }
  /// The shop said no to something else, so this line counts no more, and neither does one that the door is asked about now. The next one
  /// begins with its own question at the door.
  func giveUp() {
    if socket != nil || asksTheDoor { retry() }
  }
  /// Somebody named higher rights before this line did. A picture under lower ones counts no more.
  func raise(to rights: Int) { page = page.raised(to: rights) }

  private func askSnapshot() {
    guard cancelAsk == nil, send(.need_snapshot) else { return }
    onWord(.asks)
    owedSince = clock.steady()
    let id = generation
    cancelAsk = clock.later(Times.pictureLimit) { [weak self] in
      guard let self, id == self.generation, !self.closed else { return }
      self.retry()
    }
  }

  private func sayHere() {
    cancelHere?()
    let id = generation, silent = clock.steady() - heardAt
    // The silence can be over its limit before the next turn to speak.
    cancelHere = clock.later(min(Times.hereEvery, max(0, Times.lostAfter - silent))) { [weak self] in
      guard let self, id == self.generation, !self.closed else { return }
      if self.clock.steady() - self.heardAt >= Times.lostAfter { return self.retry() }
      if !self.seen || self.send(.here) { self.sayHere() }
    }
  }

  private func update(_ next: Page) {
    page = next
    onPage(next)
  }

  private func disconnect() {
    generation += 1
    if socket != nil || asksTheDoor { onWord(.ends) }
    for stop in [cancel, cancelAsk, cancelConnect, cancelHere] { stop?() }
    (cancel, cancelAsk, cancelConnect, cancelHere, owedSince) = (nil, nil, nil, nil, nil)
    (askedFullScreen, asksTheDoor) = (false, false)
    let old = socket
    socket = nil
    old?.close()
  }

  private func schedule(_ seconds: TimeInterval) {
    let id = generation
    cancel = clock.later(seconds) { [weak self] in
      guard let self, id == self.generation, !self.closed else { return }
      await self.open()
    }
  }

  private func retry() {
    disconnect()
    update(page.reconnected())
    if closed { return }
    failures += 1
    schedule(Times.wait(after: failures))
  }
}

/// AWS reads the key and the port from the socket's protocol list, so neither is ever in an address or a log.
@MainActor public final class WebSocket: LiveSocket {
  public var onMessage: ((String) -> Void)?
  public var onClose: (() -> Void)?
  private let task: URLSessionWebSocketTask
  private static let session = URLSession(configuration: .ephemeral)

  public nonisolated static func protocols(_ door: Door) -> [String] {
    ["lambda-microvms", "lambda-microvms.authentication." + door.token, "lambda-microvms.port.\(door.port)"]
  }

  public init(_ door: Door, url: URL? = nil) {
    task = Self.session.webSocketTask(with: url ?? URL(string: door.url)!, protocols: Self.protocols(door))
    // A full screen of 50 rows is about 11 KB. A megabyte is far more than any message needs.
    task.maximumMessageSize = 1 << 20
    task.resume()
    Task { [weak self, task] in
      while true {
        guard let message = try? await task.receive() else { break }
        guard let self else { return }
        if case .string(let text) = message { self.onMessage?(text) }
      }
      self?.onClose?()
    }
  }

  public func send(_ text: String) throws {
    guard task.closeCode == .invalid else { throw ServerError(status: 0) }
    task.send(.string(text)) { _ in } // A send that fails also ends the receiving loop above.
  }

  public func close() {
    (onMessage, onClose) = (nil, nil)
    task.cancel(with: .goingAway, reason: nil)
  }
}
