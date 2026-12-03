// swift-tools-version: 6.2
import PackageDescription

let package = Package(
    name: "QuorumStudio",
    platforms: [
        .macOS(.v14),
        .iOS(.v17),
        .watchOS(.v10)
    ],
    products: [
        .library(name: "QuorumKit", targets: ["QuorumKit"]),
        .library(name: "QuorumUI", targets: ["QuorumUI"]),
        .executable(name: "QuorumMac", targets: ["QuorumMac"])
    ],
    targets: [
        .target(
            name: "QuorumKit",
            path: "Sources/QuorumKit"
        ),
        .target(
            name: "QuorumUI",
            dependencies: ["QuorumKit"],
            path: "Sources/QuorumUI"
        ),
        .executableTarget(
            name: "QuorumMac",
            dependencies: ["QuorumKit", "QuorumUI"],
            path: "Sources/QuorumMac"
        ),
        .testTarget(
            name: "QuorumKitTests",
            dependencies: ["QuorumKit", "QuorumUI"],
            path: "Tests/QuorumKitTests"
        )
    ]
)
