import SwiftUI

// MARK: - Miras's identity on the watch
//
// The shell's own tokens (`MirasPalette` in apple/ios/App/Shared/MirasShared.swift, the widgets and the Live Activity; the web's
// `--miras-brand` as it lightens at night, DESIGN.md): the indigo field, the violet and the amber. The wrist keeps a black ground;
// the colours are for a touch only.

enum MirasWatchStyle {
    /// `--miras-brand` at night (#8B80FF).
    static let violet = Color(red: 139 / 255, green: 128 / 255, blue: 255 / 255)
    /// The Live Activity's own amber.
    static let amber = Color(red: 251 / 255, green: 191 / 255, blue: 36 / 255)
    /// The shell's deep indigo, for a card's fill.
    static let deep = Color(red: 30 / 255, green: 27 / 255, blue: 75 / 255)

    static let theme = WatchKitTheme(accent: violet, highlight: amber, card: deep.opacity(0.7))

    static func color(_ tone: MirasWristFace.Tone) -> Color {
        switch tone {
        case .calm: return theme.accent
        case .near: return theme.near
        case .call: return theme.late
        }
    }
}

/// The widget kinds, shared by the app (which reloads them) and the widget extension (which draws them).
enum MirasWatchKinds {
    static let face = "MirasWatchFace"
    static let stack = "MirasWatchStack"
}

extension View {
    func watchLanguage(_ text: MirasWatchText) -> some View { watchLanguage(arabic: text.arabic) }
}
