import Kit
import SwiftUI

/// Finds a record in the shop's own file, to change it.
struct FindView: View {
  let form: FormModel, station: Station, done: () -> Void
  @State private var query = ""
  @State private var search: Search

  init(form: FormModel, station: Station, done: @escaping () -> Void) {
    (self.form, self.station, self.done) = (form, station, done)
    _search = State(initialValue: Search(station: station, form: form.form))
  }

  var body: some View {
    List {
      if let trouble = search.trouble, station.mayShow { Trouble(trouble: trouble) }
      ForEach((search.rows ?? []).filter(station.shows)) { found in
        let row = found.row
        Button {
          form.open(found)
          done()
        } label: {
          let words = form.fields.compactMap { row.values[$0.key] }.filter { !$0.isEmpty }
          VStack(alignment: .leading, spacing: 3) {
            Text(words.first ?? row.key).font(.body.weight(.medium)).foregroundStyle(Paint.text)
            if words.count > 1 { Text(words.dropFirst().prefix(2).joined(separator: ", ")).font(.subheadline).foregroundStyle(Paint.muted) }
          }
          .padding(.vertical, 4).frame(maxWidth: .infinity, alignment: .leading).contentShape(.rect)
        }
        .buttonStyle(.plain)
      }
    }
    .listStyle(.plain)
    .overlay {
      // Without a word of the shop in the last half minute nobody may see what was found.
      if !station.mayShow, search.stood || search.rows != nil || search.trouble != nil, let why = Words.hidden(station, stood: search.stood || search.rows?.isEmpty == false) { ContentUnavailableView(why, systemImage: station.saysNo ? "eye.slash" : "wifi.slash") }
      else if search.rows?.isEmpty == true, search.trouble == nil { ContentUnavailableView(Words.findNone, systemImage: "magnifyingglass") }
      else if search.rows == nil, search.trouble == nil { ContentUnavailableView(Words.findLabel, systemImage: "magnifyingglass") }
    }
    .navigationTitle(Words.find)
    // The shop is over, or this person may see less now. So what was found is not theirs to see any more.
    .onChange(of: "\(station.turn) \(station.mayShow)") { Task { await search.again() } }
    .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: Words.findLabel)
    .autocorrectionDisabled()
    .onSubmit(of: .search) { Task { await search.look(query) } }
    .task(id: query) {
      if !query.isEmpty { try? await Task.sleep(for: .milliseconds(300)) }
      if !Task.isCancelled { await search.look(query) }
    }
  }
}

/// This phone's last entries, each with its state as it is now.
struct EntriesView: View {
  let form: FormModel, station: Station, done: () -> Void
  var body: some View {
    List(station.mine) { entry in
      let said = station.said(entry.id), saying = Words.say(said, form.program)
      Button {
        done()
        Task { await form.show(entry.id) }
      } label: {
        HStack(spacing: 12) {
          VStack(alignment: .leading, spacing: 3) {
            Text(form.fields.lazy.compactMap { entry.values[$0.key] }.first { !$0.isEmpty } ?? (entry.kind == .undo ? Words.buttonUndo : Words.another)).font(.body.weight(.medium)).foregroundStyle(Paint.text)
            Text(said.known.map { Words.title($0, form.program) + ", " + $0.at.told() } ?? saying.title)
              .font(.subheadline).foregroundStyle(said.known != nil && said.status.name != .saved ? Paint.muted : said.status.name == .saved ? Paint.good : said.tone == .plain ? Paint.muted : said.tone.ink)
          }
          Spacer(minLength: 8)
          Text(entry.at.told()).font(.footnote).foregroundStyle(Paint.muted)
        }
        .padding(.vertical, 4).contentShape(.rect)
      }
      .buttonStyle(.plain).accessibilityElement(children: .combine)
      // The shop is asked about the rows that somebody sees, and about no other one.
      .onAppear { station.shows(row: entry.id, true) }.onDisappear { station.shows(row: entry.id, false) }
    }
    .listStyle(.plain)
    .onDisappear { for entry in station.mine { station.shows(row: entry.id, false) } }
    .overlay { if station.mine.isEmpty { ContentUnavailableView(Words.nothingYet, systemImage: "tray", description: Text(Words.intro)) } }
    .navigationTitle(Words.lastJobs)
  }
}

/// The shop, the language and the way out. Signing in comes here, in the first section, once the server has it.
struct SettingsView: View {
  let station: Station, form: FormModel, join: () -> Void
  /// What goes, as the person reads it. Nothing is asked and nothing is deleted while that cannot be counted.
  @State private var goes: FormModel.Leaving?
  @State private var question = Question()
  private var asked: String? { goes.map { $0.lines().joined(separator: "\n") } }
  @State private var working = false
  @Environment(\.dismiss) private var dismiss
  @Environment(\.openURL) private var open

  var body: some View {
    NavigationStack {
      List {
        Section {
          if let shop = station.shop {
            LabeledContent(station.joined ? Words.shopJoined : Words.yourShop) { Text(verbatim: station.joinedMark ?? form.program.called) }
            if let ends = moment(shop.endsAt) { LabeledContent(Words.endsAt, value: ends.told()) }
          } else { Text(Words.why(station, stood: false) ?? Words.openShopHint).foregroundStyle(Paint.muted) }
          if station.link != .off { Button(Words.join, action: join).accessibilityIdentifier("join") }
        }
        Section {
          Button { if let url = URL(string: UIApplication.openSettingsURLString) { open(url) } } label: {
            LabeledContent(Words.language) { Text(verbatim: name) }.foregroundStyle(Paint.text)
          }
          NavigationLink(Words.licence) { LicenceView() }
        }
        Section {
          Button(role: .destructive) { Task { goes = await form.leaving() } } label: { HStack { Text(Words.deleteAll).foregroundStyle(Paint.stop); if working { Spacer(); ProgressView() } } }.disabled(working)
            .listRowSeparator(.hidden)
            .asks(question, asked)
            .alert(Words.deleteAsk, isPresented: Binding(get: { goes != nil }, set: { if !$0 { goes = nil } }), presenting: goes) { seen in
              Button(Words.buttonKeep, role: .cancel) {}
              Button(Words.deleteAll, role: .destructive) {
                working = true
                Task {
                  let gone = await form.deleteEverything(losing: seen)
                  working = false
                  if gone { dismiss() }
                }
              }
              .disabled(!question.ripe(asked))
            } message: { seen in Text(seen.lines().joined(separator: "\n")) }
          Text(Words.deleteHint).font(.subheadline).foregroundStyle(Paint.muted)
          if form.trouble != nil { Text(Words.didNotWork).foregroundStyle(Paint.stop) }
        }
      }
      .navigationTitle(Words.settings).navigationBarTitleDisplayMode(.inline)
      .toolbar { ToolbarItem(placement: .cancellationAction) { Button { dismiss() } label: { Label(Words.buttonClose, systemImage: "xmark") }.accessibilityIdentifier("close") } }
    }
  }
  private var name: String {
    let code = Bundle.main.preferredLocalizations.first ?? "en"
    return Locale(identifier: code).localizedString(forIdentifier: code) ?? code
  }
}

struct LicenceView: View {
  var body: some View {
    ScrollView { Text(verbatim: OldType.licence).font(.footnote.monospaced()).environment(\.layoutDirection, .leftToRight).padding(20).frame(maxWidth: .infinity, alignment: .leading) }
      .navigationTitle("Spleen").navigationBarTitleDisplayMode(.inline)
  }
}
