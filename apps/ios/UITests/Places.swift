import XCTest

/// Nothing that comes by itself moves a button. Each state of an entry comes after each other one, and a button that stands in both of them has the
/// same place in both. The same rule as apps/android/app/src/test/kotlin/typing1994/PlacesTest.kt.
final class Places: ShopCase {
  private var version = 1
  private func begins(_ language: String, size: String? = nil) {
    launch(language: language, size: size)
    // The app is in another language here, so the buttons are found by their names for tests.
    see("open-shop").tap()
    customer("Maria")
    see("save").tap()
    _ = see("answer-waiting", 15)
  }
  /// Everything that a shop can say of an entry without a tap of the person, with the name of the answer that stands then.
  private func states() -> [(String, String, () -> Void)] {
    func job(_ state: String, _ position: Int? = nil, _ reason: String? = nil) -> () -> Void { { [self] in version += 1; server.job(state, version: version, position: position, reason: reason) } }
    return [
      ("third in the line", "answer-waiting", job("waiting", 3)), ("next in the line", "answer-waiting", job("waiting", 1)), ("typing", "answer-typing", job("typing")),
      ("checking", "answer-checking", job("checking")), ("saved", "answer-saved", job("saved")), ("refused", "answer-refused", job("refused", nil, "CLIENTE JA CADASTRADO")),
      ("conflict", "answer-conflict", job("conflict")), ("not sure", "answer-unsure", job("unsure")), ("set aside", "answer-set_aside", job("set_aside")),
      ("not taken", "answer-dropped", job("dropped")),
    ]
  }
  /// Every button that the person can see, by its name for tests and its words.
  private func buttons() throws -> [String: CGRect] {
    var all: [String: CGRect] = [:]
    let screen = app.frame
    func walk(_ one: XCUIElementSnapshot) {
      if one.elementType == .button, one.frame.height > 0, one.frame.maxY > 0, one.frame.maxY <= screen.maxY + 1, !one.label.isEmpty { all[one.identifier + " " + one.label] = one.frame }
      one.children.forEach(walk)
    }
    walk(try app.snapshot())
    return all
  }
  /// The place of every button when nothing moves any more.
  private func settled() throws -> [String: CGRect] {
    var last = try buttons()
    for _ in 0..<20 {
      Thread.sleep(forTimeInterval: 0.25)
      let now = try buttons()
      if now == last { return now }
      last = now
    }
    XCTFail("the screen does not come to rest")
    return last
  }
  private func nothingMoves() throws {
    var places: [(String, [String: CGRect])] = []
    for (name, answer, comes) in states() + states().reversed() {
      comes()
      _ = see(answer)
      places.append((name, try settled()))
      if Self.env["SHOTS"] != nil, places.count <= states().count { shot("place-\(app.launchArguments[1])-\(app.launchArguments.last ?? "")-\(places.count)-\(name)") }
      if name == "saved" {
        // The line goes and comes back. The answer is the same, and what stands under it is not.
        server.down = true
        XCTAssertTrue(app.descendants(matching: .any)["line"].firstMatch.comes(15), "the control: the line is gone")
        places.append(("saved, without the line", try settled()))
        server.down = false
        XCTAssertTrue(app.descendants(matching: .any)["line"].firstMatch.waitForNonExistence(timeout: 60), "the control: the line is back")
      }
    }
    var moved: [String] = []
    for (i, a) in places.enumerated() {
      for b in places[(i + 1)...] { for (label, place) in a.1 { if let now = b.1[label], abs(now.minY - place.minY) > 0.5 || abs(now.maxY - place.maxY) > 0.5 || abs(now.minX - place.minX) > 0.5 { moved.append("\(label): \(a.0) \(place), \(b.0) \(now)") } } }
    }
    XCTAssertGreaterThan(places.filter { $0.1.keys.contains { $0.hasPrefix("another ") } }.count, 6, "the control: the buttons were found")
    print("PLACES moved \(moved.count)", moved.prefix(12).joined(separator: "\n"))
    XCTAssertEqual(moved.count, 0, moved.prefix(8).joined(separator: "\n"))
  }
  func test_no_button_moves_by_itself() throws {
    begins("en")
    try nothingMoves()
  }
  func test_no_button_moves_by_itself_in_long_words_and_large_letters() throws {
    begins("de", size: "UICTContentSizeCategoryAccessibilityL")
    try nothingMoves()
  }
  func test_no_button_moves_by_itself_from_right_to_left() throws {
    begins("ar", size: "UICTContentSizeCategoryXXL")
    try nothingMoves()
  }

  /// A finger is on a button, and the buttons change before it is up. What it was on is gone, so it does nothing.
  func test_a_touch_that_began_before_the_buttons_changed_does_nothing() {
    begins("en")
    version += 1
    server.job("waiting", version: version, position: 3)
    for (next, words, button) in [("refused", "answer-refused", "Change it"), ("waiting", "answer-waiting", "Add another")] {
      let old = app.buttons[next == "refused" ? "Add another" : "Change it"].firstMatch
      XCTAssertTrue(old.comes(8))
      version += 1
      let to = version
      DispatchQueue.global().asyncAfter(deadline: .now() + 1) { [server] in server!.job(next, version: to) }
      old.press(forDuration: 2.5)
      XCTAssertTrue(app.buttons[button].firstMatch.comes(8))
      _ = see(words)
    }
    app.buttons["Add another"].firstMatch.tap()
    _ = see("save")
  }
}
