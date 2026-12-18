import Foundation
import UIKit
#if canImport(ActivityKit)
import ActivityKit
#endif

/// The Live Activity of the app: ONE card per person, chosen by the calm engine (MirasLiveCalm.swift) among the moments
/// (MirasLiveBuild.swift): exams, projects with their due date and grace, a project given back, a private extension, and for a
/// teacher the hand-ins, the marking queue and the grades to release. Starting, updating, ending, orphan cleanup, push tokens
/// and retries are LiveActivityKit's. The card starts by itself (an hour before an exam, a day before a project's deadline): here,
/// when the app is open, and from the server through the push-to-start token (apple/LIVE_ACTIVITY.md) when it is not. It never
/// carries a title, a course, a name or a grade, and every payment-adjacent word stays out of it. No audio, no speech.
///
/// The person's memory (what they hid, what they switched off, the quiet hours, the counters) is the kit's `LiveCalmStore`:
/// small JSON in UserDefaults, on this phone only.
@MainActor
enum MirasLive {
    private enum Key {
        static let hiddenKey = "miras.live.hiddenKey"
        static let lastKey = "miras.live.lastKey"
        static let device = "miras.live.deviceId"
        static let deviceKey = "miras.live.deviceKey"
        static let born = "miras.live.cardBorn"
        static let pendingStop = "miras.live.pendingStop"
        static let phase = "miras.live.phase"
    }
    private static var defaults: UserDefaults { .standard }
    static let calm = LiveCalmStore(prefix: "miras.live")

    // MARK: What the person set and what the app remembers

    static var hideMemory: LiveHideMemory {
        get { calm.load("hide", default: LiveHideMemory()) }
        set { calm.save(newValue, "hide") }
    }
    static var calmSettings: LiveCalmSettings {
        get { calm.load("settings", default: MirasLiveCalm.defaultSettings(admin: MirasNative.shared.info?.role == .admin)) }
        set { calm.save(newValue, "settings") }
    }
    static var metrics: LiveMetrics {
        get { calm.load("metrics", default: LiveMetrics()) }
        set { calm.save(newValue, "metrics") }
    }
    static var permission: LivePermissionState {
        get { calm.load("permission", default: LivePermissionState()) }
        set { calm.save(newValue, "permission") }
    }
    private static func count(_ event: LiveMetrics.Event, kind: String) {
        var m = metrics
        m.record(event, kind: MirasLiveCalm.metricKind(kind), allowed: MirasLiveCalm.metricKinds)
        metrics = m
    }

    /// The main switch of the «شاشة القفل» page. On unless the person turns it off.
    static var enabled: Bool {
        get { defaults.object(forKey: "miras.liveActivity") as? Bool ?? true }
        set { defaults.set(newValue, forKey: "miras.liveActivity") }
    }

    /// What the «شاشة القفل» page shows: its main switch is on only when cards can really start.
    static var screenSettings: LiveCalmSettings {
        MirasLiveCalm.screenSettings(calmSettings, switchOn: enabled && permissionStatus == .allowed, teacher: isTeacher)
    }

    private static var isTeacher: Bool { MirasNative.shared.info?.role.isTeacher == true }

    /// A change made on that page: saved, then carried to the card on screen and to the server.
    static func applyScreen(_ new: LiveCalmSettings) {
        let shown = screenSettings
        guard new != shown else { return }
        let old = calmSettings
        let stored = MirasLiveCalm.storing(new, shown: shown, teacher: isTeacher)
        calmSettings = stored
        // A kind switched back on is also forgotten as «stop this kind».
        var hide = hideMemory
        for kind in old.disabledCards.subtracting(stored.disabledCards) { hide.resume(kind: kind) }
        hideMemory = hide
        if new.allOff != shown.allOff { setEnabled(!new.allOff); return }
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        for card in host.kit.activities where !stored.cardAllowed(kind: card.content.state.kind) { host.kit.end(card) }
        if !stored.cardAllowed(kind: "project") { Task { @MainActor in await MirasUploadLive.stop() } }
        if !lastMoments.isEmpty { sync(moments: lastMoments, role: lastRole) }
        host.kit.refreshStartRegistration()
        #endif
    }

