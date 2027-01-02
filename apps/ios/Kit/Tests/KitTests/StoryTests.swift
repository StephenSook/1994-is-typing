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
  private let stories = 171
  private let keys: Set = ["name", "about", "words", "send", "steps", "say", "counts", "asks", "sends", "lines", "questions", "atOnce", "at", "values", "records", "tryAgain", "form", "leftOut", "notWithout"]
  private let stepKeys: Set = ["do", "hears", "seq", "headRev", "eventNo", "rightsVersion", "jobs", "job", "shop", "words", "text", "hiddenFor", "question", "seconds", "line", "entry"]
  private let steps: Set = ["save", "list", "undo", "here", "find_starts", "find_ends", "wait", "breaks", "send", "send_starts", "send_ends", "read", "read_starts", "read_ends", "snapshot", "event", "noise", "shop_ends", "join", "close", "open", "offline", "online", "look", "back", "take", "clear", "type", "try_again", "form"]
  /// What a story can need that not every client has. This app asks before it leaves a shop, and then the entries of that shop go.
  private let hasNot: Set = ["old_shops"]
  /// Every word that the file has about an entry.
  private let words: Set = ["waiting_here", "sent_no_answer", "in_line", "typing", "checking", "saved", "saved_at", "undone_at", "checking_again", "refused", "dropped", "unsure", "set_aside", "undone"]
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
      if let say = story.all["say"] { #expect(words.contains(say.text!), "\(story.name)") }
      #expect(!story.all.keys.isDisjoint(with: ["say", "asks", "sends", "lines", "values"]), "\(story.name)")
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
    /// The entries of the story, the first one first.
    var ids: [String] = []
    var id: String { ids.first ?? "" }
    /// The shop has another form by now than this app.
    var oldForm = false
    /// The entry was on the screen when the app was closed.
    var shownBefore = false
    init(_ own: StoryPhone, _ story: JSON, _ says: [Status.Name: String]) { (self.own, self.story, self.says, typed) = (own, story, says, story["words"]!.vals!) }
    var form: FormModel { own.form }
    var station: Station { own.station }
    var filled: Vals { form.values.filter { !$0.value.isEmpty } }
    /// The number of the entry in the place of its name.
    func real(_ value: JSON) throws -> [String: JSON] {
      var text = String(decoding: try Contract.write(value), as: UTF8.self)
      for (n, id) in ids.enumerated().reversed() { text = text.replacing(n == 0 ? "id:J" : "id:J\(n + 1)", with: id) }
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
      if ["save", "look", "back", "take"].contains(step["do"]?.text ?? "") { for id in ids { station.shows(row: id, false) } }
      // The stories name no question of a client. This app asks whether it may be typed twice before a forgotten entry goes, and the person wants it.
      if step["do"]!.text!.hasPrefix("send"), form.mayDouble, let id = form.shown { await own.does { [form] in await form.typeTwice(id) } }
      switch step["do"]!.text! {
      case "save":
        if let entry = step["entry"]?.number {
          if entry != ids.count + 1 { throw StoryError("entry \(entry) after \(ids.count)") }
          form.another()
          await own.quiet()
        }
        await type(typed)
        await save()
        guard let shown = form.shown, let entry = form.entry else { throw StoryError("it was not taken, \(form.ask ?? "") \(String(describing: form.trouble))") }
        ids.append(shown)
        #expect(entry.send == story["send"]!.vals!, "what has to go out")
      // Every row of the list is on the screen, until the person goes on to another page.
      case "list":
        form.another()
        await own.quiet()
        #expect(ids.allSatisfy { id in station.mine.contains { $0.id == id } }, "all of them are in the list")
        for id in ids { station.shows(row: id, true) }
        await own.quiet()
      case "send": try await own.send(.object(real(step["hears"]!)))
      case "send_starts": try await own.sendStarts()
      case "send_ends": try await own.sendEnds(.object(real(step["hears"]!)))
      case "read":
        try await own.read(.object(real(step["hears"]!)))
      case "read_starts": try await own.readStarts()
      case "read_ends":
        let question = if case .number(let n)? = step["question"] { Int(n) } else { 1 }
        try await own.readEnds(.object(real(step["hears"]!)), question)
      case "snapshot":
        var event = try real(step)
        (event["do"], event["line"]) = (nil, nil)
        if event["rightsVersion"] == nil { event["rightsVersion"] = .number(1) }
        (event["t"], event["power"], event["paused"]) = (.text("snapshot"), .text("on"), .bool(false))
        try await own.machine(event, other: false, line: step["line"]?.number)
      case "noise": try await own.noise(step["text"]!.text!)
      case "event":
        if let shop = step["shop"], shop.text != "other" { throw StoryError("A shop that this runner does not know: \(shop)") }
        var event = try real(step["job"]!)
        (event["t"], event["seq"], event["headRev"]) = (.text("job"), step["seq"], step["headRev"])
        try await own.machine(event, other: step["shop"] != nil, line: step["line"]?.number)
      case "here": try await own.machine(["t": .text("here"), "seq": step["seq"]!], other: false, line: step["line"]?.number)
      case "wait": await own.wait(step["seconds"]!.number!)
      case "breaks": try await own.breaks()
      case "find_starts": try await own.findStarts()
      case "find_ends": try await own.answer("find_records", step["hears"]!)
      case "undo":
        if form.shown != id { await look() }
        if !form.mayUndo { throw StoryError("there is no such button, \(station.said(id).status.name)") }
        await own.does { [form] in await form.askUndo() }
        try await own.answer("preview_undo", step["hears"]!)
      case "shop_ends": try await own.end()
      case "close":
        shownBefore = form.shown == id
        await own.close()
      // The entry that was on the screen is looked at again. Nobody asks about one that nobody sees.
      case "open":
        try await own.open()
        if shownBefore { await look() }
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

    func judge() async throws {
      await own.quiet()
      if let right = oldForm ? "unsure" : story["say"]?.text {
        #expect(station.mine.contains { $0.id == id }, "the entry is in the list")
        let said = station.said(id)
        let say = switch (said.status.name, said.known) {
        case (.saved, .some): "saved_at"
        case (.undone, .some): "undone_at"
        default: Words.say(said, .sccv).title == Words.checkArrived ? "sent_no_answer" : says[said.status.name] ?? said.status.name.rawValue
        }
        #expect(say == right, "\(say)")
        // The history and the lock screen say the same.
        #expect((station.state(id) == .saved) == ["saved", "saved_at"].contains(right), "the history")
        if let last = own.news.last(where: { $0.id == id }) {
          #expect((last.shown == .saved) == ["saved", "saved_at"].contains(right) && (last.shown == .undone) == ["undone", "undone_at"].contains(right), "the lock screen")
          #expect(last.time == nil || last.time == said.known?.at || said.known == nil, "the time on the lock screen")
        } else { #expect(!right.hasPrefix("saved") && !right.hasPrefix("undone"), "the lock screen") }
      }
      if let c = story["counts"] { #expect(try await station.atStake() == Stake(never: c["never"]!.number!, unknown: c["unknown"]!.number!, refused: c["refused"]!.number!), "it counts") }
      if let sends = story["sends"]?.number { #expect(own.sent.count == sends, "it went out so often") }
      if let at = story["at"]?.number { #expect(own.questions.count >= at && station.said(id).known?.at == own.questions[at - 1], "the time of its proof") }
      if let values = story["values"]?.bool { #expect(station.mayShow == values, "the shop's values") }
      if let records = story["records"]?.number { #expect(own.records == records, "the records of the search") }
      if let again = story["tryAgain"]?.bool { #expect(station.said(id).asks == again, "the shop does not answer, try again") }
      if let atOnce = story["atOnce"]?.number { #expect(own.atOnce == atOnce, "questions at one time") }
      if let questions = story["questions"]?.number { #expect(own.questions.count == questions, "it asked about a number so often: \(own.questions.count)") }
      if let lines = story["lines"]?.number { #expect(own.lines == lines, "it opened a live line so often: \(own.lines)") }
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
