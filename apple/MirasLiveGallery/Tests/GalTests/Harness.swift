// Derived from LiveActivityKit/Tests/LiveActivityKitTests/LiveGallery.swift (chrome and renderer only, no kit catalog): this package
// photographs MIRASEDU's own Live Activity faces. The kit itself is untouched. Run: see Catalog.swift.
// Run it with `LIVE_GALLERY_DIR=<scratch dir> swift test --filter LiveGalleryTests` (through heavy.sh). It writes PNGs and an
// index.html into that folder and nowhere else; the folder is never committed. See GALLERY.md.
#if canImport(SwiftUI)
import SwiftUI
import XCTest
import ImageIO
import UniformTypeIdentifiers
@testable import Gal

/// One pattern state to photograph. `make` builds the card for a surface and a language.
struct LiveGalleryEntry {
    var pattern: String
    var state: String
    var make: @MainActor (LiveSurface, Bool) -> AnyView
    var id: String { "\(pattern)-\(state)" }
}

/// The reference moment every state is built around, so the gallery is the same on every run.
let liveGalleryNow = Date(timeIntervalSince1970: 1_800_000_000)

/// The picture frame the gallery puts around a card: size, background, language, appearance and text size. This is harness
/// only; an app's card gets its width, background and environment from the system.
enum LiveGalleryChrome {
    /// The accessibility sizes the gallery also renders (the card caps text at accessibility1, so 3 shows the cap holds).
    static let accessibilitySizes: [(name: String, size: DynamicTypeSize)] = [("ax1", .accessibility1), ("ax3", .accessibility3)]
    static let accessibilitySurfaces: [LiveSurface] = [.lockScreen, .expanded, .small, .stand]

    @MainActor
    static func framed(_ card: AnyView, surface: LiveSurface, english: Bool, scheme: ColorScheme,
                       typeSize: DynamicTypeSize = .large) -> AnyView {
        let size = surface.designSize
        // At large text a banner is still at most 160 points tall (the system's cap), so the check uses that height.
        let height = typeSize.isAccessibilitySize && [.lockScreen, .expanded, .alwaysOn].contains(surface) ? 160 : size.height
        let background: Color = surface == .small ? Color(white: 0.09)
            : (surface.forcesDark ? .black : (scheme == .dark ? Color(white: 0.13) : Color(white: 0.95)))
        return AnyView(card
            .frame(width: size.width, height: height)
            .background(background)
            .liveCardLanguage(english: english)
            .environment(\.colorScheme, surface.forcesDark ? .dark : scheme)
            .environment(\.dynamicTypeSize, typeSize))
    }
}

enum LiveGalleryRenderer {
    /// PNG bytes of a view at its design size, or nil when the system cannot render it.
    @MainActor
    static func png(_ view: some View, scale: CGFloat = 2) -> Data? {
        let renderer = ImageRenderer(content: view)
        renderer.scale = scale
        guard let image = renderer.cgImage else { return nil }
        let data = NSMutableData()
        guard let dest = CGImageDestinationCreateWithData(data, UTType.png.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(dest, image, nil)
        return CGImageDestinationFinalize(dest) ? data as Data : nil
    }

    /// Writes `<pattern>-<state>/<surface>-<light|dark>-<ar|en>.png` for every entry and `index.html`. Returns the PNG count.
    @MainActor
    static func writeAll(_ entries: [LiveGalleryEntry], to dir: URL, surfaces: [LiveSurface] = LiveSurface.allCases,
                         schemes: [ColorScheme] = [.light, .dark]) throws -> Int {
        let fm = FileManager.default
        var count = 0
        var html = "<!doctype html><meta charset=utf-8><title>Live Activity gallery</title><style>body{font:13px system-ui;margin:16px;background:#888}h2{margin:24px 0 4px}table{border-collapse:collapse}td,th{padding:4px;vertical-align:top}img{display:block;max-width:420px}</style><h1>Live Activity kit gallery</h1>"
        for entry in entries {
            let folder = dir.appendingPathComponent(entry.id)
            try fm.createDirectory(at: folder, withIntermediateDirectories: true)
            html += "<h2>\(entry.pattern) / \(entry.state)</h2><table><tr><th>surface</th><th>light ar</th><th>light en</th><th>dark ar</th><th>dark en</th></tr>"
            for surface in surfaces {
                html += "<tr><th>\(surface.rawValue)</th>"
                for scheme in [ColorScheme.light, .dark] where schemes.contains(scheme) {
                    for english in [false, true] {
                        let name = "\(surface.rawValue)-\(scheme == .dark ? "dark" : "light")-\(english ? "en" : "ar").png"
                        let view = LiveGalleryChrome.framed(entry.make(surface, english), surface: surface, english: english, scheme: scheme)
                        guard let data = png(view) else { throw CocoaError(.fileWriteUnknown) }
                        try data.write(to: folder.appendingPathComponent(name))
                        html += "<td><img src=\"\(entry.id)/\(name)\"></td>"
                        count += 1
                    }
                }
                html += "</tr>"
            }
            for (name, size) in LiveGalleryChrome.accessibilitySizes {
                for surface in LiveGalleryChrome.accessibilitySurfaces {
                    html += "<tr><th>\(surface.rawValue) \(name)</th>"
                    for english in [false, true] {
                        let file = "\(surface.rawValue)-light-\(english ? "en" : "ar")-\(name).png"
                        let view = LiveGalleryChrome.framed(entry.make(surface, english), surface: surface, english: english, scheme: .light, typeSize: size)
                        guard let data = png(view) else { throw CocoaError(.fileWriteUnknown) }
                        try data.write(to: folder.appendingPathComponent(file))
                        html += "<td><img src=\"\(entry.id)/\(file)\"></td>"
                        count += 1
                    }
                    html += "</tr>"
                }
            }
            html += "</table>"
        }
        try html.write(to: dir.appendingPathComponent("index.html"), atomically: true, encoding: .utf8)
        return count
    }
}

#endif
