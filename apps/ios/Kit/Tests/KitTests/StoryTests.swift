// The shared stories: what this phone says after the same things happened. The page and the Android app answer the same file.
// See packages/contract/stories/README.md.
import Foundation
import Testing
@testable import Kit

struct Story: Sendable, CustomTestStringConvertible {
  let all: JSON
  var name: String { all["name"]?.text ?? "" }
  var testDescription: String { name }
  /// The stories that every client reads, and the two that only the phones have.
  static let list = ["packages/contract/stories/stories.json", "apps/stories.json"].flatMap {
    (try! JSONDecoder().decode(JSON.self, from: Data(contentsOf: Recorded.repo.appending(path: $0)))).list!.map(Story.init)
  }
}

@MainActor @Suite struct StoryTests {
  /// A file with fewer stories than it had is not a file that we agree with.
  private let stories = 80
  private let keys: Set = ["name", "about", "words", "send", "steps", "say", "counts", "asks", "sends", "form", "leftOut", "notWithout"]
  private let stepKeys: Set = ["do", "hears", "seq", "headRev", "eventNo", "rightsVersion", "jobs", "job", "shop", "words", "text", "hiddenFor", "question"]
  private let steps: Set = ["save", "send", "send_starts", "send_ends", "read", "read_starts", "read_ends", "snapshot", "event", "noise", "shop_ends", "join", "close", "open", "offline", "online", "look", "back", "take", "clear", "type", "try_again", "form"]
  /// What a story can need that not every client has. This app asks before it leaves a shop, and then the entries of that shop go.
  private let hasNot: Set = ["old_shops"]
  /// The states of this phone in the words of the file.
  private let says: [Status.Name: String] = [
    .waiting_on_phone: "waiting_here", .waiting: "in_line", .typing: "typing", .checking: "checking", .saved: "saved", .refreshing: "checking_again",
    .refused: "refused", .dropped: "dropped", .unsure: "unsure", .set_aside: "set_aside", .undone: "undone",
  ]

