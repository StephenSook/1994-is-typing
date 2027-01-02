// Rights that go up, a start after the app was closed, late and old answers, a disk that fails in the middle of a step, a new try, an undo and
// two shops, in any order. The same walk as apps/android/app/src/test/kotlin/typing1994/RightsTest.kt. RUNS and SEED change how many and which.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct RightsTests {
  @Test func in_any_order_nothing_of_older_rights_is_shown_and_saved_needs_the_newest_proof() async throws {
    let env = ProcessInfo.processInfo.environment
    let runs = env["RUNS"].flatMap(Int.init) ?? 300, first = env["SEED"].flatMap(UInt64.init) ?? 1
    var bad: [String: [UInt64]] = [:], seen: [String: Int] = [:]
    for seed in first..<first + UInt64(runs) {
      let walk = try RightsWalk(seed, talk: env["TALK"] != nil)
      if let broken = await walk.run() { bad[broken, default: []].append(seed) }
      seen.merge(walk.seen, uniquingKeysWith: +)
      walk.clear()
    }
    print("RIGHTS runs \(runs) seen \(seen.sorted { $0.key < $1.key }.map { "\($0.key) \($0.value)" }.joined(separator: ", "))")
    for (what, seeds) in bad.sorted(by: { $0.key < $1.key }) { Issue.record("\(what): \(seeds.count) runs, seeds \(seeds.prefix(12))") }
    guard runs >= 300 else { return }
    for what in ["saved", "torn", "rights", "rights after torn", "restart", "old picture", "late answer", "old answer", "other shop", "again", "undo asked", "undo sent", "record kept", "lost send", "failed write", "asked before a picture", "sent before a newer word", "said on the line", "another state in an answer", "damaged", "another state beside a damaged receipt", "unreadable",
                 "another person in the same shop", "picture of lower rights", "a no", "a no with the door under way", "values shown", "values hidden"] {
      #expect(seen[what, default: 0] > 0, "never happened: \(what)")
    }
    // It comes about once in 250 walks, so 300 of them can be without one. The shared stories about late answers hold it every time.
    if runs >= 3000 { #expect(seen["asked before an answer", default: 0] > 0) }
  }
}

@MainActor final class RightsWalk {
  /// The shop as it is, and not what the phone knows of it.
  private struct Shop { var rights = 1, head = 41, eventNo = 200, jobs: [String: JobInSnapshot] = [:], asks: [String: Job] = [:], over: [String: String] = [:] }
  /// What the phone heard of one entry: the highest version, every state that was named under it, and if an answer of read_job proves it that
  /// nothing has disturbed since its question.
  private struct Heard { var version = 0, states: Set<JobState> = [], proof = false }
  private struct Box: ShopKeeping {
    let walk: RightsWalk, fuse: Fuse
    func read() -> [KeptShop] { walk.keys }
    func write(_ shops: [KeptShop]) throws { if fuse.dead { throw StorageError(code: 1) } else { walk.keys = shops } }
  }
  private static let names = ["5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01", "0f0e0d0c-0b0a-4900-8807-060504030201"]

