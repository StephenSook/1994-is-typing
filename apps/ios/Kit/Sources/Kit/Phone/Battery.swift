// Entries that wait on a phone that is nearly empty can be lost. So the phone says how full it is.
import Foundation

/// How full the phone is in percent, when that is low and it is not charging. `level` = 0 to 1, below 0 when the phone does not say.
/// The same limit as in the Android app.
public func lowBattery(_ level: Float, unplugged: Bool) -> Int? {
  let percent = Int((level * 100).rounded())
  return unplugged && level >= 0 && percent <= 15 ? percent : nil
}
