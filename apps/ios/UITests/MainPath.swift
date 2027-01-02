import ImageIO
import XCTest

extension XCUIElement {
  /// Waits longer on a slow machine. TEST_RUNNER_SLOW=4 makes each wait four times as long; a fast answer still takes no time.
  @MainActor func comes(_ seconds: TimeInterval) -> Bool { waitForExistence(timeout: seconds * ShopCase.slow) }
}

@MainActor class ShopCase: XCTestCase {
  var app: XCUIApplication!, server: ContractServer!
  /// The language of the run, for example TEST_RUNNER_LANGUAGE=he.
  static let env = ProcessInfo.processInfo.environment
  var language: String { Self.env["LANGUAGE"] ?? "en" }

  static let slow = env["SLOW"].flatMap(Double.init) ?? 1
  private static var warm = false

  override func setUp() async throws {
    continueAfterFailure = false
    server = try ContractServer()
    app = XCUIApplication()
  }
  override func tearDown() async throws {
    // What the server was asked tells a lost call from a slow screen.
    if (testRun?.failureCount ?? 0) > 0 { add(XCTAttachment(string: server.calls.map(\.path).joined(separator: " "))); print("asked of the server:", server.calls.map(\.path).joined(separator: " ")) }
    server.stop()
  }

  func launch(server on: Bool = true, fresh: Bool = true, language: String? = nil, size: String? = nil, more: [String: String] = [:]) {
    let language = language ?? self.language
    app.launchEnvironment = (on ? ["TEST_SERVER": server.url] : [:]).merging(fresh ? ["TEST_FRESH": "1"] : [:]) { $1 }.merging(["TEST_SITE": "https://1994.example"]) { $1 }.merging(more) { $1 }
    app.launchArguments = ["-AppleLanguages", "(\(language))", "-AppleLocale", ["he": "he_IL", "de": "de_DE"][language] ?? "en_GB"]
    if let size { app.launchArguments += ["-UIPreferredContentSizeCategoryName", size] }
    // After the simulator starts, the system can wake the app by itself for old transfers, and then the first launch shows that copy without these settings.
    if !Self.warm {
      Self.warm = true
      app.launch()
      app.terminate()
      Thread.sleep(forTimeInterval: 2)
    }
    app.launch()
  }
  /// Keeps a picture in the test's report, and in the folder of TEST_RUNNER_SHOTS when there is one.
  func shot(_ name: String) {
    let picture = XCUIScreen.main.screenshot(), kept = XCTAttachment(screenshot: picture)
    (kept.name, kept.lifetime) = (name, .keepAlways)
    add(kept)
    if let folder = Self.env["SHOTS"] {
      try? FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
      try? picture.pngRepresentation.write(to: URL(filePath: folder).appending(path: name + ".png"))
    }
  }
  func see(_ id: String, _ seconds: TimeInterval = 8, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
    let one = app.descendants(matching: .any)[id].firstMatch
    XCTAssertTrue(one.comes(seconds), "no \(id)", file: file, line: line)
    return one
  }
  /// Says yes as a person does, who reads the question first. The button is off until then.
  func yes(_ button: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
    let read = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == true AND isEnabled == true"), object: button)
    XCTAssertEqual(XCTWaiter.wait(for: [read], timeout: 8 * Self.slow), .completed, "the question takes no answer", file: file, line: line)
    button.tap()
  }
  /// The three boxes that the old program needs.
  func customer(_ name: String) {
    fill("name", name)
    fill("postcode", "50010000")
    fill("state", "PE")
  }
  func fill(_ key: String, _ text: String) {
    let box = see("box-" + key)
    write(box, text)
  }
  /// The app decides which box is being written in. So the letters wait until it says that it is this one.
  func write(_ box: XCUIElement, _ text: String, file: StaticString = #filePath, line: UInt = #line) {
    box.tap()
    let writes = XCTNSPredicateExpectation(predicate: NSPredicate(format: "hasKeyboardFocus == true"), object: box)
    XCTAssertEqual(XCTWaiter.wait(for: [writes], timeout: 8 * Self.slow), .completed, "the tap did not open the box", file: file, line: line)
    box.typeText(text)
  }
}

