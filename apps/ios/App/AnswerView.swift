import Kit
import SwiftUI

/// One button of an answer. key = what a tap does, if the words alone do not tell it.
struct Way {
  let label: String
  var main = false, ready = true, key = "", id = ""
  let go: () -> Void
}
/// The ways on from an answer. steps: the lowest one first, so that one more comes above and moves nothing. nil keeps a place empty.
struct Ways { var steps: [Way?] = [], start: Way?, end: Way? }

/// The answer after Save: one fact and one next step. Its words grow and shrink by themselves while the person looks. So the buttons stand under
/// them at the foot of the screen, each in a place of its own, and nothing that comes by itself moves one of them.
struct AnswerView: View {
  /// With very large letters the words are a part of the page that scrolls, and the buttons stay at the foot.
  enum Part { case all, words, steps }
  let entry: Entry, station: Station, form: FormModel
  var part = Part.all
  /// Both live in the sheet: this view is made anew when the letters grow, and what is open must stay open.
  @Binding var proof: Bool
  /// The entry of which the person is asked whether it may go.
  @Binding var throwing: String?
  @State private var question = Question()

  /// The question that stands here, if an answer to it can type something again or put it back.
  private var asked: String? {
    let status = station.said(entry.id).status.name
    if form.mayDouble { return "twice \(entry.id)" }
    if let theirs = form.theirs { return "mine \(entry.id) \(theirs.hash)" }
    if let preview = form.preview { return "undo \(preview.previewId)" }
    if throwing == entry.id, station.said(entry.id).over { return "throw \(entry.id)" }
    return status == .set_aside || status == .unsure && entry.noted == .missing ? "again \(entry.id) \(status.rawValue)" : nil
  }
  private var ripe: Bool { question.ripe(asked) }

  var body: some View {
    let said = station.said(entry.id), tone = said.tone
    VStack(alignment: .leading, spacing: 12) {
      if part != .steps { words(said, tone).padding(.horizontal, 20) }
      if part != .words { StepsView(ways: ways(said)).padding(.horizontal, 20) }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.top, part == .steps ? 10 : 16).padding(.bottom, part == .words ? 12 : 4)
    .background { Rectangle().fill(tone.sheet).ignoresSafeArea(edges: .bottom) }
    .overlay(alignment: .top) { if tone == .plain { Rectangle().fill(Paint.line).frame(height: 1) } }
    .accessibilityElement(children: .contain).accessibilityIdentifier(part == .steps ? "steps" : "answer-" + said.status.name.rawValue)
    .onChange(of: form.preparing) { if form.preparing, part != .words { AccessibilityNotification.Announcement(Words.moment).post() } }
    .asks(question, asked)
    .alert(Words.twiceAsk, isPresented: Binding(get: { part != .words && form.mayDouble }, set: { form.mayDouble = $0 })) {
      Button(Words.buttonKeep, role: .cancel) {}
      Button(Words.buttonTwice, role: .destructive) { Task { await form.typeTwice(entry.id) } }.disabled(!ripe).accessibilityIdentifier("twice")
    } message: { Text(Words.twiceHint) }
  }

  private func words(_ said: Said, _ tone: Tone) -> some View {
    let saying = Words.say(said, form.program)
    return VStack(alignment: .leading, spacing: 14) {
      if said.status.name == .typing {
        VStack(alignment: .leading, spacing: 10) {
          Bubble(text: saying.title, news: station.boxNow?.key).padding(.leading, 12)
          if let more = saying.more { Text(more).font(.subheadline).foregroundStyle(Paint.muted) }
        }
      } else { fact(said, saying, tone) }
      if let trouble = form.trouble { Trouble(trouble: trouble) }
      if let theirs = form.theirs { compare(theirs) } else if let preview = form.preview { undo(preview) }
      else if form.preparing || form.takingBack { Text(Words.moment).font(.headline).foregroundStyle(Paint.text).accessibilityIdentifier("moment") }
      else if throwing == entry.id, isLeft(said) {
        let name = said.status.name
        Text(name == .dropped ? Words.inviteLose(count: 1) : [.refused, .conflict].contains(name) ? Words.goesRefused(count: 1) : Words.goesUnknown(count: 1))
          .font(.subheadline).foregroundStyle(Paint.text).fixedSize(horizontal: false, vertical: true)
      }
    }
  }

