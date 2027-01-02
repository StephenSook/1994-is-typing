import Foundation

/// A question after which something is typed again or deleted takes no answer before it stood there long enough to be read. Only pictures that
/// were really drawn count. While the app stands still nobody can read, so a long gap between two pictures counts no more than a short one.
public struct ReadFirst: Sendable {
  /// So long, in seconds, a question stands before it takes an answer.
  public static let need: TimeInterval = 1
  /// A gap between two pictures counts at most so long. A slow phone draws one in this time.
  static let gap: TimeInterval = 0.05
  private let need: TimeInterval
  private var stood: TimeInterval = 0, last: TimeInterval?
  /// The question can be answered now.
  public private(set) var ripe = false

  public init(need: TimeInterval = ReadFirst.need) { self.need = need }

  /// One more picture with the question in it, at this time of a clock that only goes forward.
  public mutating func drawn(_ at: TimeInterval) {
    // One picture later than the time was full. A touch that waited while the app stood still arrives before that picture, and it is no answer.
    if stood >= need { ripe = true }
    if let last { stood += min(max(at - last, 0), Self.gap) }
    last = at
  }
}