  private(set) var seen: [String: Int] = [:]
  /// The disk has dice of its own, so the other steps of a walk stay as they were.
  private var mishaps: Dice, spoils: Dice, denying: Dice, living: Dice, failures = 0, shaky = false
  /// The end of the walk, when nothing is damaged any more.
  private var calm = false
  /// The last steps of the walk. Every question gets its answer now.
  private var ending = false
  private var dice: Dice, steps = 0, broken: String?, counter = 0, looked = ""
  private let talk: Bool, folder = FileManager.default.temporaryDirectory.appending(path: "1994-rights-" + newNumber()), timers = Timers(now: moment(LiveTests.aws.endsAt)! - 100_000)
  private var shops = Dictionary(uniqueKeysWithValues: names.map { ($0, Shop()) }), keys: [KeptShop] = []
  private var fuse = Fuse(), storage: Storage!, station: Station!, form: FormModel!
  private var socket: FakeSocket?, seq = 0, calls = 0, inFlight = 0, held: [Gate] = [], holds = false
  /// What reached the phone in this shop, and how far its pictures went since the start.
  private var heard: [String: Heard] = [:], rights = 0, last = (head: 0, eventNo: 0)
  /// How often something disturbed every entry, and one of them. An answer to a question from before that proves nothing.
  private var shown = 0, told: [String: Int] = [:]
  /// The undos that took the proof of their entry away already, each with its version.
  private var undos: [String: Int] = [:]
  /// Every question and every way to the door has a number, and so has every no of the shop. Only what has a higher one than the last no
  /// confirms the right to see, and it does so for half a minute.
  private var order = 0, noes: [String: Int] = [:], allowed: Date?, denies = false, doors = 0
  private var no: Int { noes[who ?? ""] ?? 0 }
  private func tick() -> Int { order += 1; return order }
  private var pictures: [(shop: String, shot: LiveEvent.Snapshot)] = [], answers: [String: [JobAnswer]] = [:]
  private var here: String? { station.shop?.shopId }
  /// The shop that the numbers above are about. An answer to a join can come later than the step that asked for it.
  private var about: String?
  private var who: String? { station.shop?.guestCredential }
  private func moved() { if who != about { (about, heard, rights, last, allowed, undos) = (who, [:], 0, (0, 0), nil, [:]) } }

  init(_ seed: UInt64, talk: Bool) throws { (dice, mishaps, spoils, denying, living, self.talk) = (Dice(seed), Dice(seed ^ 0x1994), Dice(seed ^ 0x2027), Dice(seed ^ 0x403), Dice(seed ^ 0x94), talk); try start() }
  func clear() { fuse.blow(); for gate in held { gate.release() }; try? FileManager.default.removeItem(at: folder) }
  private func saw(_ what: String) { seen[what, default: 0] += 1 }
  private func say(_ text: @autoclosure () -> String) { if talk { print("  \(steps) " + text()) } }
  private func fail(_ what: String) { if broken == nil { broken = what; say("BROKEN " + what) } }

  // MARK: The phone

  private func start() throws {
    let fuse = Fuse(), storage = try Storage(folder.appending(path: "line-3.db"))
    (self.fuse, self.storage, socket, last) = (fuse, storage, nil, (0, 0))
    let backend = Backend(BackendTests.there, later: timers.later) { @MainActor request in
      if fuse.dead { throw URLError(.cancelled) }
      return try await self.called(request.url!.lastPathComponent, try JSONDecoder().decode(JSON.self, from: request.httpBody ?? Data("null".utf8)), fuse)
    }
    station = Station(storage: storage, backend: backend, keeper: Box(walk: self, fuse: fuse), device: Device(folder.appending(path: "device")), clock: timers.clock) { door in
      let next = FakeSocket(door)
      if !fuse.dead { (self.socket, self.seq) = (next, 0) }
      return next
    }
    form = FormModel(station, reader: Reader(order: .dmy))
  }
  private func wake() async {
    await storage.quick()
    await storage.dies { [fuse] in fuse.dead }
    let (station, form) = (station!, form!)
    await does { await station.begin(); await form.restore() }
  }
  /// Something that can wait for an answer which comes only later.
  private func does(_ work: @escaping @MainActor () async -> Void) async {
    Task { await work() }
    await rest()
  }
  private func rest() async {
    var still = 0, before = ""
    for _ in 0..<4000 where still < 4 {
      for _ in 0..<4 { await Task.yield() }
      _ = try? await storage.place()
      let now = "\(calls) \(station.unanswered) \(station.link) \(station.mine.count) \(timers.all.count) \(form.shown ?? "")"
      still = now == before && inFlight == held.count ? still + 1 : 0
      before = now
    }
  }

  // MARK: The shop

