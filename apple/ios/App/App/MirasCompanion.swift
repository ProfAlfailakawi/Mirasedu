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
        CSSearchableIndex.default().deleteSearchableItems(withDomainIdentifiers: ["miras"]) { _ in }
        endLive()
        if !keepShortcuts { UIApplication.shared.shortcutItems = [] }
    }

    // MARK: A new reading

    func update(_ briefing: MirasBriefing) {
        guard let me = MirasNative.shared.info, briefing.account == me.identity else { return }
        MirasShared.writeBriefing(briefing)
        WidgetCenter.shared.reloadAllTimelines()
        indexSpotlight(briefing, role: me.role)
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
        guard activity.activityType == CSSearchableItemActionType,
              let raw = activity.userInfo?[CSSearchableItemActivityIdentifier] as? String, raw.hasPrefix("miras:") else { return false }
        return open(destination: String(raw.dropFirst("miras:".count)))
    }

    // MARK: Spotlight

    private func indexSpotlight(_ b: MirasBriefing, role: MirasRole) {
        var items: [CSSearchableItem] = []
        func add(_ id: String, _ title: String, _ detail: String) {
            let a = CSSearchableItemAttributeSet(contentType: .content)
            a.title = title; a.contentDescription = detail
            let it = CSSearchableItem(uniqueIdentifier: "miras:" + id, domainIdentifier: "miras", attributeSet: a)
            it.expirationDate = Date().addingTimeInterval(14 * 24 * 3600)
            items.append(it)
        }
        for (id, title, _) in Self.titles(role) { add(id, "مِراس — " + title, "افتح \(title)") }
        let target = role == .student ? "quizzes" : "home"
        for i in b.items { add(i.kind == "project" && role == .student ? "projects" : target, i.title, [i.course, i.detail].filter { !$0.isEmpty }.joined(separator: " · ")) }
        // Only what the current person has: the previous list goes first.
        CSSearchableIndex.default().deleteSearchableItems(withDomainIdentifiers: ["miras"]) { _ in
            CSSearchableIndex.default().indexSearchableItems(items) { _ in }
        }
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

    func endLive() {
        guard #available(iOS 16.2, *) else { return }
        for a in Activity<MirasLiveAttributes>.activities { Task { await a.end(nil, dismissalPolicy: .immediate) } }
    }
    #else
    private func syncLive(_ b: MirasBriefing, now: Date = Date()) {}
    func endLive() {}
    #endif
}