    /// Where the question stands: answered by the switch (or by the question), or not asked yet. A phone that already ran the
    /// first release (it has a device id or key, or the switch's value) is a yes it gave by using the feature: it keeps its cards.
    static var permissionStatus: LivePermissionStatus {
        MirasLiveCalm.permissionStatus(
            answeredYes: permission.answeredYes,
            switchValue: defaults.object(forKey: "miras.liveActivity") as? Bool,
            hadFirstRelease: defaults.string(forKey: Key.device) != nil || defaults.string(forKey: Key.deviceKey) != nil)
    }
    /// Cards start only once the person said yes (or used the switch): never before the one question at the first worthy moment.
    static var mayStartCards: Bool { permissionStatus == .allowed }

    /// The moments of the signed-in person from the last reading, so a switch can act without waiting for the next one.
    private static var lastMoments: [MirasLiveMoment] = []
    private static var lastRole = "student"
    private static var refreshTask: Task<Void, Never>?
    private static var teacherCache: (at: Date, moments: [MirasLiveMoment])?
    private static var teacherFetching = false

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
        // The two look switches are gone (the touches are always on): their stored values go too.
        for key in ["miras.liveLook.celebration", "miras.liveLook.seasons"] { defaults.removeObject(forKey: key) }
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        host.kit.start()
        // Switched off stays off: a card the server started before it heard, and its start registration, go at launch.
        if !enabled {
            host.kit.endAll()
            if let id = defaults.string(forKey: Key.device) { host.kit.removeStartRegistration(extra: ["deviceId": id]) }
        }
        Task { @MainActor in
            for activity in Activity<MirasUploadAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        }
        #endif
    }

    /// A user-started upload may temporarily replace a student's ordinary project card.
    static func pauseProjectForUpload() async -> Bool {
        guard #available(iOS 16.2, *) else { return false }
        let cards = host.kit.activities.filter { $0.activityState == .active || $0.activityState == .stale }
        guard cards.allSatisfy({ $0.attributes.role == "student" && ["project", "returned", "extension"].contains($0.content.state.kind) }) else { return false }
        for card in cards {
            let unregistering = host.kit.end(card)
            await card.end(nil, dismissalPolicy: .immediate)
            await unregistering?.value
        }
        return true
    }

    /// Reconcile the ordinary academic card after a local attachment transfer ends.
    static func resumeAfterUpload() { sync(moments: lastMoments, role: lastRole) }

    /// True while a card of the app is on the Lock Screen / Dynamic Island.
    static var running: Bool {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return false }
        return host.kit.cards().contains { $0.phase.isLive }
        #else
        return false
        #endif
    }

    // MARK: Sync

    /// The moments the person's own screen holds. Starts, updates or ends the card to match; the server does the same when the
    /// app is closed. A teacher's counts come from the server (`/api/miras-live/moments`), the rest is computed here.
    static func sync(moments: [MirasLiveMoment], role: String, now: Date = Date()) {
        var moments = moments
        if role == "teacher" {
            if let cache = teacherCache, now.timeIntervalSince(cache.at) < 600 { moments = cache.moments }
            fetchTeacherMoments(local: moments, now: now)
        }
        lastMoments = moments
        lastRole = role
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        let kit = host.kit
        guard enabled, kit.enabled else { kit.endAll(); return }
        guard !MirasUploadLive.isActive else { return }
        var hide = hideMemory
        hide.prune(now: now)
        let settings = calmSettings
        askToStopIfPending(hide: hide)
        let arabic = !english
        let live = kit.activities.filter { $0.activityState == .active || $0.activityState == .stale }
        var born = bornDates()
        for card in live where born[card.id] == nil { born[card.id] = now }
        let cards = live.map { MirasLiveDecision.Card(id: $0.id, state: $0.content.state) }
        let ages = Dictionary(uniqueKeysWithValues: live.compactMap { c in born[c.id].map { (c.id, now.timeIntervalSince($0)) } })
        let plan = MirasLiveDecision.plan(moments: moments, cards: cards, hide: hide, settings: settings, arabic: arabic, now: now, cardAge: ages)
        var finishing: Set<String> = []
        for item in plan.finishing {
            guard let card = kit.activity(item.card.id) else { continue }
            kit.end(card, final: item.final, linger: item.linger)
            finishing.insert(card.id)
        }
        for card in cards where card.state.done { finishing.insert(card.id) }
        // Eight hours is the system's limit: a card nearing it is ended on purpose and the next generation is requested now.
        for id in plan.recycle {
            if let card = kit.activity(id) { kit.end(card) }
            finishing.insert(id)
        }
        let desired: String? = plan.wanted == nil ? nil : MirasLiveRules.cardKey
        let reconcile = LiveReconcile.plan(kit.cards().filter { !finishing.contains($0.id) }, desired: desired)
        for id in reconcile.forget { kit.unregister(id) }
        for id in reconcile.end { kit.end(kit.activity(id)) }
        if let m = plan.wanted {
            // Rule 8: the one question, at the first moment that deserves it, never at launch.
            if permissionStatus == .notDetermined {
                let verdict = permission.decide(worthyEvent: MirasLiveCalm.worthyEvent(LivePick(primary: MirasLiveCalm.candidate(m), others: [])), status: .notDetermined)
                if verdict == .ask { askPermission(role: role) }
            }
            guard mayStartCards else {
                // Not asked, not answered yet: the card waits, but the app keeps looking and keeps its own bookkeeping.
                born = born.filter { id, _ in live.contains { $0.id == id } }
                saveBorn(born)
                scheduleRefresh(now: now)
                return
            }
            let state = MirasLiveBuild.state(m, arabic: arabic, more: plan.others)
            let stale = staleDate(for: state, now: now)
            let content = ActivityContent(state: state, staleDate: stale, relevanceScore: m.kind == "exam" || m.kind == "returned" ? 90 : (m.kind == "project" || m.kind == "extension" ? 60 : 40))
            defaults.set(m.key, forKey: Key.lastKey)
            let phase = MirasLiveBuild.phase(m, now: now)
            if let current = kit.activity(reconcile.keep) {
                let lastPhase = defaults.integer(forKey: Key.phase)
                if current.content.state != state || lastPhase != phase { kit.update(current, content: content) }
            } else {
                kit.request(MirasLiveAttributes(role: role), content: content)
                count(.shown, kind: m.kind)
                if let id = kit.activities.first(where: { $0.activityState == .active })?.id { born[id] = now }
            }
            defaults.set(phase, forKey: Key.phase)
        }
        born = born.filter { id, _ in live.contains { $0.id == id } || born[id] == now }
        saveBorn(born)
        kit.refreshStartRegistration()
        scheduleRefresh(now: now)
        #endif
    }

    /// A count is as fresh as the last push: stale in 35 minutes, or at the end if that comes first. A time card goes stale at its end.
    private static func staleDate(for state: MirasLiveCardState, now: Date) -> Date {
        guard MirasLiveRules.teacherKinds.contains(state.kind) || (state.kind == "exam" && state.n != nil) else { return state.end }
        return min(state.end, now.addingTimeInterval(MirasLiveRules.countStale))
    }

    private static func bornDates() -> [String: Date] {
        (defaults.dictionary(forKey: Key.born) as? [String: Double])?.mapValues { Date(timeIntervalSince1970: $0) } ?? [:]
    }
    private static func saveBorn(_ born: [String: Date]) {
        defaults.set(born.mapValues { $0.timeIntervalSince1970 }, forKey: Key.born)
    }

    /// The app looks again at the next moment that changes anything on its own (a window opening, a due date, an end, the
    /// eight-hour limit), and at least every ten minutes while a card is up (a teacher's counts).
    private static func scheduleRefresh(now: Date) {
        refreshTask?.cancel()
        var next: [Date] = [now.addingTimeInterval(600)]
        for m in lastMoments {
            for d in [m.showFrom, m.start, m.due, m.end, m.doneAt.map { $0.addingTimeInterval(MirasLiveRules.linger) }, m.end.addingTimeInterval(MirasLiveRules.linger)] {
                if let d, d > now.addingTimeInterval(1) { next.append(d.addingTimeInterval(1)) }
            }
        }
        let at = next.min() ?? now.addingTimeInterval(600)
        refreshTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: UInt64(max(1, at.timeIntervalSinceNow) * 1_000_000_000))
            guard !Task.isCancelled else { return }
            sync(moments: lastMoments, role: lastRole)
        }
    }

    // MARK: The teacher's counts

    private static func fetchTeacherMoments(local: [MirasLiveMoment], now: Date) {
        #if canImport(ActivityKit)
        guard !teacherFetching, signedIn else { return }
        if let cache = teacherCache, now.timeIntervalSince(cache.at) < 600 { return }
        teacherFetching = true
        Task { @MainActor in
            defer { teacherFetching = false }
            guard let rows = await MirasLiveSend.moments() else { return }
            let fetched = MirasLiveBuild.serverMoments(rows, now: Date())
            teacherCache = (Date(), fetched)
            sync(moments: fetched, role: "teacher")
        }
        #endif
    }

    // MARK: Questions (in the app, never on the Lock Screen)

    /// True only when the alert was really put on screen (there is a foreground scene and a key window).
    @discardableResult
    private static func present(title: String, yes: String, no: String, onAnswer: @escaping (Bool) -> Void) -> Bool {
        guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first(where: { $0.activationState == .foregroundActive }),
              var top = scene.windows.first(where: { $0.isKeyWindow })?.rootViewController else { return false }
        while let next = top.presentedViewController { top = next }
        let alert = UIAlertController(title: title, message: nil, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: no, style: .cancel) { _ in onAnswer(false) })
        alert.addAction(UIAlertAction(title: yes, style: .default) { _ in onAnswer(true) })
        top.present(alert, animated: true)
        return true
    }

    /// The one question (the kit's generic words): asked at the first moment that deserves it, once.
    private static func askPermission(role: String) {
        guard permission.askedAt == nil else { return }
        let q = LivePermissionCopy.question(english: english)
        // «Asked» is written only once the question is really on screen: with no foreground scene it is tried again at the next look.
        let shown = present(title: q.text, yes: q.yes, no: q.notNow) { yes in
            var s = permission
            s.recordAnswer(yes: yes)
            permission = s
            if yes { enabled = true; sync(moments: lastMoments, role: role) }
        }
        permission = MirasLiveCalm.recordingAsked(permission, shown: shown, now: Date())
    }

    /// The third time a kind is hidden, one question: stop this kind? Asked when the app is next in front.
    private static func askToStopIfPending(hide: LiveHideMemory) {
        guard let kind = defaults.string(forKey: Key.pendingStop) else { return }
        defaults.removeObject(forKey: Key.pendingStop)
        let word = MirasLiveFace.Words.title(kind, arabic: !english)
        let title = english ? "Stop showing “\(word)” cards?" : "إيقاف بطاقات «\(word)»؟"
        present(title: title, yes: english ? "Stop" : "إيقاف", no: english ? "Keep" : "إبقاء") { stop in
            var h = hideMemory
            h.answerStop(kind: kind, stop: stop)
            hideMemory = h
            if stop { var s = calmSettings; s.setCard(kind, on: false); calmSettings = s }
        }
    }

    /// Everything of the card goes now (the switch is off).
    static func endAll() {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        Task { @MainActor in await MirasUploadLive.stop() }
        host.kit.endAll()
        #endif
    }

    /// The person's switch: off ends the card at once and tells the server to stop starting cards on this phone; on starts
    /// one again if one is due. It is also the answer to the question.
    static func setEnabled(_ on: Bool) {
        enabled = on
        var s = permission
        s.recordAnswer(yes: on)
        permission = s
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        if on {
            sync(moments: lastMoments, role: lastRole)
            host.kit.refreshStartRegistration()
        } else {
            Task { @MainActor in await MirasUploadLive.stop() }
            host.kit.endAll()
            host.kit.removeStartRegistration(extra: ["deviceId": deviceID])
        }
        #endif
    }

    /// Signed out or another account: nothing of the last person stays on the Lock Screen or at the server.
    static func forget() {
        lastMoments = []
        teacherCache = nil
        refreshTask?.cancel()
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        Task { @MainActor in await MirasUploadLive.stop() }
        host.kit.endAll()
        // Only a phone that already has an id is known to the server; reading `deviceID` here would mint one and make a fresh
        // install look like an old one.
        if let id = defaults.string(forKey: Key.device) { host.kit.removeStartRegistration(extra: ["deviceId": id]) }
        #endif
        // What the person hid, asked and counted belongs to the person who made it.
        for key in [Key.hiddenKey, Key.lastKey, Key.deviceKey, Key.born, Key.pendingStop, Key.phase] { defaults.removeObject(forKey: key) }
        for name in ["hide", "permission", "metrics"] { calm.remove(name) }
    }

    /// The card's «إخفاء» button: ends this moment's card on this device and unregisters its token, and remembers THIS moment as
    /// hidden (a new event of the same kind shows again). It changes nothing about the exam, the project, a submission or a
    /// grade. Waits for the server, since the app may be running only for this.
    static func hide() async {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        let kit = host.kit
        var waits: [Task<Void, Never>] = []
        for card in kit.activities {
            let token = MirasLiveHide.token(kind: card.content.state.kind, end: card.content.state.end)
            if let key = MirasLiveBuild.moment(matching: token, in: lastMoments)?.key ?? defaults.string(forKey: Key.lastKey) {
                remember(hidden: key, kind: card.content.state.kind)
            }
            if let wait = kit.end(card) { waits.append(wait) }
        }
        for wait in waits { await wait.value }
        kit.refreshStartRegistration()
        #endif
    }

    /// One hidden moment: into the memory, into the counters, and (the third time of a kind) into the one question.
    private static func remember(hidden key: String, kind: String) {
        var h = hideMemory
        let outcome = h.hide(eventKey: key, kind: kind, now: Date())
        hideMemory = h
        defaults.set(key, forKey: Key.hiddenKey)
        if outcome != .alreadyHidden { count(.hidden, kind: kind) }
        if case .askToStop = outcome { defaults.set(kind, forKey: Key.pendingStop) }
    }

    #if canImport(ActivityKit)
    fileprivate static var signedIn: Bool {
        // The demo sandbox has no card. The administrator gets a teacher's cards for their own courses (the server limits them).
        guard MirasNative.shared.info != nil else { return false }
        return !defaults.bool(forKey: "MirasDemo")
    }
    fileprivate static var storedDeviceKey: String? {
        get { defaults.string(forKey: Key.deviceKey) }
        set { if let newValue { defaults.set(newValue, forKey: Key.deviceKey) } }
    }
    /// The moments this phone has dealt with (up to eight, newest first): the server does not start them again.
    fileprivate static var handledKeys: String {
        let hidden = hideMemory.hiddenEvents.sorted { $0.value > $1.value }.compactMap { entry -> String? in
            entry.key.components(separatedBy: "\u{1F}").last
        }
        return hidden.prefix(8).joined(separator: ",")
    }
    fileprivate static func followedKey(for state: MirasLiveCardState) -> String {
        MirasLiveBuild.moment(matching: MirasLiveHide.token(kind: state.kind, end: state.end), in: lastMoments)?.key ?? ""
    }
    /// The person swiped the card away: the same as «إخفاء», without touching the card.
    fileprivate static func swiped() {
        guard let key = defaults.string(forKey: Key.lastKey), let m = lastMoments.first(where: { $0.key == key }) else { return }
        remember(hidden: m.key, kind: m.kind)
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
        guard MirasLive.enabled, MirasLive.signedIn || MirasLive.storedDeviceKey != nil else { return nil }
        let s = activity.content.state
        // The sound's rules ride along (muted kinds, quiet hours, the phone's clock), so the server keeps the same silence.
        return ["activityId": activity.id, "token": token, "deviceId": MirasLive.deviceID, "arabic": s.arabic ? "true" : "false",
                "follows": MirasLive.followedKey(for: s)].merging(MirasLiveCalm.serverFields(settings: MirasLive.calmSettings)) { a, _ in a }
    }

    func startRegistration(token: String) -> [String: String]? {
        // The server starts a card only for a person who said yes (the one question, or the switch).
        guard MirasLive.signedIn, MirasLive.enabled, MirasLive.mayStartCards else { return nil }
        var body = ["token": token, "deviceId": MirasLive.deviceID, "arabic": MirasLive.english ? "false" : "true",
                    "os": String(ProcessInfo.processInfo.operatingSystemVersion.majorVersion)]
        body.merge(MirasLiveCalm.serverFields(settings: MirasLive.calmSettings)) { a, _ in a }
        if let key = MirasLive.storedDeviceKey { body["deviceKey"] = key }
        // Moments the person hid are already handled on this device: the server does not start them again.
        let handled = MirasLive.handledKeys
        if !handled.isEmpty { body["follows"] = handled }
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

    /// The teacher's moments, as the server holds them (counts only). nil on any failure: the screen's own reading stands in.
    static func moments() async -> [[String: Any]]? {
        guard let url = URL(string: "/api/miras-live/moments", relativeTo: MirasConfig.baseURL)?.absoluteURL else { return nil }
        var request = URLRequest(url: url, timeoutInterval: 20)
        request.httpMethod = "GET"
        let result = await fetch(request)
        guard let status = result.status, (200..<300).contains(status), let data = result.data,
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let rows = json["moments"] as? [[String: Any]] else { return nil }
        return rows
    }

    private static func fetch(_ request: URLRequest) async -> (status: Int?, data: Data?) {
        // The app's own session carries MirasWebTransport: a request without X-Kit-Direct goes through the page.
        let session = await MainActor.run { MirasNative.shared.session.urlSession }
        guard let (data, response) = try? await session.data(for: request) else { return (nil, nil) }
        return ((response as? HTTPURLResponse)?.statusCode, data)
    }
}
#endif

