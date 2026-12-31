import Kit
import SwiftUI

@main struct OldApp: App {
  @UIApplicationDelegateAdaptor private var system: SystemCalls
  @Environment(\.scenePhase) private var phase
  private let shop = Shop.shared

  var body: some Scene {
    WindowGroup {
      HomeView(station: shop.station, form: shop.form)
        .task { await shop.begin() }
    }
    .onChange(of: phase) { _, now in
      switch now {
      case .active: Task { await shop.here() }
      case .background: Task { await shop.away() }
      default: break
      }
    }
  }
}

/// The system starts the app again, without a screen, when a send in the background is done.
final class SystemCalls: NSObject, UIApplicationDelegate {
  func application(_: UIApplication, handleEventsForBackgroundURLSession _: String, completionHandler: @escaping () -> Void) {
    let done = UncheckedDone(completionHandler)
    Task { @MainActor in
      await Shop.shared.wokenUp { done.call() }
    }
  }
}
private struct UncheckedDone: @unchecked Sendable {
  let call: () -> Void
  init(_ call: @escaping () -> Void) { self.call = call }
}
