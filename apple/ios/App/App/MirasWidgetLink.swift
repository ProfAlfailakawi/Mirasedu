import Foundation
import WidgetKit

/// The app's half of the widgets: a key for the signed-in person, a fresh reading while the app is open, and nothing left
/// behind after sign-out, another account or another role.
@MainActor
final class MirasWidgetLink {
    static let shared = MirasWidgetLink()

    private var refreshedAt = Date.distantPast
    private let deviceKey = "miras.widget.device"
    private let ownerKey = "miras.widget.owner"

    private lazy var enrollment: GlanceEnrollment<MirasGlance> = {
        var source = GlanceSource<MirasGlance>.miras
        let direct = source.send
        source.send = { request in
            // Enrolling is the one request that needs the person's session: it travels through the signed-in page.
            guard request.url?.lastPathComponent == "enroll" else { return await direct(request) }
            let session = await MainActor.run { MirasNative.shared.session.urlSession }
            guard let (data, response) = try? await session.data(for: request), let http = response as? HTTPURLResponse else { return nil }
            return (http.statusCode, data)
        }
        return GlanceEnrollment(source: source, prefix: "miras")
    }()

    private var deviceID: String {
        if let id = UserDefaults.standard.string(forKey: deviceKey) { return id }
        let id = UUID().uuidString
        UserDefaults.standard.set(id, forKey: deviceKey)
        return id
    }

    /// Who the phone's reading belongs to: the account and its role.
    static func owner(_ info: MirasSessionInfo) -> String { "\(info.role.rawValue):\(info.userId)" }

    /// The session changed. Another person or another role keeps nothing of the one before.
    func account(_ info: MirasSessionInfo) {
        if let stored = UserDefaults.standard.string(forKey: ownerKey), stored != Self.owner(info) { signedOut() }
    }

    /// A reading the app's screens have just loaded. `at` is when the network answered it; an older offline copy never
    /// replaces a newer reading, and is stored with its own age.
    func update(_ reading: MirasGlance, at: Date) {
        guard let me = MirasNative.shared.info else { return }
        account(me)
        UserDefaults.standard.set(Self.owner(me), forKey: ownerKey)
        let source = GlanceSource<MirasGlance>.miras
        if source.saved.map({ at > $0.checkedAt }) ?? true {
            source.store(reading, now: at)
            WidgetCenter.shared.reloadAllTimelines()
        }
        // The server gives no key to the demo or to the administrator.
        guard !me.isDemo, !UserDefaults.standard.bool(forKey: "MirasDemo"), me.role != .admin else { return }
        var proof = ["deviceId": deviceID, "language": "ar"]
        if let device = GlanceSilent.deviceToken { proof["device"] = device }
        let owner = Self.owner(me)
        Task {
            _ = await enrollment.enroll(owner: owner, proof: proof)
            _ = await refresh()
        }
    }

    /// The server's reading, at most once a minute unless a push asked for it.
    @discardableResult func refresh(force: Bool = false) async -> Bool {
        guard force || Date().timeIntervalSince(refreshedAt) > 60 else { return false }
        refreshedAt = Date()
        switch await GlanceSource<MirasGlance>.miras.renew() {
        case .reading?: WidgetCenter.shared.reloadAllTimelines(); return true
        case .refused?: WidgetCenter.shared.reloadAllTimelines(); return false
        default: return false
        }
    }

    /// Nothing of the last person stays: the reading goes at once, then the key is withdrawn (told to the server until it answers).
    func signedOut() {
        refreshedAt = .distantPast
        UserDefaults.standard.removeObject(forKey: ownerKey)
        GlanceSource<MirasGlance>.miras.vault.set(.reading, nil)
        WidgetCenter.shared.reloadAllTimelines()
        Task { await enrollment.withdraw(); WidgetCenter.shared.reloadAllTimelines() }
    }
}
