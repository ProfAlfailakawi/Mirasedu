import Foundation
import UIKit
#if canImport(ActivityKit)
import ActivityKit
#endif

/// The exam / project Live Activity: which moment it follows and what it says (MirasLiveBuild.swift). Starting, updating,
/// ending, orphan cleanup, push tokens and retries are LiveActivityKit's. The card starts by itself an hour before an exam
/// (six hours before a project's deadline): here, when the app is open, and from the server through the push-to-start token
/// (apple/LIVE_ACTIVITY.md) when it is not. It never carries a title, a course, a name or a grade. No audio, no speech.
@MainActor
enum MirasLive {
    private enum Key {
        static let hidden = MirasLiveHide.defaultsKey
        static let hiddenKey = "miras.live.hiddenKey"
        static let lastKey = "miras.live.lastKey"
        static let device = "miras.live.deviceId"
        static let deviceKey = "miras.live.deviceKey"
    }
    private static var defaults: UserDefaults { .standard }

    /// «النشاط الحي على شاشة القفل». On unless the person turns it off.
    static var enabled: Bool {
        get { defaults.object(forKey: "miras.liveActivity") as? Bool ?? true }
        set { defaults.set(newValue, forKey: "miras.liveActivity") }
    }

    /// The moments of the signed-in person from the last reading, so a switch can act without waiting for the next one.
    private static var lastMoments: [MirasLiveMoment] = []
    private static var lastRole = "student"

    /// A random id for this install: the server starts at most one card per device and moment.
    static var deviceID: String {
        if let id = defaults.string(forKey: Key.device) { return id }
        let id = UUID().uuidString
        defaults.set(id, forKey: Key.device)
        return id
    }

    /// True when the words follow English (the phone's language), else Arabic.
    static var english: Bool { Locale.preferredLanguages.first?.hasPrefix("en") == true }

    #if canImport(ActivityKit)
    @available(iOS 16.2, *)
    private static let host = MirasLiveHost()
    #endif

    /// From `didFinishLaunching`: cleans up after a forced quit, and receives the tokens of cards the server started.
    static func start() {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        host.kit.start()
        #endif
    }

