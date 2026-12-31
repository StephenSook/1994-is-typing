import Kit
import SwiftUI

/// The label on the left and the value beside it. With very large letters the value goes under the label.
struct Row<Value: View, More: View>: View {
  let label: String
  var under = false, paper: Tint?, labelInk = Paint.muted
  @ViewBuilder let value: Value
  @ViewBuilder let more: More
  @Environment(\.dynamicTypeSize) private var size
  @ScaledMetric private var column: CGFloat = 104

  var body: some View {
    let big = size.isAccessibilitySize
    VStack(alignment: .leading, spacing: 0) {
      if big {
        VStack(alignment: .leading, spacing: 4) { title; value; more }.padding(.vertical, 12)
      } else {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
          title.frame(width: min(column, 150), alignment: .leading)
          VStack(alignment: .leading, spacing: 4) { value; more }.frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, 8).frame(minHeight: 56)
      }
      Rectangle().fill(under ? Paint.fieldLine : Paint.line).frame(height: 1).padding(.leading, big || !under ? 0 : min(column, 150) + 12).padding(.horizontal, under ? 0 : -20)
    }
    .padding(.horizontal, 20)
    .background { if let paper { Rectangle().fill(paper) } }
  }
  private var title: some View { Text(label).font(.subheadline).foregroundStyle(labelInk).fixedSize(horizontal: false, vertical: true).accessibilityHidden(true) }
}

/// One box while it can still be changed.
struct InputRow: View {
  let field: Field, form: FormModel
  @FocusState.Binding var box: String?
  let last: Bool, go: () -> Void

  var body: some View {
    let checked = form.checked(field), value = form.values[field.key] ?? ""
    let first = checked?.problems.first, asked = form.ask == field.key
    // A missing word is said only after Save. A letter that cannot fit is said at once.
    let problem = first.flatMap { asked || shownAtOnce($0) ? $0 : nil }
    let label = Words.label(field)
    Row(label: label, under: true, paper: problem == nil ? nil : Paint.stopSheet) {
      control(label, value).accessibilityHint(problem.map { Words.say($0, field, form.program) } ?? "")
    } more: {
      if let problem {
        Text(Words.say(problem, field, form.program)).font(.subheadline.weight(.medium)).foregroundStyle(Paint.stop).fixedSize(horizontal: false, vertical: true)
        if case .letter(let at, let letter) = problem { choices(value, at, letter) }
      } else if first == nil, !value.isEmpty, let shown = checked?.shown, shown != value, shown != value.uppercased() {
        // A date is shown with its month as a word, so nobody reads the day as the month.
        if field.kind == .date { Text(shown).font(.subheadline.weight(.medium)).foregroundStyle(Paint.text) } else { OldWay(label: Words.preview(program: form.program.called), text: shown) }
      }
    }
    .contentShape(.rect).onTapGesture { if field.box.choices == nil { box = field.key } }
  }

  private func shownAtOnce(_ problem: Problem) -> Bool {
    if case .letter = problem { return true }
    if case .length = problem { return true }
    return box != field.key && problem != .required
  }

  @ViewBuilder private func control(_ label: String, _ value: String) -> some View {
    if let choices = field.box.choices {
      Picker(label, selection: Binding(get: { value }, set: { form.change(field, to: $0) })) {
        if !field.box.required { Text(Words.empty).tag("") }
        ForEach(choices, id: \.self) { Text(word($0)).tag($0) }
      }
      .pickerStyle(.menu).labelsHidden().padding(.leading, -12).frame(minHeight: 44)
    } else {
      TextField(label, text: Binding(get: { form.values[field.key] ?? "" }, set: { form.change(field, to: $0) }), prompt: Text(field.kind == .date ? form.reader.example(day: 31, month: 12, year: 1994) : ""), axis: .horizontal)
        .font(.body.weight(.medium)).foregroundStyle(Paint.text).keyboardType(keys).autocorrectionDisabled()
        .textInputAutocapitalization(field.key == "state" ? .characters : .words)
        .submitLabel(last ? .done : .next).onSubmit(go).focused($box, equals: field.key).frame(minHeight: 40)
        .accessibilityLabel(label).accessibilityIdentifier("box-" + field.key)
    }
  }
  private var keys: UIKeyboardType { switch field.keys { case .text: .default; case .digits: .numberPad; case .phone: .phonePad; case .decimal: .decimalPad } }
  private func word(_ choice: String) -> String { field.means(choice, in: form.form).map { $0 ? Words.yes : Words.no } ?? choice }

