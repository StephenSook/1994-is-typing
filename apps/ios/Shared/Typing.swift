// What the lock screen is about. Used by the app and by its widget.
import ActivityKit
import Kit

/// What stays the same: which old program it is. What changes is Kit's TypingState. No name and no word of the entry is in either.
/// A push for it carries the same keys: {"id","kind","state","stateVersion","queuePosition","rev"}.
struct Typing: ActivityAttributes {
  typealias ContentState = TypingState
  var programId: String

  var program: Program { .sccv }
}
