// swift-tools-version:5.9
// Unit tests for the native screens' logic (cookies, JSON, cache, session, grades, exam windows).
// The sources are symlinks to the app's own files, so the tests run the code that ships.
// Run: cd apple/NativeTests && swift test
import PackageDescription

let package = Package(
    name: "NativeCore",
    platforms: [.macOS(.v13), .iOS(.v16)],
    targets: [
        .target(name: "NativeKit", path: "Sources/NativeKit"),
        .target(name: "MirasLogic", dependencies: ["NativeKit"], path: "Sources/MirasLogic"),
        // The Mac app's navigation boundary (apple/macos/Policy): pure Foundation, the file that ships.
        .target(name: "MacPolicy", path: "Sources/MacPolicy"),
        .testTarget(name: "NativeCoreTests", dependencies: ["NativeKit", "MirasLogic", "MacPolicy"], path: "Tests/NativeCoreTests"),
    ]
)