  private func called(_ path: String, _ body: JSON, _ fuse: Fuse) async throws -> (Data, Int) {
    guard case .object(let box) = body else { return (Data(), 400) }
    func text(_ key: String) -> String { if case .text(let t)? = box[key] { t } else { "" } }
    (calls, inFlight) = (calls + 1, inFlight + 1)
    defer { inFlight -= 1 }
    // The shop that the question names. The phone can be in another one by the time that it gets here.
    let at = box["shop_id"]?.text ?? box["job"]?["shopId"]?.text ?? here ?? "", ends = ISO8601DateFormatter().string(from: timers.now + 90_000)
    moved()
    // The key in the question says who asks. The phone can have changed the shop since it was written.
    let began = tick(), asked = timers.now, person = box["guest_credential"]?.text ?? who
    var answer: JobAnswer?, data = Data("null".utf8)
    switch path {
    case "open_guest_shop", "join_guest_shop":
      var id = Self.names.first { $0 != here }!
      if path == "join_guest_shop", let here, denying.chance(40) { (id, _) = (here, saw("another person in the same shop")) }
      return (json(GuestShop(shopId: id, guestCredential: "only-for-this-test-\(began)-" + id, endsAt: ends)), 200)
    case "door":
      if denying.chance(30), !ending {
        // The shop can say no to something else before the door has answered.
        let gate = Gate()
        doors += 1
        held.append(gate)
        await gate.wait()
        doors -= 1
        if fuse.dead { throw URLError(.cancelled) }
      }
      return (Data("{\"source\":\"aws\",\"url\":\"wss://machine.example/live\",\"token\":\"only-for-this-test-\(began)\",\"port\":8080,\"endsAt\":\"\(ends)\",\"sees\":\"everything\"}".utf8), 200)
    case "wake": return (Data("{\"state\":\"starting\"}".utf8), 202)
    case "add_job":
      let job = try Contract.read(CloudJob.self, from: box["job"]!).job, lost = dice.chance(25)
      if shops[job.shopId]!.jobs[job.id] != nil { fail("C an entry went out again, and the shop had it") }
      if lost, dice.chance(50) { saw("lost send"); throw URLError(.timedOut) }
      if let name = words(job)["name"], shops[job.shopId]!.asks.values.contains(where: { words($0)["name"] == name }) { fail("C the same words are two entries") }
      shops[job.shopId]!.asks[job.id] = job
      shops[job.shopId]!.jobs[job.id] = JobInSnapshot(id: job.id, kind: job.kind, state: .waiting, stateVersion: 1, queuePosition: 0)
      if lost { saw("lost answer"); throw URLError(.timedOut) }
      answer = said(job.id, at)
    case "request_undo":
      let id = text("request_id"), target = previews[text("preview_id")] ?? ""
      if let old = shops[at]!.jobs[id] { answer = JobAnswer(job: old, shopId: at, rightsVersion: shops[at]!.rights); break }
      guard shops[at]!.jobs[target]?.state == .saved else { return (Data("{\"code\":\"book_moved\"}".utf8), 409) }
      if shops[at]!.over.contains(where: { $0.value == target && shops[at]!.jobs[$0.key]?.state != .refused }) { fail("C one entry is taken back twice") }
      saw("undo sent")
      say("the undo arrives: \(id.prefix(4)) of \(target.prefix(4))")
      shops[at]!.over[id] = target
      shops[at]!.jobs[id] = JobInSnapshot(id: id, kind: .undo, state: .waiting, stateVersion: 1, queuePosition: 0)
      answer = said(id, at)
    case "read_job":
      if shops[at]!.jobs[text("job_id")] == nil, shops.contains(where: { $0.key != at && $0.value.jobs[text("job_id")] != nil }) { fail("G a shop is asked about an entry of another one") }
      answer = said(text("job_id"), at)
      if let old = answers[text("job_id")]?.randomElement(using: &dice), dice.chance(25) { saw("old answer"); answer = old }
      else if let now = answer, !calm, now.job.stateVersion > 1, living.chance(10) { saw("another state in an answer"); answer?.job = another(now.job) }
    case "find_records":
      if denies {
        (denies, _) = (false, saw(doors > 0 ? "a no with the door under way" : "a no"))
        say("no")
        if person == who { (noes[who ?? ""], allowed) = (tick(), nil) }
        return (Data("{}".utf8), 403)
      }
      var row = Recorded.read(RecordRow.self, "shapes/record-row")
      row.values["address"] = "SECRET-\(at.prefix(4))-r\(shops[at]!.rights)-"
      data = json([row])
    case "preview_undo":
      if dice.chance(30) { break }
      guard box["expected_head"]?.number == shops[at]!.head else { return (Data("{\"code\":\"book_moved\"}".utf8), 409) }
      let id = newNumber()
      previews[id] = text("target_job_id")
      data = json(UndoPreview(previewId: id, targetJobId: text("target_job_id"), expectedHead: shops[at]!.head, gone: [World.row(["name": "SECRET-\(at.prefix(4))-r\(shops[at]!.rights)-"])], laterJobs: 0, endsAt: ends))
    default: return (Data("{}".utf8), 200)
    }
    if let whole = answer { answer!.job = spoilt(whole.job) }
    let id = answer?.job.id ?? "", before = shown, toldBefore = told[id]
    if let answer { answers[answer.job.id, default: []].append(answer); data = json(answer) }
    if holds, dice.chance(50) {
      saw("late answer")
      let gate = Gate()
      held.append(gate)
      await gate.wait()
      if fuse.dead { throw URLError(.cancelled) }
    }
    guard let answer, person == who, !fuse.dead else { return (data, 200) }
    let isLate = before != shown || toldBefore != told[id] || timers.now.timeIntervalSince(asked) >= Times.questionLimit
    if isLate { saw(path != "read_job" ? "sent before a newer word" : before != shown ? "asked before a picture" : "asked before an answer") }
    if isLate, answer.job.stateVersion == heard[id]?.version, heard[id]!.states != [answer.job.state], station.said(id).status.name == .saved { saw("late against saved") }
    let known = heard[id]?.version ?? 0, old = answer.rightsVersion < rights, raises = rights > 0 && answer.rightsVersion > rights
    if answer.rightsVersion > rights { (rights, allowed) = (answer.rightsVersion, nil) }
    hint(answer.job)
    guard path == "read_job" else { return (data, 200) }
    if !old, began > no, timers.now.timeIntervalSince(asked) < Times.questionLimit { allowed = max(allowed ?? asked, asked) }
    if !isLate, !old, !raises, answer.job.stateVersion >= known, answer.job.receiptTooLarge != true, answer.job.state != .saved || answer.job.receipt != nil { heard[id]!.proof = true }
    return (data, 200)
  }
  private var previews: [String: String] = [:]
  private func words(_ job: Job) -> Vals { switch job.ask { case .add(let one), .edit(let one, _): one.values; default: [:] } }
  /// What the shop says of it now, for the rights of now. A Saved has its receipt, and the receipt names the rights it was made for.
  private func said(_ id: String, _ at: String) -> JobAnswer? { shops[at]!.jobs[id].map { JobAnswer(job: full($0, at), shopId: at, rightsVersion: shops[at]!.rights) } }
  private func full(_ job: JobInSnapshot, _ at: String) -> JobInSnapshot {
    var job = job
    if job.kind == .undo { job.targetJobId = shops[at]!.over[job.id] }
    guard job.state == .saved else { return job }
    var receipt = Recorded.event("job-saved").job.job.receipt!
    let shop = shops[at]!, mark = "DEVICE-\(at.prefix(4))-r\(shop.rights)-"
    if job.kind == .undo { receipt = Recorded.read(ReceiptView.self, "shapes/receipt-view-undo"); (receipt.targetJobId, receipt.goneRowKey) = (shop.over[job.id], "7") }
    else {
      let ask = shop.asks[job.id]!
      var key = "7"
      if case .edit(_, let row) = ask.ask { key = row.key }
      receipt.changedRowKey = key
      receipt.fields = job.kind == .add ? added(words(ask), key: key) : words(ask).map { line($0, $1) }
      (receipt.rowsBefore, receipt.rowsAfter) = (22, job.kind == .add ? 23 : 22)
    }
    (receipt.jobId, receipt.kind, receipt.rev, receipt.device) = (job.id, job.kind, 1, mark)
    job.receipt = receipt
    return job
  }
  /// Something happens in the shop, and the phone does not know it yet.
  private func moves(_ at: String) {
    guard let job = shops[at]!.jobs.values.filter({ ![.undone, .refused].contains($0.state) }).sorted(by: { $0.id < $1.id }).randomElement(using: &dice) else { return }
    let next: JobState = job.state == .saved ? .undone : [.typing, .checking, .saved, .saved, .saved, .unsure, .set_aside, .refused].randomElement(using: &dice)!
    if job.state == .saved, job.kind == .undo { return }
    settle(job.id, next, at)
  }
  private func settle(_ id: String, _ state: JobState, _ at: String) {
    let old = shops[at]!.jobs[id]!
    say("the shop: \(id.prefix(4)) \(state) \(old.stateVersion + 1)")
    shops[at]!.jobs[id] = JobInSnapshot(id: id, kind: old.kind, state: state, stateVersion: old.stateVersion + 1)
    if state == .saved || state == .undone { shops[at]!.head += 1 }
    shops[at]!.eventNo += 1
    if state == .saved, let target = shops[at]!.over[id], shops[at]!.jobs[target]?.state == .saved { settle(target, .undone, at) }
  }

