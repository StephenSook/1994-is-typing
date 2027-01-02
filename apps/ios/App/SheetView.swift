import Kit
import SwiftUI

/// The form: a ruled sheet of paper. While 1994 types, the same sheet shows how far it is.
struct SheetView: View {
  @Bindable var station: Station
  @Bindable var form: FormModel
  let openScreen: () -> Void
  @FocusState private var box: String?
  @State private var more = false
  @State private var proof = false
  /// The entry of which the person is asked whether it may go.
  @State private var throwing: String?
  @Environment(\.verticalSizeClass) private var height
  private var entry: Entry? { form.entry }
  /// With very large letters and on a phone on its side there is no room for three parts at once. Then the old screen, the answer and the boxes are
  /// one long page, and only the buttons stay at the foot.
  @Environment(\.dynamicTypeSize) private var letters
  private var onePage: Bool { letters.isAccessibilitySize || height == .compact }
  /// The place of the old screen comes and goes only with something that the person did. So no picture pushes what a finger is on the way to.
  @State private var place: Bool
  /// The height that the line over Save had. Its place stays when the line goes by itself, so that the last boxes do not slip.
  @State private var kept: CGFloat = 0
  init(station: Station, form: FormModel, openScreen: @escaping () -> Void) {
    (self.station, self.form, self.openScreen) = (station, form, openScreen)
    _place = State(initialValue: station.awaitsScreen)
  }

