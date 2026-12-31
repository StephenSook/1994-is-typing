// The colours of the form. The light ones are the web's. The dark ones keep the same roles, and a test measures both.
import SwiftUI

public struct Tint: Sendable, Equatable, ShapeStyle {
  public let light: UInt32, dark: UInt32
  public func color(_ scheme: ColorScheme) -> Color { Color(hex: scheme == .dark ? dark : light) }
  public func resolve(in environment: EnvironmentValues) -> Color { color(environment.colorScheme) }
}
extension Color {
  public init(hex: UInt32) { self.init(.sRGB, red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255) }
}

public enum Paint {
  public static let sheet = Tint(light: 0xffffff, dark: 0x131513), text = Tint(light: 0x1c1e1b, dark: 0xeceee9), muted = Tint(light: 0x565b53, dark: 0xa9aea4)
  public static let line = Tint(light: 0xdfe2dc, dark: 0x2e322d), fieldLine = Tint(light: 0x7d8279, dark: 0x7d8279)
  /// Words that can be tapped, and the one filled button.
  public static let action = Tint(light: 0x0b5d4b, dark: 0x74d3b8), onButton = Tint(light: 0xffffff, dark: 0x06251d)
  public static let good = Tint(light: 0x0b5d4b, dark: 0x74d3b8), goodSheet = Tint(light: 0xe2f1eb, dark: 0x13302a)
  public static let warn = Tint(light: 0x7a4a00, dark: 0xffc968), warnSheet = Tint(light: 0xfff1d6, dark: 0x352813)
  public static let stop = Tint(light: 0x9b1c1c, dark: 0xffaba4), stopSheet = Tint(light: 0xfde8e6, dark: 0x3d1c1a)
  /// The box that 1994 types into. Yellow by day and by night.
  public static let typing = Tint(light: 0xffe23d, dark: 0xffe23d), onTyping = Tint(light: 0x1c1e1b, dark: 0x1c1e1b)
  /// The old program's own blue, white and black. Nobody changes these.
  public static let oldBlue = Tint(light: 0x0000aa, dark: 0x0000aa), oldWhite = Tint(light: 0xffffff, dark: 0xffffff), oldBlack = Tint(light: 0x000000, dark: 0x000000)

  /// Words and what they stand on. All of them need 4.5 to 1.
  static let pairs: [(String, Tint, Tint)] = [
    ("text", text, sheet), ("muted", muted, sheet), ("action", action, sheet), ("button", onButton, action), ("text on good", text, goodSheet), ("muted on good", muted, goodSheet),
    ("good", good, goodSheet), ("warn", warn, warnSheet), ("text on warn", text, warnSheet), ("muted on warn", muted, warnSheet), ("stop", stop, stopSheet), ("text on stop", text, stopSheet),
    ("muted on stop", muted, stopSheet), ("typing", onTyping, typing), ("old", oldWhite, oldBlue), ("stop on sheet", stop, sheet), ("warn on sheet", warn, sheet),
  ]
}

/// The 16 colours of the old screen.
enum VGA {
  static let colours: [UInt32] = [0x000000, 0x0000aa, 0x00aa00, 0x00aaaa, 0xaa0000, 0xaa00aa, 0xaa5500, 0xaaaaaa, 0x555555, 0x5555ff, 0x55ff55, 0x55ffff, 0xff5555, 0xff55ff, 0xffff55, 0xffffff]
}
