// swift-tools-version:5.9
import PackageDescription
let package = Package(name: "Gal", platforms: [.macOS(.v13), .iOS(.v16)],
  targets: [.target(name: "Gal", path: "Sources/Gal"), .testTarget(name: "GalTests", dependencies: ["Gal"], path: "Tests/GalTests")])
