// What the lock screen knows about one entry. No name, no number and no word of the entry is in it.
import Foundation

public struct TypingState: Codable, Sendable, Hashable {
  public var id: String, kind: JobKind, state: JobState, stateVersion: Int, queuePosition: Int?
  /// The revision of the receipt. Without it nothing is called saved.
  public var rev: Int?

  public init(_ job: JobInSnapshot) { (id, kind, state, stateVersion, queuePosition, rev) = (job.id, job.kind, job.state, job.stateVersion, job.queuePosition, job.receipt?.rev) }

  /// What may be said. A push that says saved and has no receipt behind it is still being checked.
  /// An undo that is in the file took an entry back, so it never says saved.
  public var shown: JobState { state != .saved ? state : rev == nil ? .checking : kind == .undo ? .undone : .saved }

  /// The one to show. An older state never replaces a newer one, also when a push comes late.
  public static func latest(_ old: TypingState?, _ next: TypingState) -> TypingState {
    guard let old, old.id == next.id, old.stateVersion >= next.stateVersion else { return next }
    // Two different things under one version, or the shop does not know it any more: nobody can tell.
    if old.stateVersion == next.stateVersion, next.state == .unsure { return next }
    // Its proof came, or a late word spoke against it.
    if old.stateVersion == next.stateVersion, old.state == .saved, next.state == .saved, (old.rev == nil) != (next.rev == nil) { return next }
    return old.stateVersion == next.stateVersion && old.state == .waiting && next.state == .waiting ? next : old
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
