// swift-tools-version: 6.2
// The camera reader and the careful typist from crates/mobile. The app does not use this package yet.
// First run ./scripts/mobile-core ios. It writes everything in build/.
import PackageDescription

let package = Package(
  name: "OldScreen",
  platforms: [.iOS(.v18)],
  products: [.library(name: "OldScreenReader", targets: ["OldScreenReader"])],
  dependencies: [.package(path: "../Kit")],
  targets: [
    .binaryTarget(name: "OldScreenFFI", path: "build/OldScreenFFI.xcframework"),
    // Generated code. It has a target of its own, in the Swift 5 mode.
    .target(name: "OldScreenCore", dependencies: ["OldScreenFFI"], path: "build/swift", swiftSettings: [.swiftLanguageMode(.v5)]),
    .target(name: "OldScreenReader", dependencies: ["OldScreenCore", "Kit"], swiftSettings: [.treatAllWarnings(as: .error)]),
    .testTarget(name: "OldScreenTests", dependencies: ["OldScreenReader"], swiftSettings: [.treatAllWarnings(as: .error)]),
  ],
  swiftLanguageModes: [.v6]
)
