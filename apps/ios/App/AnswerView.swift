import Kit
import SwiftUI

/// The foot of the sheet after Save. One fact and one next step.
struct AnswerView: View {
  let entry: Entry, station: Station, form: FormModel
  /// Lives in the sheet: this view is made anew when the letters grow, and an open receipt must stay open.
  @Binding var proof: Bool
  @State private var question = Question()
  /// The entry of which the person is asked whether it may go.
  @State private var throwing: String?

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
    let said = station.said(entry.id), saying = Words.say(said, form.program), tone = said.tone
    VStack(alignment: .leading, spacing: 14) {
      if said.status.name == .typing {
        VStack(alignment: .leading, spacing: 10) {
          Bubble(text: saying.title, news: station.boxNow?.key).padding(.leading, 12)
          if let more = saying.more { Text(more).font(.subheadline).foregroundStyle(Paint.muted) }
        }
      } else { fact(said, saying, tone) }
      if let trouble = form.trouble { Trouble(trouble: trouble) }
      if let theirs = form.theirs { compare(theirs) } else if let preview = form.preview { undo(preview) } else if form.preparing || form.takingBack { moment } else { steps(said) }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.horizontal, 20).padding(.top, 16).padding(.bottom, 12)
    .background { Rectangle().fill(tone.sheet).ignoresSafeArea(edges: .bottom) }
    .overlay(alignment: .top) { if tone == .plain { Rectangle().fill(Paint.line).frame(height: 1) } }
    .accessibilityElement(children: .contain).accessibilityIdentifier("answer-" + said.status.name.rawValue)
    .onChange(of: form.preparing) { if form.preparing { AccessibilityNotification.Announcement(Words.moment).post() } }
    .asks(question, asked)
    .alert(Words.twiceAsk, isPresented: Binding(get: { form.mayDouble }, set: { form.mayDouble = $0 })) {
      Button(Words.buttonKeep, role: .cancel) {}
      Button(Words.buttonTwice, role: .destructive) { Task { await form.typeTwice(entry.id) } }.disabled(!ripe).accessibilityIdentifier("twice")
    } message: { Text(Words.twiceHint) }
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
    if said.status.name == .saved, let receipt = station.receipt(entry.id), ReceiptChecks(receipt, form.form).tells {
      Button { proof = true } label: { Text(Words.receipt) }.buttonStyle(QuietButton(wide: false)).accessibilityIdentifier("checks").padding(.vertical, -8)
    }
    if entry.noted != nil, said.status.name == .unsure { Text(Words.noted).font(.subheadline).foregroundStyle(Paint.text) }
  }
  private func mark(_ symbol: String, _ tone: Tone, _ ink: Tint? = nil) -> some View {
    Image(systemName: symbol).font(.title.bold()).foregroundStyle(ink ?? tone.ink).accessibilityHidden(true)
  }

  @ViewBuilder private func steps(_ said: Said) -> some View {
    // The shop did not answer, and the person need not wait for the next time by itself.
    if said.silent, said.asks, said.status.name != .unsure { main(Words.buttonRetry) { Task { await form.ask() } } }
    if said.over, ![.saved, .undone, .read_back].contains(said.status.name) { left(said) } else { running(said) }
  }
  /// An entry of a shop that is over for this phone. Nobody can be asked about it, so there is nothing to try again and no screen to look at. Its
  /// words can go into the next shop, and the person can delete it. A record of that shop cannot be changed any more.
  @ViewBuilder private func left(_ said: Said) -> some View {
    let name = said.status.name, open = [.unsure, .set_aside].contains(name)
    if throwing == entry.id {
      Text(name == .dropped ? Words.inviteLose(count: 1) : [.refused, .conflict].contains(name) ? Words.goesRefused(count: 1) : Words.goesUnknown(count: 1))
        .font(.subheadline).foregroundStyle(Paint.text).fixedSize(horizontal: false, vertical: true)
      pair((Words.buttonKeep, { throwing = nil }), (Words.buttonThrowAway, { Task { await form.throwAway() } }), mainLast: false, ready: ripe)
    } else {
      if station.link == .ended, open || name == .dropped { main(Words.openShop) { Task { await form.openShop() } } }
      if entry.kind == .add, open { second(Words.buttonNewShop) { form.changeIt() } }
      else if entry.kind == .add, [.refused, .dropped].contains(name) { second(Words.buttonChange) { form.changeIt() } }
      else { second(Words.buttonAnother) { form.another() } }
      Button(Words.buttonThrowAway) { throwing = entry.id }.buttonStyle(QuietButton()).padding(.vertical, -6).accessibilityIdentifier("throw away")
    }
  }
  @ViewBuilder private func running(_ said: Said) -> some View {
    switch said.status.name {
    case .typing: EmptyView()
    case .refused: if entry.mayChange { main(Words.buttonChange) { form.changeIt() } } else { main(Words.buttonAnother) { form.another() } }
    case .dropped:
      if entry.mayChange { second(Words.buttonChange) { form.changeIt() } } else { second(Words.buttonAnother) { form.another() } }
    case .set_aside: if entry.mayChange { main(Words.buttonRetry) { Task { await form.tryAgain() } }.disabled(!ripe) } else { main(Words.buttonAnother) { form.another() } }
    case .conflict where entry.row == nil: main(Words.buttonAnother) { form.another() }
    case .conflict: pair((Words.buttonTheirs, { form.another() }), (Words.buttonMine, { Task { await form.askMine() } }), mainLast: true)
    // The same number asks again. A new one could type the entry twice.
    case .unsure where said.asks: pair((Words.buttonAnother, { form.another() }), (Words.buttonRetry, { Task { await form.ask() } }), mainLast: true)
    case .unsure:
      if entry.noted == nil { pair((Words.buttonMissing, { note(.missing) }), (Words.buttonThere, { note(.there) }), mainLast: false) }
      else if entry.noted == .missing, entry.mayChange { pair((Words.buttonAnother, { form.another() }), (Words.buttonRetry, { Task { await form.tryAgain() } }), mainLast: true, ready: ripe) }
      else { main(Words.buttonAnother) { form.another() } }
    case .saved:
      main(Words.buttonAnother) { form.another() }
      if form.mayUndo { Button(Words.buttonUndo) { Task { await form.askUndo() } }.buttonStyle(QuietButton()).padding(.vertical, -6) }
    case .undone, .read_back: main(Words.buttonAnother) { form.another() }
    default: second(Words.buttonAnother) { form.another() }
    }
  }
  private func note(_ noted: Entry.Noted) { Task { await form.note(noted) } }

  /// A machine finds out what would go. The person can say no at once, and no more after the yes went out.
  @ViewBuilder private var moment: some View {
    Text(Words.moment).font(.headline).foregroundStyle(Paint.text).accessibilityIdentifier("moment")
    if form.preparing { second(Words.buttonKeep) { form.keepIt() } }
  }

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
    pair((Words.buttonTheirs, { form.another() }), (Words.buttonMine, { Task { await form.keepMine(over: theirs) } }), mainLast: true, ready: ripe)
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
    pair((Words.buttonKeep, { form.keepIt() }), (Words.buttonUndo, { Task { await form.undo(preview) } }), mainLast: false, ready: ripe)
  }

  private func main(_ label: String, _ run: @escaping () -> Void) -> some View { Button(label, action: run).buttonStyle(MainButton()).accessibilityIdentifier(label == Words.buttonAnother ? "another" : "") }
  private func second(_ label: String, _ run: @escaping () -> Void) -> some View { Button(label, action: run).buttonStyle(SecondButton()).accessibilityIdentifier(label == Words.buttonAnother ? "another" : "") }
  /// ready = the second one may be tapped already. The first one never changes anything.
  @ViewBuilder private func pair(_ a: (String, () -> Void), _ b: (String, () -> Void), mainLast: Bool, ready: Bool = true) -> some View {
    ViewThatFits(in: .horizontal) {
      HStack(spacing: 10) { second(a.0, a.1); Group { if mainLast { main(b.0, b.1) } else { second(b.0, b.1) } }.disabled(!ready) }
      VStack(spacing: 10) { second(a.0, a.1); Group { if mainLast { main(b.0, b.1) } else { second(b.0, b.1) } }.disabled(!ready) }
    }
  }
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
