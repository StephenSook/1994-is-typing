// A small server on this Mac that speaks the contract: the database calls, the door and the live line. Only the UI tests use it.
// It writes plain JSON itself and does not use the app's types, so a mistake in those types cannot hide here.
import CryptoKit
import Foundation
import Network

final class ContractServer: @unchecked Sendable {
  typealias Object = [String: Any]
  static let guest = "0b7c0a4e-11de-4c4c-9d0b-94199419941a", other = "0b7c0a4e-11de-4c4c-9d0b-94199419941b"

  private let queue = DispatchQueue(label: "contract"), listener: NWListener
  private var live: [ObjectIdentifier: NWConnection] = [:], seq = 0, frame = 0
  private var _jobs: [Object] = [], _calls: [(path: String, body: Object)] = [], _lost: [(path: String, body: Object)] = [], _extra: Object?, _hides = false, _holds = false
  private var _door = "aws", _down = false, _records: [Object] = []
  /// The preview of an undo: it was asked for, a machine made it, no machine makes it, or the shop says this word.
  private var _asked = false, _made = false, _slow = false, _undo: String?, _late: TimeInterval = 0
  private var cells = [UInt8](repeating: 32, count: 2000), colours = [UInt8](repeating: 0x07, count: 2000), cursor = [9, 22]
  private(set) var port: UInt16 = 0
  var url: String { "http://127.0.0.1:\(port)" }

  init() throws {
    let options = NWParameters.tcp
    // The very address that the app calls. A listener on every address can get a number that another program already has on this one, and then the calls go there.
    options.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
    listener = try NWListener(using: options)
    drawForm()
    let ready = DispatchSemaphore(value: 0)
    listener.stateUpdateHandler = { if case .ready = $0 { ready.signal() } }
    listener.newConnectionHandler = { [weak self] in self?.accept($0) }
    listener.start(queue: queue)
    guard ready.wait(timeout: .now() + 10) == .success, let port = listener.port?.rawValue else { throw URLError(.cannotConnectToHost) }
    self.port = port
  }
  func stop() {
    listener.cancel()
    queue.sync { for one in live.values { one.cancel() } }
  }

  // MARK: What a test says and asks

  /// "aws", "starting", "busy" or "ended".
  var door: String { get { queue.sync { _door } } set { queue.sync { _door = newValue } } }
  /// Answers nothing, as when there is no way to the server.
  var down: Bool { get { queue.sync { _down } } set { queue.sync { _down = newValue; if newValue { for one in live.values { one.cancel() }; live = [:] } } } }
  /// Every answer of the database and the door comes so many seconds late.
  var late: TimeInterval { get { queue.sync { _late } } set { queue.sync { _late = newValue } } }
  var calls: [(path: String, body: Object)] { queue.sync { _calls } }
  /// What came while the server was down. Nobody answered it.
  var lost: [(path: String, body: Object)] { queue.sync { _lost } }
  /// A box that stands in every receipt as it is here: one that the machine filled by itself, or another answer about one that was sent.
  var extra: Object? { get { queue.sync { _extra } } set { queue.sync { _extra = newValue } } }
  /// The receipt says that it leaves out a box that this role may not see.
  var hides: Bool { get { queue.sync { _hides } } set { queue.sync { _hides = newValue } } }
  var jobs: [Object] { queue.sync { _jobs } }
  /// The picture of the old screen is not sent yet. It comes at the moment when this ends.
  var holdsScreen: Bool { get { queue.sync { _holds } } set { queue.sync { _holds = newValue; if !newValue { screen() } } } }
  /// No machine makes the preview of an undo.
  var slowUndo: Bool { get { queue.sync { _slow } } set { queue.sync { _slow = newValue } } }
  /// The word with which the shop says no to an undo.
  var noUndo: String? { get { queue.sync { _undo } } set { queue.sync { _undo = newValue } } }
  var records: [Object] { get { queue.sync { _records } } set { queue.sync { _records = newValue } } }

  func job(_ state: String, at i: Int = -1, version: Int, position: Int? = nil, reason: String? = nil) {
    queue.sync {
      let i = i < 0 ? _jobs.count - 1 : i
      guard _jobs.indices.contains(i) else { return }
      var job = _jobs[i]
      (job["state"], job["stateVersion"], job["queuePosition"], job["reason"], job["receipt"]) = (state, version, position, reason, nil)
      if state == "saved" { job["receipt"] = receipt(job) }
      _jobs[i] = job
      send(Self.shown(job).merging(["t": "job", "headRev": head]) { $1 })
    }
  }
  func say(_ event: Object) { queue.sync { send(event) } }

