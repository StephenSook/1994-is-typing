// Wakes the app when the server can be reached again, also when the system closed it meanwhile. It never happens when the person closed
// the app themselves: then the line waits for the next start.
//
// A send in the background must come from a file, and the key of the shop travels in the body, so the system would need the key in a file.
// Instead the system only knocks at the server, with nothing in its hands. When anybody answers, the app wakes for some seconds, takes
// the key out of the Keychain and sends by itself, in the same way as on the screen.
import Foundation
import Kit

@MainActor final class Sender: NSObject {
  private let door: URL, heard: @MainActor () async -> Void
  /// Goes up with every stop, so that a slow start of a wait from before does not begin after it.
  private var turn = 0
  private var session: URLSession!

  /// `heard` = the server answered something, or nobody did for a whole day.
  init(door: URL, heard: @escaping @MainActor () async -> Void) {
    (self.door, self.heard) = (door, heard)
    super.init()
    let config = URLSessionConfiguration.background(withIdentifier: "app.oldtyping.line")
    config.sessionSendsLaunchEvents = true
    config.isDiscretionary = false
    config.waitsForConnectivity = true
    config.httpCookieStorage = nil
    config.urlCache = nil
    config.timeoutIntervalForResource = 24 * 3600
    session = URLSession(configuration: config, delegate: self, delegateQueue: .main)
  }

  func stop() async {
    turn += 1
    for task in await session.allTasks { task.cancel() }
  }

  /// One knock at a time. What the answer says does not matter, so a "not found" is as good as any.
  func wait(_ seconds: TimeInterval) async {
    turn += 1
    let turn = turn
    for task in await session.allTasks { task.cancel() }
    guard turn == self.turn else { return }
    let task = session.downloadTask(with: URLRequest(url: door, cachePolicy: .reloadIgnoringLocalCacheData))
    task.earliestBeginDate = Date(timeIntervalSinceNow: seconds)
    (task.countOfBytesClientExpectsToSend, task.countOfBytesClientExpectsToReceive) = (500, 2000)
    task.resume()
  }
}

extension Sender: URLSessionDownloadDelegate {
  nonisolated func urlSession(_: URLSession, downloadTask _: URLSessionDownloadTask, didFinishDownloadingTo _: URL) {}
  nonisolated func urlSession(_: URLSession, task _: URLSessionTask, didCompleteWithError error: (any Error)?) {
    if (error as? URLError)?.code == .cancelled { return }
    Task { @MainActor in await heard() }
  }
}
