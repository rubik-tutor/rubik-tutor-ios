// swift-tools-version:5.9
//
// RubikTutorCore: the app's pure logic (no UIKit, no WebKit), as a Swift package.
// It builds and tests anywhere Swift runs, Linux included:
//
//     swift test
//
// The iOS app (project.yml) depends on it; what stays in the app is the thin layer
// that talks to WebKit and UIKit.
import PackageDescription

let package = Package(
    name: "RubikTutorCore",
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [
        .library(name: "RubikTutorCore", targets: ["RubikTutorCore"]),
    ],
    targets: [
        .target(name: "RubikTutorCore"),
        .testTarget(name: "RubikTutorCoreTests", dependencies: ["RubikTutorCore"]),
    ]
)
