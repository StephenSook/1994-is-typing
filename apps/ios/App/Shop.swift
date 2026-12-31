// The parts of the app that live as long as the app: the station, the form, the send in the background, the lock screen.
import Kit
import Network
import OSLog
import UIKit

@MainActor final class Shop {
  static let shared = Shop()

  let station: Station, form: FormModel, sender: Sender?, lock = LockScreen()
  private let watch = NWPathMonitor()
  private var begun = false, active = false
  /// Only what kind of thing went wrong. Never a name, a key or a word of an entry.
  private static let log = Logger(subsystem: "app.oldtyping.phone", category: "shop")

  private init() {
    let settings = Settings.read()
    let folder = URL.applicationSupportDirectory.appending(path: "shop", directoryHint: .isDirectory)
    let keeper = Keychain()
    if settings.fresh { try? FileManager.default.removeItem(at: folder) }
    if settings.fresh || !UserDefaults.standard.bool(forKey: "begun") {
      // The Keychain outlives the app. A new install starts with nothing.
      try? keeper.write([])
      UserDefaults.standard.set(true, forKey: "begun")
    }
    let storage: Storage
    do { storage = try Storage(folder.appending(path: "line.db")) } catch {
      // Without a file nothing can be kept, so nothing is taken either: Save says that the phone is full, and the words stay in the form.
      Self.log.error("no storage")
      storage = .refusing()
    }
    let backend = settings.addresses.map { Backend($0) }
    station = Station(storage: storage, backend: backend, keeper: keeper, device: Device(folder.appending(path: "device")), connect: settings.connect)
    form = FormModel(station, site: settings.site)
    sender = backend.map { Sender(backend: $0, folder: folder.appending(path: "sending", directoryHint: .isDirectory)) }
    station.onError = { Self.log.error("\(String(describing: type(of: $0)), privacy: .public)") }
    station.onNews = { [lock] in lock.news($0) }
    station.onForget = { [lock, sender] in
      await lock.forget()
      await sender?.stop()
    }
  }

  /// Once for each start of the app, with or without a screen.
  func begin() async {
    guard !begun else { return }
    begun = true
    watch.pathUpdateHandler = { path in
      let offline = path.status == .unsatisfied
      Task { @MainActor in await Shop.shared.station.setOffline(offline) }
    }
    watch.start(queue: .main)
    if !active { await station.look(false) }
    await sender?.stop()
    await station.begin()
    await form.restore()
    // The app ended in the middle of a deletion: nothing of it stays on the lock screen.
    if station.shop == nil { await lock.forget() }
  }

  /// The system has news about a send. When it had closed the app, the app begins, sends what is left and hands over again.
  /// The answers that came meanwhile are not needed: the same number is the same job.
  func wokenUp(_ done: @escaping () -> Void) async {
    if begun { sender?.whenDone(done); return }
    await begin()
    if !active { await away() }
    done()
  }

  func here() async {
    active = true
    await sender?.stop()
    await station.outbox?.setOnline(!station.phone.offline)
    await station.look(true)
  }

  /// The app leaves the screen. It gets a few seconds to finish what it is sending. What is left goes to the system, which sends it
  /// while the app sleeps, also when the signal is back only later.
  func away() async {
    active = false
    // First the words in the form: the system may close the app at any moment from now on.
    await form.hold()
    await station.look(false)
    guard station.unanswered > 0, let sender, let outbox = station.outbox else { return }
    var task = UIBackgroundTaskIdentifier.invalid
    task = UIApplication.shared.beginBackgroundTask {
      UIApplication.shared.endBackgroundTask(task)
      task = .invalid
    }
    let limit = Task { try? await Task.sleep(for: .seconds(8)) }
    let work = Task {
      await outbox.drain()
      limit.cancel()
    }
    await limit.value
    if !active {
      await outbox.setOnline(false)
      work.cancel()
      if !active { await sender.sendNext(of: outbox) }
    }
    if task != .invalid { UIApplication.shared.endBackgroundTask(task) }
  }
}

/// Where the old computer is. From the build settings, and only in a debug build from the test that starts the app.
@MainActor struct Settings {
  var addresses: Addresses?, site: Site?, fresh = false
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
    if let site = test["TEST_SITE"] { settings.site = Site(site) }
    #endif
    return settings
  }
}
