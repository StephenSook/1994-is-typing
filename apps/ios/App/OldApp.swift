import Kit
import SwiftUI

@main struct OldApp: App {
  @UIApplicationDelegateAdaptor private var system: SystemCalls
  @Environment(\.scenePhase) private var phase
  private let start = Start.shared, cover = Cover()

  var body: some Scene {
    WindowGroup {
      if let shop = start.shop {
        HomeView(station: shop.station, form: shop.form)
          .task { await shop.begin() }
      } else { Color.clear.background(Paint.sheet) }
    }
    .onChange(of: phase) { _, now in
      // First what is old goes, and then the cover.
      if now == .active { start.shop?.station.wakes() }
      cover.show(now != .active)
      switch now {
      case .active:
        start.open(inFront: true)
        Task { await start.shop?.here() }
      case .background: Task { await start.shop?.away() }
      default: break
      }
    }
  }
}

/// Hides the app whenever it is not the active one, because the system then takes the picture that stands among the last apps.
/// It is a window of its own, so it lies over every page that is open.
@MainActor final class Cover {
  private var windows: [UIWindow] = []
  func show(_ now: Bool) {
    #if DEBUG
      if !now { Sign.active.first() }
      // The last thing of all, also after the drawing.
      defer { if !now { Sign.uncovered.first() } }
    #endif
    // Drawn at once, and not at the end of this turn: what the app does next, with the disk for example, can take long.
    defer { CATransaction.flush() }
    guard now else {
      for window in windows { window.isHidden = true }
      return windows = []
    }
    guard windows.isEmpty else { return }
    windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.map { scene in
      let window = UIWindow(windowScene: scene)
      window.windowLevel = .alert + 1
      window.rootViewController = UIHostingController(rootView: PixelText(Words.brand, Paint.text, size: 8).frame(maxWidth: .infinity, maxHeight: .infinity).background(Paint.sheet).ignoresSafeArea()
        .accessibilityElement().accessibilityIdentifier("cover"))
      window.isHidden = false
      window.layoutIfNeeded()
      return window
    }
  }
}

/// The system starts the app again, without a screen, when the server answers.
final class SystemCalls: NSObject, UIApplicationDelegate {
  func application(_: UIApplication, handleEventsForBackgroundURLSession _: String, completionHandler: @escaping () -> Void) {
    let done = UncheckedDone(completionHandler)
    Task { @MainActor in
      await Start.shared.wokenUp()
      done.call()
    }
  }
}
private struct UncheckedDone: @unchecked Sendable {
  let call: () -> Void
  init(_ call: @escaping () -> Void) { self.call = call }
}