  // MARK: What the phone hears

  /// One word about an entry, wherever it came from. It proves nothing.
  private func hint(_ job: JobInSnapshot) {
    var one = heard[job.id] ?? Heard()
    if job.stateVersion > one.version || job.stateVersion == one.version && !one.states.contains(job.state) {
      if job.stateVersion > one.version { one = Heard(version: job.stateVersion) }
      one.states.insert(job.state)
      one.proof = false
      heard[job.id] = one
      told[job.id, default: 0] += 1
    }
    guard job.kind == .undo, job.state == .saved, let target = job.targetJobId, job.stateVersion > undos[job.id] ?? 0 else { return }
    undos[job.id] = job.stateVersion
    heard[target]?.proof = false
    told[target, default: 0] += 1
  }
  /// The receipt is too large, or it is missing. The state and its version can still be read.
  private func spoilt(_ job: JobInSnapshot) -> JobInSnapshot {
    guard job.receipt != nil, !calm, spoils.chance(8) else { return job }
    saw("damaged")
    var job = job
    (job.receipt, job.receiptTooLarge) = (nil, spoils.chance(50) ? true : nil)
    return job
  }
  private func picture(_ at: String, _ whole: LiveEvent.Snapshot) {
    guard let socket, socket.closed == 0, at == here else { return }
    moved()
    var shot = whole
    shot.jobs = whole.jobs.map(spoilt)
    seq += 1
    let low = shot.rightsVersion < rights
    if !low, shot.eventNo >= last.eventNo, shot.headRev >= last.head {
      if shot.rightsVersion > rights { (rights, allowed) = (shot.rightsVersion, nil) }
      (last, shown) = ((shot.headRev, shot.eventNo), shown + 1)
      for job in shot.jobs { hint(job) }
      if Int(socket.door.token.split(separator: "-").last!)! > no { allowed = timers.now }
      pictured = socket
    }
    say("picture r\(shot.rightsVersion) \(shot.jobs.map { "\($0.id.prefix(4)) \($0.state) \($0.stateVersion)" })")
    socket.say(LiveEvent(shopId: at, fence: 7, seq: seq, body: .snapshot(shot)))
    if low { saw("picture of lower rights"); if socket.closed == 0 { fail("G a line that brought lower rights stays") } }
  }
  /// Something else under the same version.
  private func another(_ job: JobInSnapshot) -> JobInSnapshot {
    JobInSnapshot(id: job.id, kind: job.kind, state: job.state == .saved ? .undone : .refused, stateVersion: job.stateVersion, receiptTooLarge: spoils.chance(50) ? true : nil)
  }
  /// The phone has the newest picture, and the line says what happens next.
  private func says(_ at: String) async {
    guard let socket, socket.closed == 0, pictured === socket, let shop = shops[at], last == (shop.head, shop.eventNo), station.page?.needSnapshot == false else { return }
    moves(at)
    last = (shops[at]!.head, shops[at]!.eventNo)
    for job in shops[at]!.jobs.values.sorted(by: { $0.id < $1.id }) where job != shop.jobs[job.id] {
      let whole = full(job, at)
      saw("said on the line")
      hint(whole)
      if Int(socket.door.token.split(separator: "-").last!)! > no { allowed = timers.now }
      seq += 1
      socket.say(LiveEvent(shopId: at, fence: 7, seq: seq, body: .job(.init(headRev: shops[at]!.head, job: whole))))
      await rest()
    }
  }
  /// The line whose picture counted.
  private weak var pictured: FakeSocket?
  private func now(_ at: String) -> LiveEvent.Snapshot {
    let shop = shops[at]!
    return .init(headRev: shop.head, eventNo: shop.eventNo, rightsVersion: shop.rights, power: .on, paused: false, jobs: shop.jobs.values.sorted { $0.id < $1.id }.map { full($0, at) })
  }

