import SwiftUI
/// The web's own tokens (index.css `--miras-*`), not new ones.
enum MirasPalette {
    static let indigo = Color(red: 67 / 255, green: 56 / 255, blue: 202 / 255)
    static let violet = Color(red: 139 / 255, green: 128 / 255, blue: 255 / 255)
    static let deep = Color(red: 30 / 255, green: 27 / 255, blue: 75 / 255)
    static let ground = Color(red: 10 / 255, green: 10 / 255, blue: 18 / 255)
    static let amber = Color(red: 251 / 255, green: 191 / 255, blue: 36 / 255)

    static var field: LinearGradient {
        LinearGradient(colors: [Color(red: 0.19, green: 0.17, blue: 0.55), Color(red: 0.07, green: 0.07, blue: 0.2)],
                       startPoint: .topLeading, endPoint: .bottomTrailing)
    }
}

