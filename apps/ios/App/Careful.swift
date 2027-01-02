import Kit
import SwiftUI

/// The question that stands on the screen, and whether the person could read it. Every button that types something again, puts it back or deletes
/// it waits for this. Until then it is switched off, so a touch that began too early does nothing, also when the finger stays down.
/// A question of the system is an alert and no dialog: a dialog throws a button away that is switched off.
@MainActor @Observable final class Question: NSObject {
  /// Only a test sets these: how long a question is read, and how long the app stands still when one comes.
  static var need = ReadFirst.need, still: TimeInterval = 0
  private var read: String?
  @ObservationIgnored private var what: String?
  @ObservationIgnored private var first = ReadFirst()
  @ObservationIgnored private var link: CADisplayLink?

  /// `what` is always the question that the button is drawn for. One that was not shown yet cannot be answered.
  func ripe(_ what: String?) -> Bool { what != nil && read == what }
  /// What stands there now, or nothing.
  func shows(_ what: String?) {
    guard self.what != what else { return }
    (self.what, read) = (what, nil)
    link?.invalidate()
    link = nil
    guard what != nil else { return }
    first = ReadFirst(need: Self.need)
    link = CADisplayLink(target: self, selector: #selector(drawn))
    link?.add(to: .main, forMode: .common)
    if Self.still > 0 { Thread.sleep(forTimeInterval: Self.still) }
  }
  @objc private func drawn(_ link: CADisplayLink) {
    first.drawn(link.timestamp)
    guard first.ripe else { return }
    read = what
    link.invalidate()
    self.link = nil
  }
}

extension View {
  func asks(_ question: Question, _ what: String?) -> some View {
    onChange(of: what, initial: true) { question.shows(what) }.onAppear { question.shows(what) }.onDisappear { question.shows(nil) }
  }
}
