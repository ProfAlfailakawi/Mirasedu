import UIKit
import Combine
@preconcurrency import CoreSpotlight
import WidgetKit
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Everything that lives outside the app's own screens: Home Screen quick actions, Spotlight, the
/// widgets' snapshot and the Live Activity. No audio, no speech: only what the person sees on screen.
@MainActor
final class MirasCompanion {
    static let shared = MirasCompanion()

    private var bag = Set<AnyCancellable>()
    private var lastRole: MirasRole?
    private var started = false

    /// «النشاط الحي على شاشة القفل». On unless the person turns it off.
    var liveEnabled: Bool {
        get { UserDefaults.standard.object(forKey: "miras.liveActivity") as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: "miras.liveActivity"); if !newValue { endLive() } }
    }

    func start() {
        guard !started else { return }
        started = true
        MirasNative.shared.$info.receive(on: DispatchQueue.main).sink { [weak self] info in self?.accountChanged(info) }.store(in: &bag)
        MirasNative.shared.$settled.receive(on: DispatchQueue.main).sink { [weak self] _ in self?.accountChanged(MirasNative.shared.info) }.store(in: &bag)
    }

    // MARK: Account

    private func accountChanged(_ info: MirasSessionInfo?) {
        guard MirasNative.shared.settled || info != nil else { return }
        if let info {
            lastRole = info.role
            installShortcuts(for: info.role)
            // A different person than the one the snapshot belongs to must never see it.
            if let stored = MirasShared.readBriefing(), stored.account != info.identity { forget(keepShortcuts: true) }
        } else {
            forget(keepShortcuts: false)
        }
    }

    /// Signed out (or another account): nothing of the last person remains outside the app.
    func forget(keepShortcuts: Bool) {
        MirasShared.clear()
        WidgetCenter.shared.reloadAllTimelines()
        KitSpotlight.clear(domain: "miras")
        MirasIntentsSupport.refreshShortcutParameters()
        MirasControls.reload()
        endLive()
        if !keepShortcuts { UIApplication.shared.shortcutItems = [] }
    }

    // MARK: A new reading

    func update(_ briefing: MirasBriefing) {
        guard let me = MirasNative.shared.info, briefing.account == me.identity else { return }
        let changed = MirasShared.readBriefing().map { $0.courses != briefing.courses || $0.items != briefing.items } ?? true
        MirasShared.writeBriefing(briefing)
        WidgetCenter.shared.reloadAllTimelines()
        MirasControls.reload()
        indexSpotlight(briefing, role: me.role)
        // Shortcuts and Siri learn the person's own courses and upcoming items as parameter values.
        if changed { MirasIntentsSupport.refreshShortcutParameters() }
        syncLive(briefing)
    }

    // MARK: Quick actions

    private static func titles(_ role: MirasRole) -> [(String, String, String)] {
        role == .student
            ? [("overview", "نظرة عامة", "house"), ("quizzes", "الاختبارات", "checklist"), ("projects", "المشاريع", "paperplane"), ("alerts", "التنبيهات", "bell")]
            : [("home", "الرئيسية", "house"), ("submissions", "التسليمات", "tray.full"), ("students", "الطلبة", "person.2"), ("codes", "الأكواد", "ticket")]
    }

    func installShortcuts(for role: MirasRole) {
        UIApplication.shared.shortcutItems = Self.titles(role).map { id, title, symbol in
            UIApplicationShortcutItem(type: "miras.open." + id, localizedTitle: title, localizedSubtitle: nil,
                                      icon: UIApplicationShortcutIcon(systemImageName: symbol), userInfo: ["id": id as NSString])
        }
    }

    /// Opens what a quick action, a `miras://` link or a Spotlight result asks for, once the person is signed in.
    @discardableResult
    func open(destination id: String) -> Bool {
        ShellModel.shared.whenSignedIn {
            guard let role = MirasNative.shared.info?.role, let allowed = MirasLink.allowed(id, role: role) else { return }
            ShellModel.shared.open(allowed)
        }
        return true
    }

    /// A screen asked for by Siri or the Shortcuts app («افتح اختباراتي»): the signed-in role picks its own screen.
    func open(screen: MirasShortcutScreen) {
        ShellModel.shared.whenSignedIn {
            guard let role = MirasNative.shared.info?.role else { return }
            _ = self.open(destination: screen.destination(for: role))
        }
    }

    /// The Control Center control: a teacher's exam monitor, or a student's next exam. Opens a screen only.
    func openExamControl() {
        ShellModel.shared.whenSignedIn {
            guard let role = MirasNative.shared.info?.role else { return }
            _ = self.open(destination: MirasExamControl.destination(MirasShared.readBriefing(), role: role, at: Date()))
        }
    }

    func handle(shortcut item: UIApplicationShortcutItem) -> Bool {
        guard item.type.hasPrefix("miras.open."), let id = item.userInfo?["id"] as? String else { return false }
        return open(destination: id)
    }

    func handle(url: URL) -> Bool {
        guard url.scheme == MirasLink.scheme else { return false }
        if let id = MirasLink.destination(from: url) { _ = open(destination: id) }
        return true
    }

    func handle(activity: NSUserActivity) -> Bool {
        // A Spotlight result: «shell:<id>» (current) or «miras:<id>» (entries indexed by an earlier build).
        if let id = KitSpotlight.routeID(from: activity) { return open(destination: id) }
        if activity.activityType == CSSearchableItemActionType,
           let raw = activity.userInfo?[CSSearchableItemActivityIdentifier] as? String, raw.hasPrefix("miras:") {
            return open(destination: String(raw.dropFirst("miras:".count)))
        }
        // An app link (https://mirasedu.web.app/…, see public/.well-known/apple-app-site-association).
        if activity.activityType == NSUserActivityTypeBrowsingWeb, let page = activity.webpageURL {
            return openAppLink(page)
        }
        // The page continued from another device (Handoff).
        return ShellContinuity.shared.continueActivity(activity)
    }

    /// Opens an app link inside the app's own page: activation and join-code links, password-reset links and the
    /// approval of a sign-in on a shared device. None of them needs a signed-in person, so only the page has to be up.
    private func openAppLink(_ url: URL) -> Bool {
        guard let target = MirasAppLink.target(url, base: MirasConfig.baseURL) else { return false }
        guard let address = target else { return true } // The site itself: opening the app is the whole answer.
        let literal = (try? JSONSerialization.data(withJSONObject: [address.absoluteString])).map { String(decoding: $0, as: UTF8.self) } ?? "[]"
        ShellModel.shared.whenPageReady {
            // `literal` is a one-element JSON array holding the validated address. The page reads these links once,
            // when it loads, so a change of the fragment alone is followed by a reload.
            ShellModel.shared.bridge.webView?.evaluateJavaScript(
                "(u => { const same = location.href.split('#')[0] === u.split('#')[0]; location.assign(u); if (same) location.reload(); })(\(literal)[0])",
                completionHandler: nil)
        }
        return true
    }

    // MARK: Spotlight

    private func indexSpotlight(_ b: MirasBriefing, role: MirasRole) {
        let screens = Self.titles(role).map { (id: $0.0, title: $0.1) }
        let entries = MirasSpotlightPlan.entries(b, role: role, screens: screens)
            .map { KitSpotlight.Entry(id: $0.id, title: $0.title, detail: $0.detail, keywords: $0.keywords) }
        KitSpotlight.replace(domain: "miras", appName: "مِراس", entries: entries)
    }

    // MARK: Live Activity

    #if canImport(ActivityKit)
    private func syncLive(_ b: MirasBriefing, now: Date = Date()) {
        guard #available(iOS 16.2, *) else { return }
        guard liveEnabled, ActivityAuthorizationInfo().areActivitiesEnabled else { endLive(); return }
        // Only an activity that is running, or starts within the hour.
        let soon = b.items.first { i in
            guard let s = i.start, let e = i.end else { return false }
            return e > now && s <= now.addingTimeInterval(3600)
        }
        guard let item = soon, let end = item.end else { endLive(); return }
        // The person pressed «إخفاء» on this one: it stays hidden until the next exam or project.
        if MirasLiveHide.isHidden(item, stored: UserDefaults.standard.string(forKey: MirasLiveHide.defaultsKey)) { endLive(); return }
        let state = MirasLiveAttributes.ContentState(title: item.title, course: item.course, kind: item.kind, detail: item.detail, start: item.start, end: end)
        let content = ActivityContent(state: state, staleDate: end)
        let all = Activity<MirasLiveAttributes>.activities
        for gone in all where gone.activityState != .active { Task { await gone.end(nil, dismissalPolicy: .immediate) } }
        let running = all.filter { $0.activityState == .active }
        if let current = running.first {
            for extra in running.dropFirst() { Task { await extra.end(nil, dismissalPolicy: .immediate) } }
            if current.content.state != state { Task { await current.update(content) } }
        } else {
            _ = try? Activity.request(attributes: MirasLiveAttributes(role: b.role), content: content, pushType: nil)
        }
    }

    /// True while a Live Activity of the app is on the Lock Screen / Dynamic Island.
    var liveRunning: Bool {
        guard #available(iOS 16.2, *) else { return false }
        return Activity<MirasLiveAttributes>.activities.contains { $0.activityState == .active }
    }

    func endLive() {
        guard #available(iOS 16.2, *) else { return }
        for a in Activity<MirasLiveAttributes>.activities { Task { await a.end(nil, dismissalPolicy: .immediate) } }
    }

    /// The Live Activity's «إخفاء» button (HideMirasLiveActivityIntent).
    func hideLiveForNow() {
        guard #available(iOS 16.2, *) else { return }
        if let state = Activity<MirasLiveAttributes>.activities.first(where: { $0.activityState == .active })?.content.state {
            UserDefaults.standard.set(MirasLiveHide.key(title: state.title, end: state.end), forKey: MirasLiveHide.defaultsKey)
        }
        endLive()
    }
    #else
    private func syncLive(_ b: MirasBriefing, now: Date = Date()) {}
    func endLive() {}
    var liveRunning: Bool { false }
    #endif

    /// The person's switch (see MirasLiveToggle): off ends the Live Activity at once and keeps it off; on starts it again if one is due.
    func setLive(_ on: Bool) {
        liveEnabled = on
        if on, let b = MirasShared.readBriefing() { syncLive(b) }
    }
}

