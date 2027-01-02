import Foundation
import Testing
@testable import Kit

private let token = "abcdefghij_KLMNOPQRST-0123"

/// A name, and the two other boxes that the old program needs.
@MainActor func fillIn(_ form: FormModel, _ name: String) {
  for (key, value) in [("name", name), ("postcode", "13010-000"), ("state", "SP")] { form.change(form.fields.first { $0.key == key }!, to: value) }
}

@MainActor final class Drawer: ShopKeeping {
  var shops: [KeptShop] = []
  /// The one that counts between two changes.
  var shop: KeptShop? { get { shops.first } set { shops = newValue.map { [$0] } ?? [] } }
  /// Until the first unlock of the phone.
  var locked = false
  struct Locked: Error {}
  func read() throws -> [KeptShop] { if locked { throw Locked() } else { shops } }
  func write(_ shops: [KeptShop]) throws { if locked { throw Locked() } else { self.shops = shops } }
}

/// The whole app without a screen, against a server that keeps jobs as the real one does.
/// Its closures hold it, because a slow call can end after the test.
@MainActor final class World {
  let server = FakeServer(), timers = Timers(), drawer = Drawer()
  let folder = FileManager.default.temporaryDirectory.appending(path: "1994-" + newNumber())
  var sockets: [FakeSocket] = [], errors: [any Error] = [], news: [TypingState] = []
  var jobs: [String: JobInSnapshot] = [:]
  /// The rights of the person in this shop, as the last picture named them.
  var rights = 1
  var door = "aws"
  var guest = Recorded.read(GuestShop.self, "requests/guest-shop")
  var station: Station!

  init(connected: Bool = true) throws {
    let ends = timers.now + 3600
    guest.endsAt = ISO8601DateFormatter().string(from: ends)
    timers.now = moment(LiveTests.aws.endsAt)! - 600
    guest.endsAt = ISO8601DateFormatter().string(from: timers.now + 3600)
    server.answer = { try self.answer($0) }
    try restart(connected: connected)
  }
  func restart(connected: Bool = true) throws {
    let backend = connected ? Backend(BackendTests.there, later: timers.later, send: server.send) : nil
    station = Station(storage: try Storage(folder.appending(path: "line-3.db")), backend: backend, keeper: drawer, device: Device(folder.appending(path: "device")), clock: timers.clock,
                      connect: { self.sockets.append(FakeSocket($0)); return self.sockets.last! })
    station.onError = { self.errors.append($0) }
    station.onNews = { self.news.append($0) }
  }
  private func answer(_ call: FakeServer.Call) throws -> (Data, Int) {
    guard case .object(let body) = call.body else { return (Data(), 400) }
    func text(_ key: String) -> String { if case .text(let t)? = body[key] { t } else { "" } }
    switch call.path {
    case "open_guest_shop": return (json(guest), 200)
    case "door":
      let status = ["aws": 200, "old-pc": 200, "starting": 202, "database": 202, "wait": 202, "old-app": 426, "practice": 503][door]!
      return (json(Recorded.value("requests/door-answer-" + door)), status)
    case "wake": return (json(Recorded.value("requests/wake-answer")), 200)
    case "add_job":
      let job = try Contract.read(CloudJob.self, from: body["job"]!).job
      let made = jobs[job.id] ?? JobInSnapshot(id: job.id, kind: job.kind, state: .waiting, stateVersion: 1, queuePosition: 0, reason: nil, receipt: nil)
      jobs[job.id] = made
      return (json(made), 200)
    case "read_job":
      // Like the real one it names the rights of now. One that always names older ones would be asked without an end.
      return (jobs[text("job_id")].map { json($0, rights: rights) } ?? Data("null".utf8), 200)
    default: return (Data("{}".utf8), 200)
    }
  }
  func say(_ body: LiveEvent.Body, _ seq: Int) {
    // What the line says of an entry, the shop says too when it is asked.
    if case .snapshot(let picture) = body { rights = max(rights, picture.rightsVersion) }
    for job in body.jobs where job.stateVersion > jobs[job.id]?.stateVersion ?? 0 { jobs[job.id] = job }
    sockets.last!.say(LiveEvent(shopId: guest.shopId, fence: 7, seq: seq, body: body))
  }
  func snapshot(_ seq: Int = 1, _ jobs: [JobInSnapshot] = []) { say(.snapshot(.init(headRev: 41, eventNo: 100 + seq, power: .on, paused: false, jobs: jobs)), seq) }
  /// What would go, as the shop says it: one row, for the book that this phone knows.
  func preview(_ id: String, head: Int? = nil, rows: [Vals] = [["name": "MARIA", "state": "SP"]]) -> UndoPreview {
    UndoPreview(previewId: newNumber(), targetJobId: id, expectedHead: head ?? station.page?.headRev ?? 1, gone: rows.map(Self.row), laterJobs: 0, endsAt: guest.endsAt)
  }
  /// The row that an undo takes away. Like every row of this form it has the box with the key, unless there is nothing in it at all.
  static func row(_ words: Vals) -> RowChange { RowChange(file: "CVBCLIEN.DBF", rowNumber: 23, key: "7", before: words.values.allSatisfy(\.isEmpty) ? words : words.merging(["code": "7"]) { $1 }, after: nil, beforeBytes: nil, afterBytes: nil) }
  func onDisk(_ letters: String) -> Bool {
    let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
    return files.contains { (try? Data(contentsOf: $0))?.range(of: Data(letters.utf8)) != nil }
  }
  func saved(_ id: String, rev: Int = 42) -> JobInSnapshot {
    var job = Recorded.event("job-saved").job.job
    (job.id, job.receipt!.jobId, job.receipt!.rev) = (id, id, rev)
    // The machine typed exactly this entry. The program picked the number of a new customer.
    if let entry = station.mine.first(where: { $0.id == id }) {
      job.receipt!.changedRowKey = entry.row?.key ?? "7"
      job.receipt!.fields = entry.kind == .add ? added(entry.send, key: "7") : entry.send.map { line($0, $1) }
      (job.receipt!.rowsBefore, job.receipt!.rowsAfter) = (22, entry.kind == .add ? 23 : 22)
    }
    return job
  }
}

@MainActor @Suite struct StationTests {
  func form(_ world: World) -> FormModel { FormModel(world.station, reader: Reader(order: .dmy)) }
  func fill(_ form: FormModel, _ name: String) { fillIn(form, name) }

