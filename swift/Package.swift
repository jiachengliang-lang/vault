// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "VaultKit",
    // VaultKit itself is platform-agnostic (Foundation only) so it builds and
    // tests on a Linux CI runner too; the floors below are what the SwiftUI
    // app layered on top will need.
    platforms: [.macOS(.v14), .iOS(.v17)],
    products: [
        .library(name: "VaultKit", targets: ["VaultKit"]),
    ],
    targets: [
        .target(
            name: "VaultKit",
            swiftSettings: [
                // Swift 6 language mode: data-race safety is checked at compile
                // time, so every type crossing an async boundary must be Sendable.
                .swiftLanguageMode(.v6),
            ]
        ),
        .testTarget(
            name: "VaultKitTests",
            dependencies: ["VaultKit"],
            swiftSettings: [.swiftLanguageMode(.v6)]
        ),
    ]
)
