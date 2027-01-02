// The times that all three apps share, in seconds: packages/contract/clocks.json. A test compares each one with that file.
import Foundation

public enum Times {
  /// AWS cuts a socket after 60 silent seconds, and counts each message as somebody being there.
  static let hereEvery: TimeInterval = 10
  /// A line on which nothing came for so long is given up.
  static let lostAfter: TimeInterval = 25
  /// So long after the right to see was confirmed last the phone asks for it again.
  static let askTheRightAfter: TimeInterval = 15
  /// So long after that the shop's values are hidden.
  public static let hideValuesAfter: TimeInterval = 30
  /// A question or a send without an answer is given up.
  static let questionLimit: TimeInterval = 25
  /// A line without the picture that it owes is given up.
  static let pictureLimit: TimeInterval = 8
  /// Without a line an entry that the shop works on is asked about so often.
  static let askOpenEntriesEvery: TimeInterval = 25
  static let firstWait: TimeInterval = 0.5, longestWait: TimeInterval = 30

  /// The wait after so many tries in a row without an answer. Twice as long each time.
  static func wait(after failures: Int) -> TimeInterval { min(longestWait, firstWait * pow(2, Double(max(1, failures) - 1))) }
}
