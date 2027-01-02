// The tests of live.test.ts, under the same names. The keyboard is not on the phone, so its presses are not here.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct LiveTests {
  static let aws: Door = { if case .aws(let door) = Recorded.read(DoorAnswer.self, "requests/door-answer-aws") { door } else { fatalError() } }()
  static let end = moment(aws.endsAt)!
  static let ask = #"{"t":"need_snapshot"}"#, full = #"{"t":"need_full_screen"}"#, here = #"{"t":"here"}"#
  static let snapshot = Recorded.snapshot, saved = Recorded.event("job-saved"), part = Recorded.event("screen-part")
  let timers = Timers(now: end - 90)
  final class Seen {
    var live: Live?, sockets: [FakeSocket] = [], doors: [DoorAnswer] = [], asked = 0, book = Book(shopId: Recorded.shopId), words: [LineWord] = []
    /// The same as Station does with them.
    func heard(_ word: LineWord, _ now: Date) {
      let time = now.timeIntervalSince1970
      words.append(word)
      switch word {
      case .knocks: book.knocks()
      case .opens: book.lineOpens()
      case .ends: book.lineEnds()
      case .lost: book.lost()
      case .asks: break
      case .job(let job): book.hint(job, time, now)
      case .speaks: book.speaks(time)
      case .picture(let jobs, let rights): book.picture(jobs, rights: rights, time, now)
      }
    }
  }
  let seen = Seen()

  func open(_ answers: String..., seen looking: Bool = true) async -> Live {
    var left = answers
    let live = Live(shopId: Recorded.shopId, seen: looking, clock: timers.clock,
                    door: { seen.asked += 1; return left.isEmpty ? .aws(Self.aws) : Recorded.read(DoorAnswer.self, "requests/door-answer-" + left.removeFirst()) },
                    connect: { let s = FakeSocket($0); seen.sockets.append(s); return s }, onWord: { [timers] in seen.heard($0, timers.now) }, onDoor: { seen.doors.append($0) })
    seen.live = live
    await live.open()
    return live
  }
  var word: Book.Word { seen.book.word(Recorded.add.job.id) }

  /// The real clock, because a pretended one hides this: the door is asked again from inside a timer, and asking puts that timer away.
  @Test func a_timer_that_is_put_away_by_its_own_work_does_not_stop_that_work() async throws {
    var asked: [Bool] = []
    let live = Live(shopId: Recorded.shopId, clock: Clock(now: { Self.end - 90 }) { Clock.real.later(min($0, 0.01), $1) },
                    door: { asked.append(Task.isCancelled); return asked.count < 3 ? .starting(waitingFor: .machine, retryAfterSeconds: 1) : .old_pc })
    await live.open()
    for _ in 0..<200 where asked.count < 3 { try await Task.sleep(for: .milliseconds(10)) }
    #expect(asked == [false, false, false])
  }
  @Test func a_timer_that_is_put_away_in_time_never_runs() async throws {
    var ran = false
    Clock.real.later(0.02) { ran = true }()
    try await Task.sleep(for: .milliseconds(80))
    #expect(!ran)
  }
  @Test func the_key_is_in_the_protocol_list_and_never_in_the_address() {
    #expect(WebSocket.protocols(Self.aws) == ["lambda-microvms", "lambda-microvms.authentication." + Self.aws.token, "lambda-microvms.port.8080"])
    #expect(!Self.aws.url.contains(Self.aws.token))
  }
  @Test func validates_every_message_and_requests_a_full_screen_for_a_missing_frame() async {
    let live = await open(), s = seen.sockets[0]
    s.say(Self.snapshot)
    let bad = Self.saved.at(2).withJob { $0.job.queuePosition = 3 }
    // The contract refuses what it says about this entry. Its version and its state can be read, and nothing is proven by them.
    s.say(bad)
    #expect(word == .checking(again: false) && live.badMessages == 1 && !live.page.needSnapshot)
    s.onMessage?("null")
    s.onMessage?("{")
    // And nobody can tell what the last two said, so the machine is asked for everything, once.
    #expect(live.badMessages == 3 && live.page.needSnapshot && s.sent == [Self.ask])
    var later = Self.snapshot.at(5)
    guard case .snapshot(var all) = later.body else { Issue.record("no picture"); return }
    for n in all.jobs.indices where all.jobs[n].id == Recorded.add.job.id { all.jobs[n].stateVersion = 5 }
    all.headRev = 8
    later.body = .snapshot(all)
    s.say(later)
    #expect(word == .state(.waiting))
    s.say(Self.part.at(6))
    s.say(Recorded.event("box-started").at(7))
    #expect(s.sent == [Self.ask, Self.full])
  }
  @Test func rejects_a_queued_success_if_the_phone_slept_past_renewal() async {
    let live = await open(), s = seen.sockets[0]
    s.say(Self.snapshot)
    timers.now = Self.end + 1
    s.say(Self.saved.at(2))
    #expect(live.page.needSnapshot && word == .state(.waiting) && s.closed == 1)
  }
  @Test func waits_for_starting_and_wait_then_opens_no_socket_for_practice() async {
    _ = await open("starting", "wait", "practice")
    #expect(timers.all[0].seconds == 2)
    await timers.all[0].run()
    #expect(timers.all[1].seconds == 15)
    await timers.all[1].run()
    #expect(seen.doors.count == 3 && seen.sockets.isEmpty && timers.all.count == 2)
  }
  @Test func renews_before_expiry_and_ignores_old_socket_callbacks() async {
    let live = await open(), first = seen.sockets[0]
    first.say(Self.snapshot)
    #expect(timers.all[0].seconds > 0 && timers.all[0].seconds < 90)
    await timers.all[0].run()
    #expect(first.closed == 1)
    first.onClose?()
    first.say(Self.saved.at(2))
    #expect(live.page.needSnapshot && seen.sockets.count == 2)
    seen.sockets[1].say(Self.snapshot)
    #expect(!live.page.needSnapshot && word == .state(.waiting))
    live.close()
    await timers.all[1].run()
    #expect(seen.asked == 2)
  }
  @Test func reconnects_with_increasing_pauses_and_gets_a_fresh_snapshot_after_a_cut() async {
    let live = await open()
    seen.sockets[0].onClose?()
    #expect(timers.all[0].cancelled)
    let retry = timers.all.last!
    await retry.run()
    seen.sockets[1].onClose?()
    #expect(timers.all.last!.seconds > retry.seconds)
    await timers.all.last!.run()
    seen.sockets[2].say(Self.snapshot)
    seen.sockets[2].say(Recorded.event("power-stopped").at(2))
    #expect(live.page.needSnapshot && seen.sockets[2].closed == 1)
    await timers.all.last!.run()
    seen.sockets[3].say(Self.snapshot)
    #expect(!live.page.needSnapshot)
  }
  @Test func asks_once_for_a_snapshot_after_a_gap_and_keeps_the_line() async {
    let live = await open(), s = seen.sockets[0]
    s.say(Self.snapshot)
    s.say(Self.saved.at(6))
    s.say(Self.saved.at(7))
    #expect(live.page.needSnapshot && s.sent == [Self.ask] && s.closed == 0)
    let wait = timers.last(8)
    s.say(Self.snapshot.at(8))
    #expect(!live.page.needSnapshot && wait.cancelled)
  }
  @Test func starts_again_when_the_snapshot_it_asked_for_never_comes() async {
    let live = await open(), s = seen.sockets[0]
    s.say(Self.snapshot)
    s.say(Self.saved.at(6))
    await timers.last(8).run()
    #expect(s.closed == 1)
    live.close()
  }
  @Test func gives_each_socket_eight_seconds_and_backs_off_until_one_arrives() async {
    let live = await open()
    var pause = 0.0
    for i in 0..<2 {
      let deadline = timers.last(8)
      var other = Self.snapshot
      other.shopId = newNumber()
      seen.sockets[i].say(other)
      await deadline.run()
      #expect(seen.sockets[i].closed == 1)
      let retry = timers.all.last!
      #expect(retry.seconds > pause)
      pause = retry.seconds
      await retry.run()
    }
    let deadline = timers.last(8)
    seen.sockets[2].say(Self.snapshot)
    #expect(deadline.cancelled)
    await deadline.run()
    #expect(seen.sockets[2].closed == 0)
    live.close()
  }
  @Test(arguments: ["gap", "reconnect", "early screen"]) func asks_once_per_missing_full_screen(_ reason: String) async {
    let live = await open()
    if reason != "early screen" {
      seen.sockets[0].say(Self.snapshot)
      seen.sockets[0].say(Recorded.event("screen-full"))
    }
    if reason == "reconnect" {
      seen.sockets[0].onClose?()
      await timers.all.last!.run()
    }
    let s = seen.sockets.last!, seq = reason == "gap" ? 4 : 1
    s.say(Self.part.at(seq))
    #expect(s.sent == [Self.ask])
    s.say(Self.snapshot.at(seq + 1))
    s.say(Self.part.at(seq + 2))
    s.say(Self.part.at(seq + 3))
    #expect(s.sent == [Self.ask, Self.full])
    s.say(Recorded.event("screen-full").at(seq + 4))
    s.say(Self.part.at(seq + 5).with { if case .part(var p) = $0 { (p.baseFrame, p.frame) = (80, 81); $0 = .part(p) } })
    #expect(s.sent == [Self.ask, Self.full, Self.full])
    live.close()
  }
  @Test(arguments: ["old-pc", "old-app"]) func opens_no_socket_when_the_door_says(_ source: String) async {
    _ = await open(source)
    #expect(seen.sockets.isEmpty && timers.all.isEmpty)
  }
  @Test func says_every_10_seconds_that_somebody_is_looking() async {
    _ = await open()
    let s = seen.sockets[0]
    #expect(!timers.all.contains { $0.seconds == 10 })
    s.say(Self.snapshot)
    s.sent = []
    for n in 1...3 {
      timers.now = Self.end - 90 + Double(n * 10)
      await timers.last(10).run()
      #expect(s.sent.count { $0 == Self.here } == n)
      s.say(Recorded.event("here").at(1 + n))
    }
    #expect(seen.sockets.count == 1)
  }
  @Test func treats_25_silent_seconds_as_a_lost_machine() async {
    let live = await open()
    seen.sockets[0].say(Self.snapshot)
    timers.now = Self.end - 90 + 26
    await timers.last(10).run()
    #expect(seen.sockets[0].closed == 1 && live.page.needSnapshot)
    await timers.all.last!.run()
    #expect(seen.sockets.count == 2)
  }
  @Test func the_silence_is_counted_from_the_last_word_and_not_from_the_last_turn_to_speak() async {
    _ = await open()
    let s = seen.sockets[0]
    s.say(Self.snapshot)
    for _ in 1...2 { timers.now += 10; await timers.last(10).run() }
    #expect(timers.all.last!.seconds == 5 && s.closed == 0)
    timers.now += 5
    await timers.all.last!.run()
    #expect(s.closed == 1)
  }
  @Test func the_clock_on_the_wall_does_not_hide_a_lost_machine() async {
    let live = await open()
    seen.sockets[0].say(Self.snapshot)
    timers.now += 26
    timers.moved = -3600
    await timers.last(10).run()
    #expect(seen.sockets[0].closed == 1 && live.page.needSnapshot)
  }
  @Test func a_hidden_app_says_nothing_does_not_wake_the_machine_and_comes_back_when_somebody_looks() async {
    let live = await open(), s = seen.sockets[0]
    s.say(Self.snapshot)
    await live.look(false)
    s.sent = []
    await timers.last(10).run()
    #expect(s.sent.isEmpty)
    s.onClose?() // AWS cuts it after a minute
    await timers.all.last!.run()
    #expect(seen.asked == 1 && seen.book.facts(Recorded.add.job.id) != nil)
    await live.look(true)
    #expect(seen.sockets.count == 2 && seen.asked == 2)
  }
  @Test func a_short_look_away_keeps_its_socket() async {
    let live = await open(), s = seen.sockets[0]
    s.say(Self.snapshot)
    s.sent = []
    await live.look(false)
    await live.look(true)
    #expect(s.sent == [Self.here] && seen.sockets.count == 1)
  }
  /// The same case as in live.test.ts.
  @Test func after_a_longer_look_away_nothing_old_is_shown_as_the_present() async {
    let live = await open(), s = seen.sockets[0]
    s.say(Self.snapshot)
    s.sent = []
    await live.look(false)
    timers.now += 4
    await live.look(false)
    timers.now += 1
    await live.look(true)
    #expect(s.sent == [Self.here] && !live.page.needSnapshot, "five seconds are a short look")
    await live.look(false)
    timers.now += 6
    await live.look(true)
    #expect(s.sent == [Self.here, Self.here, Self.ask] && seen.sockets.count == 1 && live.page.needSnapshot)
    s.say(Self.snapshot.at(2))
    #expect(!live.page.needSnapshot)
    // The next short one counts for itself.
    await live.look(false)
    await live.look(true)
    #expect(s.sent.count == 4 && !live.page.needSnapshot)
  }
  @Test func a_machine_that_does_not_answer_after_the_sleep_is_lost() async {
    let live = await open(), s = seen.sockets[0]
    s.say(Self.snapshot)
    await live.look(false)
    timers.now += 30
    await live.look(true)
    await timers.last(8).run()
    #expect(s.closed == 1 && live.page.needSnapshot)
  }

  /// What lay in the socket while the phone slept can be as old as the sleep (rule 16).
  @Test(arguments: [true, false], [7.9, 8]) func a_picture_that_the_line_owed_for_too_long_does_not_count(_ first: Bool, _ slept: TimeInterval) async {
    let live = await open(), s = seen.sockets[0]
    if !first {
      s.say(Self.snapshot)
      s.onMessage?("{")
      #expect(live.page.needSnapshot)
    }
    timers.now += slept
    s.say(Self.snapshot.at(first ? 1 : 2))
    #expect(live.page.needSnapshot == (slept == 8) && s.closed == (slept == 8 ? 1 : 0))
  }
  /// The question of the door has its answer, so nobody may think that it is still under way.
  @Test func a_door_that_is_over_already_ends_the_knocking() async {
    timers.now = Self.end + 1
    let live = await open()
    #expect(seen.sockets.isEmpty && seen.words.last == .ends, "\(seen.words)")
    live.close()
  }
}
