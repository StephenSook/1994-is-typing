// What the camera read, and which box it is for. Nothing is guessed: when it is not clear, the person is asked.
import Foundation

/// The 17 letters of a car. Its ninth letter proves the others (49 CFR 565.15).
public struct VIN: Sendable, Equatable {
  public let text: String
  /// Cars of North America must carry the proof. In Europe and elsewhere the ninth letter can be anything.
  public let proven: Bool

  private static let weights = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2]
  private static let values: [Character: Int] = {
    var all: [Character: Int] = [:]
    for (i, c) in "ABCDEFGH".enumerated() { all[c] = i + 1 }
    for (i, c) in "JKLMN".enumerated() { all[c] = i + 1 }
    (all["P"], all["R"]) = (7, 9)
    for (i, c) in "STUVWXYZ".enumerated() { all[c] = i + 2 }
    for (i, c) in "0123456789".enumerated() { all[c] = i }
    return all
  }()

  /// nil when it is not a VIN at all: another length, or a letter that no VIN has (I, O and Q).
  public init?(_ raw: String) {
    var text = raw.trimmed.uppercased()
    // Some labels put one "I" before the 17 letters, which is not part of the number.
    if text.count == 18, text.first == "I" { text.removeFirst() }
    let numbers = text.compactMap { Self.values[$0] }
    guard text.count == 17, numbers.count == 17 else { return nil }
    let rest = zip(numbers, Self.weights).map(*).reduce(0, +) % 11
    self.text = text
    proven = text[text.index(text.startIndex, offsetBy: 8)] == (rest == 10 ? "X" : Character(String(rest)))
  }
}

/// Our own QR labels. Proposed to the backend builder, not yet part of the contract.
public enum Label: Sendable, Equatable {
  /// 1994:join:<invitation>
  case join(String)
  /// 1994:record:<form>:<key>
  case record(form: String, key: String)

  public init?(_ text: String) {
    let parts = text.trimmed.split(separator: ":", maxSplits: 3, omittingEmptySubsequences: false).map(String.init)
    guard parts.count >= 3, parts[0] == "1994" else { return nil }
    switch parts[1] {
    case "join" where parts.count == 3 && (8...200).contains(parts[2].utf8.count) && parts[2].utf8.allSatisfy { (0x21...0x7e).contains($0) }: self = .join(parts[2])
    case "record" where parts.count == 4 && (1...80).contains(parts[2].count) && !parts[3].isEmpty: self = .record(form: parts[2], key: parts[3])
    default: return nil
    }
  }
  public var text: String {
    switch self {
    case .join(let invitation): "1994:join:" + invitation
    case .record(let form, let key): "1994:record:\(form):\(key)"
    }
  }
}

public enum Scanned: Sendable, Equatable {
  /// Our own label of a record.
  case record(form: String, key: String)
  /// An invitation to a shop. It is no value for a box, and its text is not handed on, so nothing can join from here.
  case invitation
  /// One box is made for it.
  case fills(Field, String)
  /// It fits these boxes, so the person says which one.
  case asks(String, [Field])
  /// A VIN whose own proof does not agree. It was read wrongly, or it is not from North America. The person decides.
  case doubtful(VIN, [Field])
  /// No box can hold it.
  case fitsNothing(String)

  public init(_ raw: String, form: Form, fields: [Field], reader: Reader) {
    switch Label(raw) {
    case .join: self = .invitation; return
    case .record(let form, let key): self = .record(form: form, key: key); return
    case nil: break
    }
    let vin = VIN(raw), text = vin?.text ?? raw.trimmed
    func holds(_ field: Field) -> Bool { [.text, .number].contains(field.kind) && !text.isEmpty && check(field, form.text, text, reader).problems.isEmpty }
    let boxes = fields.filter(holds)
    let own = boxes.filter { field in
      let names = [field.key, field.label, field.oldLabel, field.box.column].map { $0.lowercased() }
      return vin == nil ? names.contains { $0.contains("barcode") || ["ean", "upc", "sku"].contains($0) } : names.contains { $0 == "vin" || $0.contains("chassi") }
    }
    if boxes.isEmpty { self = .fitsNothing(text) }
    else if let vin, !vin.proven { self = .doubtful(vin, own.isEmpty ? boxes : own) }
    else if own.count == 1 { self = .fills(own[0], text) }
    else { self = .asks(text, boxes) }
  }
}
