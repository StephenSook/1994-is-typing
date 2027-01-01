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

extension UndoPreview {
  /// What the person would see of a row that goes.
  public static func words(_ row: RowChange) -> String { (row.after ?? row.before ?? [:]).sorted { $0.key < $1.key }.map(\.value).filter { !$0.isEmpty }.prefix(2).joined(separator: ", ") }
  /// Without one row that can be seen there is nothing to say yes to.
  var showsARow: Bool { gone.contains { !Self.words($0).isEmpty } }
  /// Is it the very record of this receipt, in the same file, and does the box with the key say the same? Another one is never shown as a
  /// question, and never goes. A form without such a box has only the values: each one is there, and it is the one in the file.
  func takes(_ receipt: ReceiptView, _ form: Form = .sccvCustomer) -> Bool {
    gone.count == 1 && gone.allSatisfy { row in
      guard let file = receipt.file, same(file, row.file), let key = receipt.changedRowKey, same(key, row.key) else { return false }
      let before = row.before ?? [:]
      if let box = form.rowKey.box { return before[box].map { same($0, key) } == true }
      return before.count == receipt.fields.count && receipt.fields.allSatisfy { line in line.found.flatMap { found in before[line.key].map { same($0, found) } } == true }
    }
  }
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
  /// Two minutes on the clock from the tap, also while the app is hidden. A timer of a sleeping app comes too late, so the clock is asked too.
  private let until: TimeInterval
  private var front = false
  private var rung: TimeInterval?

  /// `ask` = one question, nil = not yet. `ring` = wakes the machine. What comes of the ring changes nothing here.
  init(_ id: String, clock: Clock, ask: @escaping () async throws -> UndoPreview?, ring: @escaping () -> Void) {
    (self.id, self.clock, self.ask, self.ring, until) = (id, clock, ask, ring, clock.steady() + Self.longest)
    stop = clock.later(Self.longest) { [weak self] in self?.end(.failure(UndoTrouble.slow)) }
  }

  /// The preview, or nil when nobody wants it any more. Whoever taps twice gets the same one.
  func value() async throws -> UndoPreview? {
    if let outcome { return try outcome.get() }
    return try await withCheckedThrowingContinuation { waiters.append($0) }
  }

  /// Is the app on the screen? Without anybody who looks it asks nothing and rings nobody.
  func look(_ now: Bool) {
    guard outcome == nil, now != front else { return }
    front = now
    again?()
    if now { question() }
  }

  func end(_ outcome: Result<UndoPreview?, any Error>) {
    guard self.outcome == nil else { return }
    self.outcome = outcome
    again?()
    stop?()
    for one in waiters { one.resume(with: outcome) }
    waiters = []
  }

  /// True when the time is over, and then it has ended.
  private func isLate() -> Bool {
    guard clock.steady() >= until else { return false }
    end(.failure(UndoTrouble.slow))
    return true
  }

  private func askAgain() { again = clock.later(Self.next) { [weak self] in self?.question() } }
  private func question() {
    guard outcome == nil, front, !asked, !isLate() else { return }
    asked = true
    Task {
      let answer: Result<UndoPreview?, any Error>
      do { answer = .success(try await ask()) } catch { answer = .failure(error) }
      asked = false
      // What comes after the time, or while nobody looks, counts no more. Whoever comes back is asked for a new one.
      guard outcome == nil, !isLate(), front else { return }
      switch answer {
      case .success(.some): return end(answer)
      case .success(nil): if rung.map({ clock.steady() - $0 >= Self.ring }) ?? true { rung = clock.steady(); ring() }
      case .failure(let error):
        guard let error = error as? ServerError else { return end(answer) }
        if error.word?.isFinal == true { return end(.failure(UndoTrouble.cannot)) }
        // The book has moved, or the question or its answer got lost. The next one can bring it.
        guard error.word?.isFinal == false || error.status == 0 || error.status >= 500 else { return end(answer) }
      }
      askAgain()
    }
  }
}