#if canImport(ActivityKit)
/// A short-lived, local activity for a file being attached. A saved attachment is never described as a submitted project.
@available(iOS 16.2, *)
@MainActor
enum MirasUploadLive {
    private static var current: Activity<MirasUploadAttributes>?
    private static var expiry: Task<Void, Never>?
    private static var startingID: String?
    static var isActive: Bool { current != nil || startingID != nil }

    static func receive(_ body: [String: Any]) async {
        guard #available(iOS 16.2, *),
              let rawID = body["id"] as? String, UUID(uuidString: rawID) != nil,
              let phase = body["phase"] as? String, ["uploading", "securing", "done", "failed"].contains(phase),
              let percent = body["percent"] as? Int, (0...100).contains(percent) else { return }
        if phase == "done" || phase == "failed" {
            if startingID == rawID { startingID = nil }
            if current?.attributes.id == rawID { await stop(); MirasLive.resumeAfterUpload() }
            return
        }
        guard MirasLive.enabled, MirasLive.mayStartCards, MirasLive.calmSettings.cardAllowed(kind: "project"),
              ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        if let old = current, old.attributes.id != rawID { await stop() }
        let content = ActivityContent(state: MirasUploadAttributes.ContentState(phase: phase, percent: percent),
                                      staleDate: Date().addingTimeInterval(120))
        if let active = current {
            await active.update(content)
        } else {
            guard startingID == nil else { return }
            startingID = rawID
            let mayReplace = await MirasLive.pauseProjectForUpload()
            guard startingID == rawID else { MirasLive.resumeAfterUpload(); return }
            startingID = nil
            guard mayReplace, MirasLive.enabled else { return }
            current = try? Activity.request(attributes: MirasUploadAttributes(id: rawID), content: content, pushType: nil)
            if current == nil { MirasLive.resumeAfterUpload(); return }
        }
        expiry?.cancel()
        expiry = Task {
            try? await Task.sleep(nanoseconds: 120_000_000_000)
            guard !Task.isCancelled, current?.attributes.id == rawID else { return }
            await stop()
            MirasLive.resumeAfterUpload()
        }
    }

    static func stop() async {
        guard #available(iOS 16.2, *) else { return }
        startingID = nil
        expiry?.cancel()
        expiry = nil
        let old = current
        current = nil
        if let old { await old.end(nil, dismissalPolicy: .immediate) }
    }
}
#endif