  var body: some View {
    VStack(spacing: 0) {
      if !onePage { strip }
      ScrollViewReader { scroll in
        ScrollView {
          VStack(spacing: 0) {
            if onePage {
              strip
              if let entry { answer(entry, .words) }
            }
            header
            if let mark = station.joinedMark {
              Label(Words.inShop(shop: mark), systemImage: "person.2").font(.subheadline.weight(.medium)).foregroundStyle(Paint.muted)
                .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 20).padding(.bottom, 8).accessibilityIdentifier("in-shop")
            }
            if station.unasked > 0 { unasked }
            if let entry { sent(entry) } else { open }
          }
          .padding(.bottom, 24)
        }
        .scrollDismissesKeyboard(.interactively)
        .onChange(of: box) { _, key in if let key { withAnimation { scroll.scrollTo(key, anchor: .center) } } }
        .onChange(of: station.boxNow?.key) { _, key in if entry != nil, !onePage, let key { withAnimation { scroll.scrollTo(key, anchor: .center) } } }
      }
    }
    .safeAreaInset(edge: .bottom, spacing: 0) { if entry == nil, box != nil { keys } else { foot } }
    .onChange(of: form.asks) { reveal(form.ask) }
    .onChange(of: form.shown) { box = nil; more = false; proof = false; throwing = nil; kept = 0; place = station.awaitsScreen }
    .onChange(of: box) { place = station.awaitsScreen }
    .onChange(of: station.shop?.shopId) { place = station.awaitsScreen }
    // A shop that was over goes on only because the person opened it again.
    .onChange(of: station.link == .ended) { _, over in if !over { place = station.awaitsScreen } }
    .onChange(of: station.mayShow) { _, now in if !now { proof = false } }
    .sheet(isPresented: $proof) { if let entry, let receipt = station.receipt(entry.id) { ProofView(receipt: receipt, entry: entry, form: form) } }
    .sensoryFeedback(trigger: feeling) { _, now in now }
    .sensoryFeedback(.selection, trigger: matched)
    .onChange(of: entry.map { Words.say(station.said($0.id), form.program).title }) { _, title in
      if let title { AccessibilityNotification.Announcement(title).post() }
    }
  }

  // MARK: The top

  @ViewBuilder private var strip: some View {
    if place, box == nil, height != .compact {
      LiveStrip(screen: station.sees ? station.screen : nil, target: station.boxNow, form: form, open: openScreen)
    }
  }

  private var header: some View {
    HStack(alignment: .firstTextBaseline) {
      Text(form.row == nil && entry?.kind != .edit ? Words.name(form.form) : Words.editing).font(.title.bold()).foregroundStyle(Paint.text).accessibilityAddTraits(.isHeader)
        .fixedSize(horizontal: false, vertical: true)
      Spacer(minLength: 12)
      if entry == nil {
        if form.isEmpty { Button(Words.buttonExample) { form.useExample(); more = false }.buttonStyle(QuietButton(wide: false)).accessibilityIdentifier("example") }
        else if form.row != nil { Button(Words.buttonClose) { form.another() }.buttonStyle(QuietButton(wide: false)) }
      }
    }
    .padding(.horizontal, 20).padding(.top, 14).padding(.bottom, 8)
  }

  private var unasked: some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(Words.unasked(count: station.unasked)).font(.body.weight(.medium)).foregroundStyle(Paint.text)
      Button(Words.buttonNewShop) { Task { await form.run { try await station.sendUnasked() } } }.buttonStyle(QuietButton(wide: false))
    }
    .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 20).padding(.vertical, 12).background(Paint.warnSheet)
  }

  // MARK: The boxes

  private var seen: [Field] { form.seen(more) }
  @ViewBuilder private var open: some View {
    ForEach(seen, id: \.key) { InputRow(field: $0, form: form, box: $box, last: $0.key == seen.last?.key) { next(1) }.id($0.key) }
    if seen.count < form.fields.count { Button(Words.buttonMore) { withAnimation { more = true } }.buttonStyle(QuietButton()).padding(.top, 6).accessibilityIdentifier("more-boxes") }
  }
  @ViewBuilder private func sent(_ entry: Entry) -> some View {
    ForEach(form.fields.filter { entry.send[$0.key] != nil }, id: \.key) { SentRow(field: $0, entry: entry, station: station, form: form).id($0.key) }
  }

  private func next(_ step: Int) {
    let keys = seen.filter { $0.box.choices == nil }.map(\.key)
    guard let i = box.flatMap(keys.firstIndex) else { return }
    box = keys.indices.contains(i + step) ? keys[i + step] : nil
  }
  private func reveal(_ key: String?) {
    guard let key else { return }
    box = key
  }
  /// Lies on the keyboard. It is our own row and not a toolbar of the keyboard: with that one the system logs "Invalid frame dimension"
  /// each time a box is tapped.
  private var keys: some View {
    let list = seen.filter { $0.box.choices == nil }.map(\.key)
    return HStack(spacing: 20) {
      Button { next(-1) } label: { Image(systemName: "chevron.up").frame(minWidth: 44, minHeight: 44) }.disabled(box == list.first).accessibilityLabel(Words.previous)
      Button { next(1) } label: { Image(systemName: "chevron.down").frame(minWidth: 44, minHeight: 44) }.disabled(box == list.last).accessibilityLabel(Words.buttonNext)
      Spacer(minLength: 0)
      Button(Words.buttonSave) { save() }.fontWeight(.semibold).frame(minHeight: 44).accessibilityIdentifier("save")
    }
    .font(.body).tint(Paint.action).padding(.horizontal, 12).background(Paint.sheet)
    .overlay(alignment: .top) { Rectangle().fill(Paint.line).frame(height: 1) }
  }
  private func save() {
    // The keyboard goes at once, without its slide. The bar with Save goes at the same moment, and then the slide now and then never said that
    // it had ended: one layer of it stayed open for the system, although nothing moved any more.
    UIView.performWithoutAnimation { _ = UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil) }
    box = nil
    Task { await form.save() }
  }

  // MARK: The foot

  private func answer(_ entry: Entry, _ part: AnswerView.Part) -> some View { AnswerView(entry: entry, station: station, form: form, part: part, proof: $proof, throwing: $throwing) }
  @ViewBuilder private var foot: some View {
    if let entry { answer(entry, onePage ? .steps : .all) } else {
      VStack(spacing: 0) {
        ZStack(alignment: .bottom) {
          Color.clear.frame(height: kept)
          FootNote(station: station, form: form).padding(.bottom, 12)
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { if noteIsNews { kept = max(kept, $0) } }
        }
        Button(Words.buttonSave) { save() }.buttonStyle(MainButton()).accessibilityIdentifier("save")
      }
      .padding(.horizontal, 20).padding(.top, 10).padding(.bottom, 12).background(Paint.sheet)
      .overlay(alignment: .top) { Rectangle().fill(Paint.sheet).frame(height: 24).mask(LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom)).offset(y: -24).allowsHitTesting(false) }
    }
  }

  /// Did the line over Save come by itself? The other ones answer something that the person did.
  private var noteIsNews: Bool { form.trouble == nil && !form.doubt && !form.nothingChanged && form.whyNot != .over }

  // MARK: What the hand feels

  private var feeling: SensoryFeedback? {
    if form.asks > 0, form.shown == nil, form.ask != nil || form.doubt { return .error }
    guard let entry else { return nil }
    return switch station.said(entry.id).status.name {
    case .saved: .success
    case .refused, .dropped: .error
    case .conflict, .unsure, .set_aside: .warning
    default: nil
    }
  }
  private var matched: Int { entry.flatMap { station.page?.boxes[$0.id]?.values.count { $0 == .matched } } ?? 0 }
}

