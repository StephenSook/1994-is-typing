// One phone that plays the shared stories: the real storage, line and form on a clock that the test moves. The database, the door and the
// machine say what the story says. The page has the same in apps/web/test/stories, the Android app in StoryPhone.kt.
import Foundation
import Testing
@testable import Kit

struct StoryError: Error, CustomStringConvertible {
  let description: String
  init(_ text: String) { description = text }
}

extension JSON {
  subscript(_ key: String) -> JSON? { if case .object(let all) = self { all[key] } else { nil } }
  var text: String? { if case .text(let t) = self { t } else { nil } }
  var number: Int? { if case .number(let n) = self { Int(n) } else { nil } }
  var bool: Bool? { if case .bool(let b) = self { b } else { nil } }
  var list: [JSON]? { if case .list(let l) = self { l } else { nil } }
  var keys: Set<String> { if case .object(let all) = self { Set(all.keys) } else { [] } }
  var vals: Vals? { if case .object(let all) = self { all.compactMapValues(\.text) } else { nil } }
}

@MainActor final class StoryPhone {
  /// How long a shop lives, in seconds. Longer than every story.
  private static let lives: TimeInterval = 43_200
  private struct Asked { let name: String, answer: CheckedContinuation<JSON, any Error> }
  private final class Wait { let due: Date, run: @MainActor () async -> Void; init(_ due: Date, _ run: @escaping @MainActor () async -> Void) { (self.due, self.run) = (due, run) } }

  private let folder = FileManager.default.temporaryDirectory.appending(path: "1994-story-" + newNumber())
  private var now = Date(timeIntervalSince1970: 1_800_000_000)
  private lazy var ends = now + Self.lives
  private var timers: [Wait] = [], waits: [Asked] = []
  private var over: Set<String> = [], keys: [KeptShop] = []
  /// Every body that went out, the oldest first.
  private(set) var sent: [Vals] = []
  /// What each question about a number hears, until the machine or the shop says something newer.
  private var standing: JSON?
  private var answered = 0, calls = 0, offline = false, unknown: String?
  private var fuse = Fuse(), storage: Storage!, socket: FakeSocket?
  private(set) var station: Station!, form: FormModel!
  private(set) var news: [JobInSnapshot] = []

  private struct Box: ShopKeeping {
    let phone: StoryPhone, fuse: Fuse
    func read() -> [KeptShop] { phone.keys }
    func write(_ shops: [KeptShop]) throws { if fuse.dead { throw StorageError(code: 1) } else { phone.keys = shops } }
  }

  func open() async throws {
    let fuse = Fuse(), storage = try Storage(folder.appending(path: "line-2.db"))
    (self.fuse, self.storage, socket) = (fuse, storage, nil)
    let clock = Clock(now: { self.now }) { seconds, run in
      let wait = Wait(self.now + seconds, run)
      self.timers.append(wait)
      return { self.timers.removeAll { $0 === wait } }
    }
    let backend = Backend(BackendTests.there, later: clock.later) { @MainActor request in
      if fuse.dead { throw URLError(.cancelled) }
      return try await self.called(request.url!.lastPathComponent, try JSONDecoder().decode(JSON.self, from: request.httpBody ?? Data("null".utf8)))
    }
    station = Station(storage: storage, backend: backend, keeper: Box(phone: self, fuse: fuse), device: Device(folder.appending(path: "device")), clock: clock) { door in
      let next = FakeSocket(door)
      if !fuse.dead { self.socket = next }
      return next
    }
    station.onNews = { if !fuse.dead { self.news.append($0) } }
    form = FormModel(station, reader: Reader(order: .dmy))
    await storage.dies { fuse.dead }
    if offline { await station.setOffline(true) }
    let (station, form) = (station!, form!)
    await does {
      await station.begin()
      await form.restore()
      // A story begins in a shop of its own.
      if station.shop == nil { try? await station.openGuestShop() }
    }
  }
  /// The app is gone at this moment. What it had asked reaches nobody.
  func close() async {
    await form.hold()
    fuse.blow()
    timers = []
    for one in waits { one.answer.resume(throwing: URLError(.cancelled)) }
    waits = []
    await quiet()
  }
  func clear() async {
    await close()
    try? FileManager.default.removeItem(at: folder)
  }

  /// Something that a screen starts. It can wait for an answer that the story gives later.
  func does(_ work: @escaping @MainActor () async -> Void) async {
    Task { await work() }
    await quiet()
  }
  /// Until nothing moves any more. Each round goes through the storage, so what was asked of it before is done.
  func quiet() async {
    var still = 0, last = ""
    for _ in 0..<4000 where still < 10 {
      for _ in 0..<4 { await Task.yield() }
      _ = try? await storage.place()
      let next = "\(calls) \(waits.count) \(timers.count) \(sent.count) \(station.link) \(station.unanswered) \(station.waiting) \(station.mine.count) \(form.shown ?? "") \(form.doubt)"
      still = next == last ? still + 1 : 0
      last = next
    }
  }
  /// Lets the time go on until something is so.
  private func until(_ what: String, seconds: Int = 150, _ isSo: () -> Bool) async throws {
    for _ in 0..<seconds {
      await quiet()
      if let unknown { throw StoryError(unknown) }
      if isSo() { return }
      now += 1
      while let next = timers.filter({ $0.due <= now }).min(by: { $0.due < $1.due }) {
        timers.removeAll { $0 === next }
        await does(next.run)
      }
    }
    throw StoryError("This never happened: \(what)")
  }

