// What the lock screen knows about one entry. No name, no number and no word of the entry is in it.
import Foundation

public struct TypingState: Codable, Sendable, Hashable {
  public var id: String, kind: JobKind, state: JobState, stateVersion: Int, queuePosition: Int?
  /// The revision of the receipt. Without it nothing is called saved.
  public var rev: Int?
  /// The time of what it says. Nobody asks the shop from the lock screen, so Saved stands there only with its time.
  public var at: Date

  /// What the app says of an entry, for a place outside of it. Saved stands there only over its proof, and then with the time of that.
  init?(id: String, kind: JobKind, _ facts: Facts, _ word: Book.Word, position: Int? = nil, rev: Int? = nil) {
    (self.id, self.kind, stateVersion, queuePosition, self.rev, at) = (id, kind, facts.version, position, nil, facts.at ?? .distantPast)
    switch word {
    case .nothing: return nil
    case .state(let state): self.state = state
    case .plain(let state), .timed(let state, _): (self.state, self.rev, at) = (state, rev ?? 0, facts.proven ?? at)
    case .checking: state = .checking
    case .couldNotTell: state = .unsure
    }
  }
  /// The time beside Saved and Undone. The other states go on, or are over with a word that does not grow old.
  public var time: Date? { [.saved, .undone].contains(shown) ? at : nil }

  /// What may be said. A push that says saved and has no receipt behind it is still being checked.
  /// An undo that is in the file took an entry back, so it never says saved.
  public var shown: JobState { state != .saved ? state : rev == nil ? .checking : kind == .undo ? .undone : .saved }

  /// The one to show. An older state never replaces a newer one. The same version can come with less than before, when its proof is gone.
  public static func latest(_ old: TypingState?, _ next: TypingState) -> TypingState {
    guard let old, old.id == next.id, old.stateVersion > next.stateVersion, next.state != .unsure else { return next }
    return old
  }

  /// Which entry the one place on the lock screen speaks about. The one that is being typed goes first, and one that is over makes room.
  public static func next(_ old: TypingState?, _ news: TypingState) -> TypingState {
    guard let old, old.id != news.id else { return latest(old, news) }
    return old.isOver || news.state == .typing || news.state == .checking && old.state == .waiting ? news : old
  }

  public var isOver: Bool { shown.isSettled }
  /// After this time without news the lock screen says that it is checking again, and no longer that something is typing.
  public static let trusted: TimeInterval = 120
}

extension JobState {
  /// Nothing more happens to it by itself.
  public var isSettled: Bool { ![.waiting, .typing, .checking].contains(self) }
}