  /// Types the values of the newest job as the old program would, letter by letter, and stops inside one box when asked.
  func type(stopIn last: String? = nil, after letters: Int = 3) {
    let job = jobs.last ?? [:], id = job["id"] as? String ?? "", values = job["values"] as? [String: String] ?? [:]
    for (key, row, length, mask) in Self.boxes {
      guard let value = values[key] else { continue }
      say(["t": "box", "jobId": id, "key": key, "phase": "started"])
      queue.sync { put("", row, 22, 0x4f, width: length); cursor = [row, 22]; screen() }
      let shown = Self.masked(value, mask), stop = key == last
      for count in 1...max(1, shown.count) {
        if stop, count > letters { return }
        queue.sync { put(String(shown.prefix(count)), row, 22, 0x4f, width: length); cursor = [row, 22 + count]; screen() }
        Thread.sleep(forTimeInterval: 0.01)
      }
      say(["t": "box", "jobId": id, "key": key, "phase": "matched"])
    }
  }

  // MARK: The old screen

  private static let boxes: [(String, Int, Int, String?)] = [
    ("name", 9, 35, nil), ("address", 10, 45, nil), ("city", 11, 20, nil), ("postcode", 12, 9, "99999-999"), ("state", 13, 2, nil), ("phone", 14, 14, "(9999)999-9999"),
    ("rg", 15, 13, "999.999.999-9"), ("cic", 16, 15, "99999999999-999"), ("birthday", 17, 8, "99/99/99"),
  ]
  private static func masked(_ value: String, _ mask: String?) -> String {
    guard let mask, !value.contains(where: { "-/(.".contains($0) }) else { return value }
    var rest = Substring(value), out = ""
    for c in mask where !rest.isEmpty { out.append(c == "9" ? rest.removeFirst() : c) }
    return out
  }
  private func put(_ text: String, _ row: Int, _ col: Int, _ colour: UInt8, width: Int? = nil) {
    // The letters of code page 860 that the tests use.
    let high: [Character: UInt8] = ["\u{c3}": 0x8e, "\u{e3}": 0x84, "\u{e7}": 0x87, "\u{f5}": 0x94, "\u{e1}": 0xa0, "\u{2500}": 0xc4]
    let letters = text.map { $0.asciiValue ?? high[$0] ?? 63 }
    for i in 0..<max(letters.count, width ?? 0) where col + i < 80 { (cells[row * 80 + col + i], colours[row * 80 + col + i]) = (i < letters.count ? letters[i] : 32, colour) }
  }
  private func drawForm() {
    put("                    S.C.C.V - Controle de Concessionaria Versao 3.0", 1, 0, 0x1f, width: 80)
    put("  Clientes    Funcion\u{e1}rios    Fornecedores     Servi\u{e7}os    Relatorios", 2, 0, 0x4f, width: 80)
    for row in 3...5 { put("", row, 0, 0x30, width: 80) }
    put(String(repeating: "\u{2500}", count: 24) + " Manutencao de Clientes " + String(repeating: "\u{2500}", count: 32), 6, 0, 0x07, width: 80)
    for (row, label, width) in [(8, "Codigo....:", 5), (9, "Nome......:", 35), (10, "Endereco..:", 45), (11, "Cidade....:", 20), (12, "CEP.......:", 9), (13, "U.F.......:", 2),
                                (14, "Telefone..:", 14), (15, "R.G.......:", 13), (16, "CIC.......:", 15), (17, "Nascimento:", 8)] {
      put(label, row, 10, 0x07)
      put("", row, 22, 0x4f, width: width)
    }
    put("  901", 8, 22, 0x4f)
    put(" F1 Ajuda   F2 Grava   ESC Sai", 24, 0, 0x70, width: 80)
  }
  private func screen() {
    if _holds { return }
    frame += 1
    send(["t": "screen", "full": true, "frame": frame, "rows": 25, "cols": 80, "cells": Data(cells).base64EncodedString(), "colours": Data(colours).base64EncodedString(), "cursor": cursor, "table": "cp860"])
  }

  // MARK: The live line

