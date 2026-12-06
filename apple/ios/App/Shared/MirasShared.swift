import Foundation
import SwiftUI
#if canImport(ActivityKit)
import ActivityKit
#endif

// MARK: - Shared between the app and its widget extension
//
// A *reading* of what the signed-in person's own screens already showed (the student's next activity and
// unread alerts, the teacher's open exams and waiting submissions). The app writes it; the widgets only
// read it. Nothing here decides anything, and it holds no token, cookie or password.

enum MirasShared {
    static let appGroup = "group.com.dralfailakawi.miras"
    static let snapshotFile = "briefing.json"

    static var container: URL? { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) }

    static func readBriefing() -> MirasBriefing? {
        guard let url = container?.appendingPathComponent(snapshotFile), let data = try? Data(contentsOf: url) else { return nil }
        let d = JSONDecoder(); d.dateDecodingStrategy = .secondsSince1970
        return try? d.decode(MirasBriefing.self, from: data)
    }

    static func writeBriefing(_ b: MirasBriefing) {
        guard let url = container?.appendingPathComponent(snapshotFile) else { return }
        let e = JSONEncoder(); e.dateEncodingStrategy = .secondsSince1970
        if let data = try? e.encode(b) { try? data.write(to: url, options: .atomic) }
    }

    static func clear() {
        guard let url = container?.appendingPathComponent(snapshotFile) else { return }
        try? FileManager.default.removeItem(at: url)
    }
}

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

#if canImport(ActivityKit)
/// The Live Activity: the exam or project that is running now (or about to start) for this person.
@available(iOS 16.1, *)
struct MirasLiveAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var title: String
        var course: String
        var kind: String        // "exam" | "project"
        var detail: String
        var start: Date?
        var end: Date
    }
    var role: String
}
#endif
