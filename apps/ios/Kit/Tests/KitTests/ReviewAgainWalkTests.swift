// A random walk of an independent reviewer, with its own shop and its own judge, written from docs/plan/CONTRACT.md. The judge keeps what
// reached the phone and never looks at how the app decides. RW_RUNS, RW_SEED, RW_TALK and RW_LIE change the walk.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct ReviewAgainWalkTests {
  /// `unsure` = the person also says no to the question, and the order of everything else changes with that.
  @Test(arguments: [false, true]) func the_phone_never_says_more_than_what_reached_it(_ unsure: Bool) async throws {
    let env = ProcessInfo.processInfo.environment
    if let only = env["RW_UNSURE"], (only == "1") != unsure { return }
    let runs = env["RW_RUNS"].flatMap(Int.init) ?? 50, first = env["RW_SEED"].flatMap(UInt64.init) ?? 1
    var bad: [String: [UInt64]] = [:], seen: [String: Int] = [:]
    for seed in first..<first + UInt64(runs) {
      let walk = try ReviewAgainWalk(seed, unsure: unsure, talk: env["RW_TALK"] != nil, lie: env["RW_LIE"])
      if let broken = await walk.run() { bad[broken, default: []].append(seed) }
      seen.merge(walk.seen, uniquingKeysWith: +)
      walk.clear()
    }
    print("REVIEW runs \(runs): \(seen.sorted { $0.key < $1.key }.map { "\($0.key) \($0.value)" }.joined(separator: ", "))")
    for (what, seeds) in bad.sorted(by: { $0.key < $1.key }) { Issue.record("\(what): \(seeds.count) runs, seeds \(seeds.prefix(15))") }
  }
}

@MainActor final class ReviewAgainWalk {
  // MARK: The shop as it is
  struct Work { var kind: JobKind, state = JobState.waiting, version = 1, send: Vals, key = "7", target: String? = nil, reason: String? = nil }
  final class Place {
    let id: String
    var rights = 1, head = 10, eventNo = 100, jobs: [String: Work] = [:], order: [String] = [], over = false
    init(_ id: String) { self.id = id }
  }
  // MARK: What reached the phone
  struct Proof { var state: JobState, date: Date }
  /// Forgotten entries that the person sends once more.
  private var yes: Set<String> = []
  struct Known { var version = 0, states: Set<JobState> = [], strong = 0, weak = 0, proof: Proof?, ever: [Proof] = [], plain = false, forgotten = false, loose = false, reasons: Set<String> = [], life = 0 }

  private(set) var seen: [String: Int] = [:]
  private var dice: Dice, broken: String?, steps = 0, n = 0
  private let third: Bool, unsure: Bool, talk: Bool, lie: String?, folder = FileManager.default.temporaryDirectory.appending(path: "1994-review-" + newNumber())
  private let timers = Timers(now: moment(LiveTests.aws.endsAt)! - 100_000), drawer = Drawer()
  private var places: [String: Place] = [:], fuse = Fuse(), storage: Storage!, station: Station!, form: FormModel!, search: Search!
  private var inFlight = 0, calls = 0, held: [(Gate, String)] = [], holding = false, fault: [Int] = [], calm = false
  // the line
  private var socket: FakeSocket?, seq = 0, doorAt = 0, doorOf: [ObjectIdentifier: Int] = [:], pictured = false, began = false, lastWord = Date.distantPast, told = 0, oldShots: [LiveEvent.Snapshot] = []
  private var firstEvent = 0
  /// Since when the line owes a picture (rule 16).
  private var owes: Date?
  /// When each picture that did not come yet was asked for, as a moment of `n`. It can show the shop as it was then.
  private var owed: [Int] = []
  /// What the shop had and did not know later. Of any other entry a picture can only say that it arrived by now.
  private var lost: Set<String> = []
  /// What was on its way when the app was closed. That run can have heard more of it than it could write down, so the person is asked.
  private var earlier: Set<String> = []
  // the judge
  private var known: [String: Known] = [:], ops: [String: Int] = [:], rights = 0, no = 0, confirms: [(n: Int, at: Date)] = [], over = false
  private var front = true, offline = false, names = 0, twice: Set<String> = [], who = "", diskFailed = false, previews: [String: String] = [:], arrived: [String: String] = [:]
  private var kept: Set<String> = [], spoil = false, spoilt: Set<String> = []

  init(_ seed: UInt64, unsure: Bool, talk: Bool, lie: String?) throws { (dice, self.unsure, self.talk, self.lie, third) = (Dice(seed), unsure, talk, lie, seed % 3 == 0); try start() }
  func clear() { fuse.blow(); for one in held { one.0.release() }; try? FileManager.default.removeItem(at: folder) }
  private func saw(_ what: String) { seen[what, default: 0] += 1 }
  private func say(_ text: @autoclosure () -> String) { if talk { print("  \(steps) t\(Int(timers.now.timeIntervalSinceReferenceDate * 10) % 1_000_000) " + text()) } }
  private func fail(_ what: String) { if broken == nil { broken = what; say("BROKEN " + what) } }
  private var place: Place? { station.shop.flatMap { places[$0.shopId] } }

