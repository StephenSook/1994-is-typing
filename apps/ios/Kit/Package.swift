// swift-tools-version: 6.2
// Everything the phone knows and decides, without a screen. `swift test` runs it on the Mac in seconds.
import PackageDescription

let package = Package(
  name: "Kit",
  defaultLocalization: "en",
  platforms: [.iOS(.v18), .macOS(.v15)],
  products: [.library(name: "Kit", targets: ["Kit"])],
  targets: [
    .target(name: "Kit", resources: [.process("Resources")], swiftSettings: [.treatAllWarnings(as: .error)]),
    .testTarget(name: "KitTests", dependencies: ["Kit"], swiftSettings: [.treatAllWarnings(as: .error)]),
  ],
  swiftLanguageModes: [.v6]
)
