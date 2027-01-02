// The parts of the app that live as long as the app: the station, the form, the send in the background, the lock screen.
import Kit
import Network
import Observation
import OSLog
import UIKit

@MainActor final class Shop {
  let station: Station, form: FormModel, sender: Sender?, lock = LockScreen()
  private let watch = NWPathMonitor()
  private var beginning: Task<Void, Never>?, round: Task<Void, Never>?
  private var active: Bool { front.active }
  private lazy var front = Front(station, form, begin: { [unowned self] in await begin() }, stop: { [sender] in await sender?.stop() },
                                 send: { [unowned self] in await sendAway { await $0.outbox?.drain() } })
  private let offline: Bool
  /// See lowBattery.
  let battery: () -> Int?
  /// Only what kind of thing went wrong. Never a name, a key or a word of an entry.
  private static let log = Logger(subsystem: "app.oldtyping.phone", category: "shop")

  /// Throws when what the phone kept cannot be read yet. See Opening.
  fileprivate init(_ settings: Settings, sender: Sender?, inFront: Bool) throws {
    self.sender = sender
    (offline, battery) = (settings.offline, settings.battery)
    let folder = URL.applicationSupportDirectory.appending(path: "shop", directoryHint: .isDirectory)
    let keeper = Keychain()
    if settings.fresh { try? FileManager.default.removeItem(at: folder) }
    let storage: Storage
    do { storage = try Opening.storage(in: folder, keeper: keeper) } catch {
      Self.log.error("no storage")
      // Somebody has the app before them, so the phone was unlocked, and it still does not work. Without a file nothing can be kept, so
      // nothing is taken either: Save says that the phone is full, and the words stay in the form. What the phone had stays as it is.
      guard inFront else { throw error }
      storage = .refusing()
    }
    let backend = settings.addresses.map { Backend($0, signIn: SignIn(folder.appending(path: "sign-in"))) }
    station = Station(storage: storage, backend: backend, keeper: keeper, device: Device(folder.appending(path: "device")), connect: settings.connect)
    form = FormModel(station, site: settings.site)
    // An app from before kept bodies with the key here, for the system to send.
    try? FileManager.default.removeItem(at: folder.appending(path: "sending"))
    station.onError = { Self.log.error("\(String(describing: type(of: $0)), privacy: .public)") }
    station.onNews = { [lock, weak station] in
      lock.news($0)
      station?.noticed = lock.id
    }
    station.onForget = { [lock, sender] in
      await lock.forget()
      await sender?.stop()
    }
  }

  /// Once for each start of the app, with or without a screen. Whoever comes second waits for the first.
  func begin() async {
    let work = beginning ?? Task { await start() }
    beginning = work
    await work.value
    // The phone may be able to read now what it could not read before.
    if station.unread { await station.begin() }
  }
  private func start() async {
    watch.pathUpdateHandler = { [offline, station] path in
      let offline = offline || path.status == .unsatisfied
      Task { @MainActor in await station.setOffline(offline) }
    }
    watch.start(queue: .main)
    if !active { await station.look(false) }
    await sender?.stop()
    await station.begin()
    await form.restore()
    // The app ended in the middle of a deletion: nothing of it stays on the lock screen.
    if station.shop == nil, !station.unread { await lock.forget() }
  }

  /// The server answers again, or the system has started the app because of that. When this returns the app may sleep.
  func wokenUp() async {
    await begin()
    if !active { await sendAway { await $0.sendWaiting() } }
  }

  func here() async { await front.here() }
  func away() async { await front.away() }

