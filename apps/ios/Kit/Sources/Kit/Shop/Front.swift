// The app comes onto the screen and leaves it. Each of the two takes a while, and the other one can begin before it is done. So after every
// wait each looks whether it is still true.
@MainActor public final class Front {
  public private(set) var active = false
  let station: Station
  private let form: FormModel
  /// What the app has to do besides: once at its start, when the person is back, and to send for a moment without a screen.
  private let begin: @MainActor () async -> Void, stop: @MainActor () async -> Void, send: @MainActor () async -> Void
  public init(_ station: Station, _ form: FormModel, active: Bool = false, begin: @escaping @MainActor () async -> Void = {}, stop: @escaping @MainActor () async -> Void = {}, send: @escaping @MainActor () async -> Void = {}) {
    (self.station, self.form, self.active, self.begin, self.stop, self.send) = (station, form, active, begin, stop, send)
  }

  public func here() async {
    active = true
    // That somebody looks is known at once, whatever the sending waits for. And the sending does not wait for the line.
    async let sending: Void = goOn()
    await station.look(true)
    await sending
  }
  private func goOn() async {
    await begin()
    guard active else { return }
    await stop()
    guard active else { return }
    await station.sendAgain()
  }

  /// It gets a few seconds to finish what it is sending. For what is left the system wakes the app when the server can be reached.
  public func away() async {
    active = false
    // First the words in the form: the system may close the app at any moment from now on.
    await form.hold()
    guard !active else { return }
    await station.look(false)
    guard !active else { return }
    await send()
  }
}
