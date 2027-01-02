// The moments at which something on the screen blinks or steps. They come to an end.
import SwiftUI

/// Ticks for half a minute, and then none. So a picture that stays the same lets the phone rest, whatever it waits for.
public struct Ticks: TimelineSchedule {
  public static let longest: TimeInterval = 30
  public let since: Date, every: TimeInterval
  public init(since: Date, every: TimeInterval) { (self.since, self.every) = (since, every) }

  private var count: Int { Int((Self.longest / every).rounded(.down)) }
  /// Which tick it is. nil after the last one, and then the picture stands still.
  public func step(at now: Date) -> Int? {
    let step = Int((now.timeIntervalSince(since) / every + 0.01).rounded(.down))
    return step < count ? max(0, step) : nil
  }
  public func entries(from start: Date, mode: TimelineScheduleMode) -> [Date] {
    let first = step(at: start) ?? count
    // A screen that is dimmed gets the last picture only.
    return (mode == .lowFrequency ? count...count : first...count).map { since.addingTimeInterval(Double($0) * every) }
  }
}

extension Date {
  /// A time as the person reads it here. On another day the day stands with it, or nobody could tell which one it was.
  public func told(now: Date = Date(), _ calendar: Calendar = .current, _ locale: Locale = .current) -> String {
    var style = FormatStyle(date: calendar.isDate(self, inSameDayAs: now) ? .omitted : .abbreviated, time: .shortened, locale: locale, calendar: calendar)
    style.timeZone = calendar.timeZone
    return formatted(style)
  }
}
