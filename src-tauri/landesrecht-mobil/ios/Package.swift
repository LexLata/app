// swift-tools-version:5.7
// Swift-Paket des Landesrecht-Plugins (unsichtbare WKWebView für den
// Landesrecht-Import). Quellordner klein geschrieben (Projektregel), daher
// mit ausdrücklichem `path:`.
import PackageDescription

let name = "tauri-plugin-lexlata-landesrecht"
let package = Package(
  name: name,
  platforms: [.iOS(.v16)],
  products: [.library(name: name, type: .static, targets: [name])],
  dependencies: [.package(name: "Tauri", path: "../.tauri/tauri-api")],
  targets: [.target(name: name, dependencies: ["Tauri"], path: "sources")]
)
