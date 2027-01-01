// What the person looks for in the shop's book. The same as apps/android/app/src/main/kotlin/typing1994/Search.kt.
import Observation

@MainActor @Observable public final class Search {
  public private(set) var rows: [Found]?
  public private(set) var trouble: FormModel.Trouble?
  /// What was found stood there, and it went with the right to see it.
  public private(set) var stood = false
  private let station: Station, form: Form
  @ObservationIgnored private var text = ""
  /// Where and under which right the last question went out.
  @ObservationIgnored private var asked: (shop: String?, turn: Int)?
  /// The shop said no to this very search. Only the person asks again then.
  @ObservationIgnored private var refused = false
  /// Only the newest question may write here.
  @ObservationIgnored private var number = 0

  public init(station: Station, form: Form = .sccvCustomer) { (self.station, self.form) = (station, form) }

  /// The person typed or tapped.
  public func look(_ query: String) async {
    number += 1
    text = query.trimmingCharacters(in: .whitespaces)
    if text.isEmpty { return (rows, trouble, asked, stood) = (nil, nil, nil, false) }
    await ask()
  }
  /// The right to see changed. What was found before that is gone. It is asked for again when the right is there again, but never because of
  /// its own no: that would go on without an end.
  public func again() async {
    guard let asked, asked.turn != station.turn else { return }
    takeAway()
    guard !refused, station.mayShow, asked.shop == station.shop?.shopId else { return }
    number += 1
    await ask()
  }
  private func takeAway() {
    if rows?.isEmpty == false { stood = true }
    rows = nil
  }
  private func ask() async {
    let (mine, turn) = (number, station.turn)
    (asked, refused) = ((station.shop?.shopId, turn), false)
    do {
      let found = try await station.find(form.id, text)
      if mine == number { (rows, trouble, stood) = (found, nil, false) }
    } catch {
      guard mine == number, !Task.isCancelled else { return }
      refused = (error as? ServerError)?.isNo == true
      // Something else took the right meanwhile. That is no word about this search.
      takeAway()
      trouble = refused || turn == station.turn ? FormModel.Trouble(error) : nil
    }
  }
}