  private func start() throws {
    let fuse = Fuse()
    (self.fuse, storage, socket, pictured) = (fuse, try Storage(folder.appending(path: "line-3.db")), nil, false)
    let backend = Backend(BackendTests.there, later: timers.later) { @MainActor request in
      if fuse.dead { throw URLError(.cancelled) }
      return try await self.called(request.url!.lastPathComponent, try JSONDecoder().decode(JSON.self, from: request.httpBody ?? Data("null".utf8)), fuse)
    }
    station = Station(storage: storage, backend: backend, keeper: drawer, device: Device(folder.appending(path: "device")), clock: timers.clock) { door in
      let next = FakeSocket(door)
      next.onSend = { [unowned next] text in if self.socket === next, text.contains("need_snapshot") { self.owes = self.timers.now; self.n += 1; self.owed.append(self.n) } }
      if !fuse.dead { self.owes = self.timers.now; self.n += 1; self.owed = [self.n]; (self.socket, self.seq, self.told, self.pictured) = (next, 0, 0, false); self.began = false; self.say("line opens") }
      return next
    }
    station.onError = { [unowned self] error in say("error \(error)") }
    station.onNews = { [unowned self] in if !fuse.dead { news($0) } }
    form = FormModel(station, reader: Reader(order: .dmy))
    search = Search(station: station)
    let (one, sheet) = (station!, form!)
    screen = Front(one, sheet, begin: { if one.shop == nil { await one.begin(); await sheet.restore() } })
  }
  private func does(_ work: @escaping @MainActor () async -> Void) async { Task { await work() }; await rest() }
  private func rest() async {
    var still = 0, before = ""
    for _ in 0..<4000 where still < 4 {
      for _ in 0..<5 { await Task.yield() }
      _ = try? await storage.place()
      let now = "\(calls) \(station.unanswered) \(station.link) \(station.mine.count) \(timers.all.count) \(form.shown ?? "")"
      still = now == before && inFlight == held.count ? still + 1 : 0
      before = now
    }
  }
  private func time(_ seconds: TimeInterval) async {
    say("time \(seconds) \(timers.all.filter { !$0.cancelled && !$0.ran }.map { "\($0.seconds)@\(Int($0.due.timeIntervalSince(timers.now) * 10))" })")
    await pass(seconds)
  }
  /// Runs what is due. Nobody waits for a timer, because it can wait for an answer that is held back.
  private func pass(_ seconds: TimeInterval) async {
    let end = timers.now + seconds
    await rest()
    for _ in 0..<2000 {
      guard let next = timers.all.filter({ !$0.cancelled && !$0.ran && $0.due <= end }).min(by: { $0.due < $1.due }) else { break }
      timers.now = max(timers.now, next.due)
      next.ran = true
      if steps >= 30 { say("timer of \(next.seconds)") }
      Task { await next.run() }
      await rest()
      judge()
    }
    if timers.all.contains(where: { !$0.cancelled && !$0.ran && $0.due <= end }) { fail("5 timers without an end") }
    timers.all.removeAll { $0.cancelled || $0.ran }
    timers.now = end
    await rest()
  }

  /// A phone that died writes nothing more.
  private func quick() async { await storage.quick(); await storage.dies { [fuse] in fuse.dead } }

