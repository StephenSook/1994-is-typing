import Kit
import SwiftUI

/// The one screen of the app: the form, or the first question when there is no shop yet.
struct HomeView: View {
  let station: Station, form: FormModel
  enum Place: Hashable { case find, entries }
  enum Over: Identifiable { case settings, scanBox, scanJoin, screen; var id: Self { self } }
  @State private var path: [Place] = []
  @State private var over: Over?
  @State private var choosing = false
  @State private var question = Question()
  /// Everything that would go. When more goes, it is another question.
  private var asked: String? { form.wouldLose.map { $0.lines(saysDraft: $0.writing == .change).joined(separator: "\n") } }

  var body: some View {
    NavigationStack(path: $path) {
      Group {
        if station.link == .resting { WelcomeView(form: form, station: station) { over = .scanJoin } }
        else { SheetView(station: station, form: form) { over = .screen } }
      }
      .background(Paint.sheet)
      .toolbar { tools }
      .navigationBarTitleDisplayMode(.inline)
      .navigationDestination(for: Place.self) { place in
        switch place {
        case .find: FindView(form: form, station: station) { path = [] }
        case .entries: EntriesView(form: form, station: station) { path = [] }
        }
      }
    }
    .sheet(item: Binding(get: { over == .screen ? nil : over }, set: { over = $0 })) { which in
      switch which {
      case .settings: SettingsView(station: station, form: form) { over = .scanJoin }
      case .scanBox: ScanView(form: form, station: station, joining: false) { path = [] }
      case .scanJoin: ScanView(form: form, station: station, joining: true) { path = [] }
      case .screen: EmptyView()
      }
    }
    .fullScreenCover(isPresented: Binding(get: { over == .screen }, set: { if !$0 { over = nil } })) { OldScreenView(station: station, form: form) }
    // An invitation that did not come from the scan page, as from a link later, meets the same question.
    .onChange(of: form.invited != nil) { _, asked in if asked { over = .scanJoin } }
    .asks(question, asked)
    .alert(Words.goesAsk, isPresented: Binding(get: { form.wouldLose != nil }, set: { if !$0 { form.wouldLose = nil } }), presenting: form.wouldLose) { goes in
      Button(Words.buttonKeep, role: .cancel) {}
      // The words of a new entry can go into the next shop. A change of a record cannot, the record stays where it is.
      if goes.writing == .words { Button(Words.keepDraft) { lose(goes, taking: true) }.disabled(!question.ripe(asked)).accessibilityIdentifier("keep-draft") }
      Button(Words.loseButton, role: .destructive) { lose(goes, taking: false) }.disabled(!question.ripe(asked)).accessibilityIdentifier("lose")
    } message: { goes in Text(goes.lines(saysDraft: goes.writing == .change).joined(separator: "\n")) }
  }

  /// The dialog takes the question away when it closes, so the answer carries what the person has read.
  private func lose(_ goes: FormModel.Leaving, taking: Bool) { Task { await form.lose(goes, taking: taking) } }

  @ToolbarContentBuilder private var tools: some ToolbarContent {
    ToolbarItem(placement: .topBarLeading) { tool("settings", Words.settings, "gearshape") { over = .settings } }
    ToolbarItem(placement: .principal) {
      PixelText(Words.brand, Paint.text, size: 8).dynamicTypeSize(...DynamicTypeSize.xLarge).accessibilityAddTraits(.isHeader)
    }
    if station.link != .resting {
      ToolbarItemGroup(placement: .topBarTrailing) {
        tool("scan", Words.scan, "barcode.viewfinder") { over = .scanBox }
        // A dialog and no menu. The menu of the system melts out of the bar, and on the slow computers of GitHub
        // the app was still moving a minute after the tap.
        tool("more", Words.buttonMore, "ellipsis") { choosing = true }
          .confirmationDialog(Words.buttonMore, isPresented: $choosing, titleVisibility: .hidden) {
            if station.shop != nil, station.link != .ended { Button(Words.find) { path = [.find] }.accessibilityIdentifier("find") }
            Button(Words.lastJobs) { path = [.entries] }.accessibilityIdentifier("entries")
          }
      }
    }
  }
  private func tool(_ id: String, _ label: String, _ symbol: String, _ run: @escaping () -> Void) -> some View {
    Button(action: run) { Label(label, systemImage: symbol) }.accessibilityIdentifier(id)
  }
}

/// Before there is a shop. Two ways in, and none of them asks for a name.
struct WelcomeView: View {
  let form: FormModel, station: Station, join: () -> Void
  @Environment(\.dynamicTypeSize) private var letters
  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        Bubble(text: Words.typing(form.program), size: 12, moving: true).padding(.leading, 12)
        Text(Words.intro).font(.title.bold()).foregroundStyle(Paint.text).padding(.top, 28)
        Text(Words.openShopHint).font(.body).foregroundStyle(Paint.muted).padding(.top, 10)
        if station.waiting > 0 { Text(Words.waiting_on_phone(count: station.waiting)).font(.body.weight(.medium)).foregroundStyle(Paint.warn).padding(.top, 16) }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(20).padding(.top, 24)
      if letters.isAccessibilitySize { ways }
    }
    .safeAreaInset(edge: .bottom) { if !letters.isAccessibilitySize { ways } }
  }
  private var ways: some View {
    VStack(spacing: 10) {
      if let trouble = form.trouble { Trouble(trouble: trouble) }
      Button(Words.openShop) { Task { await form.openShop() } }.buttonStyle(MainButton()).accessibilityIdentifier("open-shop")
      Button(Words.join, action: join).buttonStyle(QuietButton()).accessibilityIdentifier("join")
    }
    .padding(.horizontal, 20).padding(.bottom, 12)
  }
}

extension FormModel.Leaving {
  /// What goes away with a shop, one line for each kind, because each means something else to the person.
  func lines(saysDraft: Bool = true) -> [String] {
    var lines: [String] = []
    if stake.never > 0 { lines.append(Words.inviteLose(count: stake.never)) }
    if stake.unknown > 0 { lines.append(Words.goesUnknown(count: stake.unknown)) }
    if stake.refused > 0 { lines.append(Words.goesRefused(count: stake.refused)) }
    if saysDraft, writing != .nothing { lines.append(Words.goesDraft) }
    return lines
  }
}

/// Something did not work, in one line.
struct Trouble: View {
  let trouble: FormModel.Trouble
  /// Over Save every line stands in the middle.
  var centred = false
  var text: String {
    switch trouble {
    case .full: Words.phoneFull
    case .failed: Words.didNotWork
    case .elsewhere: Words.wordsElsewhere
    case .undoSlow: Words.undoSlow
    case .undoCannot: Words.undoCannot
    case .tooWide: Words.findWide
    case .tooLarge: Words.findLarge
    case .gone: Words.recordGone
    }
  }
  var body: some View {
    Text(text).font(.subheadline.weight(.medium)).foregroundStyle(Paint.stop)
      .multilineTextAlignment(centred ? .center : .leading).frame(maxWidth: .infinity, alignment: centred ? .center : .leading)
  }
}