  @ViewBuilder private func fact(_ said: Said, _ saying: Saying, _ tone: Tone) -> some View {
    HStack(alignment: .center, spacing: 14) {
      switch said.status.name {
      case .waiting: if let place = said.status.position, place > 1 { Slips(ahead: place - 1) }
      case .waiting_on_phone, .offline: mark(station.phone.offline ? "wifi.slash" : "tray.and.arrow.up", tone)
      case .refused, .dropped: mark("xmark", tone)
      case .saved, .read_back: mark("checkmark", .good, Paint.good)
      default: EmptyView()
      }
      VStack(alignment: .leading, spacing: 3) {
        Text(saying.title).font(.title2.bold()).foregroundStyle(tone.ink)
        if let more = saying.more { Text(more).font(.subheadline).foregroundStyle(tone == .plain ? Paint.muted : Paint.text) }
        if said.status.name == .waiting_on_phone { BatteryLine() }
        // Nobody can be asked now. So this is what was known, with its time. The line to the old computer speaks for itself.
        if let known = said.known, [.saved, .undone].contains(said.status.name) {
          Text(known.at.told()).font(.subheadline).foregroundStyle(Paint.text)
          Text(station.phone.offline ? Words.offline : Words.why(station, stood: true) ?? Words.refreshing).font(.subheadline).foregroundStyle(Paint.muted).accessibilityIdentifier("line")
        } else if station.phone.offline, [.saved, .undone].contains(said.status.name) {
          Text(Words.offline).font(.subheadline).foregroundStyle(Paint.muted).accessibilityIdentifier("line")
        } else if let known = said.known {
          Text("\(Words.title(known, form.program)), \(known.at.told())").font(.subheadline).foregroundStyle(Paint.muted)
        }
      }
      .fixedSize(horizontal: false, vertical: true)
    }
    .accessibilityElement(children: .combine)
    if said.status.name == .checking { Reading() }
    // The old program's own words, as it said them. A code of ours is not for the person.
    if said.status.name == .refused, let reason = station.reason(entry.id), reason.wholeMatch(of: /[a-z0-9_]+/) == nil {
      PixelText(reason, Paint.oldWhite, size: reason.count > 22 ? 8 : 10).padding(.horizontal, 12).padding(.vertical, 9).background(Paint.oldBlack)
        .accessibilityElement(children: .combine)
    }
    if entry.noted != nil, said.status.name == .unsure { Text(Words.noted).font(.subheadline).foregroundStyle(Paint.text) }
  }
  private func mark(_ symbol: String, _ tone: Tone, _ ink: Tint? = nil) -> some View {
    Image(systemName: symbol).font(.title.bold()).foregroundStyle(ink ?? tone.ink).accessibilityHidden(true)
  }

  private func way(_ label: String, main: Bool = false, ready: Bool = true, key: String = "", _ go: @escaping () -> Void) -> Way { Way(label: label, main: main, ready: ready, key: key, go: go) }
  private func another(main: Bool = false) -> Way { Way(label: Words.buttonAnother, main: main, id: "another") { form.another() } }