  // MARK: The walk

  func run() async -> String? {
    await wake()
    let station = station!
    await does { try? await station.openGuestShop() }
    for _ in 0..<24 where broken == nil {
      steps += 1
      holds = dice.chance(30)
      // A full phone that fills up in the middle of something, for one statement.
      if mishaps.chance(20) { await storage.stumble(at: mishaps.roll(30)) }
      await step()
      await rest()
      let now = await storage.stumbled
      if now > failures { (failures, shaky) = (now, true); saw("failed write"); say("the disk failed") }
      await check()
    }
    if broken == nil { await ends() }
    return broken
  }
  private func step() async {
    guard let at = here else { return }
    // Nobody can read it, so it can have been about any entry.
    if let socket, socket.closed == 0, spoils.chance(5) { saw("unreadable"); say("unreadable"); shown += 1; for id in heard.keys { heard[id]!.proof = false }; socket.onMessage?("{") }
    if denying.chance(8) {
      denies = true
      let station = station!
      await does { _ = try? await station.find("customer", "NOBODY") }
      denies = false
      return
    }
    if living.chance(30) { await says(at) }
    switch dice.roll(18) {
    case 0, 1: await writes()
    case 2: await changes()
    case 3, 4, 5: moves(at); if dice.chance(60) { shows(at) }
    case 6: shows(at)
    case 7:
      guard let old = pictures.filter({ $0.shop == at }).randomElement(using: &dice) else { return }
      saw("old picture")
      picture(at, old.shot)
    case 8, 9:
      saw("rights")
      if heard.values.contains(where: { $0.states.count > 1 }) { saw("rights after torn") }
      shops[at]!.rights += 1
      say("rights \(shops[at]!.rights)")
      if dice.chance(60) { shows(at) }
    case 10:
      // Something else under the same version. Only a higher one can settle it.
      var shot = now(at)
      guard let i = shot.jobs.indices.randomElement(using: &dice), shot.jobs[i].stateVersion > 1 else { return }
      saw("torn")
      shot.jobs[i] = another(shot.jobs[i])
      if shot.jobs[i].receiptTooLarge == true { saw("another state beside a damaged receipt") }
      picture(at, shot)
    case 11, 12:
      saw("restart")
      say("restart")
      allowed = nil
      let old = form!
      // While a join waits for the door, the words wait too, and then the phone dies without them.
      await does { await old.hold() }
      fuse.blow()
      for gate in held { gate.release() }
      held = []
      await rest0()
      do { try start() } catch { return fail("the phone does not start: \(error)") }
      failures = 0
      // What was heard and could not be written is known to nobody after this. Nothing that the rights forbade may be seen all the same.
      let kept = shaky
      if shaky { (rights, shaky) = (min(rights, (try? await storage.all(shop: at).rights) ?? 0), false) }
      await wake()
      if kept {
        heard = [:]
        for entry in station.mine { if let facts = entry.facts { heard[entry.id] = Heard(version: facts.version, states: facts.doubt == .torn ? [.saved, .undone] : Set([facts.state].compactMap { $0 }), proof: facts.proven != nil) } }
        undos = (try? await storage.all(shop: at).operations) ?? [:]
      }
      if dice.chance(70) { shows(at) }
    case 13:
      guard dice.chance(40) else { return }
      saw("other shop")
      say("other shop")
      let form = form!
      await does { await form.invite("s" + newNumber()); if form.invited != nil { await form.accept() } }
      moved()
      if let here { shows(here) }
    case 14:
      guard let entry = station.mine.filter({ $0.kind != .undo }).randomElement(using: &dice) else { return }
      saw("again")
      let form = form!
      say("again \(entry.id.prefix(4)) \(station.said(entry.id).status.name)")
      Task { await form.show(entry.id); await form.tryAgain() }
    case 15, 16:
      guard let entry = station.mine.filter({ station.said($0.id).status.name == .saved && $0.kind == .add }).randomElement(using: &dice) ?? station.mine.randomElement(using: &dice) else { return }
      let form = form!
      await does { await form.show(entry.id) }
      if let preview = form.preview { Task { await form.undo(preview) } } else if form.mayUndo { saw("undo asked"); Task { await form.askUndo(); say("undo \(entry.id.prefix(4)): \(form.preview?.expectedHead ?? 0), \(String(describing: form.trouble)), head \(station.page?.headRev ?? 0)"); if let preview = form.preview { await form.undo(preview) } } }
    default:
      if dice.chance(50), !held.isEmpty { held.remove(at: dice.roll(held.count)).release() } else { await time() }
    }
  }
  /// What the phone that is gone still had to do comes to nothing.
  private func rest0() async { for _ in 0..<40 { await Task.yield() } }
  private func shows(_ at: String) {
    let shot = now(at)
    pictures.append((at, shot))
    picture(at, shot)
  }
  private func time() async {
    let due = timers.all.filter { !$0.cancelled && $0.seconds <= 20 }
    timers.all = timers.all.filter { !$0.cancelled && $0.seconds > 20 }
    timers.now += 2
    for timer in due where !timer.cancelled { await does { await timer.run() } }
  }
  private func box(_ key: String) -> Field { form.fields.first { $0.key == key }! }
  private func writes() async {
    form.another()
    form.another()
    counter += 1
    for (key, value) in [("name", "N\(counter)"), ("postcode", "13010-000"), ("state", "SP")] { form.change(box(key), to: value) }
    let form = form!
    await does { await form.save() }
  }
  private func changes() async {
    let (station, form, number) = (station!, form!, counter + 1)
    counter += 1
    Task {
      guard let found = try? await station.find("customer", "MARIA").first else { return }
      form.another()
      form.another()
      form.open(found)
      guard form.row != nil else { return }
      self.saw("record kept")
      form.change(self.box("name"), to: "N\(number)")
      if number % 3 == 0 { await form.hold() } else { await form.save() }
    }
  }