  private func choices(_ value: String, _ at: Int, _ letter: String) -> some View {
    Flow(gap: 8, line: 8) {
      if let twin = twin(of: letter) { small(Words.buttonUse(letter: twin)) { form.change(field, to: replace(at: at, in: value, by: twin)) } }
      small(Words.buttonOmit) { form.change(field, to: replace(at: at, in: value, by: "")) }.accessibilityIdentifier("leave-out")
    }
    .padding(.vertical, 4)
  }
  private func small(_ label: String, _ run: @escaping () -> Void) -> some View {
    Button(action: run) {
      Text(label).font(.subheadline.weight(.semibold)).foregroundStyle(Paint.text).padding(.horizontal, 14).frame(minHeight: 44)
        .background(Paint.sheet, in: .rect(cornerRadius: 10, style: .continuous)).overlay { RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(Paint.fieldLine) }
    }
    .buttonStyle(.plain)
  }
}

/// How the old program writes it, in its own letters.
struct OldWay: View {
  let label: String, text: String
  var body: some View {
    Flow(gap: 8, line: 2) {
      Text(label).font(.footnote).foregroundStyle(Paint.muted)
      PixelText(text, Paint.text, size: 8, relativeTo: .footnote)
    }
    .accessibilityElement(children: .combine)
  }
}

/// One box after Save: closed, being typed in 1994, or typed.
struct SentRow: View {
  let field: Field, entry: Entry, station: Station, form: FormModel

  private var phase: LiveEvent.BoxPhase? { station.page?.boxes[entry.id]?[field.key] }
  private var typed: String {
    guard let screen = station.page?.screen, let table = OldType.letters?.table(screen.table) else { return "" }
    return typedSoFar(screen, table, at: field.box.at)
  }
  /// What the receipt found in the file for this box. Only from a job that is saved.
  private var found: ReceiptView.Line? {
    guard let job = station.job(entry.id), job.state == .saved else { return nil }
    return job.receipt?.fields.first { $0.key == field.key }
  }

  var body: some View {
    let value = entry.values[field.key] ?? entry.send[field.key] ?? "", now = phase == .started && station.job(entry.id)?.state == .typing
    let right = phase == .matched || found.map { $0.asked != nil && $0.found == $0.asked } == true
    let old = found?.shown ?? (phase == .matched || phase == .changed ? typed : "")
    Row(label: Words.label(field), paper: now ? Paint.typing : nil, labelInk: now ? Paint.onTyping : Paint.muted) {
      if now { Crossing(typed: typed, rest: stillToCome(value, typed: typed)) } else {
        HStack(alignment: .firstTextBaseline) {
          Text(word(value)).font(.body.weight(.medium)).foregroundStyle(Paint.text).fixedSize(horizontal: false, vertical: true)
          Spacer(minLength: 8)
          if right { Image(systemName: "checkmark").font(.body.bold()).foregroundStyle(Paint.good).accessibilityLabel(Words.typed) }
        }
      }
    } more: {
      if !now, !old.isEmpty {
        if phase == .changed { OldWay(label: Words.changed(program: form.program.called), text: old) }
        else if old != value.uppercased(), old != value { OldWay(label: Words.wrote(program: form.program.called), text: old) }
      }
    }
    .accessibilityElement(children: .combine)
    .accessibilityLabel(Words.label(field)).accessibilityValue(now ? Words.typingBox(label: Words.label(field)) : word(value) + (right ? ", " + Words.typed : ""))
    .accessibilityIdentifier("sent-" + field.key)
  }
  private func word(_ value: String) -> String {
    field.means(value, in: form.form).flatMap { field.box.choices == nil ? nil : $0 ? Words.yes : Words.no } ?? (value.isEmpty ? Words.empty : value)
  }
}

/// A word on its way: what 1994 has already stands in its own letters, the rest still in ours.
struct Crossing: View {
  let typed: String, rest: String
  @Environment(\.accessibilityReduceMotion) private var still
  @ScaledMetric private var cursor: CGFloat = 11
  var body: some View {
    HStack(alignment: .lastTextBaseline, spacing: 0) {
      if !typed.isEmpty { PixelText(String(typed.suffix(14)), Paint.onTyping, size: 9).fixedSize().alignmentGuide(.lastTextBaseline) { $0.height * 0.8 } }
      TimelineView(.periodic(from: .now, by: 0.27)) { time in
        let on = still || Int(time.date.timeIntervalSinceReferenceDate / 0.27) % 2 == 0
        Rectangle().fill(Paint.onTyping).frame(width: cursor, height: 3).opacity(on ? 1 : 0)
      }
      .frame(width: cursor, height: 3)
      Text(rest).font(.body.weight(.medium)).foregroundStyle(Paint.onTyping).lineLimit(1).padding(.leading, 2)
    }
    .environment(\.layoutDirection, .leftToRight)
    .frame(minHeight: 24)
  }
}