    /// True while a card of the app is on the Lock Screen / Dynamic Island.
    static var running: Bool {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return false }
        return host.kit.cards().contains { $0.phase.isLive }
        #else
        return false
        #endif
    }

    /// The moments the person's own screen holds. Starts, updates or ends the card to match; the server does the same when the
    /// app is closed.
    static func sync(moments: [MirasLiveMoment], role: String, now: Date = Date()) {
        lastMoments = moments
        lastRole = role
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        let kit = host.kit
        guard enabled, kit.enabled else { kit.endAll(); return }
        let arabic = !english
        // The person hid or swiped this moment's card: not started again for the same moment.
        let hidden = defaults.string(forKey: Key.hidden)
        if let hidden, !moments.contains(where: { $0.token == hidden }) {
            // That exam or project is gone: the next one is not covered by it.
            defaults.removeObject(forKey: Key.hidden)
            defaults.removeObject(forKey: Key.hiddenKey)
        }
        let live = kit.activities.filter { $0.activityState == .active || $0.activityState == .stale }
        let cards = live.map { MirasLiveDecision.Card(id: $0.id, state: $0.content.state) }
        let plan = MirasLiveDecision.plan(moments: moments, cards: cards, hidden: defaults.string(forKey: Key.hidden), arabic: arabic, now: now)
        var finishing: Set<String> = []
        for item in plan.finishing {
            guard let card = kit.activity(item.card.id) else { continue }
            kit.end(card, final: item.final, linger: item.linger)
            finishing.insert(card.id)
        }
        for card in cards where card.state.done { finishing.insert(card.id) }
        let desired: String? = plan.wanted == nil ? nil : MirasLiveRules.cardKey
        let reconcile = LiveReconcile.plan(kit.cards().filter { !finishing.contains($0.id) }, desired: desired)
        for id in reconcile.forget { kit.unregister(id) }
        for id in reconcile.end { kit.end(kit.activity(id)) }
        if let m = plan.wanted {
            let state = MirasLiveBuild.state(m, arabic: arabic)
            let content = ActivityContent(state: state, staleDate: m.end, relevanceScore: m.kind == "exam" ? 90 : 60)
            defaults.set(m.key, forKey: Key.lastKey)
            if let current = kit.activity(reconcile.keep) {
                if current.content.state != state { kit.update(current, content: content) }
            } else {
                kit.request(MirasLiveAttributes(role: role), content: content)
            }
        }
        kit.refreshStartRegistration()
        #endif
    }

    /// Everything of the card goes now (the switch is off).
    static func endAll() {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        host.kit.endAll()
        #endif
    }

    /// The person's switch: off ends the card at once and tells the server to stop starting cards on this phone; on starts
    /// one again if one is due.
    static func setEnabled(_ on: Bool) {
        enabled = on
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        if on {
            sync(moments: lastMoments, role: lastRole)
            host.kit.refreshStartRegistration()
        } else {
            host.kit.endAll()
            host.kit.removeStartRegistration(extra: ["deviceId": deviceID])
        }
        #endif
    }

    /// Signed out or another account: nothing of the last person stays on the Lock Screen or at the server.
    static func forget() {
        lastMoments = []
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        host.kit.endAll()
        host.kit.removeStartRegistration(extra: ["deviceId": deviceID])
        #endif
        // The hidden mark and the device key belong to the person who made them.
        for key in [Key.hidden, Key.hiddenKey, Key.lastKey, Key.deviceKey] { defaults.removeObject(forKey: key) }
    }

    /// The card's «إخفاء» button: ends this moment's card on this device and unregisters its token, and keeps it from being
    /// started again. It changes nothing about the exam, the project, a submission or a grade. Waits for the server, since the
    /// app may be running only for this.
    static func hide() async {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        let kit = host.kit
        var waits: [Task<Void, Never>] = []
        for card in kit.activities {
            let token = MirasLiveHide.token(kind: card.content.state.kind, end: card.content.state.end)
            defaults.set(token, forKey: Key.hidden)
            // The server must not start it again either: it is told which moment the phone has dealt with.
            if let key = MirasLiveBuild.moment(matching: token, in: lastMoments)?.key ?? defaults.string(forKey: Key.lastKey) {
                defaults.set(key, forKey: Key.hiddenKey)
            }
            if let wait = kit.end(card) { waits.append(wait) }
        }
        for wait in waits { await wait.value }
        kit.refreshStartRegistration()
        #endif
    }

    #if canImport(ActivityKit)
    fileprivate static var signedIn: Bool {
        guard let info = MirasNative.shared.info else { return false }
        // The demo sandbox and the administrator have no card (the server says no to both).
        return info.role != .admin && !defaults.bool(forKey: "MirasDemo")
    }
    fileprivate static var storedDeviceKey: String? {
        get { defaults.string(forKey: Key.deviceKey) }
        set { if let newValue { defaults.set(newValue, forKey: Key.deviceKey) } }
    }
    fileprivate static var hiddenMomentKey: String? { defaults.string(forKey: Key.hiddenKey) }
    fileprivate static func followedKey(for state: MirasLiveCardState) -> String {
        MirasLiveBuild.moment(matching: MirasLiveHide.token(kind: state.kind, end: state.end), in: lastMoments)?.key ?? ""
    }
    /// The person swiped the card away: the same as «إخفاء», without touching the card.
    fileprivate static func swiped() {
        guard let m = lastMoments.first(where: { $0.key == defaults.string(forKey: Key.lastKey) }) else { return }
        defaults.set(m.token, forKey: Key.hidden)
        defaults.set(m.key, forKey: Key.hiddenKey)
    }
    #endif
}