  // MARK: The server
  private func called(_ path: String, _ body: JSON, _ fuse: Fuse) async throws -> (Data, Int) {
    guard case .object(let box) = body else { return (Data(), 400) }
    func text(_ key: String) -> String { box[key]?.text ?? "" }
    (calls, inFlight) = (calls + 1, inFlight + 1)
    defer { inFlight -= 1 }
    enters()
    notices()
    n += 1
    if path == "add_job", let id = box["job"]?["id"]?.text, earlier.remove(id) != nil, known[id]?.forgotten != true, !yes.contains(id) { fail("18 an entry of an earlier run goes again and nobody asked the person") }
    if let id = box["job"]?["id"]?.text, known[id]?.forgotten == true {
      if path == "add_job", yes.remove(id) == nil { fail("18 a forgotten entry goes again and nobody asked the person") }
      known[id] = Known(strong: n, ever: known[id]!.ever, life: known[id]!.life)
    }
    let asked = n, date = timers.now, person = text("guest_credential").isEmpty ? who : text("guest_credential")
    if path == "open_guest_shop" || path == "join_guest_shop" {
      let id = UUID().uuidString.lowercased()
      places[id] = Place(id)
      return (json(GuestShop(shopId: id, guestCredential: "only-for-this-test-" + id, endsAt: ISO8601DateFormatter().string(from: timers.now + 90_000))), 200)
    }
    let at = box["shop_id"]?.text ?? box["job"]?["shopId"]?.text ?? station.shop?.shopId ?? "", ends = ISO8601DateFormatter().string(from: timers.now + 90_000)
    say("asks \(path) \((text("job_id") + (box["job"]?["id"]?.text ?? "") + text("request_id")).prefix(4))")
    guard let shop = places[at] else { return (Data("{}".utf8), 410) }
    if offline { saw("no network"); throw URLError(.notConnectedToInternet) }
    var status = 200, data = Data("null".utf8), answer: JobAnswer?, isNull = false, lost = false
    if !calm, path != "wake", !fault.isEmpty, path.hasPrefix("end_") == false {
      status = fault.removeFirst()
      if status == -1 { lost = true; status = 200 } else if status == 0 { saw("call breaks"); throw URLError(.timedOut) }
    }
    if shop.over { status = 410 }
    if status != 200 {
      data = Data((status == 422 ? (dice.chance(50) ? "{\"details\":\"search_too_wide\"}" : "{\"details\":\"answer_too_large\"}") : "{}").utf8)
      saw("\(path) \(status)")
    } else {
      switch path {
      case "door": data = Data("{\"source\":\"aws\",\"url\":\"wss://machine.example/live\",\"token\":\"only-for-this-test-\(asked)\",\"port\":8080,\"endsAt\":\"\(ends)\",\"sees\":\"everything\"}".utf8)
      case "wake": return (Data("{\"state\":\"starting\"}".utf8), 202)
      case "add_job":
        let job = try Contract.read(CloudJob.self, from: box["job"]!).job
        var send: Vals = [:], row: Job.Row?
        switch job.ask { case .add(let one): send = one.values; case .edit(let one, let r): (send, row) = (one.values, r); default: break }
        if job.shopId != at { fail("2 an entry goes to another shop") }
        if let before = arrived[job.id], before != at { fail("4 one number in two shops") }
        arrived[job.id] = at
        if shop.jobs[job.id] == nil {
          if job.kind == .add, let name = send["name"], !twice.contains(name), shop.jobs.values.contains(where: { $0.send["name"] == name }) { fail("4 the same words under two numbers, and nobody said so") }
          shop.jobs[job.id] = Work(kind: job.kind, send: send, key: row?.key ?? "7")
          shop.order.append(job.id); shop.eventNo += 1
        }
        answer = full(job.id, shop)
      case "request_undo":
        let id = text("request_id"), target = previews[text("preview_id")] ?? ""
        if shop.jobs[id] == nil {
          guard shop.jobs[target]?.state == .saved else { (data, status) = (Data("{\"details\":\"not_saved\"}".utf8), 409); break }
          if shop.jobs.values.contains(where: { $0.target == target && ![.refused, .set_aside].contains($0.state) }) { fail("4 one entry is taken back twice") }
          shop.jobs[id] = Work(kind: .undo, send: [:], target: target); shop.order.append(id); shop.eventNo += 1
          saw("undo goes out")
        }
        answer = full(id, shop)
      case "read_job":
        let id = text("job_id")
        if places.values.contains(where: { $0.id != at && $0.jobs[id] != nil }) { fail("2 a shop is asked about an entry of another one") }
        answer = full(id, shop)
        isNull = answer == nil
        if spoil, !calm, answer?.job.receipt != nil { (answer!.job.receipt, answer!.job.receiptTooLarge, spoil) = (nil, true, false); spoilt.insert(id); saw("receipt too large") }
        if isNull { saw("null") }
      case "find_records":
        var row = Recorded.read(RecordRow.self, "shapes/record-row")
        row.values["address"] = secret(shop)
        row.key = text("query").contains("7") ? row.key : row.key
        data = json([row])
      case "preview_undo":
        let target = text("target_job_id")
        if dice.chance(20) { break }
        guard shop.jobs[target]?.state == .saved else { (data, status) = (Data("{\"details\":\"not_saved\"}".utf8), 409); break }
        guard box["expected_head"]?.number == shop.head else { (data, status) = (Data("{\"details\":\"book_moved\"}".utf8), 409); break }
        let id = newNumber()
        previews[id] = target
        data = json(UndoPreview(previewId: id, targetJobId: target, expectedHead: shop.head, gone: [World.row(["name": secret(shop)])], laterJobs: 0, endsAt: ends))
      default: return (Data("{}".utf8), 200)
      }
    }
    if let answer { data = json(answer) }
    if holding, !calm {
      let gate = Gate()
      held.append((gate, path))
      saw("held")
      await gate.wait()
      if fuse.dead { throw URLError(.cancelled) }
    }
    if lost { saw("answer lost"); throw URLError(.networkConnectionLost) }
    // Here it reaches the phone. The judge hears it first.
    guard person == who, !over else { return (data, status) }
    notices()
    n += 1
    say("answer \(path) \(status) \(answer.map { "\($0.job.id.prefix(4)) \($0.job.state) v\($0.job.stateVersion) r\($0.rightsVersion)" } ?? "") age \(timers.now.timeIntervalSince(date))")
    if status == 401 || status == 410 { ended() }
    let mild = status == 403 && ["read_job", "find_records", "door"].contains(path)
    if mild { no = n; confirms = []; saw("403 counts") }
    if status == 409, String(decoding: data, as: UTF8.self).contains("not_saved") { strong([path == "preview_undo" ? text("target_job_id") : previews[text("preview_id")] ?? ""]) }
    if path == "read_job" { heardAnswer(text("job_id"), answer, asked, date, isNull) } else if let answer { heardHint(answer, asked) }
    return (data, status)
  }
  private func secret(_ shop: Place) -> String { "SEC-\(shop.id.prefix(4).uppercased())-r\(shop.rights)-" }
  private func full(_ id: String, _ shop: Place) -> JobAnswer? {
    guard let one = shop.jobs[id] else { return nil }
    var job = JobInSnapshot(id: id, kind: one.kind, state: one.state, stateVersion: one.version, queuePosition: one.state == .waiting ? 0 : nil)
    job.targetJobId = one.target
    job.reason = one.reason.map { _ in secret(shop) + "x" }
    if one.state == .saved {
      var receipt = one.kind == .undo ? Recorded.read(ReceiptView.self, "shapes/receipt-view-undo") : Recorded.event("job-saved").job.job.receipt!
      (receipt.jobId, receipt.kind, receipt.rev, receipt.device) = (id, one.kind, 1, secret(shop))
      if one.kind == .undo { (receipt.targetJobId, receipt.goneRowKey) = (one.target, "7") } else {
        receipt.changedRowKey = one.key
        receipt.fields = one.kind == .add ? added(one.send, key: one.key) : one.send.map { line($0, $1) }.sorted { $0.key < $1.key }
        (receipt.rowsBefore, receipt.rowsAfter) = (22, one.kind == .add ? 23 : 22)
      }
      job.receipt = receipt
    }
    return JobAnswer(job: job, shopId: shop.id, rightsVersion: shop.rights)
  }
  private func moves(_ shop: Place) -> [String] {
    guard let id = shop.order.filter({ shop.jobs[$0].map { ![.undone, .refused].contains($0.state) && !($0.kind == .undo && $0.state == .saved) } ?? false }).randomElement(using: &dice) else { return [] }
    let job = shop.jobs[id]!
    if job.state == .saved, dice.chance(70) { return [] }
    let next: JobState = job.state == .saved ? .undone : [.typing, .checking, .saved, .saved, .saved, .saved, .unsure, .set_aside, .refused].randomElement(using: &dice)!
    var out = [id]
    func put(_ id: String, _ state: JobState) {
      shop.jobs[id]!.state = state; shop.jobs[id]!.version += 1; shop.eventNo += 1
      shop.jobs[id]!.reason = [.refused, .set_aside].contains(state) ? "why" : nil
      if [.saved, .undone].contains(state) { shop.head += 1 }
      say("shop: \(id.prefix(4)) \(state) v\(shop.jobs[id]!.version)")
    }
    put(id, next)
    if next == .saved, let target = job.target, shop.jobs[target]?.state == .saved { put(target, .undone); out.append(target) }
    return out
  }

