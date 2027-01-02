// The number of a sign-in. The same cases as apps/web/test/phone/sign-in.test.ts and SignInTest.kt.
import Foundation
import Testing
@testable import Kit

@MainActor @Suite struct SignInTests {
  let server = FakeServer(), timers = Timers(), folder = URL.temporaryDirectory.appending(path: "sign-in-" + newNumber(), directoryHint: .isDirectory)
  var file: URL { folder.appending(path: "shop/sign-in") }
  init() {
    server.answer = { call in
      switch call.path {
      case "wake": (json(Recorded.value("requests/wake-answer")), 200)
      case "door": (json(Recorded.value("requests/door-answer-aws")), 200)
      case "find_records": (Data("[]".utf8), 200)
      case "open_guest_shop", "join_guest_shop": (json(BackendTests.guest), 200)
      default: (json(BackendTests.job), 200)
      }
    }
  }
  private func api(_ signIn: SignIn?, _ credential: String? = nil) -> Backend {
    Backend(BackendTests.there, session: DoorRequest(shopId: Recorded.add.job.shopId, guestCredential: credential), later: timers.later, signIn: signIn, send: server.send)
  }
  private func askAll(_ api: Backend) async throws {
    _ = try await api.addJob(Recorded.add)
    _ = try await api.readJob(BackendTests.job.id)
    _ = try await api.findRecords("customer", "Maria")
    _ = try await api.door()
    try await api.wake()
  }
  private var numbers: [String?] { server.calls.map { $0.headers["x-sign-in"] } }

  @Test func one_number_goes_with_every_database_call_and_to_the_gatekeeper_also_after_a_restart() async throws {
    let signIn = SignIn(file)
    #expect(signIn.begin())
    let number = try #require(signIn.number)
    #expect(UUID(uuidString: number) != nil && number == number.lowercased() && Array(number)[14] == "4", "a random one in the form that the database reads")
    try await askAll(api(SignIn(file)))
    #expect(numbers.count >= 5 && numbers.allSatisfy { $0 == number }, "\(numbers.count)")
    #expect(!server.calls.contains { "\($0.body)".contains(number) || $0.path.contains(number) || $0.headers.contains { $0.key != "x-sign-in" && $0.value.contains(number) } }, "only in the header")
  }
  @Test func each_sign_in_has_its_own_number_and_after_signing_out_there_is_none() async throws {
    let signIn = SignIn(file), api = api(signIn)
    var all: [String?] = []
    for _ in 0..<2 {
      signIn.begin()
      _ = try await api.findRecords("customer", "Maria")
      all.append(signIn.number)
    }
    #expect(all[0] != all[1] && numbers == all && !all.contains(nil))
    signIn.end()
    try await askAll(api)
    #expect(numbers.count > 2 && numbers.dropFirst(2).allSatisfy { $0 == nil })
    #expect(!FileManager.default.fileExists(atPath: file.path), "it is gone from the phone")
  }
  @Test func a_guest_sends_none_and_nobody_does_who_opens_joins_or_leaves_the_shop_of_a_guest() async throws {
    let signIn = SignIn(file), api = api(signIn, BackendTests.guest.guestCredential)
    signIn.begin()
    try await askAll(api)
    _ = try await api.openGuestShop()
    _ = try await self.api(signIn).join("good-invitation-0123456789")
    await self.api(signIn).end(BackendTests.guest)
    try await self.api(signIn).endGuest(BackendTests.guest, joined: false)
    #expect(numbers.count >= 9 && numbers.allSatisfy { $0 == nil })
  }
  @Test func a_phone_that_keeps_nothing_sends_none() async throws {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    try Data("a file where the folder has to be".utf8).write(to: folder.appending(path: "shop"))
    let signIn = SignIn(file)
    #expect(!signIn.begin() && signIn.number == nil)
    try await askAll(api(signIn))
    #expect(!numbers.isEmpty && numbers.allSatisfy { $0 == nil })
  }
  @Test(arguments: ["", "x", "short", "upper", "more"]) func what_is_not_a_number_of_a_sign_in_is_never_sent(_ kind: String) async throws {
    try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
    let good = newNumber(), text = switch kind { case "short": String(good.dropLast()); case "upper": good.uppercased() + "A"; case "more": good + "\nx: y"; default: kind }
    try Data(text.utf8).write(to: file)
    try await askAll(api(SignIn(file)))
    #expect(!numbers.isEmpty && numbers.allSatisfy { $0 == nil })
  }
  @Test func no_error_says_the_number() async throws {
    let signIn = SignIn(file)
    signIn.begin()
    let number = try #require(signIn.number)
    var errors = 0
    let answers: [@MainActor () throws -> (Data, Int)] = [
      { throw URLError(.notConnectedToInternet, userInfo: [NSLocalizedDescriptionKey: number]) }, { (Data("{\"code\":\"X\",\"message\":\"\(number)\",\"details\":\"\(number)\"}".utf8), 401) },
      { (Data("{".utf8), 200) }, { (Data("[]".utf8), 200) },
    ]
    for next in answers {
      server.answer = { _ in try next() }
      let api = api(signIn)
      let asks: [@MainActor () async throws -> Void] = [{ _ = try await api.addJob(Recorded.add) }, { _ = try await api.findRecords("customer", "a") }, { _ = try await api.door() }, { try await api.wake() }]
      for ask in asks {
        do { try await ask() } catch {
          errors += 1
          #expect(!"\(error) \(error.localizedDescription)".contains(number))
        }
      }
    }
    #expect(errors == 15)
  }
  /// "Delete everything" leaves no number on this phone.
  @Test func deleting_everything_takes_it_away() async throws {
    let keeper = Drawer(), signIn = SignIn(file)
    signIn.begin()
    let station = Station(storage: try Storage(folder.appending(path: "line.db")), backend: Backend(BackendTests.there, later: timers.later, signIn: signIn, send: server.send), keeper: keeper, device: Device(folder.appending(path: "device")), connect: { _ in fatalError("nobody connects") })
    try await station.deleteEverything()
    #expect(signIn.number == nil)
  }
}