  private func ways(_ said: Said) -> Ways {
    if let theirs = form.theirs {
      return Ways(steps: [way(Words.buttonTheirs) { form.another() }, way(Words.buttonMine, main: true, ready: ripe, key: theirs.hash) { Task { await form.keepMine(over: theirs) } }])
    }
    // A machine finds out what would go. The person can say no at once, and no more after the yes went out.
    let keep = way(Words.buttonKeep) { form.keepIt() }
    if let preview = form.preview { return Ways(steps: [keep, way(Words.buttonUndo, ready: ripe, key: preview.previewId) { Task { await form.undo(preview) } }]) }
    if form.preparing || form.takingBack { return Ways(steps: form.preparing ? [keep] : []) }
    var ways = isLeft(said) ? left(said) : running(said)
    if said.status.name == .saved, let receipt = station.receipt(entry.id), ReceiptChecks(receipt, form.form).tells { ways.start = Way(label: Words.receipt, id: "checks") { proof = true } }
    // The shop did not answer, and the person need not wait for the next time by itself.
    if said.silent, said.asks, said.status.name != .unsure { ways.steps.append(way(Words.buttonRetry, main: true, key: "ask") { Task { await form.ask() } }) }
    return ways
  }
  private func isLeft(_ said: Said) -> Bool { said.over && ![.saved, .undone, .read_back].contains(said.status.name) }
  /// An entry of a shop that is over for this phone. Nobody can be asked about it, so there is nothing to try again and no screen to look at. Its
  /// words can go into the next shop, and the person can delete it. A record of that shop cannot be changed any more.
  private func left(_ said: Said) -> Ways {
    let name = said.status.name, open = [.unsure, .set_aside].contains(name)
    if throwing == entry.id {
      return Ways(steps: [way(Words.buttonKeep) { throwing = nil }, way(Words.buttonThrowAway, ready: ripe) { Task { await form.throwAway() } }])
    }
    let first = entry.kind == .add && open ? way(Words.buttonNewShop) { form.changeIt() }
      : entry.kind == .add && [.refused, .dropped].contains(name) ? way(Words.buttonChange) { form.changeIt() } : another()
    return Ways(steps: [first, station.link == .ended && (open || name == .dropped) ? way(Words.openShop, main: true) { Task { await form.openShop() } } : nil],
                end: Way(label: Words.buttonThrowAway, id: "throw away") { throwing = entry.id })
  }
  private func running(_ said: Said) -> Ways {
    let change = way(Words.buttonChange, main: said.status.name == .refused) { form.changeIt() }
    // It types once more, so it waits until the person could read what stands here.
    let again = way(Words.buttonRetry, main: true, ready: ripe, key: "again") { Task { await form.tryAgain() } }
    switch said.status.name {
    case .typing: return Ways(steps: [nil])
    case .refused, .dropped: return Ways(steps: [entry.mayChange ? change : another(main: said.status.name == .refused)])
    case .set_aside: return Ways(steps: entry.mayChange ? [another(), again] : [another(main: true)])
    case .conflict where entry.row != nil: return Ways(steps: [way(Words.buttonTheirs) { form.another() }, way(Words.buttonMine, main: true, key: "ask") { Task { await form.askMine() } }])
    // The same number asks again. A new one could type the entry twice.
    case .unsure where said.asks: return Ways(steps: [another(), way(Words.buttonRetry, main: true, key: "ask") { Task { await form.ask() } }])
    case .unsure where entry.noted == nil: return Ways(steps: [way(Words.buttonMissing) { note(.missing) }, way(Words.buttonThere) { note(.there) }])
    case .unsure where entry.noted == .missing && entry.mayChange: return Ways(steps: [another(), again])
    case .saved: return Ways(steps: [another(main: true)], end: form.mayUndo ? way(Words.buttonUndo) { Task { await form.askUndo() } } : nil)
    case .unsure, .conflict, .undone, .read_back: return Ways(steps: [another(main: true)])
    default: return Ways(steps: [another()])
    }
  }
  private func note(_ noted: Entry.Noted) { Task { await form.note(noted) } }

  /// What the other person wrote beside what this one wrote. Only then can the person say that theirs counts.
  @ViewBuilder private func compare(_ theirs: RecordRow) -> some View {
    VStack(alignment: .leading, spacing: 10) {
      ForEach(form.compared(theirs)) { box in
        VStack(alignment: .leading, spacing: 2) {
          Text(Words.label(box.field)).font(.subheadline.weight(.semibold)).foregroundStyle(Paint.text)
          side(Words.found, box.theirs)
          if let mine = box.mine { side(Words.yours, mine) }
        }
        .accessibilityElement(children: .combine).accessibilityIdentifier("both-" + box.id)
      }
    }
  }
  private func side(_ label: String, _ text: String) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 12) {
      Text(label).foregroundStyle(Paint.muted)
      Spacer(minLength: 0)
      Text(text.isEmpty ? "-" : text).foregroundStyle(Paint.text).multilineTextAlignment(.trailing)
    }
    .font(.subheadline).fixedSize(horizontal: false, vertical: true)
  }

  /// First what would go, from the shop's own answer. Then the question.
  @ViewBuilder private func undo(_ preview: UndoPreview) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(Words.undoAsk).font(.headline).foregroundStyle(Paint.text)
      ForEach(preview.gone.indices, id: \.self) { i in
        Text(UndoPreview.words(preview.gone[i])).font(.subheadline).foregroundStyle(Paint.text)
      }
      if preview.laterJobs > 0 { Text(Words.undoLater(count: preview.laterJobs)).font(.subheadline).foregroundStyle(Paint.text) }
    }
  }

}