  // MARK: The line
  /// The phone gives up a line that owes its picture for 8 seconds, so no word of it counts then, also when the phone slept meanwhile.
  private var isLate: Bool { owes.map { timers.now.timeIntervalSince($0) >= 8 } ?? false }
  private var isOpen: Bool { socket.map { $0.closed == 0 } ?? false }
  private func token() -> Int { Int(socket!.door.token.split(separator: "-").last!)! }
  /// Only a message that the phone can still take: its line is there, and it was not silent for too long.
  private func spoke(_ shop: Place) {
    lastWord = timers.now
    if began, token() > no { confirms.append((n, timers.now)) }
  }
  private func event(_ body: LiveEvent.Body, _ shop: Place) {
    seq += 1
    socket!.say(LiveEvent(shopId: shop.id, fence: 7, seq: seq, body: body))
  }
  private func picture(_ shop: Place, _ old: LiveEvent.Snapshot? = nil, without: Bool = false) {
    guard isOpen, !offline, !over else { return }
    if isLate { saw("picture too late"); say("picture too late"); return event(.snapshot(.init(headRev: shop.head, eventNo: shop.eventNo, rightsVersion: shop.rights, power: .on, paused: false, jobs: shop.order.compactMap { full($0, shop)?.job })), shop) }
    if pictured, timers.now.timeIntervalSince(lastWord) >= 25 { return }
    var shot = old ?? .init(headRev: shop.head, eventNo: shop.eventNo, rightsVersion: shop.rights, power: .on, paused: false, jobs: shop.order.compactMap { full($0, shop)?.job })
    if without, !shot.jobs.isEmpty { shot.jobs.remove(at: dice.roll(shot.jobs.count)); saw("picture leaves one out") }
    if old == nil { oldShots.append(shot) }
    n += 1
    saw(old == nil ? "picture" : "old picture")
    say("picture r\(shot.rightsVersion) e\(shot.eventNo) \(shot.jobs.map { "\($0.id.prefix(4)) \($0.state) v\($0.stateVersion)" })")
    let counts = shot.rightsVersion >= rights && shot.eventNo >= firstEvent
    if began, seq != told { strong(Array(known.keys)) }
    if counts {
      raise(shot.rightsVersion)
      for id in known.keys { known[id]!.weak = n; known[id]!.plain = false }
      (pictured, began, firstEvent, owes) = (true, true, shot.eventNo, nil)
      let asked = owed.isEmpty ? n : owed.removeFirst()
      for job in shot.jobs { if asked >= known[job.id]?.life ?? 0 || !lost.contains(job.id) { hint(job, job.reason) } else { had(job.id, job.kind) } }
      spoke(shop)
    }
    event(.snapshot(shot), shop)
    told = seq
  }
  private func tells(_ ids: [String], _ shop: Place, drop: Bool = false) {
    guard isOpen, began, !over else { return }
    guard pictured, !isLate, !offline, timers.now.timeIntervalSince(lastWord) < 25 else { seq += ids.count; return }
    for id in ids {
      guard isOpen else { return }
      if drop { seq += 1; saw("gap"); say("a message is lost"); continue }
      guard let job = full(id, shop)?.job else { continue }
      if shop.rights != rights, job.reason != nil { seq += 1; continue }
      let gap = seq != told
      n += 1
      if gap { strong(Array(known.keys)); pictured = false }
      firstEvent = shop.eventNo
      hint(job, job.reason)
      spoke(shop)
      say("line: \(id.prefix(4)) \(job.state) v\(job.stateVersion)")
      event(.job(.init(headRev: shop.head, job: job)), shop)
      saw("word on the line")
      told = seq
    }
  }