/// The line above Save, only when there is something to know. What keeps Save back stands first, and an error of something else under it.
struct FootNote: View {
  let station: Station, form: FormModel
  @State private var question = Question()
  var body: some View {
    let notes = form.notes
    if notes.isEmpty { news } else {
      VStack(spacing: 4) {
        ForEach(notes.indices, id: \.self) { i in
          switch notes[i] {
          case .why(let why): reason(why)
          case .line: state
          case .trouble(let trouble): Trouble(trouble: trouble, centred: true)
          }
        }
      }
    }
  }
  @ViewBuilder private func reason(_ why: FormModel.WhyNot) -> some View {
    switch why {
    case .over:
      VStack(spacing: 2) {
        line(Words.droppedHint, nil, Paint.warn)
        Button(Words.openShop) { Task { await form.openShop() } }.buttonStyle(QuietButton())
      }
    case .elsewhere: Trouble(trouble: .elsewhere, centred: true)
    case .gone:
      VStack(spacing: 2) {
        line(Words.recordGone, nil, Paint.warn)
        Button(Words.buttonAnother) { form.asNew() }.buttonStyle(QuietButton()).accessibilityIdentifier("as-new")
      }
    case .unread(let trouble): if let trouble { Trouble(trouble: trouble, centred: true) } else { line(Words.moment) }
    case .doubt:
      VStack(spacing: 2) {
        line(Words.twiceAsk, nil, Paint.warn)
        // A change that is written twice makes no second record.
        if form.row == nil { line(Words.twiceHint) }
        Button(Words.buttonTwice) { Task { await form.saveTwice() } }.buttonStyle(QuietButton()).disabled(!question.ripe("save")).accessibilityIdentifier("save-twice")
      }
      .asks(question, "save")
    case .same: line(Words.noChange)
    }
  }
  /// What keeps the next reading of the record waiting: this phone, or its line.
  @ViewBuilder private var state: some View {
    if station.phone.offline { offline }
    else if let why = Words.why(station, stood: true) { line(why, nil, station.link == .off || station.link == .lost ? Paint.muted : Paint.warn) }
    else { starting }
  }
  private var offline: some View { line(Words.offline + ". " + Words.sendLater, "wifi.slash", Paint.warn) }
  /// The line to the old computer is not there yet.
  @ViewBuilder private var starting: some View {
    if let since = station.askedAt {
      TimelineView(.periodic(from: since, by: 1)) { time in
        let seconds = Int(time.date.timeIntervalSince(since))
        line(Words.machine_starting + ". " + (seconds < 4 ? Words.writeNow : Words.soFar(count: seconds)))
      }
    } else { line(Words.machine_starting + ". " + Words.writeNow) }
  }
  /// What came by itself, about this phone and its line.
  @ViewBuilder private var news: some View {
    if station.phone.offline { offline }
    else if let why = Words.why(station, stood: form.row != nil) { line(why, nil, station.link == .off || station.link == .lost ? Paint.muted : Paint.warn) }
    else if station.link == .opening || station.screen == nil && station.sees, station.askedAt != nil { starting }
    else if form.values.values.contains(where: { $0 != $0.uppercased() }) { line(Words.capitals(program: form.program.called)) }
  }
  private func line(_ text: String, _ symbol: String? = nil, _ tint: Tint = Paint.muted) -> some View {
    HStack(spacing: 8) {
      if let symbol { Image(systemName: symbol).accessibilityHidden(true) }
      Text(text).multilineTextAlignment(.center)
    }
    .font(.subheadline).foregroundStyle(tint).frame(maxWidth: .infinity).fixedSize(horizontal: false, vertical: true)
  }
}