final class MainPath: ShopCase {
  func test_a_customer_is_typed_and_only_then_saved() {
    launch(language: "en")
    app.buttons["Open your own shop"].tap()
    XCTAssertTrue(see("old-screen").exists)
    customer("Maria")
    app.buttons["Save"].firstMatch.tap()
    _ = see("answer-waiting")
    XCTAssertEqual((server.calls.first { $0.path == "add_job" }?.body["job"] as? [String: Any])?["values"] as? [String: String], ["name": "MARIA", "address": "", "city": "", "postcode": "50010000", "state": "PE", "phone": "", "rg": "", "cic": "", "birthday": ""])
    server.job("typing", version: 2)
    server.type()
    _ = see("answer-typing")
    server.job("checking", version: 3)
    _ = see("answer-checking")
    XCTAssertFalse(app.staticTexts["Saved"].exists)
    server.job("saved", version: 4)
    _ = see("answer-saved")
    // An older state that comes late changes nothing.
    server.job("typing", version: 2)
    Thread.sleep(forTimeInterval: 0.5)
    _ = see("answer-saved")
    see("checks").tap()
    XCTAssertTrue(app.staticTexts["File matches (11/11)"].comes(4))
    app.buttons["Close"].firstMatch.tap()
    app.buttons["Add another"].tap()
    XCTAssertEqual(see("box-name").value as? String, "")
  }

  /// A tap lands where the finger saw the box. So nothing that comes by itself may push the boxes: not the first picture of the old screen,
  /// which once took the tap that was for the name, and not the line over Save.
  func test_the_boxes_stay_where_they_are_when_the_first_picture_comes() {
    launch()
    see("open-shop").tap()
    _ = see("old-screen")
    app.terminate()
    server.holdsScreen = true
    launch(fresh: false)
    let name = see("box-name").frame
    Thread.sleep(forTimeInterval: 2)
    XCTAssertFalse(app.descendants(matching: .any)["old-screen"].firstMatch.exists, "the control: there is no picture yet")
    shot("start-no-picture")
    server.holdsScreen = false
    _ = see("old-screen")
    Thread.sleep(forTimeInterval: 1)
    shot("start-picture")
    XCTAssertEqual(see("box-name").frame, name)
  }
  func test_the_last_boxes_stay_where_they_are_when_the_line_over_save_goes() {
    launch(language: "en")
    see("open-shop").tap()
    _ = see("old-screen")
    app.terminate()
    server.holdsScreen = true
    launch(fresh: false, language: "en")
    _ = see("box-name")
    see("more-boxes").tap()
    app.swipeUp(velocity: .fast)
    Thread.sleep(forTimeInterval: 1)
    let last = see("box-birthday").frame, note = app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Starting the old computer'")).firstMatch
    XCTAssertTrue(note.exists, "the control: the line stands there")
    server.holdsScreen = false
    Thread.sleep(forTimeInterval: 2)
    XCTAssertFalse(note.exists, "the control: the line went")
    shot("end-of-form")
    XCTAssertEqual(see("box-birthday").frame, last)
  }

