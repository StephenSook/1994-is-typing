// The preview of an undo takes a moment, because a machine has to make it first. This asks until it is there: docs/plan/CONTRACT.md,
// under the table of who may do what. The same rules as in apps/android/core/src/main/kotlin/typing1994/logic/UndoWait.kt.
import Foundation

/// Why there is no preview. In both cases nothing was changed.
public enum UndoTrouble: Error, Equatable {
  /// Nobody made one in two minutes. A new tap goes on with the same one.
  case slow
  /// The shop says that this entry cannot be taken back.
  case cannot
}

@MainActor final class UndoWait {
  static let next: TimeInterval = 2, ring: TimeInterval = 10, longest: TimeInterval = 120

  let id: String
  private let clock: Clock, ask: () async throws -> UndoPreview?, ring: () -> Void
  private var outcome: Result<UndoPreview?, any Error>?
  private var waiters: [CheckedContinuation<UndoPreview?, any Error>] = []
  /// One question at a time. The next one waits for the answer of this one.
  private var asked = false
  private var again: Cancel?, stop: Cancel?
  /// The time that counts: only while the person can see the app.
  private var spent: TimeInterval = 0, since: Date?
  private var rung: Date?

  /// `ask` = one question, nil = not yet. `ring` = wakes the machine. What comes of the ring changes nothing here.
  init(_ id: String, clock: Clock, ask: @escaping () async throws -> UndoPreview?, ring: @escaping () -> Void) { (self.id, self.clock, self.ask, self.ring) = (id, clock, ask, ring) }

  /// The preview, or nil when nobody wants it any more. Whoever taps twice gets the same one.
  func value() async throws -> UndoPreview? {
    if let outcome { return try outcome.get() }
    return try await withCheckedThrowingContinuation { waiters.append($0) }
  }

  /// Is the app on the screen? Without anybody who looks it asks nothing, and the two minutes stand still.
  func look(_ now: Bool) {
    guard outcome == nil, now != (since != nil) else { return }
    if now {
      since = clock.now()
      stop = clock.later(Self.longest - spent) { [weak self] in self?.end(.failure(UndoTrouble.slow)) }
      question()
    } else {
      spent = used
      since = nil
      again?()
      stop?()
    }
  }

  func end(_ outcome: Result<UndoPreview?, any Error>) {
    guard self.outcome == nil else { return }
    self.outcome = outcome
    again?()
    stop?()
    for one in waiters { one.resume(with: outcome) }
    waiters = []
  }

  private var used: TimeInterval { spent + (since.map { clock.now().timeIntervalSince($0) } ?? 0) }

  private func askAgain() { again = clock.later(Self.next) { [weak self] in self?.question() } }
  private func question() {
    guard outcome == nil, since != nil, !asked else { return }
    if used >= Self.longest { return end(.failure(UndoTrouble.slow)) }
    asked = true
    Task {
      let answer: Result<UndoPreview?, any Error>
      do { answer = .success(try await ask()) } catch { answer = .failure(error) }
      asked = false
      guard outcome == nil else { return }
      switch answer {
      case .success(.some): return end(answer)
      case .success(nil): if rung.map({ clock.now().timeIntervalSince($0) >= Self.ring }) ?? true { rung = clock.now(); ring() }
      case .failure(let error):
        guard let error = error as? ServerError else { return end(answer) }
        if error.word?.isFinal == true { return end(.failure(UndoTrouble.cannot)) }
        // The book has moved, or the question or its answer got lost. The next one can bring it.
        guard error.word == .book_moved || error.status == 0 || error.status >= 500 else { return end(answer) }
      }
      guard since != nil else { return }
      askAgain()
    }
  }
}
