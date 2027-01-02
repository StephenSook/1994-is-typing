import XCTest

/// Walks through every state and keeps a picture of each. Run it on a small, a normal and a large phone, by day and by night, in English, German and Hebrew.
final class Pictures: ShopCase {
  private var prefix: String { "\(Self.env["PHONE"] ?? "phone")-\(language)-\(Self.env["LOOK"] ?? "light")-\(Self.env["SIZE"] ?? "")" }
  private func take(_ name: String) {
    Thread.sleep(forTimeInterval: 0.7)
    shot("\(prefix)-\(name)")
  }
  private func open() { app.buttons.matching(NSPredicate(format: "identifier == 'open-shop'")).firstMatch.tap() }
  private func save() { app.buttons["save"].firstMatch.tap() }
  private func again() {
    app.buttons["another"].firstMatch.tap()
    app.buttons["example"].firstMatch.tap()
    save()
    _ = see("answer-waiting")
  }

  func test_all_states() {
    launch(size: Self.env["SIZE"].flatMap { $0.isEmpty ? nil : $0 })
    XCTAssertTrue(app.buttons["open-shop"].comes(10))
    take("01-welcome")
    server.door = "starting"
    open()
    Thread.sleep(forTimeInterval: 4)
    take("02-starting")
    server.door = "aws"
    _ = see("old-screen", 20)
    take("03-empty")
    fill("name", "Sample, Mari\u{142}a")
    take("04-letter")
    app.buttons["save"].firstMatch.tap()
    take("05-letter-asks")
    app.buttons["leave-out"].firstMatch.tap()
    fill("postcode", "50010000")
    fill("state", "PE")
    take("06-writing")
    app.buttons["save"].firstMatch.tap()
    _ = see("answer-waiting")
    take("07-waiting")
    server.job("typing", version: 2)
    server.type(stopIn: "name", after: 9)
    take("08-typing")
    server.type()
    server.job("checking", version: 3)
    _ = see("answer-checking")
    take("09-checking")
    // One box that the old screen does not show.
    server.extra = ["key": "state", "asked": "PE", "found": "PE", "notSeenOnScreen": true]
    server.job("saved", version: 4)
    _ = see("answer-saved")
    server.extra = nil
    take("10-saved")
    app.buttons["checks"].firstMatch.tap()
    take("11-proof")
    app.swipeUp()
    take("12-proof-cards")
    for _ in 0..<4 { app.swipeUp() }
    take("12-proof-hidden")
    app.buttons["close"].firstMatch.tap()
    app.buttons["another"].firstMatch.tap()
    app.buttons["example"].firstMatch.tap()
    take("13-example")
    save()
    _ = see("answer-waiting")
    for (state, reason) in [("refused", "CODIGO JA CADASTRADO"), ("conflict", nil), ("unsure", nil), ("set_aside", nil)] {
      server.job(state, version: 4, reason: reason)
      _ = see("answer-" + state)
      take("14-" + state)
      app.terminate()
      launch(size: Self.env["SIZE"].flatMap { $0.isEmpty ? nil : $0 })
      XCTAssertTrue(app.buttons["open-shop"].comes(10))
      open()
      _ = see("old-screen")
      app.buttons["example"].firstMatch.tap()
      save()
      _ = see("answer-waiting")
    }
    server.type()
    app.descendants(matching: .any)["old-screen"].firstMatch.tap()
    _ = see("whole-screen")
    take("15-whole-screen")
    XCUIDevice.shared.orientation = .landscapeLeft
    take("16-whole-screen-wide")
    XCUIDevice.shared.orientation = .portrait
    app.buttons["close"].firstMatch.tap()
    app.buttons["settings"].firstMatch.tap()
    take("17-settings")
    app.buttons["close"].firstMatch.tap()
    app.buttons["more"].firstMatch.tap()
    take("18-more")
    app.buttons["entries"].firstMatch.tap()
    take("19-entries")
    app.navigationBars.buttons.element(boundBy: 0).tap()
    app.buttons["scan"].firstMatch.tap()
    take("20-scan")
  }