  /// One round without a screen. A second reason to send joins the round that runs.
  private func sendAway(_ send: @escaping @MainActor (Station) async -> Void) async {
    if let round { return await round.value }
    let work = Task {
      await sendForAWhile(send)
      round = nil
    }
    round = work
    await work.value
  }
  private func sendForAWhile(_ send: @escaping @MainActor (Station) async -> Void) async {
    guard !active, station.sendsLater, let sender, let outbox = station.outbox else { return }
    var task = UIBackgroundTaskIdentifier.invalid
    task = UIApplication.shared.beginBackgroundTask {
      UIApplication.shared.endBackgroundTask(task)
      task = .invalid
    }
    let limit = Task { try? await Task.sleep(for: .seconds(8)) }
    Task {
      await send(station)
      limit.cancel()
    }
    await limit.value
    if !active {
      await outbox.setOnline(false)
      // When nobody can count them, one wake too many is better than an entry that stays.
      let left = (try? await outbox.count()) ?? 1
      if !active, left > 0, station.sendsLater { await sender.wait(outbox.pause) }
    }
    if task != .invalid { UIApplication.shared.endBackgroundTask(task) }
  }
}

/// The start of the app, with or without a screen. Until the phone was unlocked once there is no shop here, and nothing is touched.
@MainActor @Observable final class Start {
  static let shared = Start()
  private(set) var shop: Shop?
  @ObservationIgnored private let settings = Settings.read()
  @ObservationIgnored private let sender: Sender?

  private init() {
    sender = settings.addresses.map { Sender(door: $0.gate) { await Start.shared.wokenUp() } }
    open(inFront: false)
  }
  func open(inFront: Bool) {
    if inFront { settings.disk() }
    if shop == nil { shop = try? Shop(settings, sender: sender, inFront: inFront) }
  }

  /// See Shop.wokenUp. Before the first unlock the app only asks to be woken once more.
  func wokenUp() async {
    open(inFront: false)
    if let shop { await shop.wokenUp() } else { await sender?.wait(15 * 60) }
  }
}

/// Where the old computer is. From the build settings, and only in a debug build from the test that starts the app.
@MainActor struct Settings {
  var addresses: Addresses?, site: Site?, fresh = false
  /// Only a test sets this: a phone without a signal.
  var offline = false
  /// Only a test sets this: a disk that answers only when the test has looked, and holds up everything until then.
  var disk: () -> Void = {}
  var battery: () -> Int? = { lowBattery(UIDevice.current.batteryLevel, unplugged: UIDevice.current.batteryState == .unplugged) }
  var connect: (Door) -> any LiveSocket = { WebSocket($0) }

  static func read() -> Settings {
    func info(_ key: String) -> String? { Bundle.main.object(forInfoDictionaryKey: key) as? String }
    var settings = Settings(addresses: Addresses(url: info("BackendURL"), key: info("BackendKey"), gate: info("GateURL")), site: Site(info("SiteURL")))
    #if DEBUG
    let test = ProcessInfo.processInfo.environment
    if let url = test["TEST_SERVER"] {
      settings.addresses = Addresses(url: url, key: "test", gate: url)
      // The contract knows only wss. The test's own server on this Mac has no certificate.
      settings.connect = { door in WebSocket(door, url: URL(string: url.replacing("http://", with: "ws://") + "/live")) }
    }
    settings.fresh = test["TEST_FRESH"] != nil
    settings.offline = test["TEST_OFFLINE"] != nil
    if test["TEST_SLOW_DISK"] != nil {
      // The app may hear it from iOS before its own pages do.
      NotificationCenter.default.addObserver(forName: UIScene.didActivateNotification, object: nil, queue: nil) { _ in Sign.active.first() }
      NotificationCenter.default.addObserver(forName: UIScene.didEnterBackgroundNotification, object: nil, queue: nil) { _ in Sign.away.set() }
      settings.disk = {
        guard Sign.looked.time == 0 else { return }
        Sign.held.set()
        let end = Date().addingTimeInterval(60)
        while Sign.looked.time == 0, Date() < end { Thread.sleep(forTimeInterval: 0.01) }
        Sign.held.set(0)
      }
    }
    if let need = test["TEST_READ"].flatMap(TimeInterval.init) { Question.need = need }
    if let still = test["TEST_STILL"].flatMap(TimeInterval.init) { Question.still = still }
    // A simulator has no battery.
    if let level = test["TEST_BATTERY"].flatMap(Float.init) { settings.battery = { lowBattery(level / 100, unplugged: true) } }
    if let site = test["TEST_SITE"] { settings.site = Site(site) }
    #endif
    return settings
  }
}
