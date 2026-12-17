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
    var liveEnabled: Bool { MirasLive.enabled }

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
            MirasWidgetLink.shared.account(info)
            // A different person than the one the snapshot belongs to must never see it.
            if let stored = MirasShared.readBriefing(), stored.account != info.identity { forget(keepShortcuts: true) }
        } else {
            forget(keepShortcuts: false)
        }
    }

    /// Signed out (or another account): nothing of the last person remains outside the app.
    func forget(keepShortcuts: Bool) {
        MirasShared.clear()
        MirasWidgetLink.shared.signedOut()
        MirasWatchLink.shared.signedOut()
        WidgetCenter.shared.reloadAllTimelines()
        KitSpotlight.clear(domain: "miras")
        MirasIntentsSupport.refreshShortcutParameters()
        MirasControls.reload()
        MirasLive.forget()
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
    }

    /// The Home Screen widgets' reading, built from what the screens just loaded (`at`: when the network answered it).
    func updateWidgets(_ reading: MirasGlance, account: String, at: Date) {
        guard let me = MirasNative.shared.info, account == me.identity else { return }
        MirasWidgetLink.shared.update(reading, at: at)
    }

    /// The Apple Watch's reading (WatchLink.swift). A demo sandbox never reaches the wrist: its numbers are not the person's own.
    func updateWatch(student state: MRow, account: String, readAt: Date) {
        guard let me = MirasNative.shared.info, account == me.identity, me.role == .student else { return }
        if me.isDemo || UserDefaults.standard.bool(forKey: "MirasDemo") { MirasWatchLink.shared.signedOut(); return }
        MirasWatchLink.shared.student(state: state, account: account, readAt: readAt)
    }

    func updateWatch(teacher workspace: MirasWorkspace, role: MirasRole, account: String, waiting: Int, readAt: Date) {
        guard let me = MirasNative.shared.info, account == me.identity, me.role == role, role.isTeacher else { return }
        if me.isDemo || UserDefaults.standard.bool(forKey: "MirasDemo") { MirasWatchLink.shared.signedOut(); return }
        MirasWatchLink.shared.teacher(role: role.rawValue, account: account, workspace: workspace, waiting: waiting, readAt: readAt)
    }

    /// The exam or project moments of the signed-in person (MirasLiveBuild): the card is started, updated or ended to match.
    func updateLive(_ moments: [MirasLiveMoment], account: String) {
        guard let me = MirasNative.shared.info, account == me.identity else { return }
        MirasLive.sync(moments: moments, role: me.role == .student ? "student" : "teacher")
    }

    // MARK: Quick actions

    private static func titles(_ role: MirasRole) -> [(String, String, String)] {
        role == .student
            ? [("quizzes", "الاختبارات", "checklist"), ("projects", "المشاريع", "folder"), ("overview", "نظرة عامة", "house"), ("alerts", "التنبيهات", "bell")]
            : [("submissions", "التسليمات", "tray.full"), ("students", "الطلبة", "person.2"), ("codes", "الأكواد", "ticket"), ("home", "الرئيسية", "house")]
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
        // «افتح على الآيفون» on the watch: a short route name, mapped to a destination the app knows (and the signed-in role may open).
        if activity.activityType == MirasWristWire.handoffType(bundleID: Bundle.main.bundleIdentifier ?? "com.dralfailakawi.miras") {
            if let route = activity.userInfo?[MirasWristWire.routeKey] as? String, let id = MirasWristWire.destination(forRoute: route) { return open(destination: id) }
            return true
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

    /// True while a Live Activity of the app is on the Lock Screen / Dynamic Island.
    var liveRunning: Bool { MirasLive.running }

    func endLive() { MirasLive.endAll() }

    /// The Live Activity's «إخفاء» button (HideMirasLiveActivityIntent).
    func hideLiveForNow() async { await MirasLive.hide() }

    /// The person's switch (see MirasLiveToggle): off ends the Live Activity at once and keeps it off; on starts it again if one is due.
    func setLive(_ on: Bool) { MirasLive.setEnabled(on) }

    /// The two look switches of the card (see MirasLiveLookToggles).
    func setLiveLook(celebration: Bool? = nil, seasons: Bool? = nil) { MirasLive.setLook(celebration: celebration, seasons: seasons) }
}