/// The place of every button is the same in every state. The words of all that can stand in a place keep it as high as the highest of them. Each
/// button is known by its words and by what it does: when another one takes its place, a finger that is still down was on a button that is gone,
/// and it does nothing.
struct StepsView: View {
  let ways: Ways
  @Environment(\.verticalSizeClass) private var height
  /// What can stand in the lowest place, and at the end of the quiet row.
  private let first = [Words.buttonAnother, Words.buttonChange, Words.buttonNewShop], last = [Words.buttonUndo, Words.buttonThrowAway]

  var body: some View {
    // A phone on its side has room beside a button and none over it.
    let across = height == .compact ? 2 : 1, rows = (ways.steps.count + across - 1) / across
    VStack(spacing: 0) {
      VStack(spacing: 10) {
        ForEach((0..<max(1, rows)).reversed(), id: \.self) { row in
          HStack(alignment: .bottom, spacing: 10) { ForEach(row * across..<(row + 1) * across, id: \.self) { place($0) } }
        }
      }
      // The row is kept also without a button in it, because one can come by itself.
      HStack(spacing: 10) {
        quiet(ways.start, [Words.receipt], .leading)
        quiet(ways.end, last, .trailing)
      }
      .frame(minHeight: 44)
    }
    // On a phone on its side the largest letters would leave no room for the words.
    .dynamicTypeSize(...(height == .compact ? DynamicTypeSize.accessibility2 : .accessibility5))
  }
  private func place(_ i: Int) -> some View {
    ZStack(alignment: .bottom) {
      if i == 0 { ForEach(first, id: \.self) { Button($0) {}.buttonStyle(MainButton()).keepsRoom() } } else { Color.clear.frame(height: 0) }
      if let way = ways.steps.indices.contains(i) ? ways.steps[i] : nil {
        Group {
          if way.main { Button(way.label, action: way.go).buttonStyle(MainButton()) } else { Button(way.label, action: way.go).buttonStyle(SecondButton()) }
        }
        .disabled(!way.ready).accessibilityIdentifier(way.id).id(way.label + way.key)
      }
    }
    .frame(maxWidth: .infinity)
  }
  private func quiet(_ way: Way?, _ all: [String], _ side: Alignment) -> some View {
    ZStack(alignment: side) {
      ForEach(all, id: \.self) { Button($0) {}.buttonStyle(QuietButton(wide: false)).keepsRoom() }
      if let way { Button(way.label, action: way.go).buttonStyle(QuietButton(wide: false)).accessibilityIdentifier(way.id).id(way.label) }
    }
    .frame(maxWidth: .infinity, alignment: side)
  }
}
private extension View {
  /// It keeps its room, and nobody sees, hears or touches it.
  func keepsRoom() -> some View { hidden().accessibilityHidden(true).allowsHitTesting(false) }
}

/// Shown only while the battery is low and nobody charges it. It follows the battery for as long as the answer is open.
private struct BatteryLine: View {
  @State private var low: Int?
  var body: some View {
    VStack { if let low { Text(Words.battery(count: low)).font(.subheadline.weight(.semibold)).foregroundStyle(Paint.warn) } }
      .onAppear {
        UIDevice.current.isBatteryMonitoringEnabled = true
        read()
      }
      .onDisappear { UIDevice.current.isBatteryMonitoringEnabled = false }
      .onReceive(NotificationCenter.default.publisher(for: UIDevice.batteryLevelDidChangeNotification)) { _ in read() }
      .onReceive(NotificationCenter.default.publisher(for: UIDevice.batteryStateDidChangeNotification)) { _ in read() }
  }
  private func read() { low = Start.shared.shop?.battery() }
}

