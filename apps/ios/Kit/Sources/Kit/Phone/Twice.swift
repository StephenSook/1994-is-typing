// The same words must not go into the book a second time before the person has read that there may be two.
// The same rule as apps/web/src/app/twice.ts.

/// Where words come from that a person takes up again.
public struct Origin: Codable, Sendable, Equatable {
  /// The first entry with these words. Every later one carries its number.
  public var kin: String
  /// Every number under which they may be in a book.
  public var heirs: [String]
}

extension JobState {
  /// The old program or the shop said no, or it was taken back. Nothing of it is in the book.
  var isNotIn: Bool { [.refused, .conflict, .undone, .dropped].contains(self) }
}

extension Entry {
  var origin: Origin { Origin(kin: kin ?? id, heirs: heirs ?? [id]) }
}

extension [Entry] {
  /// All entries with the words of this origin. "Keep mine" puts the same words over another change, under a number of its own.
  func family(_ kin: String) -> [Entry] {
    let own = filter { ($0.kin ?? $0.id) == kin }
    return own + filter { one in one.kind == .edit && one.kin == nil && one.over != nil && own.contains { $0.id == one.over && $0.id != one.id } }
  }
}
