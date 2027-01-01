// The tests of apps/web/test/phone/rules.test.ts, under the same names.
import Foundation
import Testing
@testable import Kit

@Suite struct RulesTests {
  func field(_ key: String, _ change: (inout Field) -> Void = { _ in }) -> Field {
    var f = Recorded.form.fields.first { $0.key == key }!
    change(&f)
    return f
  }
  func text(_ more: String) -> TextRule {
    var t = Recorded.form.text
    t.provenLetters += more
    return t
  }
  var text: TextRule { text("\u{e9}\u{c9}") }
  var name: Field { field("name") { $0.box.letters = .as_typed } }
  var credit: Field { field("credit") }
  var date: Field { field("since") }
  func letters(_ c: Checked) -> [String] { c.problems.compactMap { if case .letter(_, let l) = $0 { l } else { nil } } }

  @Test func accent_kept() {
    #expect(check(field("name") { $0.box.maxBytes = 4 }, text, "Jos\u{e9}") == Checked(send: "JOS\u{c9}", shown: "JOS\u{c9}", problems: []))
  }
  @Test func accent_lost_is_named() {
    let c = check(name, Recorded.form.text, "Jos\u{e9}")
    #expect(c.send == nil && c.problems == [.letter(at: 3, "\u{e9}")])
  }
  @Test func letter_that_cannot_fit_is_shown() {
    #expect(check(name, text, "\u{1f98a}\u{e9}\u{f1}\u{1f98a}").problems == [.letter(at: 0, "\u{1f98a}"), .letter(at: 2, "\u{f1}"), .letter(at: 3, "\u{1f98a}")])
  }
  /// Keyboards can send an accent as its own mark. Every mark is named, none is lost quietly.
  @Test func a_loose_accent_is_named() {
    #expect(check(name, text, "Jose\u{301}").problems == [.letter(at: 4, "\u{301}")])
  }
  @Test func too_long_is_not_cut() {
    let value = String(repeating: "a", count: name.box.maxBytes + 1)
    #expect(check(name, text, value) == Checked(send: nil, shown: value, problems: [.length(bytes: 41, limit: 40)]))
  }
  @Test func empty_required() {
    #expect(check(name, text, "   ").problems == [.required])
    #expect(check(date, text, "") == Checked(send: "", shown: "", problems: []))
  }
  @Test func capitals_shown_before_save() {
    #expect(check(field("name"), text, "Maria") == Checked(send: "MARIA", shown: "MARIA", problems: []))
    #expect(check(field("name"), text("\u{e9}"), "\u{e9}").send == nil)
  }
  @Test func unproven_table_plain_letters_only() {
    for map in [\TextRule.input, \.screen, \.storage] {
      var rule = text
      rule[keyPath: map].proof = .none
      #expect(check(name, rule, "Az 2").send == "Az 2")
      #expect(letters(check(name, rule, "\u{e9}.")) == ["\u{e9}", "."])
    }
  }
  @Test func a_pattern_may_be_written_with_its_own_marks() {
    let postcode = field("name") { ($0.box.mask, $0.box.maxBytes) = ("99999-999", 9) }
    for written in ["13010000", "13010-000", "13010 000", " 13010-000 "] { #expect(check(postcode, text, written) == Checked(send: "13010000", shown: "13010-000", problems: [])) }
    #expect(check(postcode, text, "13010-0000").problems == [.mask])
  }
  /// SCCV keeps the postcode as a number at the right end of its pattern.
  private var postcode: Field {
    field("credit") {
      $0.kind = .number
      ($0.box.mask, $0.box.maxBytes, $0.box.number) = ("99999-999", 8, NumberRule(decimal: ".", places: 0, stored: "dbf-N"))
    }
  }
  @Test func a_number_with_a_pattern_is_shown_as_on_the_old_screen() {
    for written in ["13010000", "13010-000", "13010 000"] { #expect(check(postcode, text, written) == Checked(send: "13010000", shown: "13010-000", problems: [])) }
    #expect(check(postcode, text, "13010-0000").send == nil)
    #expect(check(postcode, text, "13a").problems.first == .number)
  }
  @Test func a_number_loses_its_first_zeros_before_save() {
    #expect(check(postcode, text, "01310-100") == Checked(send: "1310100", shown: "1310-100", problems: []))
    #expect(check(field("credit"), text, "007").send == "7,00" && check(field("credit"), text, "0").send == "0,00")
  }
  @Test func small_letters_need_only_their_capitals_proven() {
    var capitals = text
    capitals.provenLetters = "AB\u{c9} "
    #expect(check(field("name"), capitals, "ab \u{e9}") == Checked(send: "AB \u{c9}", shown: "AB \u{c9}", problems: []))
    #expect(check(field("name"), capitals, "abc").problems == [.letter(at: 2, "c")])
    #expect(check(name, capitals, "ab").problems.count == 2)
  }
  @Test func old_pattern_is_shown() {
    #expect(check(field("phone"), text, "4045550100") == Checked(send: "4045550100", shown: "(4045)550-100", problems: []))
    let mixed = field("name") { $0.box.mask = "A9-X" }
    #expect(check(mixed, text, "\u{e9}1.").shown == "\u{c9}1-.")
    for bad in ["1A.", "AA.", "A123"] { #expect(check(mixed, text, bad).send == nil) }
  }
  @Test func a_number_may_be_written_with_its_own_marks() {
    #expect(check(field("phone"), text, "(4045) 550-100").send == "4045550100")
  }
  @Test func minus_refused() {
    #expect(check(credit, text, "-5").problems == [.minus])
    #expect(check(credit, text, "-5", Reader(allowMinus: true)).send == "-5,00")
  }
  @Test(arguments: [(".", ","), (",", ".")]) func rejects_a_possible_thousands_mark(_ decimal: String, _ other: String) {
    let box = field("credit") { $0.box.number!.decimal = decimal; $0.box.number!.places = 3 }
    #expect(check(box, text, "1\(decimal)234").send == "1\(decimal)234")
    #expect(check(box, text, "1\(other)23").send == "1\(decimal)230")
    #expect(check(box, text, "1\(other)234").problems == [.number])
  }
  @Test func decimal_places_are_exact_and_unknown_storage_fails_closed() {
    #expect(check(credit, text, "12.3").send == "12,30")
    #expect(check(credit, text, "0,01").shown == "0,01")
    for bad in ["1,234", "12e5", "1,2.3", "10000000", "\u{0661}\u{0662}"] { #expect(check(credit, text, bad).send == nil) }
    #expect(check(field("credit") { $0.box.number!.stored = "?" }, text, "5").send == nil)
  }
  @Test func wrong_date() {
    for bad in ["29/2/27", "0/12/20", "1/13/24", "01/01/1979", "1/1/2080", "1/2", "1/2/3/4"] { #expect(check(date, text, bad).send == nil) }
    #expect(check(date, text, "29/2/00").shown == "29 Feb 2000")
  }
  @Test func reader_order_century_window_and_old_date_are_distinct() {
    #expect(check(date, text, "2/3/2027", Reader(order: .mdy)) == Checked(send: "03/02/27", shown: "3 Feb 2027", problems: []))
    #expect(check(date, text, "80-02-03", Reader(order: .ymd)).shown == "3 Feb 1980")
    #expect(check(date, text, "3/2/79").shown == "3 Feb 2079")
    let unknown = field("since") { $0.box.date!.century = nil }
    #expect(check(unknown, text, "3/2/27").problems == [.century])
    #expect(check(unknown, text, "3/2/2027").send == nil)
    let full = field("since") { $0.box.date!.century = nil; $0.box.date!.yearDigits = 4; $0.box.maxBytes = 10 }
    #expect(check(full, text, "3/2/2027").send == "03/02/2027")
  }
  @Test func choice_is_checked_after_capitals() {
    let choice = field("name") { $0.kind = .choice; $0.box.choices = ["Y", "N"] }
    #expect(check(choice, text, "y").send == "Y")
    #expect(check(choice, text, "x").send == nil)
  }
  @Test func keeps_closing_marks_and_invents_none() {
    #expect(check(field("name") { $0.box.mask = "(99)" }, text, "12").shown == "(12)")
    #expect(check(field("phone"), text, "4045550").shown == "(4045)550")
  }
  @Test func checks_dates_in_the_calendar_of_the_box() {
    func calendar(_ kind: DateRule.Kind) -> Field {
      field("since") { $0.box.date!.calendar = kind; $0.box.date!.yearDigits = 4; $0.box.date!.century = nil; $0.box.maxBytes = 10 }
    }
    #expect(check(calendar(.buddhist), text, "29/2/2567").shown == "29 Feb 2567")
    #expect(check(calendar(.persian), text, "31/6/1403").send == "31/06/1403")
    #expect(check(calendar(.persian), text, "31/7/1403").send == nil)
  }
  @Test func bad_number_still_names_each_letter() {
    #expect(check(credit, text, "12\u{f1}").problems.contains(.letter(at: 2, "\u{f1}")))
  }
  @Test func a_pattern_does_not_double_the_marks() {
    #expect(check(field("since") { $0.box.mask = "99/99/99" }, text, "3/2/27") == Checked(send: "03/02/27", shown: "3 Feb 2027", problems: []))
    #expect(check(field("credit") { $0.box.mask = "99,99" }, text, "12.3") == Checked(send: "12,30", shown: "12,30", problems: []))
  }
}

@Suite struct LettersTests {
  @Test func twins() {
    let form = Form.sccvCustomer, name = form.fields.first { $0.key == "name" }!
    func twin(of letter: String) -> String? { Kit.twin(of: letter, in: name, form.text) }
    #expect(twin(of: "\u{142}") == "l" && twin(of: "\u{df}") == "ss" && twin(of: "\u{e9}") == "e")
    #expect(twin(of: "\u{1f98a}") == nil && twin(of: "a") == nil && twin(of: "\u{301}") == nil)
    #expect(replace(at: 4, in: "Mari\u{142}a", by: "l") == "Marila" && replace(at: 0, in: "\u{1f98a}a", by: "") == "a" && replace(at: 9, in: "a", by: "b") == "a")
  }
  /// The button may not offer what the next check then refuses.
  @Test(arguments: ["sccv", "alankar", "dhpos", "fluxo", "camera3"]) func every_letter_that_is_offered_is_taken_by_that_box(_ program: String) throws {
    let form = try Contract.read(Form.self, from: Data(contentsOf: Recorded.repo.appending(path: "programs/\(program)/form.json")))
    var offered = 0
    for field in form.fields {
      for scalar in (0x80...0x2fff as ClosedRange<UInt32>).compactMap(Unicode.Scalar.init) {
        let letter = String(scalar)
        guard let twin = twin(of: letter, in: field, form.text) else { continue }
        offered += 1
        let refused = check(field, form.text, replace(at: 1, in: "A" + letter + "B", by: twin)).problems.contains { if case .letter = $0 { true } else { false } }
        #expect(!refused, "\(field.key) \(letter) \(twin)")
      }
    }
    #expect(offered > 100)
    // The plain apostrophe is not in the table of every program.
    let box = try #require(form.fields.first { $0.kind == .text })
    #expect(twin(of: "\u{2019}", in: box, form.text) == (form.text.provenLetters.contains("'") ? "'" : nil))
  }
  @Test func the_word_crosses_letter_by_letter() {
    #expect(stillToCome("Sample, Maria", typed: "SAMPLE, MA") == "ria")
    #expect(stillToCome("0019 555 0101", typed: "(0019)5") == "55 0101")
    #expect(stillToCome("Jo\u{e3}o", typed: "JOA") == "o")
    #expect(stillToCome("Campinas", typed: "") == "Campinas")
  }
  @Test func receipt_counts_hidden_boxes_apart() throws {
    var r = Recorded.read(ReceiptView.self, "shapes/receipt-view")
    #expect(ReceiptChecks(r).screenRight && ReceiptChecks(r).fileRight)
    r.fields[0].found = "x"
    #expect(!ReceiptChecks(r).fileRight)
    r.fields[0].shown = nil
    #expect(!ReceiptChecks(r).screenRight)
    r.fields[0].notSeenOnScreen = true
    #expect(ReceiptChecks(r).screenRight && ReceiptChecks(r).hidden >= 1)
    (r.kind, r.rowsBefore, r.rowsAfter) = (.add, 5, 7)
    #expect(ReceiptChecks(r).rowsRight == false)
    r.rowsAfter = nil
    #expect(ReceiptChecks(r).rowsRight == nil)
    r.fields = []
    #expect(!ReceiptChecks(r).screenRight && !ReceiptChecks(r).fileRight)
  }
  @Test func the_rows_have_to_fit_the_kind_of_the_entry() throws {
    var r = Recorded.read(ReceiptView.self, "shapes/receipt-view")
    for (kind, before, after, right) in [(JobKind.add, 5, 6, true), (.add, 5, 5, false), (.edit, 5, 5, true), (.edit, 5, 6, false), (.undo, 6, 5, true), (.undo, 5, 5, false), (.restore, 5, 5, true)] as [(JobKind, Int, Int, Bool?)] {
      (r.kind, r.rowsBefore, r.rowsAfter) = (kind, before, after)
      #expect(ReceiptChecks(r).rowsRight == right, "\(kind) \(before) \(after)")
    }
  }
  @Test func letter_tables_are_the_webs_own() throws {
    let old = try OldLetters(Data(contentsOf: Recorded.repo.appending(path: "apps/web/src/look/crt/letters.json")))
    let t = old.table("cp860")
    #expect(t.known && t.letters[0x84] == "\u{e3}" && t.letters[65] == "A" && t.glyphs[65] == old.glyph("A"))
    let none = old.table("nobody")
    #expect(!none.known && none.letters[0x84] == nil && none.glyphs[0x84] == 0)
  }
  @Test func the_small_picture_follows_the_box() throws {
    let old = try OldLetters(Data(contentsOf: Recorded.repo.appending(path: "apps/web/src/look/crt/letters.json")))
    var cells = [UInt8](repeating: 32, count: 2000)
    for (i, c) in "Nome:".utf8.enumerated() { cells[9 * 80 + 30 + i] = c }
    let s = ScreenState(rows: 25, frame: 1, cells: cells, colours: cells, row: 9, col: 40, table: "cp860")
    let first = follow(s, old.table("cp860"), cols: 44, rows: 13, from: nil, box: [9, 36, 20])
    #expect(first == Corner(row: 5, col: 30))
    #expect(follow(s, old.table("cp860"), cols: 44, rows: 13, from: first, box: [10, 36, 20]) == first)
    #expect(typedSoFar(s, old.table("cp860"), at: [9, 30, 20]) == "Nome:     ")
    #expect(typedSoFar(s, old.table("cp860"), at: [9, 30, 5]) == "Nome:")
  }
}