  @Test func no_story_is_lost_and_none_says_something_that_this_runner_does_not_know() {
    #expect(Story.list.count >= stories)
    #expect(Set(Story.list.map(\.name)).count == Story.list.count)
    for story in Story.list {
      #expect(story.all.keys.subtracting(keys) == [], "\(story.name)")
      for step in story.all["steps"]?.list ?? [] { #expect(step.keys.subtracting(stepKeys) == [] && steps.contains(step["do"]?.text ?? ""), "\(story.name)") }
      // What is not asked has a reason, and each story asks something.
      if story.all["say"] == nil || story.all["counts"] == nil { #expect(story.all["leftOut"]?.text?.isEmpty == false, "\(story.name)") }
      if let say = story.all["say"] { #expect(says.values.contains(say.text!) || say.text == "sent_no_answer", "\(story.name)") }
      #expect(!story.all.keys.isDisjoint(with: ["say", "asks", "sends"]), "\(story.name)")
      if let without = story.all["notWithout"] { #expect(hasNot.contains(without["has"]?.text ?? "") && without["why"]?.text?.isEmpty == false, "\(story.name)") }
    }
  }

  @Test(arguments: Story.list) func this_phone_gives_the_answer_of(_ story: Story) async throws {
    let phone = StoryPhone(), played = Played(phone, story.all, says)
    do { try await played.run() } catch { Issue.record("\(error)") }
    await phone.clear()
  }

  @MainActor private final class Played {
    let own: StoryPhone, story: JSON, says: [Status.Name: String], typed: Vals
    var id = ""
    /// The shop has another form by now than this app.
    var oldForm = false
    init(_ own: StoryPhone, _ story: JSON, _ says: [Status.Name: String]) { (self.own, self.story, self.says, typed) = (own, story, says, story["words"]!.vals!) }
    var form: FormModel { own.form }
    var station: Station { own.station }
    var filled: Vals { form.values.filter { !$0.value.isEmpty } }
    /// The number of the entry in the place of its name.
    func real(_ value: JSON) throws -> [String: JSON] {
      let text = String(decoding: try Contract.write(value), as: UTF8.self).replacing("id:J", with: id)
      return try JSONDecoder().decode([String: JSON].self, from: Data(text.utf8))
    }

    func run() async throws {
      try await own.open()
      let steps = story["steps"]!.list!
      if let reason = story["notWithout"] { return try await without(steps, reason) }
      for (n, step) in steps.enumerated() {
        do { try await play(step) } catch { throw StoryError("step \(n + 1), \(step["do"]!.text!): \(error)") }
      }
      try await judge()
    }

    /// This phone has no such entry. So the reason in the file is proved as far as the entry is there, and it is printed.
    func without(_ steps: [JSON], _ reason: JSON) async throws {
      for step in steps.prefix(while: { $0["do"]?.text != "join" }) { try await play(step) }
      let form = form
      await own.does { await form.invite("s" + newNumber()) }
      #expect(form.invited?.leaving.stake.never == 1, "it asks first, with the number of what goes")
      await own.does { await form.accept() }
      #expect(station.joined && station.mine.isEmpty, "the entries of the shop before are gone")
      print("STORY not on this phone: \(story["name"]!.text!). \(reason["why"]!.text!)")
    }

    func type(_ values: Vals) async {
      for field in form.fields { if let value = values[field.key] { form.change(field, to: value) } }
      await own.quiet()
    }
    func save() async { await own.does { [form] in await form.save() } }
    func look() async { await own.does { [form, id] in await form.show(id) } }
    func take() async throws {
      if form.shown != id { await look() }
      form.changeIt()
      await own.quiet()
      if form.shown != nil { throw StoryError("its words did not come into the form") }
    }

    func play(_ step: JSON) async throws {
      switch step["do"]!.text! {
      case "save":
        await type(typed)
        await save()
        guard let shown = form.shown, let entry = form.entry else { throw StoryError("it was not taken, \(form.ask ?? "") \(String(describing: form.trouble))") }
        id = shown
        #expect(entry.send == story["send"]!.vals!, "what has to go out")
      case "send": try await own.send(.object(real(step["hears"]!)))
      case "send_starts": try await own.sendStarts()
      case "send_ends": try await own.sendEnds(.object(real(step["hears"]!)))
      case "read":
        if try await !own.read(.object(real(step["hears"]!))) { print("STORY read not asked on this phone: \(story["name"]!.text!). The picture of the shop had told it the same.") }
      case "read_starts": try await own.readStarts(id)
      case "read_ends":
        let question = if case .number(let n)? = step["question"] { Int(n) } else { 1 }
        try await own.readEnds(.object(real(step["hears"]!)), question)
      case "snapshot":
        var event = try real(step)
        event["do"] = nil
        if event["rightsVersion"] == nil { event["rightsVersion"] = .number(1) }
        (event["t"], event["power"], event["paused"]) = (.text("snapshot"), .text("on"), .bool(false))
        try await own.machine(event, other: false)
      case "noise": try await own.noise(step["text"]!.text!)
      case "event":
        if let shop = step["shop"], shop.text != "other" { throw StoryError("A shop that this runner does not know: \(shop)") }
        var event = try real(step["job"]!)
        (event["t"], event["seq"], event["headRev"]) = (.text("job"), step["seq"], step["headRev"])
        try await own.machine(event, other: step["shop"] != nil)
      case "shop_ends": try await own.end()
      case "close": await own.close()
      case "open": try await own.open()
      case "offline": await own.online(false)
      case "online": await own.online(true)
      case "look": await look()
      // The form stands in the app, and nobody can send it another one. So this phone does not know that the box may be hidden.
      case "form": oldForm = true; print("STORY with the form that stands in the app: \(story["name"]!.text!). It says unsure, and never saved.")
      case "back": form.another(); await own.quiet()
      case "take": try await take()
      case "clear": await type(form.values.mapValues { _ in "" })
      case "type": await type(step["words"]?.vals ?? typed)
      case "try_again":
        // The button of the answer, as AnswerView shows it. The next tap comes before anything was heard.
        let said = station.said(id), form = form
        if said.status.name == .set_aside { Task { await form.tryAgain() } } else if said.asks { Task { await form.ask() } } else { throw StoryError("there is no such button, \(said.status.name)") }
      case let other: throw StoryError("A step that this runner does not know: \(other)")
      }
    }

    private static let savedOnce = ["two contents under one version", "an entry that was taken back, and its receipt does not fit",
                                  "taken back without a receipt that fits", "taken back with a damaged receipt"]

    func judge() async throws {
      await own.quiet()
      if let right = oldForm ? "unsure" : story["say"]?.text {
        #expect(station.mine.contains { $0.id == id }, "the entry is in the list")
        let said = station.said(id)
        let say = Words.say(said, .sccv).title == Words.checkArrived ? "sent_no_answer" : says[said.status.name] ?? said.status.name.rawValue
        #expect(say == right)
        // The list and the lock screen know nothing of a saved entry when the form does not.
        // After a picture that was dropped it is the Saved that was known before, with its time.
        #expect((station.job(id)?.state == .saved || right == "saved" && said.known?.state == .saved) == (right == "saved"), "the list")
        if right == "saved" { #expect(own.news.last.map { TypingState($0).shown } == .saved, "the lock screen") }
        // It was Saved once in these, and the lock screen said so. Its last word may not be that one.
        else if story["name"]!.text!.hasPrefix("saved, and then") || Self.savedOnce.contains(where: story["name"]!.text!.hasPrefix), right != "checking_again" { #expect(own.news.last?.state != .saved, "the lock screen") }
        else if right != "undone", right != "checking_again" { #expect(!own.news.contains { $0.state == .saved }, "the lock screen") }
      }
      if let c = story["counts"] { #expect(try await station.atStake() == Stake(never: c["never"]!.number!, unknown: c["unknown"]!.number!, refused: c["refused"]!.number!), "it counts") }
      if let sends = story["sends"]?.number { #expect(own.sent.count == sends, "it went out so often") }
      if let words = story["form"]?.vals { #expect(filled == words, "in the form") }
      for one in own.sent { #expect(one == story["send"]!.vals!, "what went out") }
      if let asks = story["asks"]?.bool {
        if form.shown != nil || filled.isEmpty { try await take() }
        #expect(filled == typed, "the words are in the form")
        await save()
        // It asks, or it takes the entry. Anything else is no answer to this question.
        #expect([form.doubt, form.shown != nil] == [asks, !asks], "it asks first, or takes it")
      }
    }
  }
}