  /// Words that may be in the book already go there again only after a yes, and a second tap on Save is none.
  func test_refused_words_that_are_taken_up_twice_ask_first() {
    launch(language: "en")
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
    customer("Maria")
    app.buttons["Save"].firstMatch.tap()
    _ = see("answer-waiting")
    server.job("refused", version: 3)
    _ = see("answer-refused")
    app.buttons["Change it"].firstMatch.tap()
    app.buttons["Save"].firstMatch.tap()
    _ = see("answer-waiting")
    server.job("typing", version: 2)
    server.type()
    server.job("saved", version: 4)
    _ = see("answer-saved")
    app.buttons["more"].firstMatch.tap()
    app.buttons["entries"].firstMatch.tap()
    let old = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "The old program said no")).firstMatch
    XCTAssertTrue(old.comes(5))
    old.tap()
    _ = see("answer-refused")
    app.buttons["Change it"].firstMatch.tap()
    for _ in 0..<2 {
      app.buttons["Save"].firstMatch.tap()
      XCTAssertTrue(app.staticTexts["It may be in already. Save it again?"].comes(4))
    }
    shot("old-words")
    XCTAssertEqual(server.calls.filter { $0.path == "add_job" }.count, 2)
    yes(app.buttons["Save it again"])
    _ = see("answer-waiting")
    XCTAssertEqual(server.calls.filter { $0.path == "add_job" }.count, 3)
  }

  /// The picture among the last apps is taken when the app stops being the active one. No word of a customer may stand in it,
  /// also not with a page or the whole old screen open over the form.
  func test_the_app_is_covered_whenever_it_is_not_active() {
    launch(language: "en")
    app.buttons["Open your own shop"].tap()
    fill("name", "Maria")
    let cover = app.descendants(matching: .any)["cover"].firstMatch, system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    // The page of iOS that is pulled down over the app. A pull can get lost, and then the app is still the active one and rightly has no cover.
    let over = system.descendants(matching: .any)["lockscreen-date-view"].firstMatch
    func drag(_ x: Double, _ from: Double, _ to: Double) {
      system.coordinate(withNormalizedOffset: CGVector(dx: x, dy: from)).press(forDuration: 0.1, thenDragTo: system.coordinate(withNormalizedOffset: CGVector(dx: x, dy: to)))
    }
    XCTAssertFalse(cover.exists)
    XCTAssertFalse(over.exists, "the control")
    for page in ["", "settings"] {
      if !page.isEmpty { see(page).tap() }
      for _ in 0..<3 where !over.exists { drag(0.2, 0, 0.9); _ = over.comes(4) }
      XCTAssertTrue(over.exists, "iOS did not open its page")
      XCTAssertTrue(cover.comes(4), "not covered over: \(page)")
      for _ in 0..<3 where over.exists { drag(0.5, 0.99, 0.1); _ = over.waitForNonExistence(timeout: 4 * Self.slow) }
      XCTAssertFalse(over.exists, "iOS did not close its page")
      XCTAssertTrue(cover.waitForNonExistence(timeout: 4 * Self.slow))
    }
    app.buttons["Close"].firstMatch.tap()
    XCTAssertEqual(see("box-name").value as? String, "Maria")
    let bottom = system.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.995))
    bottom.press(forDuration: 0.05, thenDragTo: system.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.55)), withVelocity: .slow, thenHoldForDuration: 1)
    Thread.sleep(forTimeInterval: 1)
    shot("last-apps")
  }

  /// The very pictures that iOS keeps of the app and shows among the last apps, for light and for dark. This is why there is a cover.
  func test_the_picture_that_iOS_keeps_holds_only_the_cover() throws {
    launch(language: "en")
    app.buttons["Open your own shop"].tap()
    fill("name", "Maria")
    let left = Date()
    XCUIDevice.shared.press(.home)
    var kept: [URL] = []
    for _ in 0..<Int(40 * Self.slow) where kept.count < 2 {
      Thread.sleep(forTimeInterval: 0.25)
      kept = pictures(since: left)
    }
    XCTAssertGreaterThanOrEqual(kept.count, 2, "iOS kept no new picture")
    for file in kept {
      let source = try XCTUnwrap(CGImageSourceCreateWithURL(file as CFURL, nil)), picture = try XCTUnwrap(CGImageSourceCreateImageAtIndex(source, 0, nil))
      let shown = XCTAttachment(image: UIImage(cgImage: picture))
      (shown.name, shown.lifetime) = ("kept-by-iOS", .keepAlways)
      add(shown)
      let rows = points(picture), wide = 60, plain = rows[0]
      // The name of the app stands in the middle. Everything above and below it is one colour.
      let marked = (0..<rows.count / wide).filter { row in rows[row * wide..<(row + 1) * wide].contains { abs(Int($0) - Int(plain)) > 12 } }
      XCTAssertFalse(marked.isEmpty, "the control: the name of the app is not in the picture")
      XCTAssertTrue(marked.allSatisfy { (60...70).contains($0) }, "iOS kept more than the cover, in the rows \(marked)")
    }
  }
  /// Only a simulator lets a test see the folders of another app.
  private func pictures(since left: Date) -> [URL] {
    let apps = URL.homeDirectory.deletingLastPathComponent(), files = FileManager.default
    let scenes = ((try? files.contentsOfDirectory(at: apps, includingPropertiesForKeys: nil)) ?? []).map { $0.appending(path: "Library/SplashBoard/Snapshots/sceneID:app.oldtyping.phone-default") }
    return scenes.flatMap { (try? files.contentsOfDirectory(at: $0, includingPropertiesForKeys: [.contentModificationDateKey])) ?? [] }.filter { file in
      file.pathExtension == "ktx" && ((try? file.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast) > left
    }
  }

  /// The person comes back, and the disk gives no answer until this test has looked. The cover does not wait for the disk.
  /// Only what belongs to the app is judged: what happens after iOS told it that it is the active one. How long iOS takes for that is written down and not judged.
  /// Only pictures of the screen are looked at, because an app that is busy gives no answer about itself.
  func test_the_cover_is_gone_before_the_app_does_anything_else() {
    Sign.looked.set()
    launch(language: "en", more: ["TEST_SLOW_DISK": "1"])
    app.buttons["Open your own shop"].tap()
    see("settings").tap()
    XCTAssertTrue(app.buttons["Close"].firstMatch.comes(4))
    Thread.sleep(forTimeInterval: 1)
    let page = look(), system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    XCTAssertTrue(same(look(), page), "the control")
    server.late = 10
    let over = system.descendants(matching: .any)["lockscreen-date-view"].firstMatch
    func drag(_ from: Double, _ to: Double) {
      system.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: from)).press(forDuration: 0.1, thenDragTo: system.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: to)))
    }
    Sign.away.set(0)
    for _ in 0..<3 where !over.exists { drag(0, 0.9); _ = over.comes(4) }
    XCTAssertTrue(over.exists, "iOS did not open its page")
    func wait(_ seconds: Double, _ until: () -> Bool) {
      let began = Sign.now
      while !until(), since(began) < seconds { Thread.sleep(forTimeInterval: 0.02) }
    }
    // While its page comes down, iOS calls the app active and not active in turn.
    wait(4 * Self.slow) { Sign.away.time != 0 }
    XCTAssertNotEqual(Sign.away.time, 0, "the app is still in front")
    XCTAssertFalse(same(look(), page), "the control")
    Sign.allCases.forEach { $0.set(0) }
    var pull = Sign.now
    // A pull can get lost. Then the page of iOS is still there.
    for _ in 0..<3 where Sign.active.time == 0 && over.exists {
      pull = Sign.now
      drag(0.99, 0.1)
      wait(4 * Self.slow) { Sign.active.time != 0 }
    }
    wait(60) { Sign.held.time != 0 }
    XCTAssertNotEqual(Sign.held.time, 0, "iOS did not give the app back, or the disk did not hold it up")
    // 5 seconds are for a slow computer. On a Mac the first picture is already without the cover.
    let began = Sign.now
    var now = look()
    while !same(now, page), since(began) < 5 { now = look() }
    let looked = Sign.now, (active, uncovered, held) = (Sign.active.time, Sign.uncovered.time, Sign.held.time)
    shot("came-back")
    Sign.looked.set()
    print("iOS said active \(since(pull, active)) s after the pull began, and that is not judged")
    print("the app had the cover off \(since(active, uncovered)) s later, and the picture \(same(now, page) ? "without" : "still with") it was there \(since(active, looked)) s later")
    XCTAssertTrue(same(now, page), "the cover waited for the disk")
    XCTAssertNotEqual(held, 0, "the control: the disk still held up the app when the picture was taken")
    XCTAssertTrue(active != 0 && uncovered >= active, "the app did not take the cover off")
    XCTAssertLessThan(since(active, uncovered), 5, "the app did something else before it took the cover off")
  }
  /// On a real phone, and only by hand: home and back. It opens nothing else, pulls nothing down and keeps no picture of anything but the app.
  func test_home_and_back_on_a_real_phone() {
    Sign.looked.set()
    launch(language: "en", more: ["TEST_SLOW_DISK": "1"])
    app.buttons["Open your own shop"].tap()
    fill("name", "Maria")
    func wait(_ seconds: Double, _ until: () -> Bool) {
      let began = Sign.now
      while !until(), since(began) < seconds { Thread.sleep(forTimeInterval: 0.02) }
    }
    see("settings").tap()
    XCTAssertTrue(app.buttons["Close"].firstMatch.comes(4))
    Thread.sleep(forTimeInterval: 1)
    let page = look()
    XCTAssertTrue(same(look(), page), "the control")
    server.late = 10
    for slowDisk in [false, true, false, true, false] {
      for sign in Sign.allCases where sign != .looked { sign.set(0) }
      XCUIDevice.shared.press(.home)
      wait(8) { Sign.away.time != 0 }
      XCTAssertNotEqual(Sign.away.time, 0, "the app is still in front")
      Thread.sleep(forTimeInterval: 2)
      XCTAssertFalse(same(look(), page), "the control: this is not the app")
      Sign.active.set(0)
      Sign.uncovered.set(0)
      if slowDisk { Sign.looked.set(0) }
      app.activate()
      wait(10) { Sign.uncovered.time != 0 }
      let began = Sign.now
      while !same(look(), page), since(began) < 5 { Thread.sleep(forTimeInterval: 0.02) }
      let seen = Sign.now, held = Sign.held.time
      let (active, uncovered) = (Sign.active.time, Sign.uncovered.time)
      let clean = same(look(), page)
      Sign.looked.set()
      print("REALPHONE slow disk \(slowDisk): cover off \(since(active, uncovered)) s after iOS said active, seen without it at \(since(active, seen)) s, held \(held != 0)")
      XCTAssertTrue(clean, "the cover still stands there")
      XCTAssertTrue(active != 0 && uncovered >= active, "the app did not take the cover off")
      XCTAssertLessThan(since(active, uncovered), 5)
      if slowDisk { XCTAssertNotEqual(held, 0, "the control: the disk did not hold up the app") }
      Thread.sleep(forTimeInterval: 1)
    }
    app.buttons["Close"].firstMatch.tap()
    XCTAssertEqual(see("box-name").value as? String, "Maria")
    // The last look at the app is the form with a name in it. The picture that iOS keeps of this moment is read from outside.
    Sign.away.set(0)
    XCUIDevice.shared.press(.home)
    wait(8) { Sign.away.time != 0 }
    XCTAssertNotEqual(Sign.away.time, 0, "the app is still in front")
    Thread.sleep(forTimeInterval: 4)
  }
  private func since(_ a: UInt64, _ b: UInt64 = Sign.now) -> Double { (Double(b) - Double(a)) / 1e9 }
  /// The screen without the clock of iOS, in small grey points.
  private func look() -> [UInt8] { Array(points(XCUIScreen.main.screenshot().image.cgImage!).dropFirst(60 * 12)) }
  /// 130 rows of 60 points.
  private func points(_ picture: CGImage) -> [UInt8] {
    let (wide, high) = (60, 130)
    var points = [UInt8](repeating: 0, count: wide * high)
    points.withUnsafeMutableBytes { room in
      let paper = CGContext(data: room.baseAddress, width: wide, height: high, bitsPerComponent: 8, bytesPerRow: wide, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
      paper.draw(picture, in: CGRect(x: 0, y: 0, width: wide, height: high))
    }
    return points
  }
  private func same(_ a: [UInt8], _ b: [UInt8]) -> Bool { zip(a, b).filter { abs(Int($0) - Int($1)) > 12 }.count * 100 < a.count }

  func test_without_an_address_it_says_so_and_keeps_the_entry() {
    launch(server: false, language: "en")
    XCTAssertTrue(app.staticTexts["The old computer is not connected yet."].comes(8))
    app.buttons["Use an example"].tap()
    app.buttons["Save"].tap()
    _ = see("answer-waiting_on_phone")
    XCTAssertFalse(app.staticTexts["Saved"].exists)
    shot("not-connected")
    app.terminate()
    launch(server: false, fresh: false, language: "en")
    app.buttons["More"].firstMatch.tap()
    app.buttons["My last entries"].firstMatch.tap()
    XCTAssertTrue(app.staticTexts["1 waiting on this phone"].comes(8))
  }

  func test_find_a_record_and_change_one_box() {
    server.records = [["formId": "customer", "key": "23", "rowVersion": 1, "hash": String(repeating: "a", count: 64), "copy": String(repeating: "b", count: 64), "rev": 8,
                       "values": ["name": "SAMPLE, MARIA", "city": "RECIFE", "phone": "00815550103"]]]
    launch(language: "en")
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
    app.buttons["More"].firstMatch.tap()
    app.buttons["Find a record"].firstMatch.tap()
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.comes(5))
    write(field, "maria")
    let row = app.buttons.containing(NSPredicate(format: "label CONTAINS 'SAMPLE, MARIA'")).firstMatch
    XCTAssertTrue(row.comes(5))
    shot("find")
    row.tap()
    XCTAssertTrue(app.staticTexts["Change a record"].comes(5))
    fill("address", "Rua Nova 1")
    app.buttons["Save"].firstMatch.tap()
    _ = see("answer-waiting")
    let job = server.calls.last { $0.path == "add_job" }?.body["job"] as? [String: Any]
    XCTAssertEqual(job?["values"] as? [String: String], ["address": "RUA NOVA 1"])
    XCTAssertEqual(job?["kind"] as? String, "edit")
    server.job("saved", version: 4)
    _ = see("answer-saved")
    XCTAssertTrue(app.buttons["another"].firstMatch.comes(5))
    XCTAssertFalse(app.buttons["Undo"].exists, "a change cannot be taken back")
  }

  func test_keep_mine_shows_both_first() {
    func row(_ city: String, _ version: Int) -> [String: Any] {
      ["formId": "customer", "key": "23", "rowVersion": version, "hash": String(repeating: "\(version)", count: 64), "copy": String(repeating: "b", count: 64), "rev": 8,
       "values": ["name": "SAMPLE, MARIA", "city": city, "phone": "00815550103"]]
    }
    server.records = [row("RECIFE", 1)]
    launch(language: "en")
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
    app.buttons["More"].firstMatch.tap()
    app.buttons["Find a record"].firstMatch.tap()
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.comes(5))
    write(field, "maria")
    let found = app.buttons.containing(NSPredicate(format: "label CONTAINS 'SAMPLE, MARIA'")).firstMatch
    XCTAssertTrue(found.comes(5))
    found.tap()
    fill("address", "Rua Nova 1")
    app.buttons["Save"].firstMatch.tap()
    _ = see("answer-waiting")
    server.records = [row("NATAL", 2)]
    server.job("conflict", version: 3)
    let mine = app.buttons["Keep mine"].firstMatch
    XCTAssertTrue(mine.comes(8))
    mine.tap()
    XCTAssertTrue(see("both-city").label.contains("NATAL"))
    XCTAssertFalse(server.calls.contains { $0.path == "keep_mine" }, "the first tap sends nothing")
    shot("both")
    XCTAssertGreaterThanOrEqual(mine.frame.height, 44)
    yes(mine)
    _ = see("answer-waiting")
    XCTAssertEqual(server.calls.last { $0.path == "keep_mine" }?.body["seen_hash"] as? String, String(repeating: "2", count: 64))
  }

  /// Only the test about early taps sets this.
  private var early: [String: String] = [:]
  /// An entry that is saved, with its answer on the screen.
  private func saved() {
    launch(language: "en", more: early)
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
    customer("Sample Maria")
    app.buttons["Save"].firstMatch.tap()
    _ = see("answer-waiting")
    server.job("saved", version: 4)
    _ = see("answer-saved")
  }
  private var questions: Int { server.calls.count { $0.path == "preview_undo" } }
  func test_an_entry_is_taken_back_after_a_moment() {
    saved()
    app.buttons["Undo"].tap()
    XCTAssertTrue(app.staticTexts["This takes a moment."].comes(5))
    XCTAssertTrue(app.staticTexts["Undo this entry?"].comes(10))
    XCTAssertFalse(app.staticTexts["This takes a moment."].exists)
    XCTAssertGreaterThanOrEqual(questions, 2)
    yes(app.buttons["Undo"])
    _ = see("answer-waiting")
    XCTAssertTrue(server.calls.contains { $0.path == "request_undo" })
  }
  /// The app stands still longer than a question is read, from the moment this one comes. Then it is drawn, and a tap comes at once, and two
  /// fast ones, and a finger that stays down until the time is over. Nobody has read it, so none of them answers.
  func test_an_early_tap_does_not_take_an_entry_back() {
    early = ["TEST_READ": "6", "TEST_STILL": "7"]
    saved()
    app.buttons["Undo"].tap()
    XCTAssertTrue(app.staticTexts["Undo this entry?"].comes(25))
    let undo = app.buttons["Undo"].firstMatch, place = undo.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
    place.tap()
    place.doubleTap()
    shot("read-first")
    place.press(forDuration: 7)
    XCTAssertTrue(undo.isEnabled, "the control: the finger stayed until it was ready")
    XCTAssertTrue(app.staticTexts["Undo this entry?"].exists)
    XCTAssertFalse(server.calls.contains { $0.path == "request_undo" }, "nobody has read it")
    yes(undo)
    _ = see("answer-waiting")
    XCTAssertEqual(server.calls.filter { $0.path == "request_undo" }.count, 1)
  }
  /// The same in a question of the system.
  func test_an_early_tap_does_not_delete_everything() {
    launch(language: "en", more: ["TEST_READ": "6", "TEST_STILL": "7"])
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
    app.buttons["Settings"].tap()
    app.buttons["Delete everything"].firstMatch.tap()
    XCTAssertTrue(app.staticTexts["Delete your shop and all entries?"].comes(25))
    let delete = app.alerts.buttons["Delete everything"].firstMatch
    let place = delete.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
    place.tap()
    place.doubleTap()
    shot("read-first-delete")
    place.press(forDuration: 7)
    XCTAssertTrue(delete.exists, "the question still stands there")
    XCTAssertFalse(server.calls.contains { $0.path == "end_guest_shop" }, "nobody has read it")
    yes(delete)
    XCTAssertTrue(app.buttons["Open your own shop"].comes(8))
  }
  func test_keep_it_while_the_phone_waits() {
    server.slowUndo = true
    saved()
    app.buttons["Undo"].tap()
    XCTAssertTrue(app.staticTexts["This takes a moment."].comes(5))
    let keep = app.buttons["Keep it"].firstMatch
    XCTAssertGreaterThanOrEqual(keep.frame.height, 44)
    shot("undo-moment")
    keep.tap()
    XCTAssertTrue(app.buttons["Undo"].comes(5))
    XCTAssertFalse(app.staticTexts["This takes a moment."].exists)
    let before = questions
    Thread.sleep(forTimeInterval: 5)
    XCTAssertEqual(questions, before, "nobody waits any more")
    XCTAssertFalse(server.calls.contains { $0.path == "request_undo" })
    // A refusal is said, and the entry stays as it is.
    server.noUndo = "changed_later"
    app.buttons["Undo"].tap()
    XCTAssertTrue(app.staticTexts["This entry cannot be undone."].comes(5))
    XCTAssertTrue(app.buttons["Undo"].comes(5))
    XCTAssertFalse(app.staticTexts["Undo this entry?"].exists)
    shot("undo-refused")
  }

  /// Looks into every file that the system keeps for the app, before and after. The app's own memory is looked at by the Kit test of the same name.
  func test_delete_reaches_everything() throws {
    let mine = URL(filePath: NSHomeDirectory()), all = mine.deletingLastPathComponent()
    // Asked each time: an install gives the app a new folder.
    func homes() -> [URL] {
      ((try? FileManager.default.contentsOfDirectory(at: all, includingPropertiesForKeys: nil)) ?? []).filter {
        (NSDictionary(contentsOf: $0.appending(path: ".com.apple.mobile_container_manager.metadata.plist"))?["MCMMetadataIdentifier"] as? String)?.hasPrefix("app.oldtyping.phone") == true
      }
    }
    var read = 0
    func places(_ mark: String) -> [String] {
      homes().flatMap { home in
        (FileManager.default.enumerator(at: home, includingPropertiesForKeys: [.isRegularFileKey])?.allObjects as? [URL] ?? []).filter { file in
          guard let data = try? Data(contentsOf: file) else { return false }
          read += 1
          return data.range(of: Data(mark.utf8)) != nil || file.lastPathComponent.contains(mark)
        }.map { $0.path.replacing(home.path, with: "") }
      }
    }
    launch(language: "en")
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
    customer("Secretname")
    app.buttons["Save"].firstMatch.tap()
    _ = see("answer-waiting")
    let job = try XCTUnwrap(server.calls.last { $0.path == "add_job" }?.body["job"] as? [String: Any]), device = try XCTUnwrap(job["deviceId"] as? String)
    app.buttons["another"].firstMatch.tap()
    server.down = true
    customer("Secondname")
    app.buttons["Save"].firstMatch.tap()
    noAnswer()
    // It went out once and nobody answered. Then the person leaves, and the system waits for the server.
    let second = try XCTUnwrap((server.lost.last { $0.path == "add_job" }?.body["job"] as? [String: Any])?["id"] as? String, "nothing went out")
    XCUIDevice.shared.press(.home)
    Thread.sleep(forTimeInterval: 14)
    // The control: all of it is there.
    for mark in ["SECRETNAME", "SECONDNAME", second, device, ContractServer.guest] { XCTAssertFalse(places(mark).isEmpty, mark) }
    // But never the key of the shop. That one is only in the Keychain, also while the system waits to send.
    XCTAssertEqual(places("guest-of-the-test"), [], "the key of the shop stands in a file")
    server.down = false
    app.activate()
    // The app is really back: the entry that could not go is in the line now.
    XCTAssertTrue(see("answer-waiting", 40).isHittable)
    app.buttons["Settings"].tap()
    app.buttons["Delete everything"].firstMatch.tap()
    yes(app.alerts.buttons["Delete everything"].firstMatch)
    XCTAssertTrue(app.buttons["Open your own shop"].comes(8))
    XCUIDevice.shared.press(.home)
    Thread.sleep(forTimeInterval: 2)
    read = 0
    for mark in ["SECRETNAME", "SECONDNAME", "Secretname", "Secondname", second, device, ContractServer.guest, "guest-of-the-test"] { XCTAssertEqual(places(mark), [], mark) }
    XCTAssertGreaterThan(read, 7)
    shot("after-delete")
    // A new start finds no key, and the next entry has another number of the phone.
    app.terminate()
    launch(fresh: false, language: "en")
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
    customer("Next")
    app.buttons["Save"].firstMatch.tap()
    _ = see("answer-waiting")
    let next = (server.calls.last { $0.path == "add_job" }?.body["job"] as? [String: Any])?["deviceId"] as? String
    XCTAssertNotNil(next)
    XCTAssertNotEqual(next, device)
  }

  func test_delete_everything_ends_the_shop_and_starts_again() {
    launch(language: "en")
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
    app.buttons["Settings"].tap()
    app.buttons["Delete everything"].firstMatch.tap()
    shot("delete")
    yes(app.alerts.buttons["Delete everything"].firstMatch)
    XCTAssertTrue(app.buttons["Open your own shop"].comes(8))
    XCTAssertTrue(server.calls.contains { $0.path == "end_guest_shop" })
  }

  /// The shop is over, and a new one cannot be opened now. That error never takes away why Save does nothing, nor the way on.
  func test_why_save_does_nothing_stays_when_the_way_on_fails() {
    launch(language: "en")
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
    // No keyboard, because that lies over the line.
    see("example").tap()
    server.door = "ended"
    server.down = true
    Thread.sleep(forTimeInterval: 1)
    server.down = false
    let why = app.staticTexts["This copy of the shop has ended."], open = app.buttons["Open your own shop"]
    XCTAssertTrue(why.comes(20) && open.comes(5))
    server.down = true
    open.tap()
    let keep = app.alerts.buttons["Keep what I am writing"].firstMatch
    if keep.comes(3) { yes(keep) }
    XCTAssertTrue(app.staticTexts["That did not work. Please try again."].comes(10))
    shot("why-first")
    XCTAssertTrue(why.exists && open.exists, "the error hides why Save does nothing")
  }

  /// A sticker with an invitation, scanned by somebody who only wanted to fill a box.
  func test_an_invitation_in_front_of_a_box_does_not_move_the_phone() {
    launch(language: "en")
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
    app.buttons["Scan"].tap()
    let code = see("code")
    write(code, "https://1994.example/join#good-invitation-0123456789\n")
    XCTAssertTrue(app.staticTexts["This is an invitation, not a value for this box."].comes(5))
    shot("scan-invitation")
    app.buttons["close"].tap()
    // On the page for joining: a link of another site is not an invitation, and the page says so.
    app.buttons["Settings"].tap()
    app.buttons["Join a shop"].firstMatch.tap()
    let other = see("code")
    write(other, "https://other.example/join#good-invitation-0123456789\n")
    XCTAssertTrue(app.staticTexts["This is not an invitation."].comes(5))
    XCTAssertFalse(app.buttons["join-yes"].exists)
    shot("join-other-site")
    app.buttons["close"].tap()
    XCTAssertFalse(app.descendants(matching: .any)["in-shop"].exists)
    XCTAssertFalse(server.calls.contains { $0.path == "join_guest_shop" })
  }

  func test_joining_waits_for_a_yes_and_then_the_shop_stays_in_sight() {
    launch(language: "en")
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
    for yes in [false, true] {
      app.buttons["Settings"].tap()
      app.buttons["Join a shop"].firstMatch.tap()
      let code = see("code")
      write(code, "good-invitation-0123456789\n")
      XCTAssertTrue(app.staticTexts["This phone leaves your own shop."].comes(5))
      XCTAssertTrue(app.staticTexts["From now on, new entries go to the other shop."].exists)
      XCTAssertFalse(server.calls.contains { $0.path == "join_guest_shop" })
      Thread.sleep(forTimeInterval: 0.6)
      shot("join-asks")
      app.buttons[yes ? "join-yes" : "join-no"].tap()
      XCTAssertEqual(app.descendants(matching: .any)["in-shop"].firstMatch.comes(yes ? 8 : 1), yes)
    }
    XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label BEGINSWITH 'You write for shop' AND label CONTAINS '941B'")).firstMatch.exists)
    shot("joined")
  }

  /// The line goes and comes back while a person writes. The keyboard stays, and the next letters go into the same box.
  func test_a_lost_line_does_not_take_the_keyboard_away() {
    launch(language: "en")
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
    fill("name", "Mar")
    let box = see("box-name"), doors = server.calls.filter { $0.path.hasSuffix("door") }.count
    server.down = true
    Thread.sleep(forTimeInterval: 3)
    server.down = false
    let back = XCTNSPredicateExpectation(predicate: NSPredicate { [server] _, _ in server!.calls.filter { $0.path.hasSuffix("door") }.count > doors }, object: nil)
    XCTAssertEqual(XCTWaiter.wait(for: [back], timeout: 20 * Self.slow), .completed, "the line did not come back")
    Thread.sleep(forTimeInterval: 2)
    XCTAssertEqual(box.value(forKey: "hasKeyboardFocus") as? Bool, true, "the keyboard went away")
    app.typeText("ia")
    XCTAssertEqual(box.value as? String, "Maria")
  }

  func test_a_code_that_fits_several_boxes_asks() {
    launch(language: "en")
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
    app.buttons["Scan"].tap()
    let code = see("code")
    write(code, "7891000100103")
    app.buttons["Next field"].firstMatch.tap()
    XCTAssertTrue(app.staticTexts["Which box is it for?"].comes(5))
    shot("scan-asks")
    app.buttons["Address"].tap()
    XCTAssertEqual(see("box-address").value as? String, "7891000100103")
  }

  /// The line to the server broke. The entry went out, so it does not wait on this phone, and nobody knows yet whether it arrived.
  private func noAnswer() {
    _ = see("answer-unsure")
    XCTAssertTrue(app.staticTexts["Checking whether it arrived"].exists)
  }

  /// The person saves without a way to the server and leaves. The system sends it when the server is back, while the app sleeps.
  func test_an_entry_goes_out_while_the_app_is_away() {
    launch(language: "en")
    app.buttons["Open your own shop"].tap()
    _ = see("old-screen")
    server.down = true
    customer("Away")
    app.buttons["Save"].firstMatch.tap()
    noAnswer()
    XCUIDevice.shared.press(.home)
    Thread.sleep(forTimeInterval: 11)
    XCTAssertTrue(server.jobs.isEmpty)
    server.down = false
    let sent = expectation(for: NSPredicate { [server] _, _ in server!.jobs.count == 1 }, evaluatedWith: nil)
    wait(for: [sent], timeout: min(90 * Self.slow, 240))
    XCTAssertNotEqual(app.state, .runningForeground)
    app.activate()
    _ = see("answer-waiting")
    XCTAssertEqual(server.jobs.count, 1)
  }
}