#if canImport(ActivityKit)
/// This app's side of LiveActivityKit: the card's key and the bodies its server takes.
@available(iOS 16.2, *)
@MainActor
final class MirasLiveHost: LiveHost {
    typealias Attributes = MirasLiveAttributes

    private(set) lazy var kit = LiveCoordinator(
        host: self,
        paths: LivePaths(register: "/api/miras-live/register", unregister: "/api/miras-live/unregister",
                         registerStart: "/api/miras-live/start-token", removeStart: "/api/miras-live/start-token/remove",
                         prefix: "miras.live"),
        transport: LiveTransport(baseURL: MirasConfig.baseURL, send: MirasLiveSend.send))

    func liveKey(_ attributes: MirasLiveAttributes) -> String { MirasLiveRules.cardKey }

    func registration(_ activity: Activity<MirasLiveAttributes>, token: String) -> [String: String]? {
        guard MirasLive.signedIn || MirasLive.storedDeviceKey != nil else { return nil }
        let s = activity.content.state
        return ["activityId": activity.id, "token": token, "deviceId": MirasLive.deviceID, "arabic": s.arabic ? "true" : "false",
                "follows": MirasLive.followedKey(for: s)]
    }

    func startRegistration(token: String) -> [String: String]? {
        guard MirasLive.signedIn, MirasLive.enabled else { return nil }
        var body = ["token": token, "deviceId": MirasLive.deviceID, "arabic": MirasLive.english ? "false" : "true",
                    "os": String(ProcessInfo.processInfo.operatingSystemVersion.majorVersion)]
        if let key = MirasLive.storedDeviceKey { body["deviceKey"] = key }
        // A moment the person hid is already handled on this device: the server does not start it again.
        if let hidden = MirasLive.hiddenMomentKey { body["follows"] = hidden }
        return body
    }

    func dismissedByPerson(key: String) { MirasLive.swiped() }
}

/// The native requests of the card. Registering a token and the start token go through the signed-in page (its token and
/// device are the page's, MirasWebTransport); «unregister» and «remove start» need neither, and go straight out. A card the
/// server started while the app is closed has no page: its token is registered with the device key the server gave at the
/// start token.
enum MirasLiveSend {
    static let send: @Sendable (URLRequest) async -> Int? = { original in
        var request = original
        let path = request.url?.path ?? ""
        if path.hasSuffix("/unregister") || path.hasSuffix("/start-token/remove") { request.setValue("1", forHTTPHeaderField: "X-Kit-Direct") }
        let first = await fetch(request)
        if path.hasSuffix("/start-token"), let status = first.status, (200..<300).contains(status),
           let json = first.data.flatMap({ try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }), let key = json["deviceKey"] as? String {
            await MainActor.run { MirasLive.storedDeviceKey = key }
        }
        // No page to speak through: the device key stands in for the person's session.
        if first.status == nil, path.hasSuffix("/register"), let key = await MainActor.run(body: { MirasLive.storedDeviceKey }),
           var body = (request.httpBody.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: String] }),
           let url = URL(string: "/api/miras-live/register-device", relativeTo: request.url) {
            body["deviceKey"] = key
            var direct = URLRequest(url: url.absoluteURL, timeoutInterval: 20)
            direct.httpMethod = "POST"
            direct.setValue("application/json", forHTTPHeaderField: "Content-Type")
            direct.setValue("1", forHTTPHeaderField: "X-Kit-Direct")
            direct.httpBody = try? JSONSerialization.data(withJSONObject: body)
            return await fetch(direct).status
        }
        return first.status
    }

    private static func fetch(_ request: URLRequest) async -> (status: Int?, data: Data?) {
        // The app's own session carries MirasWebTransport: a request without X-Kit-Direct goes through the page.
        let session = await MainActor.run { MirasNative.shared.session.urlSession }
        guard let (data, response) = try? await session.data(for: request) else { return (nil, nil) }
        return ((response as? HTTPURLResponse)?.statusCode, data)
    }
}
#endif
