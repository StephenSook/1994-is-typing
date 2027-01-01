// "1994 is typing" on the lock screen and in the Dynamic Island. The app drives it itself for now.
// Pushes need the owner's key: then pushType becomes .token, and pushTokenUpdates goes to the server.
import ActivityKit
import Foundation
import Kit

@MainActor final class LockScreen {
  private var state: TypingState?
  private var last: Task<Void, Never>?

  /// The entry that stands there. Somebody sees it, so it is asked about like the others that are seen.
  var id: String? { state?.id }
  /// Every newer state of an entry of this phone. An older one changes nothing.
  func news(_ news: TypingState) {
    let next = TypingState.next(state, news)
    guard next != state else { return }
    takeBack(next)
    // An entry that is over before anybody saw it typed needs no lock screen.
    if state == nil || state?.id != next.id, next.isOver { return }
    state = next
    let content = ActivityContent(state: next, staleDate: next.isOver ? nil : Date(timeIntervalSinceNow: TypingState.trusted))
    let running = Activity<Typing>.activities.first { $0.activityState == .active || $0.activityState == .stale }
    if running == nil {
      if next.isOver || !ActivityAuthorizationInfo().areActivitiesEnabled { return }
      // Only possible while the app is on the screen. Else the entry goes on without a lock screen.
      _ = try? Activity.request(attributes: Typing(programId: Program.sccv.id), content: content, pushType: nil)
      return
    }
    // One after the other, so that a slow update cannot come after a newer one.
    let before = last
    last = Task {
      await before?.value
      for activity in Activity<Typing>.activities {
        if next.isOver { await activity.end(content, dismissalPolicy: .after(Date(timeIntervalSinceNow: 120))) } else { await activity.update(content) }
      }
    }
  }

  /// The last word about an entry stays for two minutes. When a newer one says something else, it goes at once.
  private func takeBack(_ next: TypingState) {
    let before = last
    last = Task {
      await before?.value
      for activity in Activity<Typing>.activities where activity.activityState == .ended && activity.content.state.id == next.id && activity.content.state.shown != next.shown {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
    }
  }

  /// Everything is deleted: nothing stays on the lock screen, and nothing late comes back to it.
  func forget() async {
    last?.cancel()
    await last?.value
    state = nil
    for activity in Activity<Typing>.activities { await activity.end(nil, dismissalPolicy: .immediate) }
  }
}
