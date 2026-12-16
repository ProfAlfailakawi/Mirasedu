import Foundation
import Security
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
    /// No App Group: that capability cannot be registered through the App Store Connect API. The app and the
    /// widget extension share one keychain access group instead; its `$(AppIdentifierPrefix)` form is covered
    /// by the team wildcard that every automatic profile already carries, so no portal registration is needed.
    static let account = "briefing"
    static let service = "com.dralfailakawi.miras.shared"

    /// Resolved from Info.plist (`$(AppIdentifierPrefix)` is expanded at build time). Nil in unsigned builds.
    static var accessGroup: String? {
        guard let g = Bundle.main.object(forInfoDictionaryKey: "MirasSharedKeychainGroup") as? String,
              !g.isEmpty, !g.contains("$(") else { return nil }
        return g
    }

    private static func query() -> [String: Any] {
        var q: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                kSecAttrService as String: service,
                                kSecAttrAccount as String: account]
        if let g = accessGroup { q[kSecAttrAccessGroup as String] = g }
        return q
    }

    static func readBriefing() -> MirasBriefing? {
        var q = query()
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        let d = JSONDecoder(); d.dateDecodingStrategy = .secondsSince1970
        return try? d.decode(MirasBriefing.self, from: data)
    }

    static func writeBriefing(_ b: MirasBriefing) {
        let e = JSONEncoder(); e.dateEncodingStrategy = .secondsSince1970
        guard let data = try? e.encode(b) else { return }
        let update: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        if SecItemUpdate(query() as CFDictionary, update as CFDictionary) == errSecItemNotFound {
            var add = query()
            add[kSecValueData as String] = data
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(add as CFDictionary, nil)
        }
    }

    static func clear() { SecItemDelete(query() as CFDictionary) }   // the look switches are the person's own, not the account's: they stay

    // MARK: The two look switches («الاحتفال» and «المواسم»)
    // The app writes them, the Live Activity reads them (the extension cannot see the app's defaults). Absent means both on.

    static let lookAccount = "live-look"
    private static func lookQuery() -> [String: Any] {
        var q = query()
        q[kSecAttrAccount as String] = lookAccount
        return q
    }

    static func readLook() -> MirasLiveLook {
        var q = lookQuery()
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return MirasLiveLook() }
        return (try? JSONDecoder().decode(MirasLiveLook.self, from: data)) ?? MirasLiveLook()
    }

    static func writeLook(_ look: MirasLiveLook) {
        guard let data = try? JSONEncoder().encode(look) else { return }
        let update: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        if SecItemUpdate(lookQuery() as CFDictionary, update as CFDictionary) == errSecItemNotFound {
            var add = lookQuery()
            add[kSecValueData as String] = data
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(add as CFDictionary, nil)
        }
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
/// The Live Activity: the exam or project that is running now (or about to start) for this person. The card carries the KIND,
/// two moments, «handed in» and a language flag: never a title, a course, a name or a grade (MirasLiveBuild.swift).
@available(iOS 16.1, *)
struct MirasLiveAttributes: ActivityAttributes {
    typealias ContentState = MirasLiveCardState
    var role: String
}
#endif

#if canImport(ActivityKit)
/// A local file transfer only. No file name, project identifier or account information is included.
@available(iOS 16.2, *)
struct MirasUploadAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var phase: String
        var percent: Int
    }
    var id: String
}
#endif
