import Kit
import SwiftUI

/// The part of the old screen where something happens, above the form. A tap opens the whole screen. Before the first picture, and while there
/// is none, its place stands there dark and in the same size, so that the boxes below never move by themselves.
struct LiveStrip: View {
  let screen: ScreenState?, target: (jobId: String, key: String)?, form: FormModel, open: () -> Void
  @State private var corner: Corner?
  @State private var width: CGFloat = 0
  @Environment(\.displayScale) private var dots

  private static let rows = 10
  private var cell: OldType.Cell { OldType.cell(8, dots: dots) }
  private var dark: some View { Color.black.frame(height: cell.height * CGFloat(Self.rows) + 12) }

  @ViewBuilder var body: some View {
    if let screen { picture(screen) } else { dark.accessibilityHidden(true) }
  }
  private func picture(_ screen: ScreenState) -> some View {
    let cell = cell, rows = Self.rows, cols = max(1, min(screen.cols, Int(width / cell.width)))
    let box = target.flatMap { now in form.fields.first { $0.key == now.key }?.box.at }
    let at = OldType.letters.map { follow(screen, $0.table(screen.table), cols: cols, rows: rows, from: corner, box: box) } ?? Corner(row: 0, col: 0)
    return Button(action: open) {
      // The picture lies over the black, so it can never make the page wider than the phone.
      dark
      .overlay(alignment: .top) { if width > 0 { Cells(screen: screen, corner: at, rows: rows, cols: cols, cell: cell, box: box) } }
      .clipped()
      .overlay(alignment: .bottomTrailing) {
        Image(systemName: "arrow.up.left.and.arrow.down.right").font(.footnote.bold()).foregroundStyle(.white).padding(7).background(.black.opacity(0.75), in: .circle).padding(8)
      }
    }
    .buttonStyle(.plain)
    // The old screen reads from the left in every language, so its sign stays at the empty end.
    .environment(\.layoutDirection, .leftToRight)
    .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
    .onChange(of: at) { _, now in corner = now }
    .accessibilityLabel(Words.windowProgram).accessibilityIdentifier("old-screen")
  }
}

/// Letters of the old screen in whole dots, with the blinking cursor and a frame around the box that is being typed.
struct Cells: View {
  let screen: ScreenState, corner: Corner, rows: Int, cols: Int, cell: OldType.Cell
  /// The box that is being typed now. Only then the cursor blinks. While nothing is typed it stands still.
  var box: [Int]?

  var body: some View {
    let picture = OldType.draw(screen, from: corner, rows: rows, cols: cols, cell: cell)
    let size = CGSize(width: cell.width * CGFloat(cols), height: cell.height * CGFloat(max(0, min(rows, screen.rows - corner.row))))
    ZStack(alignment: .topLeading) {
      if let picture { Image(decorative: picture, scale: 1).interpolation(.none).resizable().frame(width: size.width, height: size.height) }
      if let box, box[0] >= corner.row, box[0] < corner.row + rows {
        let left = max(box[1], corner.col), right = min(box[1] + box[2], corner.col + cols)
        if right > left {
          Rectangle().strokeBorder(Paint.typing, lineWidth: 2).frame(width: cell.width * CGFloat(right - left) + 6, height: cell.height + 6)
            .offset(x: cell.width * CGFloat(left - corner.col) - 3, y: cell.height * CGFloat(box[0] - corner.row) - 3)
        }
      }
      let (row, col) = (screen.row - corner.row, screen.col - corner.col)
      if (0..<rows).contains(row), (0..<cols).contains(col), screen.row < screen.rows {
        Ticker(every: 0.27, moving: box != nil, news: box?.description) { step in
          Rectangle().fill(.white).frame(width: cell.width, height: max(2, cell.height / 8)).opacity((step ?? 0) % 2 == 0 ? 1 : 0)
        }
        .frame(width: cell.width, height: max(2, cell.height / 8))
        .offset(x: cell.width * CGFloat(col), y: cell.height * CGFloat(row) + cell.height * 7 / 8)
      }
    }
    .frame(width: size.width, height: size.height, alignment: .topLeading).clipped()
    .environment(\.layoutDirection, .leftToRight)
  }
}

/// The whole old screen, to look at and not to touch. It fits the phone when it lies on its side, and it can be made larger.
struct OldScreenView: View {
  let station: Station, form: FormModel
  @State private var large = false
  @Environment(\.dismiss) private var dismiss
  @Environment(\.displayScale) private var dots
  @Environment(\.verticalSizeClass) private var height

  var body: some View {
    NavigationStack {
      GeometryReader { place in
        if let screen = station.screen {
          let fit = min(place.size.width / CGFloat(screen.cols), place.size.height / CGFloat(screen.rows) / 2)
          let cell = large ? OldType.cell(max(10, fit * 2), dots: dots) : OldType.cell(fit, dots: dots, atMost: true)
          let box = station.boxNow.flatMap { now in form.fields.first { $0.key == now.key }?.box.at }
          let all = Cells(screen: screen, corner: Corner(row: 0, col: 0), rows: screen.rows, cols: screen.cols, cell: cell, box: box)
          Group {
            if large { ScrollView([.horizontal, .vertical]) { all.padding(8) }.defaultScrollAnchor(.center) }
            else { all.frame(width: place.size.width, height: place.size.height) }
          }
          .contentShape(.rect)
          .onTapGesture(count: 2) { withAnimation { large.toggle() } }
          .gesture(MagnifyGesture().onEnded { large = $0.magnification > 1 })
          .accessibilityElement(children: .ignore)
          .accessibilityLabel(Words.windowProgram).accessibilityValue(text(screen)).accessibilityIdentifier("whole-screen")
        } else if !station.mayShow || !station.hasLine, let why = Words.hidden(station, stood: false) { Text(why).foregroundStyle(.white).frame(width: place.size.width, height: place.size.height) }
      }
      // On its side the phone has room left and right for the two buttons, so the screen takes the whole height.
      .ignoresSafeArea(.container, edges: height == .compact ? .vertical : [])
      .background(.black)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) { Button { dismiss() } label: { Label(Words.buttonClose, systemImage: "xmark") }.accessibilityIdentifier("close") }
        ToolbarItem(placement: .primaryAction) {
          Button { withAnimation { large.toggle() } } label: { Label(Words.look, systemImage: large ? "minus.magnifyingglass" : "plus.magnifyingglass") }
        }
      }
    }
    .preferredColorScheme(.dark)
    .onChange(of: station.sees && station.link != .ended) { _, now in if !now { dismiss() } }
  }

  /// The lines of the screen as words, without the frames.
  private func text(_ s: ScreenState) -> String {
    guard let table = OldType.letters?.table(s.table) else { return "" }
    return (0..<s.rows).map { row in
      s.cells[row * s.cols..<(row + 1) * s.cols].map { table.letters[Int($0)] ?? " " }.joined().filter { !("\u{2500}"..."\u{259f}").contains($0) }.split(separator: " ").joined(separator: " ")
    }.filter { !$0.isEmpty }.joined(separator: "\n")
  }
}
