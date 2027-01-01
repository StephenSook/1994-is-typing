import ActivityKit
import Kit
import SwiftUI
import WidgetKit

@main struct TypingWidgets: WidgetBundle {
  var body: some Widget { TypingWidget() }
}

struct TypingWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: Typing.self) { context in
      LockView(state: context.state, program: context.attributes.program, stale: context.isStale)
        .activityBackgroundTint(nil)
    } dynamicIsland: { context in
      let look = Look(context.state, stale: context.isStale)
      return DynamicIsland {
        DynamicIslandExpandedRegion(.bottom) { IslandView(state: context.state, program: context.attributes.program, stale: context.isStale).padding(.vertical, 6) }
      } compactLeading: {
        Mark(look: look, size: 18).padding(.leading, 2)
      } compactTrailing: {
        if let time = context.state.time { Time(at: time) } else { PixelText(context.attributes.program.called, Paint.oldWhite, size: 8).dynamicTypeSize(.large) }
      } minimal: {
        if let time = context.state.time { VStack(spacing: 0) { Mark(look: look, size: 12); Time(at: time) } } else { Mark(look: look, size: 18) }
      }
      .keylineTint(look.typing ? Color(hex: 0xffe23d) : nil)
    }
  }
}

/// One picture and one tone for each state. A picture always stands beside the colour.
private struct Look {
  var symbol: String, tint: Tint, typing: Bool
  init(_ state: TypingState, stale: Bool) {
    if stale, !state.isOver { (symbol, tint, typing) = ("arrow.clockwise", Paint.muted, false); return }
    switch state.shown {
    case .saved: (symbol, tint, typing) = ("checkmark", Paint.good, false)
    case .refused, .dropped: (symbol, tint, typing) = ("xmark", Paint.stop, false)
    case .conflict, .unsure, .set_aside: (symbol, tint, typing) = ("exclamationmark", Paint.warn, false)
    case .undone: (symbol, tint, typing) = ("arrow.uturn.backward", Paint.muted, false)
    case .waiting: (symbol, tint, typing) = ("tray.full", Paint.muted, false)
    case .checking: (symbol, tint, typing) = ("doc.text.magnifyingglass", Paint.muted, false)
    case .typing: (symbol, tint, typing) = ("ellipsis", Paint.oldWhite, true)
    }
  }
}

private struct Words1 {
  var title: String, more: String?
  init(_ state: TypingState, _ program: Program, stale: Bool) {
    if stale, !state.isOver { (title, more) = (Words.refreshing, nil); return }
    title = Words.title(state.shown, program) + (state.time.map { ", " + $0.told() } ?? "")
    more = switch state.shown {
    case .waiting: state.queuePosition.flatMap { $0 > 0 ? Words.queue(count: $0) : Words.next }
    case .typing: Words.putDown
    case .saved: Words.add
    case .unsure: Words.unsureHint
    case .conflict: Words.conflictHint
    default: nil
    }
  }
}

/// The small places have room for the hour only. They are gone two minutes after the last word.
private struct Time: View {
  var at: Date
  var body: some View { Text(at, style: .time).font(.caption2.monospacedDigit()).minimumScaleFactor(0.6).lineLimit(1).foregroundStyle(Paint.oldWhite) }
}

private struct Mark: View {
  var look: Look, size: CGFloat
  var body: some View {
    if look.typing {
      HStack(spacing: size / 9) { ForEach(0..<3, id: \.self) { _ in Rectangle().frame(width: size / 5, height: size / 5) } }
        .foregroundStyle(.white).padding(size / 5).background(BubbleShape(dot: size / 9, tail: false).fill(Paint.oldBlue))
    } else { Image(systemName: look.symbol).font(.system(size: size * 0.8, weight: .bold)).foregroundStyle(look.tint) }
  }
}

private struct LockView: View {
  var state: TypingState, program: Program, stale: Bool
  var body: some View { Line(state: state, program: program, stale: stale).padding(16) }
}
private struct IslandView: View {
  var state: TypingState, program: Program, stale: Bool
  var body: some View { Line(state: state, program: program, stale: stale).environment(\.colorScheme, .dark) }
}

private struct Line: View {
  var state: TypingState, program: Program, stale: Bool
  var body: some View {
    let look = Look(state, stale: stale), words = Words1(state, program, stale: stale)
    HStack(spacing: 14) {
      if look.typing {
        VStack(alignment: .leading, spacing: 8) {
          PixelText(words.title, Paint.oldWhite, size: 10).padding(.horizontal, 12).padding(.vertical, 8).background(BubbleShape(dot: 3).fill(Paint.oldBlue)).padding(.leading, 9)
          if let more = words.more { Text(verbatim: more).font(.subheadline).foregroundStyle(Paint.muted) }
        }
      } else {
        Image(systemName: look.symbol).font(.title2.bold()).foregroundStyle(look.tint).frame(width: 32)
        VStack(alignment: .leading, spacing: 2) {
          Text(verbatim: words.title).font(.headline).foregroundStyle(Paint.text)
          if let more = words.more { Text(verbatim: more).font(.subheadline).foregroundStyle(Paint.muted) }
        }
      }
      Spacer(minLength: 0)
    }
    .accessibilityElement(children: .combine)
  }
}