  /// Saved, and no answer comes.
  func test_no_answer() {
    launch()
    XCTAssertTrue(app.buttons["open-shop"].comes(10))
    open()
    _ = see("old-screen")
    server.down = true
    app.buttons["example"].firstMatch.tap()
    save()
    _ = see("answer-unsure")
    take("21-checking-whether")
  }

  /// "1994 is typing" on the lock screen, as far as the simulator shows it.
  func test_lock_screen() {
    launch()
    XCTAssertTrue(app.buttons["open-shop"].comes(10))
    open()
    _ = see("old-screen")
    app.buttons["example"].firstMatch.tap()
    save()
    _ = see("answer-waiting")
    server.job("typing", version: 2)
    _ = see("answer-typing")
    Thread.sleep(forTimeInterval: 1)
    XCUIDevice.shared.press(.home)
    Thread.sleep(forTimeInterval: 2)
    take("30-island")
    let top = XCUIApplication(bundleIdentifier: "com.apple.springboard").coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.03))
    top.press(forDuration: 1.2)
    take("31-island-open")
    XCUIDevice.shared.press(.home)
    XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
    Thread.sleep(forTimeInterval: 1.5)
    XCUIDevice.shared.press(.home)
    take("32-lock-screen")
  }
  /// The last word stays on the lock screen for two minutes. When a newer one says something else, it goes at once.
  func test_lock_screen_takes_back() {
    launch()
    XCTAssertTrue(app.buttons["open-shop"].comes(10))
    open()
    _ = see("old-screen")
    app.buttons["example"].firstMatch.tap()
    save()
    _ = see("answer-waiting")
    server.job("typing", version: 2)
    _ = see("answer-typing")
    Thread.sleep(forTimeInterval: 1)
    server.job("saved", version: 4)
    _ = see("answer-saved")
    lock()
    take("33-lock-screen-saved")
    XCUIDevice.shared.press(.home)
    app.activate()
    server.job("undone", version: 5)
    _ = see("answer-undone")
    lock()
    take("34-lock-screen-taken-back")
  }
  private func lock() {
    Thread.sleep(forTimeInterval: 1.5)
    XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
    Thread.sleep(forTimeInterval: 1.5)
    XCUIDevice.shared.press(.home)
    Thread.sleep(forTimeInterval: 1)
  }
}

/// Apple's own accessibility audit, on each screen the main path goes through.
final class Access: ShopCase {
  private func audit(_ name: String) throws {
    try app.performAccessibilityAudit { issue in
      let element = issue.element?.debugDescription.split(separator: "\n").first { $0.contains("label") || $0.contains("identifier") } ?? "no element"
      print("AUDIT \(name): \(issue.compactDescription) \(element)")
      // The audit also reads the letters inside the picture of the old screen. That picture is one button with its own name, and its text is read out on the whole screen.
      return issue.auditType == .elementDetection && issue.element == nil
    }
  }
  func test_audit() throws {
    continueAfterFailure = true
    launch()
    XCTAssertTrue(app.buttons["open-shop"].comes(10))
    try audit("welcome")
    app.buttons["open-shop"].firstMatch.tap()
    _ = see("old-screen")
    try audit("form")
    app.buttons["example"].firstMatch.tap()
    try audit("example")
    app.buttons["save"].firstMatch.tap()
    _ = see("answer-waiting")
    server.job("typing", version: 2)
    // In this box the list stands at its top, and no row is half under the answer. The audit measures half a letter as one without contrast.
    server.type(stopIn: "address", after: 2)
    _ = see("answer-typing")
    try audit("typing")
    server.job("saved", version: 4)
    _ = see("answer-saved")
    try audit("saved")
    app.buttons["checks"].firstMatch.tap()
    // Half open, the system draws the page a little smaller, and the audit then calls each line clipped.
    _ = see("close")
    Thread.sleep(forTimeInterval: 1)
    app.swipeUp()
    Thread.sleep(forTimeInterval: 1)
    try audit("proof")
    app.buttons["close"].firstMatch.tap()
    app.buttons["settings"].firstMatch.tap()
    Thread.sleep(forTimeInterval: 1)
    try audit("settings")
  }
}
