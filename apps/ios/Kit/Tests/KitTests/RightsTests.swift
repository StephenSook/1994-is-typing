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
    for what in ["saved", "torn", "rights", "rights after torn", "restart", "old picture", "late answer", "old answer", "other shop", "again", "undo asked", "undo sent", "record kept", "lost send", "failed write", "asked before a picture", "sent before a newer word", "damaged", "another state beside a damaged receipt", "unreadable"] {
      #expect(seen[what, default: 0] > 0, "never happened: \(what)")
    }
    // About one walk in a hundred has it. The stories have it each time.
    if runs >= 3000 { #expect(seen["asked before an answer", default: 0] > 0 && seen["late against saved", default: 0] > 0, "never happened: asked before an answer") }
  }
}

@MainActor final class RightsWalk {
  /// The shop as it is, and not what the phone knows of it.
  private struct Shop { var rights = 1, head = 41, eventNo = 200, jobs: [String: JobInSnapshot] = [:], asks: [String: Job] = [:], over: [String: String] = [:] }
  /// What the phone heard of one entry: the highest version, every state that was named under it, and if a receipt came with it that can be read.
  private struct Heard { var version = 0, states: Set<JobState> = [], proof = false }
  private struct Box: ShopKeeping {
    let walk: RightsWalk, fuse: Fuse
    func read() -> [KeptShop] { walk.keys }
    func write(_ shops: [KeptShop]) throws { if fuse.dead { throw StorageError(code: 1) } else { walk.keys = shops } }
  }
  private static let names = ["5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01", "0f0e0d0c-0b0a-4900-8807-060504030201"]

  private(set) var seen: [String: Int] = [:]
  /// The disk has dice of its own, so the other steps of a walk stay as they were.
  private var mishaps: Dice, spoils: Dice, failures = 0, shaky = false
  private var dice: Dice, steps = 0, broken: String?, counter = 0, looked = ""
  private let talk: Bool, folder = FileManager.default.temporaryDirectory.appending(path: "1994-rights-" + newNumber()), timers = Timers(now: moment(LiveTests.aws.endsAt)! - 100_000)
  private var shops = Dictionary(uniqueKeysWithValues: names.map { ($0, Shop()) }), keys: [KeptShop] = []
  private var fuse = Fuse(), storage: Storage!, station: Station!, form: FormModel!
  private var socket: FakeSocket?, seq = 0, calls = 0, inFlight = 0, held: [Gate] = [], holds = false
  /// What reached the phone in this shop, and how far its pictures went since the start.
  private var heard: [String: Heard] = [:], rights = 0, last = (head: 0, eventNo: 0)
  /// How many pictures counted. An answer to a question from before the newest one proves nothing.
  private var shown = 0
  private var pictures: [(shop: String, shot: LiveEvent.Snapshot)] = [], answers: [String: [JobAnswer]] = [:]
  private var here: String? { station.shop?.shopId }
  /// The shop that the numbers above are about. An answer to a join can come later than the step that asked for it.
  private var about: String?
  private func moved() { if here != about { (about, heard, rights, last) = (here, [:], 0, (0, 0)) } }

  init(_ seed: UInt64, talk: Bool) throws { (dice, mishaps, spoils, self.talk) = (Dice(seed), Dice(seed ^ 0x1994), Dice(seed ^ 0x2027), talk); try start() }
  func clear() { fuse.blow(); for gate in held { gate.release() }; try? FileManager.default.removeItem(at: folder) }
  private func saw(_ what: String) { seen[what, default: 0] += 1 }
  private func say(_ text: @autoclosure () -> String) { if talk { print("  \(steps) " + text()) } }
  private func fail(_ what: String) { if broken == nil { broken = what; say("BROKEN " + what) } }

  // MARK: The phone