  private func called(_ name: String, _ body: JSON) async throws -> (Data, Int) {
    calls += 1
    let until = "\"endsAt\":\"\(ISO8601DateFormatter().string(from: ends))\""
    switch name {
    case "open_guest_shop", "join_guest_shop":
      let id = newNumber()
      return (Data("{\"shopId\":\"\(id)\",\"guestCredential\":\"\(id)\",\(until)}".utf8), 200)
    case "door":
      if over.contains(body["shopId"]?.text ?? "") { return (Data(), 410) }
      return (Data("{\"source\":\"aws\",\"url\":\"wss://machine.example/live\",\"token\":\"only-for-this-test\",\"port\":8080,\(until),\"sees\":\"everything\"}".utf8), 200)
    case "wake": return (Data("{\"state\":\"starting\"}".utf8), 202)
    case "add_job":
      sent.append(body["job"]?["values"]?.vals ?? [:])
      return try reply(try await wait(name), body)
    case "read_job":
      if let standing { answered += 1; return try reply(standing, body) }
      return try reply(try await wait(name), body)
    default:
      unknown = "A call that this runner does not know: \(name)"
      return (Data(), 500)
    }
  }
  private func wait(_ name: String) async throws -> JSON { try await withCheckedThrowingContinuation { waits.append(Asked(name: name, answer: $0)) } }
  private func reply(_ hears: JSON, _ body: JSON) throws -> (Data, Int) {
    switch hears["answer"]?.text {
    case "none": throw URLError(.networkConnectionLost)
    case "unclear": return (Data("{}".utf8), 200)
    case "refused": return (Data("{\"code\":\"\(hears["code"]!.text!)\"}".utf8), hears["status"]!.number!)
    case "null": return (Data("null".utf8), 200)
    case "job":
      guard case .object(let job)? = hears["job"], let shop = body["shop_id"] else { throw StoryError("a call without its shop, or a story without its job") }
      return (try Contract.write(JSON.object(["shopId": shop, "rightsVersion": .number(1)].merging(job) { $1 })), 200)
    case let other:
      unknown = "An answer that this runner does not know: \(other ?? "none at all")"
      return (Data(), 500)
    }
  }

  func send(_ hears: JSON) async throws {
    try await sendStarts()
    try await sendEnds(hears)
  }
  /// The entry goes out, and its answer is still on its way.
  func sendStarts() async throws {
    try await until("the phone sends") { waits.contains { $0.name == "add_job" } }
    standing = nil
  }
  func sendEnds(_ hears: JSON) async throws {
    guard let one = waits.firstIndex(where: { $0.name == "add_job" }) else { throw StoryError("no entry is on its way") }
    waits.remove(at: one).answer.resume(returning: hears)
    await quiet()
  }
  /// False when the phone did not ask, because the machine had told it this very answer already.
  func read(_ hears: JSON) async throws -> Bool {
    let before = answered
    var known = false
    if let job = hears["job"], let said = try? Contract.read(JobInSnapshot.self, from: job) { known = station.page?.needSnapshot == false && station.page?.jobs[said.id].map { ($0.state, $0.stateVersion) == (said.state, said.stateVersion) } == true }
    standing = hears
    open = 0
    do {
      try await until("the phone asks about the number", seconds: known ? 5 : 150) {
        while let i = waits.firstIndex(where: { $0.name == "read_job" }) { answered += 1; waits.remove(at: i).answer.resume(returning: hears) }
        return answered > before
      }
    } catch { if known, unknown == nil { return false } else { throw error } }
    await quiet()
    if let unknown { throw StoryError(unknown) }
    return true
  }
  /// How many questions of the story have no answer yet.
  private var open = 0
  /// The question goes out, and nothing comes back yet. When one of the story is on its way already, one more goes out beside it, as when the person opens the entry.
  func readStarts(_ id: String) async throws {
    standing = nil
    open += 1
    if open > 1 { Task { [station] in try? await station?.read(id) } }
    try await until("the phone asks about the number") { waits.count { $0.name == "read_job" } >= open }
  }
  /// The answer to the oldest question on its way, or to the one after it, and to that one alone.
  func readEnds(_ hears: JSON, _ question: Int) async throws {
    let away = waits.indices.filter { waits[$0].name == "read_job" }
    guard away.count >= question else { throw StoryError("no such question is on its way") }
    open -= 1
    waits.remove(at: away[question - 1]).answer.resume(returning: hears)
    await quiet()
    if let unknown { throw StoryError(unknown) }
  }
  func machine(_ event: [String: JSON], other: Bool) async throws {
    // A machine that is behind takes nothing away from what the shop answers.
    let said = (event["jobs"]?.list ?? []).compactMap { $0["stateVersion"]?.number } + [event["stateVersion"]?.number].compactMap { $0 }
    let stays = standing?["job"]?["stateVersion"]?.number ?? 0 > said.max() ?? .max
    try await noise(String(decoding: Contract.write(JSON.object(event.merging(["shopId": .text(other ? newNumber() : station.shop!.shopId), "fence": .number(2)]) { $1 })), as: UTF8.self), stays: stays)
  }
  /// Whatever the machine sends. The contract can refuse it, and the phone gets it all the same.
  func noise(_ text: String, stays: Bool = false) async throws {
    if !stays { standing = nil }
    try await until("the live line is open") { socket?.closed == 0 }
    socket!.onMessage?(text)
    await quiet()
  }
  func end() async throws {
    over.insert(station.shop!.shopId)
    try await until("the live line is open") { socket?.closed == 0 }
    socket!.onClose?()
    try await until("the phone knows that the shop is over") { station.link == .ended }
    // Its time is up too, for a phone that is opened again and has only its own clock. The next shop begins here.
    now = ends + 1
    ends = now + Self.lives
    await quiet()
  }
  /// What iOS says about the network. The entries wait for it. The door can still answer, and that is how a story ends a shop here.
  func online(_ on: Bool) async {
    offline = !on
    await station.setOffline(!on)
    await quiet()
  }
}