  // MARK: The judge hears
  private func strong(_ ids: [String]) { for id in ids where known[id] != nil { (known[id]!.strong, known[id]!.proof, known[id]!.plain, known[id]!.loose) = (n, nil, false, false) } }
  private func raise(_ now: Int) {
    guard now > rights else { return }
    if rights > 0 { confirms = []; for id in known.keys { known[id]!.weak = n; known[id]!.plain = false; known[id]!.reasons = [] }; saw("rights go up") }
    rights = now
  }
  /// One state under one version, and a saved undo takes the proof of its entry.
  private func hint(_ job: JobInSnapshot, _ reason: String?) {
    var one = known[job.id] ?? Known()
    if job.stateVersion > one.version {
      (one.version, one.states, one.strong, one.proof, one.plain, one.forgotten, one.loose, one.reasons) = (job.stateVersion, [job.state], n, nil, false, false, false, [])
    } else if job.stateVersion == one.version, !one.states.contains(job.state) { one.states.insert(job.state); (one.strong, one.proof, one.plain) = (n, nil, false) }
    known[job.id] = one
    if job.kind == .undo, job.state == .saved, job.stateVersion > ops[job.id] ?? 0 { ops[job.id] = job.stateVersion; if let target = job.targetJobId { strong([target]) } }
  }
  /// An answer from the life before. The shop once had the entry, so as long as it has not taken it again the person is asked first (rule 18).
  private func had(_ id: String, _ kind: JobKind) {
    saw("an answer from the life before")
    if kind != .undo { lost.insert(id) }
    // The phone knows now that it has to ask, so a yes from before this counts no more.
    if kind != .undo, known[id]?.version == 0, yes.remove(id) != nil { saw("an old answer takes the yes back") }
    if kind != .undo, known[id]?.version == 0, known[id]?.forgotten == false { known[id]!.forgotten = true; saw("the shop once had it") }
  }
  private func heardHint(_ answer: JobAnswer, _ asked: Int) {
    raise(answer.rightsVersion)
    if asked >= known[answer.job.id]?.life ?? 0 { hint(answer.job, answer.job.reason) } else { had(answer.job.id, answer.job.kind) }
  }
  private func heardAnswer(_ id: String, _ answer: JobAnswer?, _ asked: Int, _ date: Date, _ isNull: Bool) {
    let one = known[id] ?? Known(), inTime = timers.now.timeIntervalSince(date) < 25
    // The shop said since then that it has no such number. What was asked before is about the life before (rule 18), and only its rights count.
    if asked < one.life { if let answer { raise(answer.rightsVersion); had(id, answer.job.kind) }; return }
    var late = !inTime || asked < one.strong || asked < one.weak
    guard let answer else {
      if isNull, !late { let ever = one.ever; known[id] = Known(strong: n, ever: ever, forgotten: one.version > 0 || one.forgotten || earlier.contains(id), life: n); if known[id]!.forgotten { lost.insert(id) }; saw("null counts") }
      return
    }
    late = late || answer.rightsVersion < rights || rights > 0 && answer.rightsVersion > rights || answer.job.stateVersion < one.version
    if late { saw("late answer") }
    raise(answer.rightsVersion)
    hint(answer.job, answer.job.reason)
    if inTime, answer.rightsVersion == rights, asked > no { confirms.append((asked, date)) }
    if !late, answer.job.receiptTooLarge == true { strong([id]) } else if !late, [.saved, .undone].contains(answer.job.state), known[id]!.states.count == 1 {
      let proof = Proof(state: answer.job.state, date: date)
      (known[id]!.proof, known[id]!.plain, known[id]!.loose) = (proof, true, false)
      known[id]!.ever.append(proof)
      saw("proof")
    }
  }
  private func lineEnds() { (pictured, told) = (false, 0); for id in known.keys { known[id]!.weak = n; known[id]!.plain = false } }
  private func ended() { guard !over else { return }; saw("session ends"); (over, confirms) = (true, []); lineEnds() }

  /// The app gave its line up by itself.
  private func notices() { if socket != nil, !isOpen, pictured { n += 1; lineEnds() } }

  // MARK: The judge looks
  private func proofOf(_ id: String, _ state: JobState, _ at: Date) -> Bool {
    guard let one = known[id] else { return false }
    if one.proof.map({ $0.state == state && abs($0.date.timeIntervalSince(at)) < 0.01 }) == true { return true }
    return one.loose && one.ever.contains { $0.state == state && abs($0.date.timeIntervalSince(at)) < 0.01 }
  }
  private func news(_ state: TypingState) {
    guard [.saved, .undone].contains(state.shown), station.shop?.shopId == who.suffix(36).description else { return }
    if state.kind == .undo { if !proofOf(state.id, .saved, state.at) { say("\(state) judge \(String(describing: known[state.id]))"); fail("1 the lock screen says undone without its proof") } } else if !proofOf(state.id, state.shown, state.at) { fail("1 the lock screen says \(state.shown) without its proof") }
  }
  private func judge() {
    guard front, broken == nil, let shop = place else { return }
    // A line that the app gave up itself.
    notices()
    for entry in station.mine where entry.shopId == shop.id {
      let said = station.said(entry.id), one = known[entry.id] ?? Known(), name = said.status.name
      if name == .saved || name == .undone {
        let state: JobState = entry.kind == .undo ? (station.state(entry.id) ?? .waiting) : name == .saved ? .saved : .undone
        if let at = said.known?.at {
          saw("looked at Saved at")
          if !proofOf(entry.id, state, at) { say("\(entry.id.prefix(4)) at \(at.timeIntervalSinceReferenceDate * 10) judge \(one)"); fail("1 '\(name) at' without its proof") }
        } else {
          saw("looked at plain Saved")
          if one.proof?.state != state { fail("1 plain \(name) without a proof") }
          if !one.plain { fail("1 plain \(name) after a disturbance") }
          if !isOpen || !pictured || over || offline { fail("1 plain \(name) without an open line") }
          if timers.now.timeIntervalSince(lastWord) > 25 { fail("1 plain \(name) on a silent line") }
        }
        if let receipt = station.receipt(entry.id), receipt.jobId != entry.id { fail("2 the receipt of another entry") }
      } else if case .state(let state) = station.word(entry.id), !one.loose, one.version > 0 {
        if one.states != [state] { fail("2 it says \(state), and the shop said \(one.states.map(\.rawValue).sorted()) last") }
      }
    }
    let may = confirms.contains { timers.now.timeIntervalSince($0.at) <= 30 } && !over
    let mark = "SEC-\(shop.id.prefix(4).uppercased())-r"
    // Rows carry no number of the rights, so they can be newer than what the phone knows. Older ones never stand.
    func fits(_ text: String) -> Bool { text.hasPrefix(mark) && Int(text.dropFirst(mark.count).prefix { $0.isNumber }) ?? 0 >= rights }
    var texts = Array(form.values.values) + Array((form.row?.values ?? [:]).values) + Array((form.theirs?.values ?? [:]).values)
    texts += (form.preview?.gone ?? []).flatMap { Array(($0.before ?? [:]).values) }
    texts += (search.rows ?? []).filter(station.shows).flatMap { Array($0.row.values.values) }
    for entry in station.mine { texts += Array((entry.record?.values ?? [:]).values) + [station.reason(entry.id), station.receipt(entry.id)?.device].compactMap(\.self) }
    let secrets = texts.filter { $0.contains("SEC-") }
    if station.mayShow, !may { fail("3 the right to see stands without a confirmation") }
    if !secrets.isEmpty {
      saw("values stand")
      if !may { fail("3 values stand without the right") }
      if secrets.contains(where: { !fits($0) }) { fail("3 values of older rights or of another shop") }
    }
    let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
    if files.contains(where: { (try? Data(contentsOf: $0))?.range(of: Data("SEC-".utf8)) != nil }) { fail("3 the shop's values are on the disk") }
  }

