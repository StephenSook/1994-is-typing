// Random days of one phone, on the real storage, against a small shop that is the truth. After every step the promises of
// docs/spikes/ios.md are held against that truth. The same walk as apps/android/app/src/test/kotlin/typing1994/RandomTest.kt.
//
//   RUNS=5000 FIRST=1 swift test --filter RandomTests     more of them
//   RUNS=1 FIRST=77 TALK=1 swift test --filter RandomTests  one of them, with every step
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct RandomTests {
  @Test(.timeLimit(.minutes(60))) func no_day_breaks_a_promise() async throws {
    let env = ProcessInfo.processInfo.environment
    let runs = env["RUNS"].flatMap(Int.init) ?? 60, first = env["FIRST"].flatMap(UInt64.init) ?? 63
    var bad: [String: [UInt64]] = [:], steps = 0, seen: [String: Int] = [:], at: [String: UInt64] = [:]
    // More that find what the first sixty do not: an end while an entry waits to go again, an answer from before the first picture that is
    // still believed after it, two taps that make two entries, and a saved with the receipt of another job (136, 176) or with none (228),
    // and a preview that the machine cannot make (1605). The last ones hold what happens on few days only. Every longer run plays all of them,
    // so "never happened" is a fault of the walk and no bad luck.
    let days = first..<first + UInt64(runs)
    let more: [UInt64] = runs >= 60 ? [136, 176, 1605, 228, 300_016, 300_056, 300_124, 125, 133, 144, 169, 189, 227, 236] : []
    for seed in Array(days) + more.filter({ !days.contains($0) }) {
      let day = try Day(seed, talk: env["TALK"] != nil)
      if let broken = await day.run() { bad[broken, default: []].append(seed) }
      steps += day.steps
      seen.merge(day.seen, uniquingKeysWith: +)
      at.merge(day.seen.mapValues { _ in seed }) { first, _ in first }
      day.clear()
    }
    if env["RUNS"] != nil { print("RANDOM runs \(runs) steps \(steps) seen \(seen.sorted { $0.key < $1.key }.map { "\($0.key) \($0.value)" }.joined(separator: ", "))") }
    if env["TALK"] != nil { print("RANDOM first seen in \(at.sorted { $0.key < $1.key }.map { "\($0.key) \($0.value)" }.joined(separator: ", "))") }
    for (what, seeds) in bad.sorted(by: { $0.key < $1.key }) { Issue.record("\(what): \(seeds.count) runs, seeds \(seeds.prefix(12))") }
    // A walk that never gets anywhere would find nothing either.
    #expect(steps >= runs * 25)
    if runs >= 60 { for what in ["saved", "join", "kill in a write", "lost answer", "full", "undone", "wrong receipt", "older snapshot", "asked before a second one", "old words asked first", "draft came back",
                                  "a box twice", "a box too many", "receipt of another job", "answer before the first picture", "picture without a known job", "taken back by somebody else", "two taps on try again", "end in the pause", "looked before the first picture", "checking", "saved without a receipt",
                                  "preview not ready", "preview refused", "book moved", "kept while it waited", "out of sight while it waited", "out of sight", "a forgotten number", "a forgotten number went again", "saved with its time"] { #expect(seen[what, default: 0] > 0, "never happened: \(what)") } }
  }
}

/// One phone, from its first start on.
@MainActor final class Day {
  /// What the person wrote and the phone took.
  struct Wish { var name: String, shop: String?, kind: JobKind, over: String?, yes = 1 }
  struct Broken: Error { let what: String }

  var dice: Dice, steps = 0, seen: [String: Int] = [:]
  /// For everything about the preview of an undo. So the other steps of a day stay as they were.
  private var undos: Dice
  /// For what the app does out of sight, and for a shop that forgets a number.
  private var flows: Dice
  /// How often the phone asked for a machine or for the door, and the number that the shop forgets for one answer.
  private var rung = 0, forgot: String?
  /// The shop said that it does not know these numbers, and no word about them came since. true = the person sent it once more after that
  /// (rule 18): its versions begin again, and nobody has to ask first. Once, and then the next one needs a new answer.
  private var denied: [String: Bool] = [:], deniedBefore: [String: Bool] = [:]
  /// How often the shop was asked for a preview.
  private var questions = 0, under = 0
  private let seed: UInt64, talk: Bool, timers = Timers(now: moment(LiveTests.aws.endsAt)! - 100_000)
  private let folder = FileManager.default.temporaryDirectory.appending(path: "1994-day-" + newNumber())
  /// The rows of the open list, since the last start.
  private var rows: Set<String> = []
  /// On every third day the machine stops while it checks, and can say saved without a receipt. The other days stay as they were, so the
  /// numbers of the days that once found something still find it.
  private var checks: Bool { seed % 3 == 0 }
  private var shops: [String: ModelShop] = [:], calls = 0, inFlight = 0
  private var station: Station!, form: FormModel!, storage: Storage!, fuse = Fuse()
  private var socket: FakeSocket?, seq = 0, fence = 7
  private var kept: [KeptShop] = []
  private var full = false, offline = false, dead = false
  /// How the next calls go: the shop does it and the answer is lost, the call is lost, an error, a clear no, an answer from before.
  enum Trouble { case answerLost, callLost, broken, refused, old }
  private var trouble: [Trouble] = []

  /// Everything that the phone took and did not say goodbye to, by the number of the entry.
  private var wishes: [String: Wish] = [:]
  /// What the shop last said about a number that left the phone: true = it can be there.
  private var out: [String: Bool] = [:]
  /// Every number that ever left the phone. Nothing takes one out again.
  private var everLeft: Set<String> = []
  /// This connection had its first picture. And: the shop changed, and the phone was not told.
  private var pictured = false, missed = true
  /// The shop itself gave an answer from before about these. The phone cannot know that there is a newer one until it hears it.
  private var stale: Set<String> = []
  private var refused: Set<String> = []
  /// The highest version that reached this phone, and the part of it that is on the disk for sure.
  private var told: [String: Int] = [:], toldBefore: [String: Int] = [:]
  private var draft: (name: String, shop: String?)?, mayLose = false
  private var counter = 0, broken: String?
  private var here: ModelShop? { station.shop.flatMap { shops[$0.shopId] } }

  init(_ seed: UInt64, talk: Bool) throws {
    (self.seed, self.talk, dice, undos, flows) = (seed, talk, Dice(seed), Dice(seed ^ 0x1994), Dice(seed ^ 0x2001))
    try start()
  }
  func clear() {
    fuse.blow()
    try? FileManager.default.removeItem(at: folder)
  }
  private func say(_ text: @autoclosure () -> String) { if talk { print("  \(steps) " + text()) } }
  private func saw(_ what: String) { seen[what, default: 0] += 1 }
  private func fail(_ what: String) { if broken == nil { broken = what; say("BROKEN " + what) } }

  // MARK: The phone

  private struct Box: ShopKeeping {
    let day: Day, fuse: Fuse
    func read() -> [KeptShop] { day.kept }
    func write(_ shops: [KeptShop]) throws {
      if fuse.dead { throw StorageError(code: 1) }
      day.kept = shops
      fuse.wrote()
    }
  }
  private func start() throws {
    let fuse = Fuse(), storage = try Storage(folder.appending(path: "line-3.db"))
    rows = []
    (self.fuse, self.storage, socket, dead) = (fuse, storage, nil, false)
    (pictured, missed) = (false, true)
    // On the main actor, so a request counts from the moment it is handed over. Else `rest` can end while one is on its way.
    let backend = Backend(BackendTests.there, later: timers.later) { @MainActor request in
      let call = FakeServer.Call(path: request.url!.lastPathComponent, body: try JSONDecoder().decode(JSON.self, from: request.httpBody ?? Data("null".utf8)), headers: [:], method: "")
      return try await self.called(call, fuse)
    }
    station = Station(storage: storage, backend: backend, keeper: Box(day: self, fuse: fuse), device: Device(folder.appending(path: "device")), clock: timers.clock) { door in
      let next = FakeSocket(door)
      if !fuse.dead { (self.socket, self.seq, self.pictured, self.missed) = (next, 0, false, true) }
      return next
    }
    let station = station!
    station.onNews = { job in
      if fuse.dead { return }
      if job.shown == .saved, let why = self.wrongSaved(job.id, job.stateVersion) { self.fail("A the lock screen said saved: " + why) }
    }
    form = FormModel(station, reader: Reader(order: .dmy))
  }
  private func wake() async {
    await storage.quick()
    await storage.onWrite { [fuse] in fuse.wrote() }
    await storage.dies { [fuse] in fuse.dead }
    await storage.full(full)
    if offline { await station.setOffline(true) }
    await station.begin()
    await form.restore()
    await rest()
  }

  /// Waits until nothing moves any more.
  private func rest() async {
    var still = 0, last = ""
    for _ in 0..<4000 where still < 10 {
      for _ in 0..<4 { await Task.yield() }
      _ = try? await storage.place()
      let now = "\(calls) \(inFlight) \(fuse.writes) \(station.unanswered) \(station.waiting) \(station.link) \(timers.all.count)"
      still = now == last && inFlight == 0 ? still + 1 : 0
      last = now
    }
  }

  /// On a busy computer an answer can be on its way for longer than `rest` waits. True when this one never lands, in two seconds.
  private func isLost(_ id: String) async -> Bool {
    func behind() -> Bool { !fuse.dead && !full && !soft.contains(id) && station.mine.contains { $0.id == id && $0.last?.stateVersion ?? 0 < told[id] ?? 0 } }
    for _ in 0..<2000 where behind() { try? await Task.sleep(for: .milliseconds(1)) }
    return behind()
  }

  // MARK: The shop's side of the line

  private func called(_ call: FakeServer.Call, _ fuse: Fuse) async throws -> (Data, Int) {
    if fuse.dead || offline { throw URLError(.notConnectedToInternet) }
    calls += 1
    inFlight += 1
    defer { inFlight -= 1 }
    let talksOfJobs = ["add_job", "read_job", "request_undo", "find_records", "preview_undo", "open_guest_shop", "join_guest_shop"].contains(call.path)
    let how = talksOfJobs && !trouble.isEmpty ? trouble.removeFirst() : nil
    if case .object(let body) = call.body, call.path == "add_job", case .object(let job)? = body["job"], case .text(let id)? = job["id"], case .text(let shop)? = job["shopId"] { left(id, shop) }
    if case .object(let body) = call.body, call.path == "request_undo", case .text(let id)? = body["request_id"] {
      if out[id] == true { fail("C an undo went out again without a question") }
      out[id] = true
      everLeft.insert(id)
    }
    if how == .callLost { saw("lost call"); throw URLError(.timedOut) }
    if how == .broken { return (Data(), 503) }
    let (data, status, about) = try answer(call, how), asks = call.path == "preview_undo"
    if asks { under += 1; if under > 1 { fail("C two questions about an undo at once") } }
    await Task.yield()
    if asks { under -= 1 }
    if how == .answerLost { saw("lost answer"); throw URLError(.timedOut) }
    // From here on the phone knows it.
    if !fuse.dead {
      if let about {
        if let job = about.job {
          // Its version and its state count, also when its receipt is the one of another job, or has a box twice, or is missing.
          hear(job)
          out[job.id] = true
          if call.path == "read_job", !pictured { saw("answer before the first picture") }
        } else { (out[about.id], denied[about.id]) = (false, false) }
      }
    }
    return (data, status)
  }
  /// An entry is on its way to a shop.
  private func left(_ id: String, _ shop: String) {
    if out[id] == true, denied[id] != false { saw("asked for twice"); fail("C an entry went out again before the shop was asked about its number") }
    out[id] = true
    if denied[id] != nil { denied[id] = true }
    everLeft.insert(id)
    guard let wish = wishes[id] ?? saving else { return fail("E an entry went out that nobody saved") }
    if let written = wish.shop, written != shop { fail("E words went into another shop") }
    if wish.shop == nil, shops[shop]?.own == false, !allowed { fail("E words from before went into a joined shop without a yes") }
  }
  private var saving: Wish?, allowed = false

  private func answer(_ call: FakeServer.Call, _ how: Trouble?) throws -> (Data, Int, (id: String, job: JobInSnapshot?)?) {
    guard case .object(let body) = call.body else { return (Data(), 400, nil) }
    func text(_ key: String) -> String { if case .text(let t)? = body[key] { t } else { "" } }
    let no = Data(#"{"code":"23505"}"#.utf8)
    switch call.path {
    case "open_guest_shop", "join_guest_shop":
      if how == .refused { return (no, 400, nil) }
      let guest = GuestShop(shopId: newNumber(), guestCredential: "guest-example-credential-\(1000 + shops.count)", endsAt: ISO8601DateFormatter().string(from: timers.now + 7200))
      shops[guest.shopId] = ModelShop(guest, own: call.path == "open_guest_shop", lists: dice.chance(40) ? 2 : 30, checks: checks)
      return (json(guest), 200, nil)
    case "door":
      rung += 1
      guard let shop = shops[text("shopId")], !shop.over else { return (Data(), 410, nil) }
      guard case .object(var door) = Recorded.value("requests/door-answer-aws") else { fatalError() }
      door["endsAt"] = .text(ISO8601DateFormatter().string(from: timers.now + 100_000))
      return (json(JSON.object(door)), 200, nil)
    case "wake":
      // One for an entry that just arrived belongs to sending it, and that goes on out of sight.
      if text("jobId").isEmpty { rung += 1 }
      return (json(Recorded.value("requests/wake-answer")), 200, nil)
    default: break
    }
    guard let shop = shops.values.first(where: { $0.shop.guestCredential == text("guest_credential") }) else { return (Data(), 401, nil) }
    if call.path.hasPrefix("end_guest_s") { shop.over = true; return (Data("null".utf8), 200, nil) }
    if shop.over {
      // To a first try this is a clear no.
      if call.path == "add_job", case .object(let job)? = body["job"], case .text(let id)? = job["id"], shop.work[id] == nil { refused.insert(id) }
      return (Data(), 410, nil)
    }
    switch call.path {
    case "add_job":
      let job = try Contract.read(CloudJob.self, from: body["job"]!).job
      if how == .refused, shop.work[job.id] == nil { refused.insert(job.id); saw("refused"); return (no, 400, nil) }
      let made = shop.take(job)
      return (json(made, shop: shop.shop.shopId), 200, (job.id, made))
    case "read_job":
      let id = text("job_id")
      if id == forgot { forgot = nil; return (Data("null".utf8), 200, (id, nil)) }
      // Asked once more, the shop knows it again.
      // Only one from before that the phone could know is asked for: about anything newer it cannot know better.
      if how == .old, let old = shop.before.last(where: { $0.jobs.contains { $0.id == id } })?.jobs.first(where: { $0.id == id }), old.stateVersion <= told[id] ?? 0 {
        saw("older answer")
        if old.stateVersion < shop.work[id]!.job.stateVersion { stale.insert(id) }
        return (json(old, shop: shop.shop.shopId), 200, (id, old))
      }
      guard let one = shop.work[id] else { return (Data("null".utf8), 200, (id, nil)) }
      return (json(one.job, shop: shop.shop.shopId), 200, (id, one.job))
    case "find_records":
      return (json(shop.rows.filter { $0.key == text("query") || ($0.words["name"] ?? "").contains(text("query")) }.map { RecordRow(rev: shop.headRev, formId: "customer", key: $0.key, rowVersion: $0.version, hash: String(repeating: "a", count: 64), values: $0.words, copy: String(repeating: "b", count: 64)) }), 200, nil)
    case "preview_undo":
      guard case .number(let head)? = body["expected_head"] else { return (no, 400, nil) }
      questions += 1
      // The first answer is always null, as from the real one. Now and then the machine cannot build the book again.
      let word = shop.mayUndo(text("target_job_id"), Int(head)) { 1 + undos.roll(3) } ?? (undos.chance(15) ? "cannot_rebuild" : nil)
      if word == "" { saw("preview not ready"); return (Data("null".utf8), 200, nil) }
      if let word { saw(word == "book_moved" ? "book moved" : "preview refused"); return (Data(#"{"code":"PT409","details":"\#(word)"}"#.utf8), 409, nil) }
      guard let out = shop.rows.first(where: { $0.by == text("target_job_id") }) else { return (no, 400, nil) }
      let gone = RowChange(file: Form.sccvCustomer.file, rowNumber: 1, key: out.key, before: out.words.merging(["code": out.key]) { $1 }, after: nil, beforeBytes: nil, afterBytes: nil)
      let preview = UndoPreview(previewId: newNumber(), targetJobId: text("target_job_id"), expectedHead: shop.headRev, gone: [gone], laterJobs: 0, endsAt: shop.shop.endsAt)
      previews[preview.previewId] = preview.targetJobId
      return (json(preview), 200, nil)
    case "request_undo":
      guard how != .refused, let target = previews[text("preview_id")] else {
        // A clear no to the first try: it is not there.
        (refused, out[text("request_id")]) = (refused.union([text("request_id")]), nil)
        return (no, 400, nil)
      }
      let made = shop.undo(text("request_id"), target)
      return (json(made, shop: shop.shop.shopId), 200, (made.id, made))
    default: return (Data(), 400, nil)
    }
  }
  private var previews: [String: String] = [:]

  /// The shop said no to these or took them back, and the phone heard it, also when it could not write that down before it died.
  private var heardNo: Set<String> = []
  /// The line may say saved without a receipt. Nothing is proven by it.
  private func isBare(_ job: JobInSnapshot) -> Bool { job.state == .saved && job.receipt == nil }
  /// The shop never said anything about it to this phone. Or it goes once more, and the shop said nothing since.
  private func isOpen(_ id: String) -> Bool { told[id] == nil || denied[id] != nil && station.book.facts(id) == nil }
  private func hear(_ job: JobInSnapshot, old: Bool = false) {
    if [.refused, .undone].contains(job.state) { heardNo.insert(job.id) }
    let newest = job.stateVersion >= told[job.id] ?? 0
    if job.stateVersion == here?.work[job.id]?.job.stateVersion { stale.remove(job.id) }
    // After "no such number" the versions begin again, also with the word of an older picture to a phone that just started.
    told[job.id] = denied[job.id] != nil ? job.stateVersion : max(told[job.id] ?? 0, job.stateVersion)
    // An older picture says nothing to a phone that knows a newer one. The shop's word of now ends it.
    if !old { denied[job.id] = nil }
    // Without room it is known only as long as the app lives.
    // An old answer alone writes nothing.
    if full { soft.insert(job.id) } else if newest { soft.remove(job.id); vague.remove(job.id) }
  }
  private var soft: Set<String> = []
  /// Heard by a full phone that then died. Whether that still got to the disk is not known here.
  private var vague: Set<String> = []
  /// Says something on the open line. A phone that is dead or off hears nothing.
  private func line(_ body: LiveEvent.Body) {
    // The machine says nothing on a new connection before its picture.
    if case .job = body, !pictured { missed = true; return }
    guard let socket, socket.closed == 0, let shop = here, !shop.over, !offline, !fuse.dead else { missed = true; return }
    seq += 1
    switch body {
    case .snapshot(let shot):
      if shot.jobs.contains(where: isBare) { saw("saved without a receipt") }
      for job in shot.jobs { hear(job, old: shot.eventNo != shop.eventNo) }
      if station.mine.contains(where: { entry in told[entry.id] != nil && !shot.jobs.contains { $0.id == entry.id } }) { saw("picture without a known job") }
      (pictured, missed) = (true, shot.eventNo != shop.eventNo)
      // With a picture everything that was heard is written down, when there is room.
      if !full { soft = [] }
    case .job(let event): hear(event.job)
    default: break
    }
    for id in told.keys { out[id] = true }
    socket.say(LiveEvent(shopId: shop.shop.shopId, fence: fence, seq: seq, body: body))
    // The contract refuses a message with the receipt of another job, and its version and its state count all the same.
    let heard = switch body { case .snapshot(let shot): shot.jobs; case .job(let event): [event.job]; default: [] as [JobInSnapshot] }
    for job in heard where job.receipt.map({ $0.jobId != job.id }) ?? false && !fuse.dead { saw("receipt of another job") }
  }
  private func snapshot(_ shot: ModelShop.Shot) { line(.snapshot(.init(headRev: shot.headRev, eventNo: shot.eventNo, power: .on, paused: false, jobs: shot.jobs))) }

  // MARK: The promises

  /// nil = the book of the phone's shop holds exactly these words now, or the phone has no way to know that it does not any more.
  /// then = it is said with its time, so it is about that time. The shop can be over since.
  private func wrongSaved(_ id: String, _ version: Int, then: Bool = false) -> String? {
    guard let shop = shops.values.first(where: { $0.work[id] != nil }), let one = shop.work[id] else { return "a job that no shop knows" }
    if shop !== here { return "an entry of another shop" }
    if !then, shop.over, station.link != .open { return "a shop that is over" }
    if one.job.state == .checking, told[id] ?? 0 >= one.job.stateVersion { return "the machine still checks it, and the phone had heard so" }
    if !one.right { return "other words are in the book" }
    if let wish = wishes[id], wish.kind == .add, one.send["name"] != wish.name { return "other words were sent" }
    if !shop.holds(id), told[id] ?? 0 >= one.job.stateVersion { return "it was taken back, and the phone had heard of it" }
    return nil
  }
  private func check(_ where_: String) async {
    guard let shown = try? await storage.mine(), var stake = station.shop == nil ? Stake() : try? await station.atStake() else { return fail("the storage does not answer") }
    // What was written before there was a shop goes by itself into the visitor's own, and only by a yes into another.
    for entry in shown { if let wish = wishes[entry.id], wish.shop == nil, let shop = entry.shopId { if shops[shop]?.own == true { wishes[entry.id]!.shop = shop } else { fail("E words from before went into a joined shop without a yes") } } }
    // B and A. Every surface asks said() and job().
    for entry in station.mine {
      let said = station.said(entry.id)
      if said.status.name == .saved {
        saw("saved")
        if let why = wrongSaved(entry.id, station.job(entry.id)?.stateVersion ?? entry.last?.stateVersion ?? 0, then: said.known != nil) { fail("B saved, but " + why) }
        // With its time it says what was proven, while only the line is new. Without its time it is the present.
        if said.known != nil { saw("saved with its time") }
        if said.known == nil ? station.page?.needSnapshot != false : entry.proven == nil { fail("A saved while a new snapshot is needed") }
        if said.known == nil, !missed, !stale.contains(entry.id), station.link == .open, here?.holds(entry.id) == false { fail("A saved, and the shop took it back before the picture that the phone has") }
      }
      if said.status.name == .saved, said.known == nil, station.job(entry.id)?.state != .saved { fail("A the form and the lock screen say different things") }
      // The shop can say that it has no such number, and then its versions begin again.
      if denied[entry.id] == nil || entry.facts?.gone == false, entry.facts?.version ?? 0 < told[entry.id] ?? 0, await isLost(entry.id) { fail("A a version that was known is forgotten") }
      if said.status.name == .undone { saw("undone") }
      if said.status.name == .checking { saw("checking") }
      if said.status.name == .waiting_on_phone, everLeft.contains(entry.id), denied[entry.id] != false { fail("F it waits on this phone, and it went out") }
      if [.refused, .dropped].contains(said.status.name), let one = shops.values.first(where: { $0.work[entry.id] != nil })?.work[entry.id], one.job.state == .saved, told[entry.id] ?? 0 < one.job.stateVersion {
        fail("C it says no about an entry that is in the book")
      }
    }
    // No page holds one, whatever was sent. The sentence itself is the last lock: answers.json proves that it says no all the same.
    for entry in station.mine { if let receipt = station.book.receipt(entry.id), receipt.jobId != entry.id { fail("A it keeps the receipt of another job") } }
    // Nothing that was taken is lost, and its words are the same.
    for (id, wish) in wishes {
      guard let entry = shown.first(where: { $0.id == id }) else { fail("D an entry is lost: \(where_)"); continue }
      if wish.kind != .undo, entry.send["name"] != wish.name { fail("D an entry has other words") }
      if let shop = wish.shop, entry.shopId != shop { fail("E an entry is in another shop") }
    }
    for (id, wish) in left {
      guard let entry = shown.first(where: { $0.id == id }) else { fail("D an entry of a shop that is over is lost: \(where_)"); continue }
      if wish.kind != .undo, entry.send["name"] != wish.name { fail("D an entry of a shop that is over has other words") }
      if entry.shopId == nil || entry.shopId == station.shop?.shopId { fail("E an entry of a shop that is over is in the next one") }
      if station.mine.contains(where: { $0.id == id }), !station.said(id).over || station.said(id).asks { fail("F an entry of a shop that is over looks like one that somebody can be asked about") }
    }
    for entry in shown where wishes[entry.id] == nil && left[entry.id] == nil { fail("E an entry is still here after it went away, or was never taken: \(where_)") }
    // F. What is open now is counted, each in its kind.
    let open = wishes.filter { station.shop != nil && $0.value.shop == station.shop!.shopId && isOpen($0.key) }
    // On a busy computer the last write can still be under way. One that never comes is a failure.
    for _ in 0..<200 where stake.never + stake.unknown + stake.refused > open.count + soft.count && !fuse.dead {
      try? await Task.sleep(for: .milliseconds(10))
      stake = (try? await station.atStake()) ?? stake
    }
    // While the phone is full it cannot write down what it heard, and then it counts one too many rather than one too few.
    if !(open.count - vague.count...open.count + soft.count).contains(stake.never + stake.unknown + stake.refused) { fail("F it counts \(stake.never + stake.unknown + stake.refused) of \(open.count) open entries") }
    if stake.never > open.count(where: { !everLeft.contains($0.key) }) { fail("F an entry that went out counts as never sent") }
    if stake.refused > open.count(where: { refused.contains($0.key) }) { fail("F an entry counts as refused that nobody refused") }
    if station.waiting > wishes.count(where: { ($0.value.shop == nil || $0.value.shop == station.shop?.shopId) && !everLeft.contains($0.key) }) { fail("F more wait on this phone than never went out") }
    // Two records for one wish only after a warning.
    var records: [String: Int] = [:]
    // One that the shop refused or that was taken back is no record, and when the phone has heard so its words may go again under a new number.
    func gone(_ job: JobInSnapshot) -> Bool { [.refused, .undone].contains(job.state) && heardNo.contains(job.id) }
    for shop in shops.values { for one in shop.work.values where one.job.kind == .add && !gone(one.job) { records[one.send["name"] ?? "", default: 0] += 1 } }
    for (name, count) in records where count > 1 + (warned[name] ?? 0) { fail("C two records for one entry without a warning") }
    // E. The words in the form are of this shop, or of none.
    if let now = form.values["name"], !now.isEmpty, form.shown == nil, let of = written(now), of != station.shop?.shopId, station.link != .ended { fail("E words of another shop are in the form") }
  }
  private var warned: [String: Int] = [:]
  /// Where each word was written, for those that only stand in the form.
  private var words: [String: String?] = [:]
  private func written(_ name: String) -> String? { if let one = words[name] { one } else { nil } }

  // MARK: A day

  func run() async -> String? {
    await wake()
    for _ in 0..<(25 + dice.roll(20)) {
      steps += 1
      await step()
      await rest()
      // Somebody has the list open, so the phone asks about its rows.
      let new = station.mine.map(\.id).filter { !rows.contains($0) }
      if !fuse.dead, !new.isEmpty {
        rows.formUnion(new)
        for id in new { station.shows(row: id, true) }
        await rest()
      }
      if fuse.dead { await afterDeath() }
      // What was heard is on the disk now, if there is room.
      for (id, version) in told where !soft.contains(id) { toldBefore[id] = version }
      deniedBefore = denied.merging(deniedBefore.filter { soft.contains($0.key) }) { now, _ in now }
      if broken == nil { await check("") }
      if broken != nil { break }
    }
    return broken
  }

  /// The phone died in the middle of something. What was taken before is still there. What was in the middle is there or not, never half.
  private func afterDeath() async {
    say("dead, starts again")
    // Heard at the moment of its death: nobody here knows whether that still got to the disk.
    vague.formUnion(soft)
    for (id, version) in told where version != toldBefore[id] { vague.insert(id) }
    // Where the versions began again, the word from the moment of its death can be there or not, so only the lower one is sure.
    let heard = told
    (told, socket, soft) = (toldBefore, nil, [])
    denied.merge(deniedBefore) { now, _ in now }
    for id in denied.keys { if let one = heard[id], let before = told[id] { told[id] = min(one, before) } }
    trouble = []
    do { try start() } catch { return fail("the storage does not open again") }
    let place = try? await storage.place(), mine = (try? await storage.mine()) ?? []
    // In the middle of a change of shop: the phone is in one of the two, with all that belongs there.
    if mayLose, let before = leaving, place?.shopId != before { forget(before) }
    if let saving, let entry = mine.first(where: { wishes[$0.id] == nil && ($0.kind == .undo || $0.send["name"] == saving.name) }) { took(entry, saving, mine) }
    if allowed { for entry in mine where wishes[entry.id]?.shop == nil && wishes[entry.id] != nil { wishes[entry.id]!.shop = entry.shopId } }
    if let replacing, !mine.contains(where: { $0.id == replacing }) { wishes[replacing] = nil }
    let left = try? await storage.draft()
    if let left, let name = left.values["name"], let of = written(name), of != left.shopId {
      if carried.contains(name) { words[name] = .some(left.shopId) } else { fail("E a draft is in another shop") }
    }
    draft = left.flatMap { one in one.values["name"].map { ($0, one.shopId) } }
    (saving, replacing, mayLose, leaving, allowed) = (nil, nil, false, nil, false)
    await wake()
    if let shop = here, !dice.chance(30) { snapshot(shop.shot) }
    await rest()
  }
  private var leaving: String?, replacing: String?, carried: Set<String> = []

  private func took(_ entry: Entry, _ wish: Wish, _ mine: [Entry]? = nil) {
    wishes[entry.id] = wish
    // The same wish from before, that the shop never got, makes room in the same write.
    if wish.kind == .undo { wishes = wishes.filter { id, one in one.kind != .undo || one.over != wish.over || (mine ?? station.mine).contains { $0.id == id } } }
    if let old = entry.replaces, !(mine ?? station.mine).contains(where: { $0.id == old }) { wishes[old] = nil }
  }
  /// What the phone had of its shop before the person left it.
  private var had: [Entry] = []
  /// Entries of a shop that is left which it had taken and not ended. They stay until the person deletes them, each with its words.
  private var left: [String: Wish] = [:]
  private static func isEnded(_ entry: Entry) -> Bool { entry.noted == .there || entry.proven != nil && entry.facts?.doubt == nil }
  /// The person agreed to it. What no question named and what has no sure end stays.
  private func forget(_ shop: String) {
    for entry in station.mine { if let wish = wishes[entry.id], wish.shop == shop, entry.shopId == shop || entry.shopId == shop + " before" { left[entry.id] = wish; saw("stays after its shop") } }
    for entry in had where wishes[entry.id]?.shop == shop && left[entry.id] == nil && !Self.isEnded(entry) && !vague.contains(entry.id) && !soft.contains(entry.id) {
      if let facts = entry.facts, facts.version > 0, facts.version == told[entry.id], denied[entry.id] == nil { fail("D an entry without an end went with its shop, and no question named it") }
    }
    wishes = wishes.filter { $0.value.shop != shop }
  }

  private func step() async {
    switch dice.roll(100) {
    case 0..<16: await save()
    case 16..<19: await writes()
    case 21..<39: machine()
    case 39..<46: trouble.append([.answerLost, .answerLost, .callLost, .broken, .refused, .old][dice.roll(6)]); say("trouble \(trouble)")
    case 46..<52: await cut()
    case 52..<60:
      await time()
      // The shop ends, or the app does, while an entry waits to go out again.
      if dice.chance(30), let shop = here, let line = try? await storage.line(shop: shop.shop.shopId), line.values.contains(.again) { saw("end in the pause"); ends() }
      if !fuse.dead { await late() }
    case 60..<64: offline.toggle(); say("offline \(offline)"); await station.setOffline(offline)
    case 64..<67: full.toggle(); saw("full"); say("full \(full)"); await storage.full(full)
    case 67..<74: await opens()
    case 74..<78: await joins()
    case 78..<80: ends()
    case 80..<84: say("closed and opened"); fuse.blow()
    case 19..<21, 84..<89: await again()
    case 89..<93: await undo()
    case 93..<95: await delete()
    case 95..<97: await sendsUnasked()
    default: await looks()
    }
    if !fuse.dead, flows.chance(4) { await hides() }
    if !fuse.dead, flows.chance(8) { await forgets() }
  }
  /// The app goes out of sight, and time goes by.
  private func hides() async {
    say("nobody looks")
    await station.look(false)
    await rest()
    let before = rung
    await time(picture: false)
    if rung != before { fail("G it rings while nobody looks") }
    saw("out of sight")
    if !fuse.dead { await station.look(true); await rest() }
    if !fuse.dead { hears() }
  }
  /// The shop says that it does not know the number of a saved entry. Then nobody can say any more that it is saved, and nothing goes out again.
  private func forgets() async {
    guard !offline, trouble.isEmpty, let id = station.mine.first(where: { $0.kind == .add && station.said($0.id).status.name == .saved })?.id else { return }
    say("the shop forgets a number")
    if form.shown != id { await form.show(id) }
    forgot = id
    await taps { await $0.ask() }
    await rest()
    guard !fuse.dead, forgot == nil else { forgot = nil; return }
    saw("a forgotten number")
    if denied[id] != nil, station.said(id).status.name == .saved { fail("C saved, and the shop does not know the number") }
    if station.isSurelyOver(id) { fail("C it says no about an entry that was saved") }
    // The same tap again sends it once more, and the shop knows it again. The machine had it, so the person is asked first.
    await taps { await $0.ask() }
    await rest()
    // Not the dice: the days that were picked by hand would become other ones.
    guard !fuse.dead, form.mayDouble, steps % 3 > 0 else { return }
    saw("a forgotten number went again")
    await taps { await $0.typeTwice(id) }
    await rest()
  }
  /// Now and then the phone dies in the middle of a step.
  private func light() {
    guard dice.chance(15) else { return }
    saw("kill in a write")
    let writes = 1 + dice.roll(5)
    say("dies after \(writes) writes")
    fuse.light(writes)
  }

  private func save() async {
    if dice.chance(40), let no = station.mine.first(where: { $0.mayChange && station.isSurelyOver($0.id) }) { return await again(no.id) }
    light()
    let changes = dice.chance(25), full = full
    if form.shown != nil || form.isEmpty {
      if changes, let shop = here, let row = shop.rows.randomElement(using: &dice), let found = try? await station.find("customer", row.key), let one = found.first {
        form.open(one)
        if form.row == nil { return }
      } else { form.another() }
      write()
    }
    let name = form.values["name"]!, edit = form.row != nil
    for (key, value) in [("postcode", "13010-000"), ("state", "SP")] where !edit { form.change(form.fields.first { $0.key == key }!, to: value) }
    let of = written(name)
    saving = Wish(name: name, shop: of ?? (station.link == .ended ? nil : station.shop?.shopId), kind: edit ? .edit : .add, over: nil)
    say("save \(name) \(edit ? "a change" : "") for \(saving!.shop ?? "no shop")")
    await form.save()
    if fuse.dead { return }
    if let id = form.shown, let entry = station.mine.first(where: { $0.id == id }) {
      if full { fail("D it took an entry without room for it") }
      took(entry, saving!)
      draft = nil
    } else if let goes = form.wouldLose {
      saw("save after the end")
      honest(goes)
      form.wouldLose = nil
    } else {
      say("not taken: \(String(describing: form.trouble))")
      if form.values["name"] != name { fail("D the words of a save that did not work are gone") }
    }
    (saving, replacing) = (nil, nil)
  }
  private func write() {
    counter += 1
    let name = "N\(seed)A\(counter)"
    form.change(form.fields.first { $0.key == "name" }!, to: name)
    words[name] = .some(form.wordsShop)
  }
  /// Writes something and puts the phone away.
  private func writes() async {
    if form.shown != nil || form.isEmpty { form.another(); write() }
    light()
    say("writes \(form.values["name"]!) and puts it away")
    let good = await form.hold()
    if fuse.dead { return }
    if good { draft = (form.values["name"]!, written(form.values["name"]!)); if full { fail("D it says that a draft is kept without room") } }
    // The system closes the app now and then.
    if good, dice.chance(50) {
      let (name, shop) = draft!
      fuse.blow()
      await rest()
      await afterDeath()
      if form.values["name"] == name { saw("draft came back") } else if shop == nil || shop == station.shop?.shopId { fail("E a draft is lost") }
    }
  }
  private func machine() {
    guard let shop = here else { return }
    if !shop.over, dice.chance(8), let id = shop.order.filter({ shop.work[$0]!.job.kind != .undo && shop.work[$0]!.job.state == .saved }).randomElement(using: &dice) { takeBack(shop, id) }
    for _ in 0...dice.roll(4) {
      let ends = ModelShop.End.allCases.filter { checks || $0 != .noReceipt } + [.refused, .refused, .refused]
      let end = dice.chance(60) ? ModelShop.End.saved : ends[dice.roll(ends.count)]
      let news = shop.step(end)
      if !news.isEmpty { say("machine \(news.map { "\($0.state)" }) \(end)"); if end.wrong { saw("wrong receipt") }; if let what = [.twice: "a box twice", .extra: "a box too many", .otherJob: "receipt of another job"][end] as String? { saw(what) } }
      for job in news { line(.job(.init(headRev: shop.headRev, job: job))) }
    }
  }
  /// Somebody else takes a record back. The phone hears of it only on the line.
  private func takeBack(_ shop: ModelShop, _ id: String) {
    saw("taken back by somebody else")
    say("somebody takes back \(shop.work[id]!.send["name"] ?? "")")
    line(.job(.init(headRev: shop.headRev, job: shop.undo(newNumber(), id))))
  }
  /// The person looks at a saved entry before the picture is there, somebody takes it back, and then the picture comes.
  private func late() async {
    if pictured, dice.chance(50) {
      say("new connection, and its picture takes its time")
      socket?.onClose?()
      await time(picture: false)
    }
    // Or it is one whose answer got lost, and the phone asks about it on this connection.
    if !fuse.dead, !pictured, !offline, !full, dice.chance(50), let shop = here, !shop.over {
      form.another()
      write()
      trouble = [.answerLost]
      await save()
      await rest()
      if fuse.dead { return }
      trouble = []
      for _ in 0...40 where shop.order.contains(where: { [.waiting, .typing, .checking].contains(shop.work[$0]!.job.state) }) { _ = shop.step(.saved) }
      await time(picture: false)
    }
    guard !fuse.dead, let shop = here, let socket, socket.closed == 0, !pictured, !offline, !shop.over, let id = station.mine.map(\.id).filter({ shop.holds($0) }).randomElement(using: &dice) else { return }
    saw("looked before the first picture")
    say("looks before the picture, and then it is taken back")
    await form.show(id)
    await rest()
    if fuse.dead { return }
    takeBack(shop, id)
    for _ in 0...20 where shop.work[id]!.job.state == .saved { for job in shop.step(.saved) { line(.job(.init(headRev: shop.headRev, job: job))) } }
    // Others come after it, so a short list has no place for it.
    if dice.chance(50) { _ = shop.undo(newNumber(), id) }
    if dice.chance(50) { form.another() }
    hears()
  }
  /// The line breaks. The next connection begins with a snapshot, sometimes with one from before.
  private func cut() async {
    say("new connection")
    socket?.onClose?()
    await time()
  }
  private func hears() {
    guard let shop = here else { return }
    // The oldest that this phone cannot know to be old would be believed by anyone. So it is one whose jobs it has all heard of.
    if dice.chance(40), let old = shop.before.filter({ $0.jobs.contains { $0.stateVersion < told[$0.id] ?? 0 } && $0.jobs.allSatisfy { shop.work[$0.id]!.job.stateVersion <= told[$0.id] ?? 0 } }).randomElement(using: &dice) {
      saw("older snapshot")
      say("an older snapshot")
      snapshot(old)
      if dice.chance(50) { return }
    }
    snapshot(shop.shot)
  }
  /// A tap that waits for the shop. An answer that nobody can use makes the phone ask again after a moment, so the time goes on meanwhile.
  private func taps(_ work: @escaping @MainActor (FormModel) async -> Void) async {
    let form = form!
    var done = false
    Task {
      await work(form)
      done = true
    }
    await rest()
    for _ in 0..<30 where !done && !fuse.dead { await time(picture: false) }
    if !done, !fuse.dead { fail("a tap never ended") }
  }
  /// Everything that waits for a moment has its moment.
  private func time(picture: Bool = true) async {
    let due = timers.all.filter { !$0.cancelled && $0.seconds <= 60 }
    timers.all = timers.all.filter { !$0.cancelled && $0.seconds > 60 }
    say("time, \(due.count)")
    timers.now += 2
    // One of them can wait for an answer that another one asks for.
    for timer in due where !timer.cancelled && !fuse.dead { Task { await timer.run() }; await rest() }
    await rest()
    // Now and then the picture takes its time.
    if picture, !fuse.dead, !dice.chance(20) { hears() }
  }
  private func ends() {
    guard let shop = here else { return }
    if dice.chance(40) {
      // Only the phone thinks so: the server moved the time, or the clock is wrong.
      say("the clock of the phone runs away")
      saw("only the phone thinks it is over")
      timers.now += 9000
      fuse.blow()
      return
    }
    say("the shop ends")
    shop.over = true
    socket?.onClose?()
  }
  private func opens() async {
    if station.shop == nil || station.link == .ended {
      light()
      say("opens a shop")
      let before = station.shop?.shopId
      (leaving, mayLose, had) = (before, false, station.mine)
      let open = Set(wishes.keys.filter(isOpen))
      await form.openShop()
      if let goes = form.wouldLose, !fuse.dead {
        honest(goes)
        let taking = dice.chance(50) && goes.writing == .words
        if taking, let name = form.values["name"] { carried.insert(name) }
        mayLose = true
        await form.lose(goes, taking: taking)
      } else if !fuse.dead, let before, station.shop?.shopId != before, wishes.values.contains(where: { $0.shop == before && true }) {
        // Nothing of it was open, so nobody had to be asked. What was settled goes with its shop.
        if wishes.contains(where: { $0.value.shop == before && open.contains($0.key) && isOpen($0.key) && !vague.contains($0.key) }) { fail("F a shop went away with open entries and nobody was asked") }
      }
      if fuse.dead { mayLose = true; return }
      if let before, station.shop?.shopId != before { forget(before); follow() }
      (leaving, mayLose) = (nil, false)
    } else { await station.again() }
    await rest()
    if !fuse.dead { hears() }
  }
  /// The words in the form went along, or away.
  private func follow() {
    if let name = form.values["name"], !name.isEmpty, form.shown == nil { words[name] = .some(station.shop?.shopId) }
    draft = nil
  }
  /// The question tells the numbers as they are.
  private func honest(_ goes: FormModel.Leaving, everything: Bool = false) {
    let open = wishes.filter { (everything && $0.value.shop == nil || $0.value.shop == station.shop?.shopId && $0.value.shop != nil) && isOpen($0.key) }.count
      // Whoever deletes everything also reads of the ones that a shop took and did not end.
      + (everything ? station.mine.count { $0.shopId != nil && (left[$0.id] != nil || !isOpen($0.id)) && !Self.isEnded($0) } : 0)
    if !(open - vague.count...open + soft.count).contains(goes.stake.never + goes.stake.unknown + goes.stake.refused) { fail("F the question tells another number than there is") }
    // Words of no shop go along into one's own by themselves, so nobody is asked about them.
    if goes.writing == .nothing, !form.isEmpty, form.invited != nil || written(form.values["name"]!) != nil { fail("F the question says nothing about the words in the form") }
  }
  private func joins() async {
    light()
    say("joins")
    let before = station.shop?.shopId
    await form.invite("abcd-1234")
    guard let asked = form.invited, !fuse.dead else { return }
    honest(asked.leaving)
    if dice.chance(25) { form.decline(); return }
    // Something is saved while the question stands there. Then it has to be asked again.
    (leaving, mayLose, had) = (before, true, station.mine)
    await form.accept()
    if form.invited != nil, !fuse.dead { form.decline() }
    if fuse.dead { return }
    if station.shop?.shopId != before {
      saw("join")
      if let before { forget(before) }
      draft = nil
    }
    (leaving, mayLose) = (nil, false)
    await rest()
    if !fuse.dead { hears() }
  }
  private func sendsUnasked() async {
    guard station.joined, station.unasked > 0 else { return }
    light()
    say("sends what was written before")
    allowed = true
    let loose = wishes.filter { $0.value.shop == nil }.keys
    try? await station.sendUnasked()
    await rest()
    let there = (try? await storage.mine()) ?? []
    for id in loose { if let shop = there.first(where: { $0.id == id })?.shopId { wishes[id]!.shop = shop } }
    if !fuse.dead { allowed = false }
  }
  /// Goes on with one entry: asks, tries once more, or takes the words of a refused one again.
  private func again(_ id: String? = nil) async {
    // Every second time one that was refused, because only its words go back into the form.
    let old = station.mine.filter { $0.kind != .undo }, no = old.filter { station.isSurelyOver($0.id) }
    guard let entry = id.map({ id in old.first { $0.id == id } }) ?? (dice.chance(50) && !no.isEmpty ? no : old).randomElement(using: &dice) else { return }
    light()
    await form.show(entry.id)
    let status = station.said(entry.id).status.name
    say("goes on with \(entry.send["name"] ?? "") \(status)")
    // Nobody can be asked any more, and the words go into the next shop.
    let goesOn = status == .unsure && station.link == .ended && entry.kind == .add
    if goesOn || [.refused, .dropped].contains(status), form.entry?.mayChange == true, wishes[entry.id] != nil {
      form.changeIt()
      guard form.shown == nil else { return }
      if goesOn { saw("unknown words went along") } else { replacing = entry.id }
      let edit = form.row != nil
      // The person changes the words, or saves the same ones once more. Those can be in the book already.
      if dice.chance(50), let name = entry.send["name"], form.values["name"] == name {
        words[name] = .some(form.wordsShop)
        await saveWritten(name, edit)
        // The refused one still stands in the list, and it is easy to take it up again.
        if !fuse.dead, dice.chance(60) { machine(); await rest(); await again(entry.id) }
        return
      }
      counter += 1
      let name = "N\(seed)A\(counter)"
      form.change(form.fields.first { $0.key == "name" }!, to: name)
      words[name] = .some(form.wordsShop)
      await saveWritten(name, edit)
    } else if status == .unsure || status == .set_aside {
      await taps { await $0.ask() }
      if dice.chance(90), !fuse.dead {
        await form.note(.missing)
        let new = Wish(name: entry.send["name"] ?? "", shop: entry.kind == .edit ? entry.shopId : station.shop?.shopId, kind: entry.kind, over: nil)
        saving = new
        let before = form.shown
        if form.entry?.kind == .edit || form.entry?.kind == .add {
          let known = Set(station.mine.map(\.id))
          if dice.chance(40) {
            // The second tap comes while the shop is still asked about the first.
            saw("two taps on try again")
            await taps { form in
              async let one: Void = form.tryAgain()
              async let other: Void = form.tryAgain()
              _ = await (one, other)
            }
          } else { await taps { await $0.tryAgain() } }
          if station.mine.count(where: { !known.contains($0.id) }) > 1 { fail("C two taps on Try again are two entries") }
        }
        if form.mayDouble, !fuse.dead {
          saw("asked before a second one")
          warned[new.name, default: 0] += 1
          let known = Set(station.mine.map(\.id)), shown = form.shown!
          await taps { form in
            async let one: Void = form.typeTwice(shown)
            async let other: Void = form.typeTwice(shown)
            _ = await (one, other)
          }
          if station.mine.count(where: { !known.contains($0.id) }) > 1 { fail("C two taps on the yes are two entries") }
        }
        if fuse.dead { return }
        if let id = form.shown, id != before, let made = station.mine.first(where: { $0.id == id }) { took(made, new) }
        saving = nil
      }
    }
  }
  private func saveWritten(_ name: String, _ edit: Bool) async {
    saving = Wish(name: name, shop: written(name), kind: edit ? .edit : .add, over: nil)
    await form.save()
    if form.doubt, !fuse.dead {
      saw("old words asked first")
      if dice.chance(30) { await form.save() }
      if !form.doubt || form.shown != nil { fail("C a second tap on Save was taken for a yes") }
      if dice.chance(70) {
        warned[name, default: 0] += 1
        await form.saveTwice()
      }
    }
    if fuse.dead { return }
    if let id = form.shown, let made = station.mine.first(where: { $0.id == id }) { took(made, saving!); draft = nil }
    (saving, replacing) = (nil, nil)
  }
  /// The phone waits for the preview, and meanwhile the day goes on: the book moves, the app goes out of sight, the person keeps it.
  private func waits(_ id: String) async -> UndoPreview? {
    let station = station!
    var out: Result<UndoPreview?, any Error>?
    Task { do { out = .success(try await station.previewUndo(id)) } catch { out = .failure(error) } }
    await rest()
    for _ in 0..<12 where out == nil && !fuse.dead {
      switch undos.roll(12) {
      case 0: saw("kept while it waited"); say("keeps it"); station.stopUndo()
      case 1:
        saw("out of sight while it waited")
        say("out of sight")
        await station.look(false)
        await rest()
        let before = questions
        await time()
        if questions != before { fail("C it asks about an undo while nobody looks") }
        if !fuse.dead { await station.look(true) }
      case 2...5: await moves(id)
      default: break
      }
      timers.now += 2
      if !fuse.dead { await time() }
    }
    if out == nil { station.stopUndo(); await rest() }
    if fuse.dead { return nil }
    if out == nil { fail("C the waiting for a preview does not end") }
    let before = questions
    await time()
    if questions != before { fail("C it asks about an undo after the end") }
    return fuse.dead ? nil : (try? out?.get()) ?? nil
  }
  /// The book goes on, and the phone hears of it only after its next question.
  private func moves(_ id: String) async {
    guard let shop = here, !shop.over else { return }
    if !shop.order.contains(where: { [.waiting, .typing, .checking].contains(shop.work[$0]!.job.state) }), let other = shop.order.filter({ $0 != id && shop.holds($0) }).randomElement(using: &undos) { takeBack(shop, other) }
    let news = (0..<3).flatMap { _ in shop.step(.saved) }
    timers.now += 2
    await time()
    if !fuse.dead { for job in news { line(.job(.init(headRev: shop.headRev, job: job))) } }
  }
  private func undo() async {
    guard let entry = station.mine.first(where: { station.said($0.id).status.name == .saved && $0.kind == .add }), let preview = await waits(entry.id) else { return }
    light()
    say("takes back \(entry.send["name"] ?? "")")
    let before = Set(wishes.keys)
    saving = Wish(name: "", shop: entry.shopId, kind: .undo, over: entry.id)
    if dice.chance(30) {
      // Two taps.
      async let one = station.undo(preview, of: entry)
      async let other = station.undo(preview, of: entry)
      _ = (try? await one, try? await other)
    } else { _ = try? await station.undo(preview, of: entry) }
    await rest()
    if fuse.dead { return }
    if station.mine.count(where: { $0.kind == .undo && !before.contains($0.id) }) > 1 { fail("C two taps on undo are two jobs") }
    for one in station.mine where one.kind == .undo && !before.contains(one.id) { took(one, saving!) }
    // A clear no to the first try is forgotten: there is nothing to remember.
    wishes = wishes.filter { id, wish in wish.kind != .undo || told[id] != nil || station.mine.contains { $0.id == id } }
    saving = nil
  }
  private func delete() async {
    guard dice.chance(40), let goes = await form.leaving() else { return }
    honest(goes, everything: true)
    light()
    say("deletes everything")
    (leaving, mayLose) = (nil, false)
    let was = here
    let gone = await form.deleteEverything(losing: goes)
    if gone, !fuse.dead, let was, !was.over { fail("the key still works on the server after everything was deleted") }
    if fuse.dead {
      // It is one write. So there is all of it or nothing.
      if let fresh = try? Storage(folder.appending(path: "line-3.db")), let mine = try? await fresh.mine(), mine.isEmpty { wishes = [:]; left = [:]; draft = nil }
      return
    }
    if gone { wishes = [:]; left = [:]; draft = nil; if !form.isEmpty { fail("E words stay in the form after everything was deleted") } }
  }
  private func looks() async {
    guard let entry = station.mine.randomElement(using: &dice) else { return }
    say("looks at \(entry.send["name"] ?? "an undo")")
    form.another()
    await form.show(entry.id)
  }
}
