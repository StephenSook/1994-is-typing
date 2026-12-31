import AVFoundation
import Kit
import SwiftUI
import VisionKit

/// Reads a barcode, the number of a car or our own code. What fits no box asks, and nothing is filled in by a guess.
struct ScanView: View {
  let form: FormModel, station: Station, joining: Bool, home: () -> Void
  @State private var typed = ""
  @State private var asks: (text: String, boxes: [Field], doubt: Bool)?
  @State private var says: String?
  @State private var allowed = AVCaptureDevice.authorizationStatus(for: .video)
  @State private var working = false
  @Environment(\.dismiss) private var dismiss
  @Environment(\.openURL) private var open

  var body: some View {
    NavigationStack {
      ScrollView {
        VStack(alignment: .leading, spacing: 16) {
          if joining, let asked = form.invited { InvitationView(asked: asked, form: form, station: station) { home(); dismiss() } } else { looking }
        }
        .padding(20)
      }
      .background(Paint.sheet)
      .navigationTitle(joining ? Words.join : Words.scan).navigationBarTitleDisplayMode(.inline)
      .toolbar { ToolbarItem(placement: .cancellationAction) { Button { dismiss() } label: { Label(Words.buttonClose, systemImage: "xmark") }.accessibilityIdentifier("close").disabled(form.joining) } }
      .task { if allowed == .notDetermined, DataScannerViewController.isSupported { allowed = await AVCaptureDevice.requestAccess(for: .video) ? .authorized : .denied } }
    }
    .interactiveDismissDisabled(form.joining)
    // Closing the page is a no.
    .onDisappear { if joining { form.decline() } }
  }

  @ViewBuilder private var looking: some View {
    camera
    if let asks { boxes(asks.text, asks.boxes, asks.doubt) } else {
      // Without a camera there is nothing to hold a code in front of.
      if let line = says ?? (joining ? Words.joinHint : DataScannerViewController.isSupported ? Words.scanHint : nil) { Text(line).font(.body).foregroundStyle(says == nil ? Paint.muted : Paint.stop) }
      HStack(spacing: 10) {
        TextField(Words.code, text: $typed).font(.body.weight(.medium)).textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.done).onSubmit { heard(typed, byHand: true) }
          .padding(.horizontal, 14).frame(minHeight: 56).overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Paint.fieldLine) }
          .accessibilityIdentifier("code")
        Button { heard(typed, byHand: true) } label: { Image(systemName: "arrow.forward").font(.body.bold()) }.buttonStyle(MainButton()).frame(width: 56).disabled(typed.isEmpty || working).accessibilityLabel(Words.buttonNext)
      }
    }
    if let trouble = form.trouble { Trouble(trouble: trouble) }
  }

  @ViewBuilder private var camera: some View {
    if !DataScannerViewController.isSupported { note(Words.cameraNone, "barcode.viewfinder") }
    else if allowed == .denied || allowed == .restricted {
      note(Words.cameraOff, "camera")
      Button(Words.openSettings) { if let url = URL(string: UIApplication.openSettingsURLString) { open(url) } }.buttonStyle(SecondButton())
    } else if allowed == .authorized, asks == nil {
      Scanner(joining: joining) { heard($0, byHand: false) }.frame(height: 300).clipShape(.rect(cornerRadius: 14, style: .continuous)).accessibilityLabel(Words.scanHint)
    }
  }
  private func note(_ text: String, _ symbol: String) -> some View {
    HStack(spacing: 12) {
      Image(systemName: symbol).font(.title2).accessibilityHidden(true)
      Text(text).font(.body)
    }
    .foregroundStyle(Paint.text).padding(16).frame(maxWidth: .infinity, alignment: .leading).background(Paint.warnSheet, in: .rect(cornerRadius: 14, style: .continuous))
  }

  private func boxes(_ text: String, _ boxes: [Field], _ doubt: Bool) -> some View {
    VStack(alignment: .leading, spacing: 10) {
      Text(verbatim: text).font(.title3.monospaced().bold()).foregroundStyle(Paint.text).textSelection(.enabled)
      if doubt { Text(Words.checkDigit).font(.subheadline).foregroundStyle(Paint.warn) }
      Text(Words.whichBox).font(.headline).foregroundStyle(Paint.text).padding(.top, 6)
      ForEach(boxes, id: \.key) { box in Button(Words.label(box)) { fill(box, text) }.buttonStyle(SecondButton()) }
      Button(Words.buttonRetry) { asks = nil }.buttonStyle(QuietButton())
    }
  }
  private func fill(_ box: Field, _ text: String) {
    if form.shown != nil { form.another() }
    form.change(box, to: text)
    home()
    dismiss()
  }

  private func heard(_ raw: String, byHand: Bool) {
    guard !working, asks == nil, !raw.isEmpty else { return }
    let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    says = nil
    if joining {
      let read = Invitation(link: text, site: form.site) ?? (byHand ? Invitation(typed: text) : nil)
      guard case .token(let token)? = read else { says = Words.noInvitation; return }
      Task { await form.invite(token) }
      return
    }
    switch Scanned(text, form: form.form, fields: form.fields, reader: form.reader, site: form.site) {
    case .invitation: says = Words.notAValue
    case .noInvitation: says = Words.noInvitation
    case .record(let kind, let key): record(kind, key)
    case .fills(let box, let text): fill(box, text)
    case .asks(let text, let boxes): asks = (text, boxes, false)
    case .doubtful(let vin, let boxes): asks = (vin.text, boxes, true)
    case .fitsNothing: says = Words.fitsNothing
    }
  }
  private func record(_ kind: String, _ key: String) {
    guard kind == form.form.id else { says = Words.fitsNothing; return }
    working = true
    Task {
      await form.run {
        if let found = try await station.find(kind, key).first(where: { $0.row.key == key }) {
          form.open(found)
          home()
          dismiss()
        } else { says = Words.findNone }
      }
      working = false
    }
  }
}

