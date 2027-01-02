#if DEBUG
  import Foundation
  import notify

  /// What the app and its screen test tell each other while the app is too busy to answer. Both are built with this file, and the release build has nothing of it.
  /// Each sign holds a time of the one clock that all programs of a machine share, or 0 for "not yet".
  enum Sign: String, CaseIterable {
    /// The app is behind something else.
    case away
    /// The first word of iOS that the app is the active one again.
    case active
    /// The app is done with taking the cover off.
    case uncovered
    /// The disk holds up the app.
    case held
    /// The test has looked, so the disk may answer.
    case looked

    /// The system keeps a sign only as long as somebody holds on to it.
    private static let holds: [Sign: Int32] = Dictionary(uniqueKeysWithValues: allCases.map { sign in
      var hold: Int32 = 0
      let answer = notify_register_check("app.oldtyping.phone.test.\(sign.rawValue)", &hold)
      precondition(answer == NOTIFY_STATUS_OK, "no signs on this machine")
      return (sign, hold)
    })
    static var now: UInt64 { DispatchTime.now().uptimeNanoseconds }

    var time: UInt64 {
      var time: UInt64 = 0
      notify_get_state(Self.holds[self]!, &time)
      return time
    }
    func set(_ time: UInt64 = now) { notify_set_state(Self.holds[self]!, time) }
    /// Only the first time counts.
    func first() { if time == 0 { set() } }
  }
#endif
