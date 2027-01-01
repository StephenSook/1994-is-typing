// The send that goes on while the app sleeps. The system does it, one job at a time, from a file, and starts the app again for
// the answer. It never happens when the person closed the app themselves: then the line waits for the next start.
import Foundation
import Kit

@MainActor final class Sender: NSObject {
  /// Written on the task, so that a new start of the app knows what the answer is about.
  private struct Note: Codable { var place: Int64, shop: String, id: String, kind: JobKind, step: Step, draft: String? }

  private let backend: Backend, folder: URL
  private var answers: [Int: Data] = [:], done: (() -> Void)?
  /// Goes up with every stop. An answer from before is not read any more. The job is still in the line, and the same number is the same job.
  private var turn = 0
  private var session: URLSession!

  init(backend: Backend, folder: URL) {
    (self.backend, self.folder) = (backend, folder)
    super.init()
    let config = URLSessionConfiguration.background(withIdentifier: "app.oldtyping.line")
    config.sessionSendsLaunchEvents = true
    config.isDiscretionary = false
    config.waitsForConnectivity = true
    config.httpCookieStorage = nil
    config.urlCache = nil
    // An entry that nobody could send for a day is sent by the app itself at its next start.
    config.timeoutIntervalForResource = 24 * 3600
    session = URLSession(configuration: config, delegate: self, delegateQueue: .main)
  }

  func whenDone(_ run: @escaping () -> Void) { done = run }

  /// The app sends by itself again, or everything is deleted. Nothing of a body stays on the disk.
  func stop() async {
    turn += 1
    answers = [:]
    for task in await session.allTasks { task.cancel() }
    try? FileManager.default.removeItem(at: folder)
  }

  func sendNext(of outbox: Outbox, after wait: TimeInterval = 0) async {
    let turn = turn
    guard let (waiting, job) = try? await outbox.next(), turn == self.turn, var request = try? Outbox.request(waiting, job, backend), let body = request.httpBody,
          let note = try? JSONEncoder().encode(Note(place: waiting.place, shop: job.job.shopId, id: job.job.id, kind: job.job.kind, step: waiting.step, draft: job.job.draftId)) else { return }
    request.httpBody = nil
    let file = folder.appending(path: job.job.id)
    do {
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      try body.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    } catch { return }
    let task = session.uploadTask(with: request, fromFile: file)
    task.taskDescription = String(decoding: note, as: UTF8.self)
    if wait > 0 { task.earliestBeginDate = Date(timeIntervalSinceNow: wait) }
    task.resume()
  }

  private func finished(_ number: Int, _ text: String?, _ status: Int, _ failure: (any Error)?) async {
    let data = answers.removeValue(forKey: number) ?? Data()
    guard let note = text.flatMap({ try? JSONDecoder().decode(Note.self, from: Data($0.utf8)) }) else { return }
    try? FileManager.default.removeItem(at: folder.appending(path: note.id))
    if (failure as? URLError)?.code == .cancelled { return }
    let turn = turn
    guard let outbox = Shop.shared.station.outbox, Shop.shared.station.shop?.shopId == note.shop else { return }
    let outcome = Outbox.outcome(data, status, failure, id: note.id, shopId: note.shop, kind: note.kind, draftId: note.draft, step: note.step)
    let goOn = (try? await outbox.settle(Waiting(place: note.place, body: Data(), step: note.step), outcome, id: note.id)) ?? false
    if turn == self.turn { await sendNext(of: outbox, after: goOn ? 0 : outbox.pause) }
  }
}

extension Sender: URLSessionDataDelegate {
  nonisolated func urlSession(_: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    // Of an answer that is too long only so much is kept that it is still seen as too long.
    MainActor.assumeIsolated { answers[dataTask.taskIdentifier, default: Data()].append(data.prefix(max(0, Backend.longest + 1 - (answers[dataTask.taskIdentifier]?.count ?? 0)))) }
  }
  nonisolated func urlSession(_: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?) {
    let (number, text, status) = (task.taskIdentifier, task.taskDescription, (task.response as? HTTPURLResponse)?.statusCode ?? 0)
    Task { @MainActor in await finished(number, text, status, error) }
  }
  /// No following to another address, as in the app's own calls.
  nonisolated func urlSession(_: URLSession, task _: URLSessionTask, willPerformHTTPRedirection _: HTTPURLResponse, newRequest _: URLRequest) async -> URLRequest? { nil }
  nonisolated func urlSessionDidFinishEvents(forBackgroundURLSession _: URLSession) {
    Task { @MainActor in
      done?()
      done = nil
    }
  }
}
