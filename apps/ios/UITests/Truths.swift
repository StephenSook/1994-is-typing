import XCTest

/// What the app says about an entry that waits, about its key and about a receipt must be so.
final class Truths: ShopCase {
  private func openShop() {
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
  }
  private func save(_ name: String) {
    customer(name)
    app.buttons["Save"].firstMatch.tap()
  }
  /// The app starts again in the same shop, on a phone without a signal.
  private func startOffline(battery: Int? = nil) {
    app.terminate()
    launch(fresh: false, language: "en", more: ["TEST_OFFLINE": "1"].merging(battery.map { ["TEST_BATTERY": "\($0)"] } ?? [:]) { $1 })
  }

  /// A send that the system only promised is no send. The entry waits here until the server answers, and then it goes once.
  func test_an_entry_without_a_signal_waits_here_until_the_server_answers() {
    launch(language: "en")
    openShop()
    server.down = true
    startOffline()
    save("Nosignal")
    _ = see("answer-waiting_on_phone")
    XCUIDevice.shared.press(.home)
    Thread.sleep(forTimeInterval: 14)
    app.activate()
    XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'answer-'")).firstMatch.comes(8))
    Thread.sleep(forTimeInterval: 2)
    shot("no-signal")
    XCTAssertTrue(app.descendants(matching: .any)["answer-waiting_on_phone"].firstMatch.exists, "it says that an entry was sent which never left the phone")
    XCTAssertFalse(app.staticTexts["Checking whether it arrived"].exists)
    XCUIDevice.shared.press(.home)
    Thread.sleep(forTimeInterval: 11)
    XCTAssertTrue(server.jobs.isEmpty)
    server.down = false
    let sent = expectation(for: NSPredicate { [server] _, _ in server!.jobs.count == 1 }, evaluatedWith: nil)
    wait(for: [sent], timeout: min(90 * Self.slow, 240))
    XCTAssertNotEqual(app.state, .runningForeground)
    Thread.sleep(forTimeInterval: 3)
    XCTAssertEqual(server.jobs.count, 1)
    XCTAssertEqual(server.jobs.first?["id"] as? String, server.calls.first { $0.path == "add_job" }.flatMap { ($0.body["job"] as? [String: Any])?["id"] as? String })
  }

  func test_an_empty_battery_is_said_while_an_entry_waits() {
    launch(language: "en")
    openShop()
    startOffline(battery: 9)
    save("Battery")
    _ = see("answer-waiting_on_phone")
    let low = app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Battery 9%'")).firstMatch
    XCTAssertTrue(low.comes(3))
    shot("battery")
    startOffline(battery: 16)
    save("Second")
    _ = see("answer-waiting_on_phone")
    XCTAssertFalse(low.exists)
  }

  /// Saves one entry, whose receipt also has the number that the old program gave by itself, and opens the receipt.
  private func openReceipt(_ number: ContractServer.Object = ["key": "code", "asked": "23", "shown": "23", "found": "23"], of all: Int = 5) {
    server.extra = number
    openShop()
    save("Maria")
    _ = see("answer-waiting")
    server.job("saved", version: 4)
    _ = see("answer-saved")
    see("checks").tap()
    XCTAssertTrue(app.staticTexts["File matches (\(all)/\(all))"].comes(4))
    app.staticTexts["File matches (\(all)/\(all))"].firstMatch.swipeUp()
  }
  private func card(_ name: String) -> XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS 'File holds'", name)).firstMatch }

  /// The number that the old program picked and the group that the app fills in count in the checks. Nobody was asked for them, so they have no card.
  func test_the_receipt_shows_only_the_boxes_that_the_person_is_asked_for() {
    launch(language: "en")
    openReceipt()
    XCTAssertTrue(card("Name").comes(4))
    XCTAssertTrue(card("Name").label.contains("Phone sent"), card("Name").label)
    shot("receipt-number")
    for _ in 0..<4 {
      for name in ["Customer number", "Savings group"] { XCTAssertFalse(card(name).exists, name) }
      app.swipeUp()
    }
    XCTAssertTrue(card("State").exists, "the control: this is the end of the list")
  }
  /// The old screen does not show it, so nobody can say how it stood there. The file still can.
  func test_a_box_that_the_old_screen_hides_says_so() {
    launch(language: "en")
    openReceipt(["key": "state", "asked": "PE", "found": "PE", "notSeenOnScreen": true], of: 4)
    for _ in 0..<6 where !card("State").exists { app.swipeUp() }
    XCTAssertTrue(card("State").label.contains("Hidden on screen (1)"), card("State").label)
    XCTAssertFalse(card("State").label.contains("Old screen shows"), card("State").label)
    shot("receipt-hidden-box")
  }
  /// What was taken out of a receipt says nothing about whose entry it is. This one is the visitor's own.
  func test_a_receipt_with_hidden_boxes_says_nothing_about_the_owner() {
    launch(language: "en")
    server.hides = true
    openShop()
    save("Maria")
    _ = see("answer-waiting")
    server.job("saved", version: 4)
    _ = see("answer-saved")
    see("checks").tap()
    XCTAssertTrue(app.staticTexts["Row count matches"].comes(4))
    shot("receipt-hidden")
    XCTAssertEqual(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'not yours'")).count, 0)
  }
  func test_the_receipt_counts_the_boxes_that_match() {
    launch(language: "en")
    openReceipt()
    XCTAssertTrue(app.staticTexts["3 of 3 boxes match"].comes(4))
    shot("receipt-count")
  }
  func test_the_receipt_leads_to_the_page_about_the_checks() {
    launch(language: "en")
    openReceipt()
    let link = app.descendants(matching: .any)["how-know"].firstMatch
    for _ in 0..<8 where !link.exists || !link.isHittable { app.swipeUp() }
    XCTAssertTrue(link.isHittable)
    XCTAssertEqual(link.label, "How do you know?")
    XCTAssertGreaterThanOrEqual(link.frame.height, 44)
    shot("receipt-link")
    link.tap()
    XCTAssertTrue(XCUIApplication(bundleIdentifier: "com.apple.mobilesafari").wait(for: .runningForeground, timeout: 10 * Self.slow))
  }
  /// A build without the address of the page has nowhere to lead to.
  func test_without_a_page_the_receipt_has_no_link() {
    launch(language: "en", more: ["TEST_SITE": ""])
    openReceipt()
    for _ in 0..<6 where !card("State").exists { app.swipeUp() }
    app.swipeUp()
    XCTAssertFalse(app.descendants(matching: .any)["how-know"].firstMatch.exists)
    XCTAssertFalse(app.descendants(matching: .any).matching(NSPredicate(format: "label == 'How do you know?'")).firstMatch.exists)
  }
}