/// What stands behind Saved: the checks that the receipt carries, and each box three times.
struct ProofView: View {
  let receipt: ReceiptView, entry: Entry, form: FormModel
  @Environment(\.dismiss) private var dismiss
  @Environment(\.dynamicTypeSize) private var letters
  var body: some View {
    let checks = ReceiptChecks(receipt, form.form), seen = form.seen(receipt), cards = ReceiptChecks(seen, form.form)
    NavigationStack {
      ScrollView {
        VStack(alignment: .leading, spacing: 14) {
          // Without its boxes the receipt cannot show these two.
          if checks.total > 0 {
            check(checks.screenRight, Words.checkScreen(shown: checks.shown, total: checks.seen) + (checks.hidden > 0 ? ". " + Words.hidden(count: checks.hidden) : ""))
            check(checks.fileRight, Words.checkFile(found: checks.found, total: checks.total))
          }
          if let right = checks.rowsRight { check(right, Words.checkRows) } else if checks.typed { Text(Words.uncounted).font(.subheadline).foregroundStyle(Paint.muted) }
          if checks.typed, cards.total > 0 {
            Text(Words.boxesMatch(found: cards.right, total: cards.total)).font(.headline).foregroundStyle(Paint.text).padding(.top, 4)
            ForEach(seen.fields, id: \.key) { card($0) }
          }
          if let page = form.site?.proof { Link(Words.howKnow, destination: page).buttonStyle(QuietButton(wide: false)).accessibilityIdentifier("how-know") }
        }
        // A receipt without boxes is narrow. The paper still goes from side to side.
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
      }
      .background(Paint.sheet)
      .navigationTitle(Words.receipt).navigationBarTitleDisplayMode(.inline)
      .toolbar { ToolbarItem(placement: .cancellationAction) { Button { dismiss() } label: { Label(Words.buttonClose, systemImage: "xmark") }.accessibilityIdentifier("close") } }
    }
    .presentationDetents([.medium, .large])
  }
  private func check(_ right: Bool, _ text: String) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 12) {
      Image(systemName: right ? "checkmark" : "xmark").font(.body.bold()).foregroundStyle(right ? Paint.good : Paint.stop).accessibilityLabel(right ? "" : Words.failed)
      Text(text).font(.body).foregroundStyle(Paint.text).fixedSize(horizontal: false, vertical: true)
    }
    .accessibilityElement(children: .combine)
  }
  private func card(_ box: ReceiptView.Line) -> some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(form.form.fields.first { $0.key == box.key }.map(Words.label) ?? box.key).font(.headline).foregroundStyle(Paint.text).fixedSize(horizontal: false, vertical: true)
      if entry.sent(box.key) { line(Words.sent, box.asked, old: false) }
      // What the old screen hides was not seen by anybody. So it says so, and shows no empty line.
      if box.notSeenOnScreen == true { name(Words.hidden(count: 1)) } else { line(Words.shown, box.shown, old: true) }
      line(Words.found, box.found, old: true)
    }
    .frame(maxWidth: .infinity, alignment: .leading).padding(16)
    .overlay { RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Paint.line) }
    .accessibilityElement(children: .combine)
  }
  private func line(_ label: String, _ text: String?, old: Bool) -> some View {
    let way = letters.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 12))
    return way {
      name(label)
      if !letters.isAccessibilitySize { Spacer(minLength: 0) }
      value(text, old)
    }
  }
  private func name(_ label: String) -> some View { Text(label).font(.subheadline).foregroundStyle(Paint.muted).fixedSize(horizontal: false, vertical: true) }
  @ViewBuilder private func value(_ text: String?, _ old: Bool) -> some View {
    if old { PixelText(text ?? "", Paint.text, size: 8) } else { Text(text ?? "").font(.subheadline.weight(.medium)).foregroundStyle(Paint.text).fixedSize(horizontal: false, vertical: true) }
  }
}
