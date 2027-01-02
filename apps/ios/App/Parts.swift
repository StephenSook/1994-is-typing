import Kit
import SwiftUI

struct MainButton: ButtonStyle {
  @Environment(\.isEnabled) private var on
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.font(.body.weight(.semibold)).multilineTextAlignment(.center).foregroundStyle(Paint.onButton)
      .padding(.horizontal, 16).padding(.vertical, 8).frame(maxWidth: .infinity, minHeight: 56)
      .background(Paint.action, in: .rect(cornerRadius: 14, style: .continuous))
      .opacity(!on ? 0.45 : configuration.isPressed ? 0.8 : 1)
      .contentShape(.rect)
  }
}
/// The other choice beside the main one, with a line around it.
struct SecondButton: ButtonStyle {
  @Environment(\.isEnabled) private var on
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.font(.body.weight(.semibold)).multilineTextAlignment(.center).foregroundStyle(Paint.text)
      .padding(.horizontal, 12).padding(.vertical, 8).frame(maxWidth: .infinity, minHeight: 56)
      .background(Paint.sheet, in: .rect(cornerRadius: 14, style: .continuous))
      .overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Paint.fieldLine) }
      .opacity(!on ? 0.45 : configuration.isPressed ? 0.7 : 1)
  }
}
/// Words that can be tapped. As high as a finger needs.
struct QuietButton: ButtonStyle {
  @Environment(\.isEnabled) private var on
  var wide = true
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.font(.body.weight(.medium)).foregroundStyle(Paint.action).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: wide ? .infinity : nil, minHeight: 44).contentShape(.rect).opacity(!on ? 0.45 : configuration.isPressed ? 0.6 : 1)
  }
}

/// What blinks or steps. `Ticks` in the Kit says when it stands still: with Reduce Motion always, else after a while, so that no picture
/// that only waits keeps the phone busy.
struct Ticker<Picture: View>: View {
  let every: TimeInterval
  var moving = true
  /// Something that changes when there is news, so that it goes on.
  var news: String?
  /// nil = it stands still.
  @ViewBuilder let picture: (Int?) -> Picture
  @Environment(\.accessibilityReduceMotion) private var still
  var body: some View {
    if moving, !still { Running(every: every, picture: picture).id(news) } else { picture(nil) }
  }
  private struct Running: View {
    let every: TimeInterval, picture: (Int?) -> Picture
    @State private var since = Date.now
    var body: some View {
      let ticks = Ticks(since: since, every: every)
      TimelineView(ticks) { picture(ticks.step(at: $0.date)) }
    }
  }
}

/// "1994 is typing", with three dots that step as on an old screen.
struct Bubble: View {
  let text: String
  var size: CGFloat = 11, moving = true
  var news: String?
  @ScaledMetric private var dot: CGFloat = 5

  var body: some View {
    HStack(alignment: .center, spacing: 12) {
      PixelText(text, Paint.oldWhite, size: size)
      Ticker(every: 0.25, moving: moving, news: news) { step in
        HStack(spacing: dot) {
          ForEach(0..<3, id: \.self) { i in
            Rectangle().fill(.white).frame(width: dot, height: dot).offset(y: step.map { $0 % 6 == i } == true ? -dot : 0)
          }
        }
      }
      .accessibilityHidden(true)
    }
    .padding(.horizontal, 16).padding(.vertical, 12)
    .background(BubbleShape().fill(Paint.oldBlue))
  }
}

/// The program reads its file again. A row of dots with a light that goes through it.
struct Reading: View {
  var body: some View {
    Ticker(every: 0.08) { step in
      Canvas { context, size in
        let count = max(1, Int(size.width / 8)), head = step.map { $0 % (count + 6) }
        for i in 0..<count {
          let on = head.map { ($0 - 5...$0).contains(i) } ?? false
          context.fill(Path(CGRect(x: CGFloat(i) * 8, y: 0, width: 4, height: 4)), with: .style(on ? Paint.action : Paint.fieldLine))
        }
      }
    }
    .frame(height: 4).accessibilityHidden(true)
  }
}

/// Entries that wait, as slips on a pile. The green one is this one.
struct Slips: View {
  let ahead: Int
  var body: some View {
    let under = min(3, ahead)
    VStack(spacing: -1) {
      ForEach(0..<under, id: \.self) { i in Rectangle().strokeBorder(Paint.fieldLine, lineWidth: 1.5).frame(width: 40, height: 9).offset(x: CGFloat(i % 2) * 2) }
      Rectangle().fill(Paint.action).frame(width: 40, height: 10).offset(x: -1)
    }
    .accessibilityHidden(true)
  }
}

extension Said {
  var tone: Tone {
    switch status.name {
    case .saved, .read_back: .good
    case .refused: .stop
    case .conflict, .unsure, .set_aside, .power_cut, .waiting_on_phone, .offline, .dropped, .old_app: .warn
    default: .plain
    }
  }
}
enum Tone {
  case plain, good, warn, stop
  var sheet: Tint { switch self { case .plain: Paint.sheet; case .good: Paint.goodSheet; case .warn: Paint.warnSheet; case .stop: Paint.stopSheet } }
  var ink: Tint { switch self { case .plain: Paint.text; case .good: Paint.text; case .warn: Paint.warn; case .stop: Paint.stop } }
}