  // MARK: What always holds

  private func old(_ text: String, _ kind: String) -> Int? {
    guard let here else { return nil }
    return (1..<max(1, rights)).first { text.contains("\(kind)-\(here.prefix(4))-r\($0)-") }
  }
  private func check() async {
    moved()
    saw(station.mayShow ? "values shown" : "values hidden")
    if station.mayShow, allowed.map({ timers.now.timeIntervalSince($0) >= Times.hideValuesAfter }) ?? true { fail("G the shop's values stand there, and nothing confirmed the right to see them"); say("allowed \(String(describing: allowed)) now \(timers.now) no \(no) \(noes) who \(who ?? "")") }
    // Somebody has the list open, so the phone asks about its rows.
    for entry in station.mine { station.shows(row: entry.id, true) }
    for entry in station.mine {
      let said = station.said(entry.id), heard = heard[entry.id]
      if said.status.name == .undone, heard?.states != [.undone] || heard?.proof != true { fail("A it says undone, and nothing proves it") }
      if said.status.name == .saved {
        saw("saved")
        if heard?.states != [.saved] { fail("A it says saved, and the newest word is \(heard?.states.map(\.rawValue).sorted() ?? [])\(said.known == nil ? "" : ", with its time")") }
        if heard?.proof != true { fail("A it says saved, and no answer proves the newest word") }
      }
      // A version that nobody named may not be in the book.
      if entry.shopId == station.shop?.shopId, let facts = entry.facts, facts.version > heard?.version ?? 0 { fail("F the phone keeps a version that no word of now named") }
      if let receipt = station.book.receipt(entry.id), old(receipt.device, "DEVICE") != nil { fail("B a receipt of older rights is shown") }
      if let record = entry.record, old(record.values.values.joined(), "SECRET") != nil { fail("B a record of older rights is kept") }
    }
    if old((form.values.values + (form.row?.values.values.map { $0 } ?? [])).joined(), "SECRET") != nil { fail("B a box of older rights stands in the form") }
    if let preview = form.preview, old(preview.gone.compactMap(\.before).flatMap(\.values).joined(), "SECRET") != nil { fail("B a preview of older rights is open") }
    guard let here else { return }
    // What this step did not change on the disk was already looked at.
    let now = "\(here) \(rights) \(disk())"
    if now == looked { return }
    if onDisk("DEVICE-", 0) != [] { fail("B a receipt is on the disk") }
    if onDisk("SECRET-", 0) != [] { fail("B a record is on the disk") }
    looked = now
  }
  private func files() -> [String] { ((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []).sorted() }
  /// What follows each place where the text stands on the disk.
  private func onDisk(_ text: String, _ count: Int) -> Set<String> {
    var found: Set<String> = []
    for file in files().compactMap({ try? Data(contentsOf: folder.appending(path: $0)) }) {
      var from = file.startIndex
      while let place = file.range(of: Data(text.utf8), in: from..<file.endIndex) {
        found.insert(String(decoding: file[place.upperBound...].prefix(count), as: UTF8.self))
        from = place.upperBound
      }
    }
    return found
  }
  /// Changes with each write into one of the files.
  private func disk() -> String {
    files().map { name in
      var about = stat()
      stat(folder.appending(path: name).path, &about)
      return "\(name) \(about.st_size) \(about.st_mtimespec.tv_sec).\(about.st_mtimespec.tv_nsec)"
    }.joined(separator: " ")
  }
  /// At the end a newer version comes for every entry, and every one of them counts.
  private func ends() async {
    ending = true
    holds = false
    await storage.stumble(at: nil)
    for gate in held { gate.release() }
    held = []
    await rest()
    guard let at = here else { return }
    // First the line, because what still waited goes out with it. After two late answers in a row the next question waits for a moment, and the
    // entry that it is about waits with it.
    for round in 0..<25 where socket == nil || socket!.closed > 0 || round < 20 && station.unanswered > 0 {
      let station = station!, hasLine = socket?.closed == 0
      await time()
      if hasLine { await rest() } else { await does { await station.again() } }
    }
    if socket == nil || socket!.closed > 0 { return fail("E the phone finds no line at the end") }
    for id in shops[at]!.jobs.keys.sorted() {
      let old = shops[at]!.jobs[id]!
      shops[at]!.jobs[id] = JobInSnapshot(id: id, kind: old.kind, state: .saved, stateVersion: old.stateVersion + 1)
    }
    shops[at]!.head += 1
    shops[at]!.eventNo += 1
    steps += 1
    calm = true
    shows(at)
    await rest()
    // Somebody has the list open, and an entry that was kept in the last step is in it too.
    for entry in station.mine { station.shows(row: entry.id, true) }
    // An entry that is asked about waits for an answer, and the shop can give an old one first.
    for _ in 0..<40 where station.mine.contains(where: { [.refreshing, .checking].contains(station.said($0.id).status.name) }) {
      await time()
      await rest()
    }
    for entry in station.mine { say("\(entry.id.prefix(4)) \(entry.kind) \(station.said(entry.id).status.name)") }
    for entry in station.mine where entry.shopId == at && shops[at]!.jobs[entry.id] != nil && entry.kind != .undo && station.said(entry.id).status.name != .saved { fail("D a newer Saved does not count, it says \(station.said(entry.id).status.name)") }
    await check()
  }
}