  private func start() throws {
    let fuse = Fuse(), storage = try Storage(folder.appending(path: "line-2.db"))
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
    var answer: JobAnswer?, data = Data("null".utf8)
    switch path {
    case "open_guest_shop", "join_guest_shop":
      let id = Self.names.first { $0 != here }!
      return (json(GuestShop(shopId: id, guestCredential: "only-for-this-test-" + id, endsAt: ends)), 200)
    case "door": return (Data("{\"source\":\"aws\",\"url\":\"wss://machine.example/live\",\"token\":\"only-for-this-test\",\"port\":8080,\"endsAt\":\"\(ends)\",\"sees\":\"everything\"}".utf8), 200)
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
      answer = said(text("job_id"), at)
      if let old = answers[text("job_id")]?.randomElement(using: &dice), dice.chance(25) { saw("old answer"); answer = old }
    case "find_records":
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
    let id = answer?.job.id ?? "", before = shown, toldBefore = told[id], under = rights
    if let answer { answers[answer.job.id, default: []].append(answer); data = json(answer) }
    if holds, dice.chance(50) {
      saw("late answer")
      let gate = Gate()
      held.append(gate)
      await gate.wait()
      if fuse.dead { throw URLError(.cancelled) }
    }
    if answer != nil, before != shown || toldBefore != told[id] {
      saw(path != "read_job" ? "sent before a newer word" : before != shown ? "asked before a picture" : "asked before an answer")
      // It can take Saved away and never gives it: its version counts, and its receipt proves nothing.
      if var late = answer, at == here, !fuse.dead {
        let known = heard[id], version = late.job.stateVersion
        if late.rightsVersion >= rights, known == nil || version > known!.version || version == known!.version && known!.states.contains(where: { $0 != late.job.state }) {
          if station.said(id).status.name == .saved { saw("late against saved") }
          told[id, default: 0] += 1
        }
        late.job.receipt = nil
        hear([late.job], late.rightsVersion)
      }
    }
    else if let answer, at == here, !fuse.dead {
      if answer.rightsVersion >= rights, under == rights { told[id, default: 0] += 1 }
      hear([answer.job], answer.rightsVersion)
    }
    return (data, 200)
  }
  /// How many answers the phone took in about each entry. Like a picture, each of them makes an answer that is still on its way worthless.
  private var told: [String: Int] = [:]
  private var previews: [String: String] = [:]
  private func words(_ job: Job) -> Vals { switch job.ask { case .add(let one), .edit(let one, _): one.values; default: [:] } }
  /// What the shop says of it now, for the rights of now. A Saved has its receipt, and the receipt names the rights it was made for.
  private func said(_ id: String, _ at: String) -> JobAnswer? { shops[at]!.jobs[id].map { JobAnswer(job: full($0, at), shopId: at, rightsVersion: shops[at]!.rights) } }
  private func full(_ job: JobInSnapshot, _ at: String) -> JobInSnapshot {
    guard job.state == .saved else { return job }
    var job = job, receipt = Recorded.event("job-saved").job.job.receipt!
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

  private func hear(_ jobs: [JobInSnapshot], _ under: Int) {
    moved()
    guard under >= rights else { return }
    rights = under
    for job in jobs {
      var one = heard[job.id] ?? Heard()
      if job.stateVersion > one.version { one = Heard(version: job.stateVersion) }
      if job.stateVersion == one.version { one.states.insert(job.state); if job.receipt != nil { one.proof = true } }
      heard[job.id] = one
    }
  }
  /// The receipt is too large, or it is missing. The state and its version can still be read.
  private func spoilt(_ job: JobInSnapshot) -> JobInSnapshot {
    guard job.receipt != nil, spoils.chance(8) else { return job }
    saw("damaged")
    var job = job
    (job.receipt, job.receiptTooLarge) = (nil, spoils.chance(50) ? true : nil)
    return job
  }
  private func picture(_ at: String, _ whole: LiveEvent.Snapshot, last end: Bool = false) {
    guard let socket, socket.closed == 0, at == here else { return }
    moved()
    var shot = whole
    if !end { shot.jobs = whole.jobs.map(spoilt) }
    seq += 1
    if shot.rightsVersion >= rights, shot.eventNo >= last.eventNo, shot.headRev >= last.head { (last, shown) = ((shot.headRev, shot.eventNo), shown + 1); hear(shot.jobs, shot.rightsVersion) }
    say("picture r\(shot.rightsVersion) \(shot.jobs.map { "\($0.id.prefix(4)) \($0.state) \($0.stateVersion)" })")
    socket.say(LiveEvent(shopId: at, fence: 7, seq: seq, body: .snapshot(shot)))
  }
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
    if let socket, socket.closed == 0, spoils.chance(5) { saw("unreadable"); say("unreadable"); shown += 1; socket.onMessage?("{") }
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
      shot.jobs[i] = JobInSnapshot(id: shot.jobs[i].id, kind: shot.jobs[i].kind, state: shot.jobs[i].state == .saved ? .undone : .refused, stateVersion: shot.jobs[i].stateVersion, receiptTooLarge: spoils.chance(50) ? true : nil)
      if shot.jobs[i].receiptTooLarge == true { saw("another state beside a damaged receipt") }
      picture(at, shot)
    case 11, 12:
      saw("restart")
      say("restart")
      await form.hold()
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
        for entry in station.mine { if let mark = entry.mark { heard[entry.id] = Heard(version: mark.version, states: mark.torn ? [.saved, .undone] : Set([mark.state].compactMap { $0 }), proof: entry.last?.state == .saved) } }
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
  private func shows(_ at: String, last: Bool = false) {
    let shot = now(at)
    pictures.append((at, shot))
    picture(at, shot, last: last)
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
    for entry in station.mine {
      let said = station.said(entry.id), heard = heard[entry.id]
      if said.status.name == .saved {
        saw("saved")
        if heard?.states != [.saved] { fail("A it says saved, and the newest word is \(heard?.states.map(\.rawValue).sorted() ?? [])\(said.known == nil ? "" : ", with its time")") }
        if heard?.proof != true { fail("A it says saved, and no receipt came with the newest word") }
      }
      // A version that nobody named may not be in the book.
      if let mark = entry.mark, mark.version > heard?.version ?? 0 { fail("F the phone keeps a version that no word of now named") }
      for job in [station.job(entry.id), station.answers[entry.id], station.page?.jobs[entry.id]] {
        if let receipt = job?.receipt, old(receipt.device, "DEVICE") != nil { fail("B a receipt of older rights is shown") }
      }
      if let record = entry.record, old(record.values.values.joined(), "SECRET") != nil { fail("B a record of older rights is kept") }
    }
    if old((form.values.values + (form.row?.values.values.map { $0 } ?? [])).joined(), "SECRET") != nil { fail("B a box of older rights stands in the form") }
    if let preview = form.preview, old(preview.gone.compactMap(\.before).flatMap(\.values).joined(), "SECRET") != nil { fail("B a preview of older rights is open") }
    guard let here else { return }
    // What this step did not change on the disk was already looked at.
    let now = "\(here) \(rights) \(disk())"
    if now == looked { return }
    if onDisk("DEVICE-", 0) != [] { fail("B a receipt is on the disk") }
    // "SECRET-", the shop, and the rights under which it was read.
    func older() -> Bool { onDisk("SECRET-\(here.prefix(4))-r", 4).contains { Int($0.prefix { $0.isNumber }) ?? 0 < rights } }
    // On a busy computer the last write can still be under way. One that never comes is a failure.
    var tries = 0
    while tries < 200, !shaky, older() {
      tries += 1
      try? await Task.sleep(for: .milliseconds(10))
    }
    // When the disk failed the words can still be there. Then the mark says that they may never be shown, and it is gone.
    if older(), !shaky || FileManager.default.fileExists(atPath: folder.appending(path: "line-2.db.shows").path) { fail("B a record of older rights is on the disk") }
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
    holds = false
    await storage.stumble(at: nil)
    for gate in held { gate.release() }
    held = []
    await rest()
    guard let at = here else { return }
    // First the line, because what still waited goes out with it.
    for _ in 0..<5 where socket == nil || socket!.closed > 0 { let station = station!; await time(); await does { await station.again() } }
    if socket == nil || socket!.closed > 0 { return fail("E the phone finds no line at the end") }
    for id in shops[at]!.jobs.keys.sorted() {
      let old = shops[at]!.jobs[id]!
      shops[at]!.jobs[id] = JobInSnapshot(id: id, kind: old.kind, state: .saved, stateVersion: old.stateVersion + 1)
    }
    shops[at]!.head += 1
    shops[at]!.eventNo += 1
    steps += 1
    shows(at, last: true)
    await rest()
    // An entry that is asked about waits for an answer, and the shop can give an old one first.
    for _ in 0..<8 where station.mine.contains(where: { station.said($0.id).status.name == .refreshing }) {
      await time()
      await rest()
    }
    for entry in station.mine { say("\(entry.id.prefix(4)) \(entry.kind) \(station.said(entry.id).status.name)") }
    for entry in station.mine where shops[at]!.jobs[entry.id] != nil && entry.kind != .undo && station.said(entry.id).status.name != .saved { fail("D a newer Saved does not count, it says \(station.said(entry.id).status.name)") }
    await check()
  }
}
