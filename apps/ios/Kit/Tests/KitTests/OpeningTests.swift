import Foundation
import Testing
@testable import Kit

/// The phone was started again and nobody unlocked it yet, or its file does not open. What cannot be read is not gone.
@MainActor @Suite struct OpeningTests {
  let world: World, drawer: Drawer, file: URL
  init() throws {
    world = try World()
    (drawer, file) = (world.drawer, world.folder.appending(path: "line-3.db"))
  }
  /// A shop on this phone with nothing in it, which is the one that the app puts away most easily.
  private func opened() async throws -> [KeptShop] {
    try await world.station.openGuestShop()
    world.snapshot()
    #expect(drawer.shops.count == 1)
    return drawer.shops
  }

  @Test func a_key_that_cannot_be_read_yet_stays_and_opens_the_same_shop_later() async throws {
    let kept = try await opened()
    drawer.locked = true
    try world.restart()
    world.timers.now += 7200 // Its time may even be over: nobody knows.
    await world.station.begin()
    #expect(world.station.unread && world.station.shop == nil && drawer.shops == kept)
    world.timers.now -= 7200
    // Somebody saves meanwhile. No other shop is opened in the place of this one.
    await #expect(throws: Never.self) { try await world.station.openGuestShop() }
    #expect(world.server.paths.filter { $0 == "open_guest_shop" }.count == 1 && drawer.shops == kept)
    drawer.locked = false
    await world.station.begin()
    #expect(!world.station.unread && world.station.shop == kept[0].shop && drawer.shops == kept)
  }

  @Test func without_its_file_the_phone_takes_no_key_away() async throws {
    let kept = try await opened()
    world.station = Station(storage: .refusing(), backend: Backend(BackendTests.there, later: world.timers.later, send: world.server.send), keeper: drawer,
                            device: Device(world.folder.appending(path: "device")), clock: world.timers.clock)
    await world.station.begin()
    try await world.station.openGuestShop()
    #expect(drawer.shops == kept && world.station.shop == nil)
    #expect(world.server.paths.filter { $0 == "open_guest_shop" }.count == 1)
  }

  @Test func a_file_that_cannot_be_read_is_no_new_install() async throws {
    let kept = try await opened(), files = FileManager.default
    world.station = nil
    // As before the first unlock: the files are there, and reading them is refused.
    let all = try files.contentsOfDirectory(at: world.folder, includingPropertiesForKeys: nil)
    for one in all { try files.setAttributes([.posixPermissions: 0], ofItemAtPath: one.path) }
    #expect(throws: (any Error).self) { try Opening.storage(in: world.folder, keeper: drawer) }
    try files.setAttributes([.posixPermissions: 0], ofItemAtPath: world.folder.path)
    #expect(throws: (any Error).self) { try Opening.storage(in: world.folder, keeper: drawer) }
    #expect(drawer.shops == kept)
    try files.setAttributes([.posixPermissions: 0o700], ofItemAtPath: world.folder.path)
    for one in all { try files.setAttributes([.posixPermissions: 0o600], ofItemAtPath: one.path) }
    let place = try await Opening.storage(in: world.folder, keeper: drawer).place()
    #expect(place?.shopId == kept[0].shop.shopId && drawer.shops == kept)
  }

  /// Nothing of it is read, and nothing beside it is touched.
  @Test func a_store_of_another_version_goes_whole_before_anything_is_read() throws {
    let files = FileManager.default, folder = world.folder.appending(path: "before")
    try files.createDirectory(at: folder, withIntermediateDirectories: true)
    for name in ["line.db", "line.db-wal", "line.db-shm", "line.db.shows", "line-2.db", "line-2.db-wal", "line-2.db-shm", "line-2.db.shows", "device"] { try Data("SECRET".utf8).write(to: folder.appending(path: name)) }
    _ = try Opening.storage(in: folder, keeper: drawer)
    let left = try files.contentsOfDirectory(atPath: folder.path)
    #expect(left.contains("device") && left.contains("line-3.db") && !left.contains { $0.hasPrefix("line.db") || $0.hasPrefix("line-2.db") }, "\(left)")
  }

  @Test func a_new_install_starts_without_the_key_from_before() async throws {
    let kept = try await opened(), new = world.folder.appending(path: "new")
    // A Keychain that says no: then it is not begun either, so the next start takes the key away.
    drawer.locked = true
    #expect(throws: (any Error).self) { try Opening.storage(in: new, keeper: drawer) }
    #expect(drawer.shops == kept && !FileManager.default.fileExists(atPath: new.path))
    drawer.locked = false
    _ = try Opening.storage(in: new, keeper: drawer)
    #expect(drawer.shops.isEmpty)
  }

  @Test func the_number_of_the_phone_is_not_replaced_when_it_cannot_be_read() throws {
    let file = world.folder.appending(path: "device"), id = try Device(file).kept()
    try FileManager.default.setAttributes([.posixPermissions: 0], ofItemAtPath: file.path)
    #expect(throws: (any Error).self) { try Device(file).kept() }
    try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
    #expect(try Device(file).kept() == id)
  }
}