  private var head: Int { _jobs.contains { $0["state"] as? String == "saved" } ? 42 : 41 }
  private static func shown(_ job: Object) -> Object { job.filter { ["id", "kind", "state", "stateVersion", "queuePosition", "reason", "receipt"].contains($0.key) } }
  /// How every function gives back a job: with the shop that it belongs to.
  private func told(_ job: Object) -> Object { Self.shown(job).merging(["shopId": shop, "rightsVersion": 1]) { $1 } }
  private var shop: String { _calls.contains { $0.path == "join_guest_shop" } ? Self.other : Self.guest }
  /// The record that an entry wrote. The program picks the number of a new customer, and it stands on the old screen.
  private static func key(_ job: Object) -> String { (job["editsRow"] as? Object)?["key"] as? String ?? picked }
  private static let picked = "901"
  private func receipt(_ job: Object) -> Object {
    let values = job["values"] as? [String: String] ?? [:], kind = job["kind"] as? String, key = Self.key(job)
    var out: Object = ["jobId": job["id"]!, "kind": job["kind"]!, "rev": 42, "device": "phone", "file": "CVBCLIEN.DBF", "ms": 7420, "hidden": [String](), "place": "cloud"]
    if kind == "undo" {
      let target = _jobs.first { $0["id"] as? String == job["targetJobId"] as? String } ?? [:]
      return out.merging(["targetJobId": job["targetJobId"]!, "goneRowKey": Self.key(target), "laterJobsSame": true, "rowsBefore": 23, "rowsAfter": 22, "fields": [Object]()]) { $1 }
    }
    // Every box of the request, also an empty one. And the number that the program picked, which nobody asked for.
    var fields: [Object] = Self.boxes.compactMap { box in values[box.0].map { ["key": box.0, "asked": $0, "shown": Self.masked($0, box.3), "found": $0] } }
    if let group = values["group"] { fields.append(["key": "group", "asked": group, "shown": group, "found": group]) }
    if kind == "add" { fields.insert(["key": "code", "shown": key, "found": key], at: 0) }
    if let extra = _extra { fields = fields.filter { $0["key"] as? String != extra["key"] as? String } + [extra] }
    if _hides {
      out["hidden"] = ["address"]
      fields.removeAll { $0["key"] as? String == "address" }
    }
    (out["changedRowKey"], out["rowsBefore"], out["rowsAfter"], out["fields"]) = (key, 22, kind == "add" ? 23 : 22, fields)
    return out
  }
  private func snapshot() {
    send(["t": "snapshot", "headRev": head, "eventNo": 100 + seq, "rightsVersion": 1, "power": "on", "paused": false, "jobs": _jobs.map(Self.shown)])
    screen()
  }
  private func send(_ event: Object) {
    seq += 1
    guard let text = try? JSONSerialization.data(withJSONObject: event.merging(["shopId": shop, "fence": 7, "seq": seq]) { $1 }) else { return }
    var data = Data([0x81])
    if text.count < 126 { data.append(UInt8(text.count)) } else { data.append(contentsOf: [126, UInt8(text.count >> 8), UInt8(text.count & 255)]) }
    for one in live.values { one.send(content: data + text, completion: .idempotent) }
  }
  private func hear(_ connection: NWConnection, _ buffer: Data) {
    var rest = [UInt8](buffer)
    while rest.count >= 6 {
      let size = Int(rest[1] & 127), from = size == 126 ? 4 : 2, length = size == 126 ? Int(rest[2]) << 8 | Int(rest[3]) : size
      guard rest.count >= from + 4 + length else { break }
      let mask = rest[from..<from + 4], body = rest[(from + 4)..<(from + 4 + length)].enumerated().map { $1 ^ mask[from + $0 % 4] }
      if rest[0] & 15 == 8 { live[ObjectIdentifier(connection)] = nil; connection.cancel(); return }
      if rest[0] & 15 == 1, let said = try? JSONSerialization.jsonObject(with: Data(body)) as? Object, let kind = said["t"] as? String {
        if kind == "need_snapshot" { snapshot() } else if kind == "need_full_screen" { screen() }
      }
      rest = Array(rest.dropFirst(from + 4 + length))
    }
    let left = Data(rest)
    connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, over, error in
      if let data, !data.isEmpty { self?.hear(connection, left + data) } else if over || error != nil { self?.live[ObjectIdentifier(connection)] = nil }
    }
  }

  // MARK: HTTP

  private func accept(_ connection: NWConnection) {
    connection.start(queue: queue)
    read(connection, Data())
  }
  private func read(_ connection: NWConnection, _ before: Data) {
    connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, _, error in
      guard let self, let data, error == nil else { return connection.cancel() }
      let all = before + data
      guard let end = all.range(of: Data("\r\n\r\n".utf8)) else { return self.read(connection, all) }
      let lines = String(decoding: all[..<end.lowerBound], as: UTF8.self).components(separatedBy: "\r\n")
      var headers: [String: String] = [:]
      for line in lines.dropFirst() { let p = line.split(separator: ":", maxSplits: 1); headers[p[0].lowercased()] = p.last!.trimmingCharacters(in: .whitespaces) }
      let body = all[end.upperBound...]
      if self._down, headers["upgrade"] != nil { return connection.cancel() }
      if headers["upgrade"]?.lowercased() == "websocket" {
        let key = headers["sec-websocket-key"]! + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
        let accept = Data(Insecure.SHA1.hash(data: Data(key.utf8))).base64EncodedString()
        connection.send(content: Data("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: \(accept)\r\nSec-WebSocket-Protocol: lambda-microvms\r\n\r\n".utf8), completion: .idempotent)
        self.live[ObjectIdentifier(connection)] = connection
        self.snapshot()
        return self.hear(connection, Data(body))
      }
      guard body.count >= Int(headers["content-length"] ?? "0") ?? 0 else { return self.read(connection, all) }
      let path = String(lines[0].split(separator: " ")[1].split(separator: "/").last ?? "")
      let said = (try? JSONSerialization.jsonObject(with: Data(body))) as? Object ?? [:]
      if self._down {
        self._lost.append((path, said))
        return connection.cancel()
      }
      self._calls.append((path, said))
      let (status, answer) = self.answer(path, said)
      let out = (try? JSONSerialization.data(withJSONObject: answer, options: .fragmentsAllowed)) ?? Data()
      self.queue.asyncAfter(deadline: .now() + self._late) {
        connection.send(content: Data("HTTP/1.1 \(status) X\r\nContent-Type: application/json\r\nContent-Length: \(out.count)\r\nConnection: close\r\n\r\n".utf8) + out, completion: .contentProcessed { _ in connection.cancel() })
      }
    }
  }
  private func answer(_ path: String, _ said: Object) -> (Int, Any) {
    let later = ISO8601DateFormatter().string(from: Date(timeIntervalSinceNow: 3600))
    switch path {
    case "open_guest_shop": return (200, ["shopId": Self.guest, "guestCredential": "guest-of-the-test-0001", "endsAt": later])
    case "join_guest_shop": return said["invitation"] as? String == "good-invitation-0123456789" ? (200, ["shopId": Self.other, "guestCredential": "guest-of-the-test-0002", "endsAt": later]) : (404, ["code": "NO_INVITATION"])
    case "door":
      if _door == "starting" { return (202, ["source": "starting", "waitingFor": "machine", "retryAfterSeconds": 1]) }
      if _door == "ended" { return (401, ["code": "ENDED"]) }
      if _door == "busy" { return (503, ["source": "practice", "reason": "full"]) }
      return (200, ["source": "aws", "url": "wss://machine.example.com/live", "token": "test", "port": 8080, "endsAt": later, "sees": "everything"])
    case "wake":
      if _asked, !_slow { _made = true }
      return (200, ["state": "starting"])
    case "add_job":
      guard let job = said["job"] as? Object, let id = job["id"] as? String else { return (400, ["code": "BAD"]) }
      if let known = _jobs.first(where: { $0["id"] as? String == id }) { return (200, told(known)) }
      // The database fills in the box that stays the same in every new record. A phone that sends it, or the picked number, is refused.
      var values = job["values"] as? [String: String] ?? [:]
      if job["kind"] as? String == "add" {
        guard values["group"] == nil, values["code"] == nil else { return (400, ["code": "22000"]) }
        values["group"] = "N"
      }
      _jobs.append(["id": id, "kind": job["kind"]!, "state": "waiting", "stateVersion": 1, "queuePosition": _jobs.count { $0["state"] as? String == "waiting" }, "values": values, "editsRow": job["editsRow"] ?? NSNull()])
      return (200, told(_jobs.last!))
    case "read_job": return (200, _jobs.first { $0["id"] as? String == said["job_id"] as? String }.map(told) ?? NSNull())
    case "find_records":
      let query = (said["query"] as? String ?? "").lowercased()
      return (200, _records.filter { row in ((row["values"] as? [String: String])?.values.contains { $0.lowercased().contains(query) } ?? false) || row["key"] as? String == query })
    case "preview_undo":
      // As the real one: the first answer is always null, and the machine makes the preview after the bell was rung.
      if let word = _undo { return (409, ["code": "PT409", "details": word]) }
      if !_made { _asked = true; return (200, NSNull()) }
      let target = _jobs.first { $0["id"] as? String == said["target_job_id"] as? String } ?? [:], values = target["values"] as? [String: String] ?? [:]
      return (200, ["previewId": "7d1e9a52-61c4-4b0e-9f0a-3c5b8e2d7f11", "targetJobId": said["target_job_id"]!, "expectedHead": said["expected_head"]!, "laterJobs": 0, "endsAt": later,
                    "gone": [["file": "CVBCLIEN.DBF", "rowNumber": 23, "key": Self.key(target), "before": values.merging(["code": Self.key(target)]) { $1 }, "after": NSNull(), "beforeBytes": NSNull(), "afterBytes": NSNull()]]])
    case "request_undo", "keep_mine":
      let target = _calls.last { $0.path == "preview_undo" }?.body["target_job_id"]
      _jobs.append(["id": said["request_id"]!, "kind": path == "keep_mine" ? "edit" : "undo", "targetJobId": target ?? NSNull(), "state": "waiting", "stateVersion": 1, "queuePosition": 0])
      return (200, told(_jobs.last!))
    case "end_guest_shop", "end_guest_session": return (200, NSNull())
    default: return (404, ["code": "NO_FUNCTION"])
    }
  }
}