  @Test func without_an_address_it_says_so_and_keeps_the_entry() async throws {
    let world = try World(connected: false), form = form(world)
    await world.station.begin()
    fill(form, "Maria")
    await form.save()
    let id = try #require(form.shown)
    #expect(world.station.link == .off && world.station.waiting == 1 && world.server.calls.isEmpty)
    #expect(world.station.said(id).status.name == .waiting_on_phone && world.station.said(id).why == .off)
    // A later build that has an address sends the same entry with the same number.
    try world.restart()
    await world.station.begin()
    #expect(world.station.waiting == 1)
    try await world.station.openGuestShop()
    await until { world.station.unanswered == 0 }
    #expect(world.server.paths.filter { $0 == "add_job" }.count == 1 && world.jobs[id] != nil && world.station.unanswered == 0)
  }
  @Test func from_save_to_saved() async throws {
    let world = try World(), form = form(world)
    try await world.station.openGuestShop()
    world.snapshot()
    fill(form, "Maria")
    await form.save()
    let id = try #require(form.shown)
    await until { world.station.said(id).status.name == .waiting }
    var job = world.jobs[id]!
    (job.state, job.stateVersion, job.queuePosition) = (.typing, 2, nil)
    world.say(.job(.init(headRev: 41, job: job)), 2)
    world.say(.box(.init(jobId: id, key: "name", phase: .started)), 3)
    #expect(world.station.said(id).status.name == .typing && world.station.boxNow?.key == "name")
    world.say(.job(.init(headRev: 42, job: { var s = world.saved(id); s.stateVersion = 4; return s }())), 4)
    await until { world.station.said(id).status.name == .saved }
    #expect(world.station.said(id).status.name == .saved && world.station.said(id).status.line != nil)
    // A late "typing" changes nothing, and nobody is told about it.
    let told = world.news.count
    world.say(.job(.init(headRev: 42, job: job)), 5)
    await until { world.station.said(id).status.name == .saved }
    #expect(world.station.said(id).status.name == .saved && world.news.count == told)
    #expect(world.news.last?.shown == .saved, "what the lock screen says")
    #expect(world.station.mine[0].last?.state == .saved)
  }
  /// The system wakes the app when the server answers. The phone may still think that it has no signal.
  @Test func woken_up_it_sends_all_that_waits_once_and_under_the_same_numbers() async throws {
    let world = try World(), form = form(world)
    try await world.station.openGuestShop()
    world.snapshot()
    await world.station.setOffline(true)
    var ids: [String] = []
    for name in ["Maria", "Ana"] {
      fill(form, name)
      await form.save()
      ids.append(try #require(form.shown))
      form.another()
    }
    #expect(ids.allSatisfy { world.station.said($0).status.name == .waiting_on_phone } && !world.server.paths.contains("add_job"))
    #expect(try await world.station.atStake() == Stake(never: 2))
    // The first try is lost on its way. Asked again, the shop does not know the number, so the same one goes again.
    let answer = world.server.answer
    world.server.answer = { call in if call.path == "add_job" { throw URLError(.networkConnectionLost) }; return try await answer(call) }
    await world.station.look(false)
    await world.station.sendWaiting()
    #expect(try await world.station.atStake() == Stake(never: 1, unknown: 1))
    world.server.answer = answer
    for _ in 0..<2 { await world.station.sendWaiting() }
    await until { world.station.unanswered == 0 }
    #expect(Set(world.jobs.keys) == Set(ids) && world.station.unanswered == 0)
    let sent = world.server.calls.filter { $0.path == "add_job" }.compactMap { try? Contract.read(CloudJob.self, from: { if case .object(let body) = $0 { body["job"]! } else { .null } }($0.body)).job.id }
    #expect(sent == [ids[0], ids[0], ids[1]])
  }
  @Test func woken_up_in_the_middle_of_a_deletion_it_sends_nothing() async throws {
    let world = try World(), form = form(world), gate = Gate()
    try await world.station.openGuestShop()
    await world.station.setOffline(true)
    fill(form, "Maria")
    await form.save()
    let answer = world.server.answer
    world.server.answer = { call in if call.path == "end_guest_shop" { await gate.wait() }; return try await answer(call) }
    let deletion = Task { try await world.station.deleteEverything() }
    await until { world.server.paths.contains("end_guest_shop") }
    await world.station.sendWaiting()
    #expect(!world.server.paths.contains("add_job"))
    gate.release()
    try await deletion.value
    #expect(!world.server.paths.contains("add_job") && world.station.mine.isEmpty)
  }
  @Test func a_restart_goes_on_in_the_same_shop_and_shows_what_was_known_with_its_time() async throws {
    let world = try World(), form = form(world)
    try await world.station.openGuestShop()
    world.snapshot()
    fill(form, "Maria")
    await form.save()
    let id = form.shown!
    world.say(.job(.init(headRev: 42, job: world.saved(id))), 2)
    await until { (try? await world.station.storage.mine().first?.last?.state) == .saved }
    try world.restart()
    await world.station.begin()
    #expect(world.server.paths.filter { $0 == "open_guest_shop" }.count == 1)
    let said = world.station.said(id)
    #expect(said.status.name == .saved && said.known?.state == .saved && said.status.line == nil, "what was proven, with its time")
    world.station.shows(entry: id)
    world.snapshot(1, [world.saved(id, rev: 40)])
    await until { world.station.said(id).status.name == .saved && world.station.said(id).known == nil }
    #expect(world.station.said(id).status.name == .saved && world.station.said(id).known == nil)
  }
  @Test func a_shop_that_ended_is_said_and_never_saved() async throws {
    let world = try World(), form = form(world)
    try await world.station.openGuestShop()
    world.snapshot()
    fill(form, "Maria")
    await form.save()
    await until { world.station.unanswered == 0 }
    world.server.answer = { _ in (Data(), 410) }
    world.sockets.last!.onClose?()
    await world.timers.all.last { !$0.cancelled && $0.seconds == 0.5 }!.run()
    #expect(world.station.link == .ended)
    #expect(world.station.said(form.shown!) == Said(status: Status(name: .unsure, offline: false, waiting: 0), why: .ended, over: true))
  }
  @Test(arguments: [("full", Station.Link.busy), ("off", .closed)]) func no_free_computer_is_said_and_nothing_pretends(_ why: String, _ link: Station.Link) async throws {
    let world = try World(), old = world.server.answer
    world.server.answer = { call in call.path == "door" ? (Data(#"{"source":"practice","reason":"\#(why)"}"#.utf8), 503) : try await old(call) }
    try await world.station.openGuestShop()
    #expect(world.station.link == link && world.sockets.isEmpty)
    #expect(world.station.phone.mode == .cloud && world.station.said("x").status.name == .machine_wait && world.station.said("x").why == link)
  }
  @Test func offline_waits_and_goes_when_the_phone_is_back() async throws {
    let world = try World(), form = form(world)
    try await world.station.openGuestShop()
    world.snapshot()
    await world.station.setOffline(true)
    fill(form, "Maria")
    await form.save()
    #expect(world.station.waiting == 1 && world.station.said(form.shown!).status.name == .waiting_on_phone && world.jobs.isEmpty)
    await world.station.setOffline(false)
    await until { world.station.unanswered == 0 }
    #expect(world.jobs.count == 1)
  }

  /// A slow network never holds the screen: the answer page is there as soon as the entry is on the disk.
  @Test func save_does_not_wait_for_the_network() async throws {
    let world = try World(), form = form(world), gate = Gate(), usual = world.server.answer
    try await world.station.openGuestShop()
    world.snapshot()
    world.server.answer = { call in
      if call.path == "add_job" { await gate.wait() }
      return try await usual(call)
    }
    fill(form, "Maria")
    await form.save()
    #expect(form.shown != nil && world.station.waiting == 1 && world.jobs.isEmpty)
    gate.release()
    await until { world.station.unanswered == 0 }
    #expect(world.jobs.count == 1)
  }

  // MARK: Delete everything

  @Test func delete_ends_the_shop_first_and_leaves_nothing() async throws {
    let world = try World(), form = form(world)
    try await world.station.openGuestShop()
    world.snapshot()
    fill(form, "PRIVATE NAME")
    await form.save()
    #expect(world.onDisk("PRIVATE NAME"))
    var forgot = 0
    world.station.onForget = { forgot += 1 }
    world.server.answer = { _ in throw URLError(.notConnectedToInternet) }
    await #expect(throws: ServerError(status: 0)) { try await world.station.deleteEverything() }
    #expect(world.onDisk("PRIVATE NAME") && forgot == 0) // not reached, so nothing is taken away and nothing is claimed
    world.server.answer = { _ in (Data("null".utf8), 200) }
    try await world.station.deleteEverything()
    #expect(world.server.paths.last == "end_guest_shop" && forgot == 1)
    #expect(world.station.mine.isEmpty && world.station.shop == nil && world.drawer.shop == nil && world.station.link == .resting)
    #expect(!world.onDisk("PRIVATE NAME"))
  }
  /// Everything a person can leave behind, looked at in one place. The app's own places (Keychain, lock screen, files of the
  /// background send) are looked at by the UI test with the same name.
  @Test func delete_reaches_everything() async throws {
    let world = try World(), form = form(world), usual = world.server.answer
    try await world.station.openGuestShop()
    world.snapshot()
    func send(_ name: String) async -> String { form.another(); fill(form, name); await form.save(); return form.shown! }
    // One with a receipt.
    let saved = await send("NAME SAVED")
    await until { world.jobs[saved] != nil }
    world.say(.job(.init(headRev: 42, job: world.saved(saved))), 2)
    await until { world.station.job(saved)?.receipt != nil }
    // One that the server refused for good.
    world.server.answer = { $0.path == "add_job" ? (Data(#"{"code":"23505"}"#.utf8), 400) : try await usual($0) }
    let failed = await send("NAME FAILED")
    await until { !world.station.failed.isEmpty }
    // One without a clear answer, which waits to be read back, and one behind it in the line.
    world.server.answer = { ["add_job", "read_job"].contains($0.path) ? (Data(), 0) : try await usual($0) }
    let unclear = await send("NAME UNCLEAR")
    await until { world.server.paths.last == "add_job" || world.server.paths.last == "read_job" }
    let behind = await send("NAME BEHIND")
    // One that never reached the line.
    var loose = Entry(id: newNumber(), formId: "customer", formVersion: 1, values: ["name": "NAME LOOSE"], send: ["name": "NAME LOOSE"], at: world.timers.now)
    loose.shopId = world.guest.shopId
    try await world.station.storage.keep(loose, life: 0)
    // An open question, and a draft.
    await form.invite("invitation-1")
    form.another()
    fill(form, "NAME DRAFT")
    let old = try #require(world.server.calls.last { $0.path == "add_job" }.flatMap { call -> String? in
      guard case .object(let body) = call.body, case .object(let job)? = body["job"], case .text(let id)? = job["deviceId"] else { return nil }
      return id
    })
    let marks = ["NAME ", old, world.guest.shopId, saved, failed, unclear, behind, loose.id]
    for mark in marks { #expect(world.onDisk(mark), "\(mark) was never there, so its absence would prove nothing") }
    #expect(world.drawer.shop != nil && world.station.unanswered >= 2)

    var state = "", told = 0
    world.station.onNews = { _ in told += 1 }
    world.station.onForget = { state = "\(world.station.shop == nil) \(world.station.outbox == nil) \(world.station.page == nil)" }
    world.server.answer = usual
    await form.deleteEverything()

    #expect(form.trouble == nil && state == "true true true" && told == 0) // the lock screen forgets when nothing can come any more
    for mark in marks + [world.guest.guestCredential] { #expect(!world.onDisk(mark), "\(mark) is still on the disk") }
    #expect(world.drawer.shop == nil && world.station.backend?.session == nil)
    #expect(world.station.mine.isEmpty && world.station.failed.isEmpty && world.station.book.all.isEmpty && world.station.unanswered == 0 && world.station.page == nil)
    #expect(form.isEmpty && form.shown == nil && form.invited == nil)

    // The same app goes on, and nothing ties the next entry to the old ones.
    try await world.station.openGuestShop()
    let next = await send("NEXT")
    await until { world.jobs[next] != nil }
    let sent = try #require(world.server.calls.last { $0.path == "add_job" })
    guard case .object(let body) = sent.body, case .object(let job)? = body["job"], case .text(let new)? = job["deviceId"] else { Issue.record("no device"); return }
    #expect(new != old && UUID(uuidString: new) != nil && !world.onDisk(old))
    // It stays the same number from then on, also after a new start.
    #expect(try Device(world.folder.appending(path: "device")).kept() == new)
  }
  @Test(arguments: [200, 400, 0]) func delete_while_a_send_is_under_way_stays_deleted(_ status: Int) async throws {
    let world = try World(), form = form(world), gate = Gate(), usual = world.server.answer
    try await world.station.openGuestShop()
    world.snapshot()
    world.server.answer = { call in
      if call.path != "add_job" { return try await usual(call) }
      await gate.wait()
      if status == 0 { throw URLError(.timedOut) }
      return status == 200 ? try await usual(call) : (Data(#"{"code":"23505"}"#.utf8), status)
    }
    fill(form, "PRIVATE NAME")
    let save = Task { await form.save() }
    await until { world.server.paths.contains("add_job") }
    try await world.station.deleteEverything()
    gate.release()
    await save.value
    try await Task.sleep(for: .milliseconds(30))
    #expect(world.station.mine.isEmpty && world.station.failed.isEmpty && world.station.unanswered == 0)
    #expect(!world.onDisk("PRIVATE NAME"))
  }
  /// The socket or the database can still speak about an entry that was just taken away.
  @Test func late_news_about_a_deleted_entry_is_not_told() async throws {
    let world = try World(), form = form(world)
    try await world.station.openGuestShop()
    world.snapshot()
    fill(form, "PRIVATE NAME")
    await form.save()
    let id = form.shown!, socket = world.sockets.last!
    try await world.station.deleteEverything()
    let told = world.news.count
    socket.say(LiveEvent(shopId: world.guest.shopId, fence: 7, seq: 2, body: .job(.init(headRev: 42, job: world.saved(id)))))
    try await Task.sleep(for: .milliseconds(30))
    #expect(world.news.count == told && world.station.page == nil && !world.onDisk("PRIVATE NAME"))
  }
}

/// Which shop an entry may go to, and what a slow answer may still do after the person left.
@MainActor @Suite struct ShopChangeTests {
  /// A world where "join_guest_shop" gives another shop, and where each call can be held back.
  func world(connected: Bool = true) throws -> (World, GuestShop) {
    let world = try World(connected: connected), usual = world.server.answer
    var other = world.guest
    (other.shopId, other.guestCredential) = ("0f0e0d0c-0b0a-4900-8807-060504030201", String(other.guestCredential.reversed()))
    world.server.answer = { call in call.path == "join_guest_shop" ? (json(other), 200) : try await usual(call) }
    return (world, other)
  }
  func save(_ world: World, _ name: String) async -> FormModel {
    let form = FormModel(world.station, reader: Reader(order: .dmy))
    fillIn(form, name)
    await form.save()
    return form
  }
  func sentTo(_ world: World) -> [String] {
    world.server.calls.filter { $0.path == "add_job" }.map { call in
      guard case .object(let body) = call.body, case .object(let job)? = body["job"], case .text(let shop)? = job["shopId"] else { return "?" }
      return shop
    }
  }
  func ended(_ world: World) -> [String] {
    world.server.calls.filter { $0.path.hasPrefix("end_guest_s") }.map { call in
      guard case .object(let body) = call.body, case .text(let key)? = body["guest_credential"] else { return "?" }
      return key
    }
  }

  @Test func entries_of_one_shop_never_go_to_another() async throws {
    let (world, other) = try world()
    try await world.station.openGuestShop()
    world.snapshot()
    await world.station.setOffline(true)
    _ = await save(world, "PRIVATE NAME")
    // Also one that never reached the line, as when the phone died between the two writes.
    let half = Entry(id: newNumber(), formId: "customer", formVersion: 1, values: ["name": "HALF NAME"], send: ["name": "HALF NAME"], at: world.timers.now)
    var forA = half
    forA.shopId = world.guest.shopId
    try await world.station.storage.keep(forA, life: 0)
    // It says how many would be lost before it uses the invitation, and changes nothing.
    await #expect(throws: WouldLose(stake: Stake(never: 2))) { try await world.station.join("abcd-1234") }
    #expect(!world.server.paths.contains("join_guest_shop") && world.station.shop == world.guest && world.onDisk("HALF NAME"))
    try await world.station.join("abcd-1234", losing: Stake(never: 2))
    await world.station.setOffline(false)
    try await Task.sleep(for: .milliseconds(30))
    #expect(world.station.shop == other && world.station.joined && world.station.unanswered == 0 && world.station.mine.isEmpty)
    #expect(sentTo(world).isEmpty && !world.onDisk("PRIVATE NAME") && !world.onDisk("HALF NAME"))
    // The way is open, so nothing above is empty because nothing goes at all.
    _ = await save(world, "Maria")
    await until { world.station.unanswered == 0 }
    #expect(sentTo(world) == [other.shopId])
  }
  /// A tap can still be under way when the phone is in the next shop already, and its entries are not read yet.
  @Test func a_shop_is_never_asked_about_an_entry_of_the_shop_before() async throws {
    let (world, other) = try world()
    try await world.station.openGuestShop()
    let form = await save(world, "Maria"), id = form.shown!
    await until { world.station.unanswered == 0 }
    func asked(_ shop: String) -> Int { world.server.calls.count { $0.path == "read_job" && $0.body["shop_id"]?.text == shop } }
    Task { try? await world.station.ask(id) }
    await until { asked(world.guest.shopId) > 0 }
    var late = 0
    world.station.onForget = {
      late += 1
      Task { try? await world.station.ask(id) }
      Task { _ = try? await world.station.isThere(id) }
      for _ in 0..<50 { await Task.yield() }
    }
    try await world.station.join("abcd-1234", losing: world.station.atStake())
    for _ in 0..<50 { await Task.yield() }
    #expect(late == 1 && world.station.shop == other && asked(other.shopId) == 0)
  }
  @Test func an_entry_from_before_any_shop_asks_before_it_goes_to_a_joined_one() async throws {
    let (world, other) = try world()
    let form = await save(world, "Maria")
    #expect(world.station.waiting == 1)
    try await world.station.join("abcd-1234")
    try await Task.sleep(for: .milliseconds(30))
    #expect(world.station.unasked == 1 && world.station.waiting == 1 && sentTo(world).isEmpty)
    // Also not after a restart: the phone still knows that the shop is somebody else's.
    try world.restart()
    await world.station.begin()
    try await Task.sleep(for: .milliseconds(30))
    #expect(world.station.joined && world.station.unasked == 1 && sentTo(world).isEmpty)
    try await world.station.sendUnasked()
    await until { world.station.unanswered == 0 }
    #expect(sentTo(world) == [other.shopId] && world.station.unasked == 0 && world.station.mine[0].id == form.shown && world.station.mine[0].shopId == other.shopId)
  }
  @Test func a_shop_that_ran_out_keeps_its_unsent_entries_until_the_person_agrees() async throws {
    let (world, _) = try world()
    try await world.station.openGuestShop()
    world.snapshot()
    await world.station.setOffline(true)
    _ = await save(world, "PRIVATE NAME")
    world.timers.now += 7200
    try world.restart()
    await world.station.begin()
    #expect(world.station.link == .ended && world.onDisk("PRIVATE NAME"))
    await #expect(throws: WouldLose(stake: Stake(never: 1))) { try await world.station.openGuestShop() }
    #expect(world.onDisk("PRIVATE NAME"))
    world.guest.shopId = newNumber()
    try await world.station.openGuestShop(losing: Stake(never: 1))
    #expect(!world.onDisk("PRIVATE NAME") && sentTo(world).isEmpty && world.station.shop != nil)
  }

  /// A planted sticker must not move a phone to a stranger's shop, so the question comes also when nothing would be lost.
  @Test func an_invitation_touches_nothing_before_the_yes() async throws {
    let (world, other) = try world(), form = FormModel(world.station)
    try await world.station.openGuestShop()
    world.snapshot()
    await until { world.server.paths.contains("wake") } // the quiet call of the opening
    let before = world.server.paths.count
    await form.invite("abcd-1234")
    try await Task.sleep(for: .milliseconds(30))
    #expect(form.invited == FormModel.Invited(invitation: "abcd-1234", leaving: .init(stake: Stake(), writing: .nothing)))
    #expect(world.server.paths.count == before && world.station.shop == world.guest && !world.station.joined)
    await form.accept()
    #expect(world.station.shop == other && world.station.joined && form.invited == nil)
  }
  @Test func a_no_leaves_the_shop_the_key_and_the_unsent_entries_as_they_were() async throws {
    let (world, _) = try world()
    try await world.station.openGuestShop()
    world.snapshot()
    await world.station.setOffline(true)
    await until { world.server.paths.contains("wake") } // the quiet call of the opening
    let form = await save(world, "PRIVATE NAME"), shown = form.shown, before = world.server.paths.count, kept = world.drawer.shop
    await form.invite("abcd-1234")
    #expect(form.invited?.leaving.stake == Stake(never: 1))
    form.decline()
    await form.accept() // a late tap on a question that is gone
    #expect(form.invited == nil && form.shown == shown && shown != nil && world.server.paths.count == before)
    #expect(world.station.shop == world.guest && world.drawer.shop == kept && world.station.backend?.session?.guestCredential == world.guest.guestCredential)
    #expect(world.station.waiting == 1 && world.onDisk("PRIVATE NAME"))
  }
  @Test func one_question_says_also_how_many_are_lost() async throws {
    let (world, other) = try world()
    try await world.station.openGuestShop()
    world.snapshot()
    await world.station.setOffline(true)
    let form = await save(world, "PRIVATE NAME")
    await form.invite("abcd-1234")
    // One more entry since the question was asked: it asks again with the new number, and nothing has been used.
    let half = Entry(id: newNumber(), formId: "customer", formVersion: 1, values: ["name": "HALF NAME"], send: ["name": "HALF NAME"], at: world.timers.now)
    var late = half
    late.shopId = world.guest.shopId
    try await world.station.storage.keep(late, life: 0)
    await form.accept()
    #expect(form.invited?.leaving.stake == Stake(never: 2) && form.wouldLose == nil && form.trouble == nil && world.station.shop == world.guest && !world.server.paths.contains("join_guest_shop"))
    await form.accept()
    #expect(world.station.shop == other && form.invited == nil && !world.onDisk("PRIVATE NAME") && !world.onDisk("HALF NAME"))
  }
  @Test func a_second_invitation_does_not_change_the_question_on_the_screen() async throws {
    let (world, _) = try world(), form = FormModel(world.station)
    await form.invite("abcd-1234")
    await form.invite("stranger-9")
    #expect(form.invited?.invitation == "abcd-1234")
  }
  @Test func a_join_that_fails_keeps_the_question_and_the_shop() async throws {
    let (world, _) = try world(), usual = world.server.answer, form = FormModel(world.station)
    try await world.station.openGuestShop()
    world.server.answer = { $0.path == "join_guest_shop" ? (Data(), 404) : try await usual($0) }
    await form.invite("abcd-1234")
    await form.accept()
    #expect(form.trouble == .failed && form.invited != nil && world.station.shop == world.guest)
  }
  @Test func a_join_label_in_front_of_a_box_changes_nothing() async throws {
    let (world, _) = try world(), form = FormModel(world.station)
    try await world.station.openGuestShop()
    await until { world.server.paths.contains("wake") } // the quiet call of the opening
    let before = world.server.paths.count
    func read(_ text: String) -> Scanned { Scanned(text, form: form.form, fields: form.fields, reader: form.reader, site: Site("https://1994.example")) }
    #expect(read("https://1994.example/join#" + token) == .invitation && read(" https://1994.example/join#\(token)\n") == .invitation)
    // A sticker of somebody else is no invitation, and it goes into no box either.
    #expect(read("https://other.example/join#" + token) == .noInvitation && read("https://1994.example/join#") == .noInvitation)
    #expect(form.invited == nil && form.isEmpty && world.station.shop == world.guest && world.server.paths.count == before)
  }
  @Test func a_shop_has_a_short_mark_until_it_has_a_name() async throws {
    let (world, other) = try world()
    try await world.station.openGuestShop()
    #expect(world.station.joinedMark == nil)
    try await world.station.join("abcd-1234")
    #expect(world.station.joinedMark == String(other.shopId.suffix(4)).uppercased())
  }

  @Test func delete_during_a_slow_join_leaves_no_credential_no_shop_and_no_entry() async throws {
    let (world, other) = try world(), gate = Gate(), usual = world.server.answer
    try await world.station.openGuestShop()
    world.snapshot()
    _ = await save(world, "PRIVATE NAME")
    await until { world.station.unanswered == 0 }
    world.server.answer = { call in
      if call.path == "join_guest_shop" { await gate.wait() }
      return try await usual(call)
    }
    let join = Task { try await world.station.join("abcd-1234") }
    await until { world.server.paths.contains("join_guest_shop") }
    try await world.station.deleteEverything()
    gate.release()
    await #expect(throws: Misuse.anotherShop) { try await join.value }
    #expect(world.station.shop == nil && world.drawer.shop == nil && world.station.backend?.session == nil && world.station.link == .resting)
    #expect(world.station.mine.isEmpty && !world.onDisk("PRIVATE NAME"))
    #expect(ended(world) == [world.guest.guestCredential, other.guestCredential]) // both sessions are over on the server
  }
  @Test func delete_while_a_guest_shop_opens_leaves_no_credential() async throws {
    let (world, _) = try world(), gate = Gate(), usual = world.server.answer
    world.server.answer = { call in
      if call.path == "open_guest_shop" { await gate.wait() }
      return try await usual(call)
    }
    let open = Task { try await world.station.openGuestShop() }
    await until { world.server.paths.contains("open_guest_shop") }
    try await world.station.deleteEverything()
    gate.release()
    try await open.value
    #expect(world.station.shop == nil && world.drawer.shop == nil && world.station.backend?.session == nil && world.sockets.isEmpty)
    #expect(ended(world) == [world.guest.guestCredential])
  }
  @Test func two_joins_at_once_end_with_the_last_one() async throws {
    let (world, other) = try world(), usual = world.server.answer, first = Gate()
    var third = other
    (third.shopId, third.guestCredential) = ("1f0e0d0c-0b0a-4900-8807-060504030201", "Z" + other.guestCredential.dropFirst())
    world.server.answer = { call in
      guard call.path == "join_guest_shop" else { return try await usual(call) }
      guard case .object(let body) = call.body, body["invitation"] == .text("first-one") else { return (json(third), 200) }
      await first.wait()
      return (json(other), 200)
    }
    let slow = Task { try await world.station.join("first-one") }
    await until { world.server.paths.contains("join_guest_shop") }
    try await world.station.join("second-one")
    first.release()
    await #expect(throws: Misuse.anotherShop) { try await slow.value }
    #expect(world.station.shop == third && world.drawer.shop == KeptShop(third, joined: true) && world.station.backend?.session?.shopId == third.shopId)
    #expect(ended(world) == [other.guestCredential])
  }
  /// The door of the shop before says "no such shop". That is not about the present one.
  @Test func a_late_no_from_the_shop_before_does_not_end_the_new_one() async throws {
    let (world, other) = try world(), gate = Gate(), usual = world.server.answer
    world.server.answer = { call in
      guard call.path == "door", case .object(let body) = call.body, body["shopId"] == .text(world.guest.shopId) else { return try await usual(call) }
      await gate.wait()
      return (Data(), 410)
    }
    let open = Task { try await world.station.openGuestShop() }
    await until { world.server.paths.contains("door") }
    try await world.station.join("abcd-1234")
    gate.release()
    try await open.value
    #expect(world.station.shop == other && world.station.link != .ended)
  }
}

@MainActor @Suite struct FormTests {
  func form() throws -> (World, FormModel) {
    let world = try World(connected: false)
    return (world, FormModel(world.station, reader: Reader(order: .dmy)))
  }
  /// The same in a shop that cannot be reached at the moment.
  func shopForm() async throws -> (World, FormModel) {
    let world = try World()
    try await world.station.openGuestShop()
    await world.station.setOffline(true)
    return (world, FormModel(world.station, reader: Reader(order: .dmy)))
  }
  func field(_ form: FormModel, _ key: String) -> Field { form.fields.first { $0.key == key }! }

  @Test func save_goes_to_the_first_box_that_needs_the_person() async throws {
    let (world, form) = try form()
    await form.save()
    #expect(form.ask == "name" && form.asks == 1 && form.shown == nil && world.station.unanswered == 0)
    fillIn(form, "Maria")
    #expect(form.ask == nil)
    form.change(field(form, "city"), to: "\u{141}\u{f3}d\u{17a}")
    await form.save()
    #expect(form.ask == "city")
  }
  @Test func every_box_of_a_new_entry_is_sent_also_an_empty_one() async throws {
    let (world, form) = try form()
    fillIn(form, "Jo\u{e3}o")
    await form.save()
    #expect(world.station.mine[0].send == allBoxes(["name": "JO\u{c3}O", "postcode": "13010000", "state": "SP"]))
    #expect(Set(world.station.mine[0].send.keys) == Set(Form.sccvCustomer.fields.map(\.key)).subtracting(["code", "group"]))
    #expect(world.station.mine[0].values == ["name": "Jo\u{e3}o", "postcode": "13010-000", "state": "SP"])
  }
  @Test func two_quick_taps_are_one_entry() async throws {
    let (world, form) = try form()
    fillIn(form, "Maria")
    async let a: Void = form.save()
    async let b: Void = form.save()
    _ = await (a, b)
    #expect(world.station.waiting == 1 && world.station.mine.count == 1)
  }
  @Test func of_an_old_record_only_the_changed_boxes_go() async throws {
    let (world, form) = try await shopForm()
    world.snapshot()
    var row = Recorded.read(RecordRow.self, "shapes/record-row")
    row.values = ["name": "MARIA", "city": "RECIFE"]
    form.open(Found(row: row, shopId: world.station.shop!.shopId, turn: world.station.turn, rights: world.station.book.rights))
    await form.save()
    #expect(form.nothingChanged && world.station.unanswered == 0)
    form.change(field(form, "city"), to: "")
    await form.save()
    let entry = world.station.mine[0]
    #expect(entry.kind == .edit && entry.send == ["city": ""] && entry.row == .init(key: row.key, rowVersion: row.rowVersion, seenHash: row.hash))
  }
  /// Nobody is asked for the savings group, and the old program needs an answer. The database puts it in, from the form.
  @Test func what_nobody_is_asked_for_never_goes_out() async throws {
    let (world, form) = try form()
    fillIn(form, "Maria")
    await form.save()
    let entry = try #require(world.station.mine.first)
    for key in ["group", "code"] { #expect(entry.send[key] == nil && entry.values[key] == nil) }
  }
  @Test func trying_again_and_another_entry_get_new_numbers() async throws {
    let world = try World(), form = FormModel(world.station, reader: Reader(order: .dmy))
    fillIn(form, "Maria")
    await form.save()
    let first = form.shown!
    await form.tryAgain()
    #expect(form.shown == first && form.trouble == .failed, "nobody can be asked, so nothing goes out twice")
    try await world.station.openGuestShop()
    world.snapshot()
    await until { world.station.unanswered == 0 }
    world.snapshot(2, [{ var job = world.saved(first); (job.state, job.receipt) = (.unsure, nil); return job }()])
    // The shop knows the number: the person is warned, and nothing happens before the yes.
    await form.tryAgain()
    #expect(form.mayDouble && form.shown == first && world.station.mine.count == 1)
    await form.typeTwice(form.shown!)
    #expect(form.shown != first && world.station.mine.count == 2 && world.station.mine.allSatisfy { $0.send["name"] == "MARIA" })
    // The shop does not know the number, and the first one was refused meanwhile: it can have been typed before, so the person is asked too, and it
    // goes under the same number.
    let second = form.shown!
    await until { world.station.unanswered == 0 }
    world.say(.job(.init(headRev: 42, job: JobInSnapshot(id: first, kind: .add, state: .refused, stateVersion: 9, queuePosition: nil, reason: nil, receipt: nil))), 3)
    world.jobs[second] = nil
    await form.tryAgain()
    #expect(form.shown == second && form.mayDouble && world.station.mine.count == 2)
    await form.typeTwice(second)
    #expect(form.shown == second && !form.mayDouble && world.station.mine.count == 2)
    await until { world.jobs[second] != nil }
    form.another()
    #expect(form.isEmpty && form.shown == nil)
  }
  /// The box would go from under the finger, and the keyboard with it.
  @Test func a_box_behind_more_stays_when_its_last_letter_goes() throws {
    let (_, form) = try form(), city = try #require(form.fields.first { $0.key == "city" })
    #expect(!form.seen(false).contains { $0.key == "city" }, "the control: it waits behind More")
    form.change(city, to: "C")
    #expect(form.seen(false).contains { $0.key == "city" })
    form.change(city, to: "")
    #expect(form.seen(false).contains { $0.key == "city" } && form.isEmpty)
    form.another()
    #expect(!form.seen(false).contains { $0.key == "city" }, "the next form begins with the first boxes")
  }
  @Test func an_example_fits_every_box_and_says_that_it_is_one() throws {
    for order in [DateRule.Order.dmy, .mdy, .ymd] {
      for turn in 0..<3 {
        let form = Form.sccvCustomer, fields = form.fields(for: .guest), reader = Reader(order: order), values = Example.values(form, fields, turn: turn, reader)
        #expect(values.count == fields.count && values["name"]!.hasPrefix("Sample"))
        for field in fields { #expect(check(field, form.text, values[field.key]!, reader).problems == []) }
      }
    }
  }
  @Test func the_slash_comes_by_itself_and_goes_away_again() {
    #expect(dateTyped(before: "0", now: "03", order: .dmy) == "03/")
    #expect(dateTyped(before: "03/", now: "03", order: .dmy) == "03")
    #expect(dateTyped(before: "03/0", now: "03/02", order: .dmy) == "03/02/")
    #expect(dateTyped(before: "3/", now: "3/2", order: .dmy) == "3/2")
    #expect(dateTyped(before: "199", now: "1994", order: .ymd) == "1994/")
    #expect(dateTyped(before: "", now: "03021994", order: .dmy) == "03/02/1994")
  }
  @Test func digits_of_other_scripts_become_the_old_ones() {
    #expect(latinDigits("\u{6f1}\u{6f9}\u{6f9}\u{6f4} \u{0664} \u{096b}") == "1994 4 5")
  }
  @Test func the_order_of_a_date_comes_from_the_persons_region() {
    #expect(Reader.here(Locale(identifier: "en_US")).order == .mdy && Reader.here(Locale(identifier: "de_DE")).order == .dmy && Reader.here(Locale(identifier: "hu_HU")).order == .ymd)
  }
  @Test func first_boxes_and_yes_or_no() {
    let form = Form.sccvCustomer
    #expect(form.fields(for: .guest).first.map(\.key) == ["name", "address", "postcode", "state"])
    #expect(form.fields.first { $0.key == "postcode" }?.keys == .digits)
    #expect(form.fields.last!.means("S", in: form) == true && form.fields.last!.means("N", in: form) == false)
  }
  /// programs/sccv is the first place: its form was read from the running program. The app carries the same bytes.
  @Test func the_form_is_the_programs_own() throws {
    let folder = Recorded.repo.appending(path: "programs/sccv")
    #expect(try Data(contentsOf: folder.appending(path: "form.json")) == Data(contentsOf: #require(Form.sccvFile)))
    let form = Form.sccvCustomer
    guard case .object(let own) = try JSONDecoder().decode(JSON.self, from: Data(contentsOf: folder.appending(path: "form.json"))), case .list(let boxes)? = own["fields"] else { Issue.record("no form"); return }
    let order = boxes.map { box -> String in
      guard case .object(let field) = box, case .object(let rule)? = field["box"], case .text(let key)? = field["key"], case .bool(let must)? = rule["required"] else { return "?" }
      return key + (must ? "!" : "")
    }
    #expect(form.fields.map { $0.key + ($0.box.required ? "!" : "") } == order && order.count == 11)
    #expect(form.fields(for: .guest).filter(\.box.required).map(\.key) == ["name", "postcode", "state"])
    #expect(form.fields(for: .guest).map(\.key) == ["name", "address", "city", "postcode", "state", "phone", "rg", "cic", "birthday"])
    guard case .object(let manifest) = try JSONDecoder().decode(JSON.self, from: Data(contentsOf: folder.appending(path: "manifest.json"))) else { Issue.record("no manifest"); return }
    #expect([manifest["id"], manifest["name"], manifest["yearProof"]] == [Program.sccv.id, Program.sccv.name, Program.sccv.yearProof].map { .text($0) })
    #expect(Program.sccv.year == 1994)
    #expect(form.fields.compactMap { box in box.fixed.map { [box.key, $0] } } == [["group", "N"]])
    // The box that the machine fills by itself is the key of the map.
    struct Map: Decodable { struct Box: Decodable { var key: String, column: String }; var keyColumn: String, boxes: [Box] }
    let map = try JSONDecoder().decode(Map.self, from: Data(contentsOf: folder.appending(path: "map.json")))
    #expect(map.boxes.filter { $0.column == map.keyColumn }.map(\.key) == [form.rowKey.box] && form.rowKey.picked)
    try form.check()
  }
}

@Suite struct ScanTests {
  @Test func a_vin_proves_itself() {
    #expect(VIN("1M8GDM9AXKP042788")?.proven == true) // the example of 49 CFR 565.15
    #expect(VIN("11111111111111111")?.proven == true)
    #expect(VIN("1M8GDM9A1KP042788")?.proven == false)
    #expect(VIN("I1M8GDM9AXKP042788")?.text == "1M8GDM9AXKP042788")
    #expect(VIN("1M8GDM9AXKP04278O") == nil && VIN("1M8GDM9AXKP04278") == nil && VIN("") == nil)
  }
  /// One wrong letter anywhere is seen, except where two letters have the same value.
  @Test func one_wrong_digit_is_always_seen() {
    let good = Array("1M8GDM9AXKP042788")
    for i in good.indices where i != 8 && good[i].isNumber {
      for d in "0123456789" where d != good[i] {
        var bad = good
        bad[i] = d
        #expect(VIN(String(bad))?.proven == false)
      }
    }
  }
  @Test func our_labels() {
    #expect(Label("1994:record:customer:A:7") == .record(form: "customer", key: "A:7"))
    for bad in ["1994:join:abcd-1234", "1994:other:abcdefgh", "1995:record:customer:A", "https://example.org", "1994:record:customer:"] { #expect(Label(bad) == nil) }
    #expect(Label(Label.record(form: "customer", key: "A:7").text) == .record(form: "customer", key: "A:7"))
  }
  @Test func an_invitation_is_a_link_to_our_own_site() {
    let site = Site("https://1994.example")
    #expect(site != nil && Site("https://1994.example/") == site && Site(" https://1994.EXAMPLE:443 ") == site)
    func read(_ text: String) -> Invitation? { Invitation(link: text, site: site) }
    #expect(read("https://1994.example/join#" + token) == .token(token) && read("HTTPS://1994.Example/join#" + token) == .token(token))
    for bad in ["https://other.example/join#" + token, "https://1994.example.other.example/join#" + token, "https://sub.1994.example/join#" + token, "https://1994.example:8443/join#" + token,
                "https://1994.example@other.example/join#" + token, "https://me@1994.example/join#" + token, "http://1994.example/join#" + token,
                "https://1994.example/join#", "https://1994.example/join", "https://1994.example/join#short", "https://1994.example/join#" + String(repeating: "a", count: 201),
                "https://1994.example/join#" + token + "%20", "https://1994.example/join#" + token + "/x", "https://1994.example/join?a=1#" + token, "https://1994.example/join/#" + token] {
      #expect(read(bad) == .notOurs, "\(bad)")
    }
    for other in ["https://1994.example/other#" + token, "1994:join:" + token, token, "7891000100103", "", "ftp://1994.example/join#" + token] { #expect(read(other) == nil, "\(other)") }
  }
  /// Without an address in the build no link can be ours. Nothing is guessed.
  @Test func without_a_site_no_link_invites() {
    for address in [nil, "", "http://1994.example", "https://", "1994.example", "https://1994.example/page", "https://a@1994.example"] { #expect(Site(address) == nil) }
    #expect(Invitation(link: "https://1994.example/join#" + token, site: nil) == .notOurs)
  }
  @Test func typed_by_hand_is_only_the_token() {
    #expect(Invitation(typed: " \(token)\n") == .token(token))
    for bad in ["", "short", token + " x", token + "\u{301}", "https://1994.example/join#" + token, "1994:join:" + token] { #expect(Invitation(typed: bad) == nil) }
  }
  @Test func a_scan_that_is_not_clear_asks() {
    var form = Form.sccvCustomer
    let reader = Reader()
    guard case .asks("7891000100103", let boxes) = Scanned("7891000100103", form: form, fields: form.fields, reader: reader, site: nil) else { Issue.record("should ask"); return }
    #expect(boxes.map(\.key).contains("name") && !boxes.map(\.key).contains("state"))
    #expect(Scanned("\u{1f98a}", form: form, fields: form.fields, reader: reader, site: nil) == .fitsNothing("\u{1f98a}"))
    form.fields[2].key = "vin"
    form.fields[2].box.key = "vin"
    #expect(Scanned("1m8gdm9axkp042788", form: form, fields: form.fields, reader: reader, site: nil) == .fills(form.fields[2], "1M8GDM9AXKP042788"))
    #expect(Scanned("1M8GDM9A1KP042788", form: form, fields: form.fields, reader: reader, site: nil) == .doubtful(VIN("1M8GDM9A1KP042788")!, [form.fields[2]]))
  }
  private static let then = Date(timeIntervalSince1970: 1_800_000_000)
  /// Nobody asks the shop from the lock screen. So Saved and Undone stand there with their time, and nothing else does.
  @Test func the_lock_screen_says_saved_only_with_its_time() {
    var state = TypingState(Recorded.event("job-saved").job.job, at: Self.then)
    #expect(state.time == Self.then)
    state.kind = .undo
    #expect(state.time == Self.then)
    state.rev = nil
    #expect(state.time == nil, "without a proof there is nothing to give a time to")
    for other in [JobState.waiting, .typing, .checking, .unsure, .refused] {
      state.state = other
      #expect(state.time == nil)
    }
  }
  @Test func a_time_of_another_day_has_its_day() {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(identifier: "America/Sao_Paulo")!
    func told(_ hours: Double) -> String { Self.then.told(now: Self.then + hours * 3600, calendar, Locale(identifier: "en_GB")) }
    #expect(told(0) == "5:00" && told(18) == "5:00", "the same day")
    #expect(told(20) == "15 Jan 2027 at 5:00" && told(-6) == "15 Jan 2027 at 5:00")
  }
  @Test func the_lock_screen_never_goes_back() {
    func state(_ s: JobState, _ v: Int, _ q: Int? = nil) -> TypingState {
      TypingState(JobInSnapshot(id: "a", kind: .add, state: s, stateVersion: v, queuePosition: q, reason: nil, receipt: nil), at: Self.then)
    }
    #expect(TypingState.latest(state(.saved, 4), state(.typing, 2)) == state(.saved, 4))
    #expect(TypingState.latest(state(.saved, 4), state(.unsure, 0)) == state(.unsure, 0), "two different contents, or a shop that does not know the number any more")
    #expect(TypingState.latest(state(.refused, 4), state(.checking, 4)) == state(.checking, 4), "the same version, and less is known of it")
    #expect(TypingState.latest(state(.waiting, 1, 3), state(.waiting, 1, 2)) == state(.waiting, 1, 2))
    #expect(TypingState.latest(state(.typing, 2), state(.saved, 4)) == state(.saved, 4))
    #expect(state(.saved, 4).shown == .checking && !state(.saved, 4).isOver) // no receipt, so it is not called saved
    #expect(TypingState(Recorded.event("job-saved").job.job, at: Self.then).shown == .saved)
    var undo = TypingState(Recorded.event("job-saved").job.job, at: Self.then)
    undo.kind = .undo
    #expect(undo.shown == .undone && undo.isOver)
    undo.rev = nil
    #expect(undo.shown == .checking && !undo.isOver)
  }
  @Test func the_lock_screen_speaks_about_the_entry_that_is_typed() {
    func state(_ id: String, _ s: JobState, _ v: Int = 1) -> TypingState {
      TypingState(JobInSnapshot(id: id, kind: .add, state: s, stateVersion: v, queuePosition: nil, reason: nil, receipt: nil), at: Self.then)
    }
    #expect(TypingState.next(state("a", .typing), state("b", .waiting)).id == "a")
    #expect(TypingState.next(state("a", .waiting), state("b", .typing)).id == "b")
    #expect(TypingState.next(state("a", .refused), state("b", .waiting)).id == "b")
    #expect(TypingState.next(state("a", .checking, 2), state("a", .typing, 1)).state == .checking)
    #expect(TypingState.next(nil, state("a", .waiting)).id == "a")
  }
  /// What goes to Apple for the lock screen holds no word of the entry.
  @Test func the_lock_screen_payload_has_only_these_keys() throws {
    guard case .object(let keys) = try JSONDecoder().decode(JSON.self, from: json(TypingState(Recorded.event("job-saved").job.job, at: Self.then))) else { return }
    #expect(Set(keys.keys) == ["id", "kind", "state", "stateVersion", "rev", "at"])
  }
}