/// The one question before this phone goes into another shop: what it leaves, where new entries go, what is lost.
struct InvitationView: View {
  let asked: FormModel.Invited, form: FormModel, station: Station, done: () -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      if station.shop != nil { Text(station.joinedMark.map { Words.inviteLeaveShop(shop: $0) } ?? Words.inviteLeaveOwn) }
      Text(Words.inviteGoes)
      Text(Words.inviteUnknown).font(.body).foregroundStyle(Paint.warn)
      ForEach(asked.leaving.lines(), id: \.self) { Text($0).font(.body.weight(.medium)).foregroundStyle(Paint.stop) }
      if let trouble = form.trouble { Trouble(trouble: trouble) }
      VStack(spacing: 10) {
        Button(Words.join) { Task { await form.accept(); if form.invited == nil { done() } } }.buttonStyle(MainButton()).disabled(form.joining).accessibilityIdentifier("join-yes")
        Button(Words.inviteStay) { form.decline(); done() }.buttonStyle(SecondButton()).disabled(form.joining).accessibilityIdentifier("join-no")
      }
      .padding(.top, 10)
    }
    .font(.title3.weight(.semibold)).foregroundStyle(Paint.text).fixedSize(horizontal: false, vertical: true)
    .accessibilityElement(children: .contain).accessibilityIdentifier("invitation")
  }
}

private struct Scanner: UIViewControllerRepresentable {
  let joining: Bool, heard: (String) -> Void

  func makeCoordinator() -> Hands { Hands(heard) }
  func makeUIViewController(context: Context) -> DataScannerViewController {
    // The number of a car is also printed as plain letters, so text is read too, but only when it is tapped.
    let kinds: Set<DataScannerViewController.RecognizedDataType> = joining ? [.barcode(symbologies: [.qr])] : [.barcode(), .text()]
    let scanner = DataScannerViewController(recognizedDataTypes: kinds, qualityLevel: .balanced, recognizesMultipleItems: true, isHighFrameRateTrackingEnabled: false, isHighlightingEnabled: true)
    scanner.delegate = context.coordinator
    return scanner
  }
  func updateUIViewController(_ scanner: DataScannerViewController, context: Context) {
    context.coordinator.heard = heard
    if !scanner.isScanning, DataScannerViewController.isAvailable { try? scanner.startScanning() }
  }
  static func dismantleUIViewController(_ scanner: DataScannerViewController, coordinator _: Hands) { scanner.stopScanning() }

  @MainActor final class Hands: NSObject, DataScannerViewControllerDelegate {
    var heard: (String) -> Void
    init(_ heard: @escaping (String) -> Void) { self.heard = heard }
    /// One barcode alone is taken at once. With more of them the person taps the right one.
    func dataScanner(_: DataScannerViewController, didAdd _: [RecognizedItem], allItems: [RecognizedItem]) {
      let codes = allItems.compactMap { if case .barcode(let code) = $0 { code.payloadStringValue } else { nil } }
      if Set(codes).count == 1 { heard(codes[0]) }
    }
    func dataScanner(_: DataScannerViewController, didTapOn item: RecognizedItem) {
      switch item {
      case .barcode(let code): if let text = code.payloadStringValue { heard(text) }
      case .text(let text): heard(text.transcript)
      @unknown default: break
      }
    }
  }
}