  // MARK: The walk
  private var screen: Front!
  private func here() async {
    guard !front else { return }
    saw("back in front")
    station.wakes()
    front = true
    notices()
    judge()
    let screen = screen!
    await does { await screen.here() }
    await pass(0)
  }
  private func enters() {
    guard let shop = station.shop, shop.guestCredential != who else { return }
    who = shop.guestCredential
    (known, ops, rights, no, confirms, over, firstEvent, pictured, kept, oldShots) = ([:], [:], 0, 0, [], false, 0, false, [], [])
  }
  func run() async -> String? {
    await quick()
    let first = station!, firstForm = form!
    let screen = screen!
    await does { await screen.here() }
    await does { await first.begin(); await firstForm.restore(); try? await first.openGuestShop() }
    enters()
    if let place { picture(place) }
    await rest()
    for _ in 0..<40 where broken == nil {
      steps += 1
      holding = dice.chance(30)
      await step()
      await rest()
      enters()
      if await storage.stumbled > 0 { diskFailed = true }
      for entry in station.mine where entry.shopId == place?.id { kept.insert(entry.id) }
      judge()
    }
    if broken == nil { await ends() }
    return broken
  }
  private func step() async {
    guard let shop = place else { return }
    notices()
    let station = station!, form = form!, search = search!
    // Every third walk is about undos.
    switch third ? [0, 3, 4, 5, 6, 7, 9, 10, 11, 12, 16, 17, 20, 22, 23, 26, 27, 33, 34, 35, 36, 33, 34, 35, 36, 37, 38, 37, 38, 41, 44, 45, 46].randomElement(using: &dice)! : dice.roll(47) {
    case 0, 1, 2:
      names += 1
      let name = "PERSON\(names)"
      saw("save")
      say("save \(name)")
      await does { form.another(); if form.writing == .nothing { fillIn(form, name); await form.save() } }
    case 3, 4, 5, 6, 7: let ids = moves(shop); tells(ids, shop)
    case 8: tells(moves(shop), shop, drop: true)
    case 9: tells(moves(shop), shop, drop: true); tells(moves(shop), shop)
    case 10, 11, 12: picture(shop)
    case 13: picture(shop, without: true)
    case 14: if pictured && seq == told || seq == 0, let old = oldShots.randomElement(using: &dice) { picture(shop, old) }
    case 15:
      guard isOpen, !isLate, !offline, timers.now.timeIntervalSince(lastWord) < 25 || !pictured else { return }
      saw("unreadable"); say("unreadable"); n += 1
      strong(Array(known.keys)); pictured = false
      socket!.onMessage?("{bad")
    case 16: if isOpen { saw("line breaks"); say("line breaks"); n += 1; lineEnds(); socket!.onClose?() }
    case 17, 18, 19: await time([0.3, 1, 5, 10, 16, 26, 31, 60].randomElement(using: &dice)!)
    case 20:
      guard front else { return await here() }
      saw("away"); say("away")
      front = false
      let screen = screen!
      await does { await screen.away() }
      if dice.chance(50) { await time([1, 6, 20].randomElement(using: &dice)!) }
      // The phone sleeps: no timer runs, and the time goes on.
      timers.now += [0.5, 6, 24, 31, 400].randomElement(using: &dice)!
      if dice.chance(30), isOpen, pictured { let ids = moves(shop); if timers.now.timeIntervalSince(lastWord) < 25 { tells(ids, shop) } }
      if dice.chance(70) { await here() }
    case 21:
      offline.toggle(); saw("network"); say("offline \(offline)")
      n += 1
      if offline { for id in known.keys { known[id]!.weak = n; known[id]!.plain = false } }
      let now = offline
      await does { await station.setOffline(now) }
      if dice.chance(50), now { offline = false; say("offline false"); await does { await station.setOffline(false) } }
    case 22: if dice.chance(50) { shop.rights += 1; say("rights \(shop.rights)"); if dice.chance(50) { picture(shop) } }
    case 23, 24: fault = (0...dice.roll(3)).map { _ in [0, 0, -1, -1, 403, 403, 404, 408, 422, 429, 500, 503].randomElement(using: &dice)! }; say("fault \(fault)")
    case 25: if dice.chance(25) { fault = [[401, 410].randomElement(using: &dice)!]; say("fault \(fault)") }
    case 26, 27: if !held.isEmpty { let one = held.remove(at: dice.roll(held.count)); say("release \(one.1)"); one.0.release() }
    case 28:
      guard let entry = station.mine.randomElement(using: &dice) else { return }
      say("looks at \(entry.id.prefix(4))")
      await does { await form.show(entry.id) }
      for entry in station.mine { station.shows(row: entry.id, dice.chance(60)) }
    case 29:
      guard front else { return }
      if let preview = form.preview { say("undo yes"); Task { await form.undo(preview) } } else if form.mayUndo { saw("undo asked"); Task { await form.askUndo() } }
      else if let entry = station.mine.first(where: { station.said($0.id).status.name == .saved && $0.kind == .add }) { await does { await form.show(entry.id) } }
    case 33, 34, 35, 36:
      guard front, let entry = station.mine.first(where: { station.said($0.id).status.name == .saved && station.said($0.id).known == nil && $0.kind == .add }) else { return }
      await does { await form.show(entry.id) }
      guard form.mayUndo else { return }
      saw("undo asked"); say("undo asked \(entry.id.prefix(4))")
      Task { await form.askUndo() }
      await rest()
      if dice.chance(30) { tells(moves(shop), shop) }
      if form.preview == nil { await time(3) }
      if let preview = form.preview { say("undo yes"); Task { await form.undo(preview) } }
    case 37, 38:
      // The machine ends the undo that goes on.
      guard let id = shop.order.last(where: { shop.jobs[$0]!.kind == .undo && [.waiting, .typing, .checking].contains(shop.jobs[$0]!.state) }), let target = shop.jobs[id]!.target else { return }
      shop.jobs[id]!.state = .saved; shop.jobs[id]!.version += 1; shop.eventNo += 1; shop.head += 1
      var ids = [id]
      if shop.jobs[target]!.state == .saved { shop.jobs[target]!.state = .undone; shop.jobs[target]!.version += 1; shop.eventNo += 1; ids.append(target) }
      saw("undo done"); say("shop: undo \(id.prefix(4)) of \(target.prefix(4)) saved")
      if dice.chance(60) { tells(ids, shop) } else { tells(ids, shop, drop: true) }
    case 39:
      // The machine contradicts itself under one version.
      guard isOpen, pictured, !offline, !over, seq == told, timers.now.timeIntervalSince(lastWord) < 25, let id = shop.order.randomElement(using: &dice), shop.jobs[id]!.state != .waiting, shop.jobs[id]!.kind == .add else { return }
      let now = shop.jobs[id]!, job = JobInSnapshot(id: id, kind: now.kind, state: now.state == .saved ? .undone : .refused, stateVersion: now.version)
      saw("torn"); say("line: \(id.prefix(4)) \(job.state) v\(job.stateVersion) against itself")
      n += 1
      hint(job, nil); spoke(shop)
      event(.job(.init(headRev: shop.head, job: job)), shop); told = seq
    case 40: spoil = true
    case 41:
      // The shop loses an entry, for example with an older copy of its database.
      guard let id = shop.order.randomElement(using: &dice), !shop.jobs.values.contains(where: { $0.target == id }) else { return }
      saw("the shop forgets \(shop.jobs[id]!.kind)"); say("the shop forgets \(id.prefix(4))")
      shop.jobs[id] = nil; shop.order.removeAll { $0 == id }
      await does { await form.show(id) }
      if dice.chance(50) { picture(shop) }
    case 42, 43, 44, 45, 46:
      guard front, let entry = station.mine.first(where: { station.isForgotten($0.id) }) else { return }
      saw("forgotten \(entry.kind) goes again"); say("forgotten \(entry.id.prefix(4)) again")
      await does { await form.show(entry.id) }
      n += 1
      let tap = n
      defer { if known[entry.id]?.forgotten == true, !station.isForgotten(entry.id) { known[entry.id] = Known(strong: tap, ever: known[entry.id]!.ever, life: known[entry.id]!.life) } }
      Task { await form.ask() }
      await rest()
      if dice.chance(30) { Task { await form.ask() }; await rest() }
      if form.mayDouble {
        if unsure, dice.chance(25) { saw("says no"); form.mayDouble = false } else {
          if let name = entry.send["name"] { twice.insert(name) }
          saw("typed twice")
          // The yes counts from the tap on this question, not from before it.
          yes.insert(entry.id)
          await does { await form.typeTwice(entry.id) }
        }
      }
      if entry.kind == .undo { if form.preview == nil { await time(3) }; if let preview = form.preview { saw("forgotten undo says yes"); Task { await form.undo(preview) } } }
    case 30:
      saw("find")
      await does {
        await search.look("7")
        if let found = search.rows?.first, station.shows(found), form.writing == .nothing || form.shown != nil { form.open(found) }
      }
      await does { await search.again() }
    case 31:
      guard let entry = form.entry else { return }
      let name = station.said(entry.id).status.name
      if name == .unsure, station.said(entry.id).asks { say("ask"); Task { await form.ask() } } else if name == .set_aside { say("try again"); Task { await form.tryAgain() } }
      else if form.row != nil, !form.bare { form.change(form.fields.first { $0.key == "name" }!, to: "CHANGE\(steps)"); await does { await form.save() } }
      if form.mayDouble { if let name = entry.send["name"] { twice.insert(name) }; saw("typed twice"); if station.isForgotten(entry.id) { yes.insert(entry.id) }; await does { await form.typeTwice(entry.id) } }
    default:
      if dice.chance(30) { await storage.stumble(at: dice.roll(12)); saw("disk fails"); say("disk will fail"); return }
      if over || dice.chance(20), station.link == .ended {
        saw("next shop")
        await does { await form.openShop(); if let lose = form.wouldLose { await form.lose(lose, taking: self.dice.chance(50)) } }
        enters()
        if let place { picture(place) }
        return
      }
      saw("killed"); say("killed")
      fuse.blow()
      for one in held { one.0.release() }
      held = []
      timers.all = []
      for _ in 0..<40 { await Task.yield() }
      for id in known.keys { known[id]!.loose = true; known[id]!.plain = false; known[id]!.weak = n }
      // What the phone could not write before it died is known to nobody.
      if await storage.stumbled > 0 { rights = 0 }
      (confirms, no, firstEvent, inFlight) = ([], 0, 0, 0)
      // Read when the old app is over, because its last answer can still be written until then.
      // The dead app cannot read it, so this is a reader of its own.
      if let place, let steps = try? await Storage(folder.appending(path: "line-3.db")).line(shop: place.id) { earlier.formUnion(steps.filter { !$0.value.maySend }.keys) } else if place != nil { return fail("the line cannot be read") }
      do { try start() } catch { return fail("the phone does not start") }
      await quick()
      front = true
      let (next, off, screen) = (self.station!, offline, self.screen!)
      // The app begins, and sometimes the person leaves while it still does.
      if dice.chance(40) {
        saw("left while it begins"); say("left while it begins")
        Task { await next.setOffline(off); await screen.here() }
        for _ in 0..<dice.roll(60) { await Task.yield() }
        front = false
        await does { await screen.away() }
        timers.now += [0.5, 6, 24, 31, 400].randomElement(using: &dice)!
        if dice.chance(70) { await here() }
      } else { await does { await next.setOffline(off); await screen.here() } }
      if dice.chance(60), let place { picture(place) }
    }
    if case .some(let lie) = lie, steps == 30 { lies(lie) }
  }
  /// The judge has to see these.
  private func lies(_ what: String) {
    if what == "proof" { for id in known.keys { known[id]!.proof = nil; known[id]!.ever = [] } }
    if what == "right" { confirms = [] }
    if what == "line" { pictured = false }
  }
  /// Nothing goes wrong any more. Every entry has to reach what the shop says of it, and the shop has to have every one of them.
  private func ends() async {
    say("the end \(station.mine.map { "\($0.id.prefix(4)) \(station.said($0.id).status.name) \(String(describing: $0.facts))" })")
    (calm, holding, fault) = (true, false, [])
    await storage.stumble(at: nil)
    for one in held { one.0.release() }
    held = []
    await rest()
    let station = station!
    if offline { offline = false; await does { await station.setOffline(false) } }
    await here()
    enters()
    guard let shop = place, !over, station.link != .ended else { saw("ends over"); return }
    for entry in station.mine { station.shows(row: entry.id, true) }
    let line = (try? await storage.line(shop: shop.id)) ?? [:]
    say("timers \(timers.all.map { "\(Int($0.due.timeIntervalSince(timers.now) * 10)) \($0.cancelled) \($0.ran)" }) line \(line) online \(station.sendsLater) \(station.mayAsk) front \(front) held \(held.count) inFlight \(inFlight)")
    for round in 0..<14 {
      await time(5)
      // What the shop forgot without a word shows in a picture.
      if round == 6, isOpen, pictured { picture(shop) }
      if isOpen, !pictured { picture(shop) } else if isOpen { n += 1; lastWord = timers.now; spoke(shop); event(.here, shop); told = seq }
      await rest()
      if isOpen, station.page?.needSnapshot == true { pictured = false; picture(shop); await rest() }
      judge()
    }
    guard broken == nil, place === shop, !over else { return }
    saw("ends well")
    if !isOpen || !pictured { return fail("9 no open line at the end, link \(station.link)") }
    for entry in station.mine where entry.shopId == shop.id {
      let said = station.said(entry.id)
      guard let job = shop.jobs[entry.id] else {
        if ![.dropped, .unsure].contains(said.status.name) { fail("4 the shop never got it, and it says \(said.status.name)") }
        saw("end: \(said.status.name) without the shop")
        if said.status.name == .unsure, known[entry.id]?.forgotten != true { fail("4 it stays unsure and never goes out") }
        continue
      }
      let word = station.word(entry.id)
      let want: Book.Word = [.saved, .undone].contains(job.state) ? .plain(job.state) : job.state == .unsure ? .state(.unsure) : .state(job.state)
      saw("end: compared")
      if word != want, known[entry.id]?.states.count ?? 1 < 2, !spoilt.contains(entry.id) { fail("9 at the end it says \(word), and the shop says \(job.state)") }
    }
    for id in kept where shop.jobs[id] == nil && !station.mine.contains(where: { $0.id == id }) { saw("went off the list") ; say("off the list \(id.prefix(4))") }
  }
}
