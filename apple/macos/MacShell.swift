import AppKit
import Combine
import SwiftUI
import WebKit

// MARK: - The Mac shell's model
//
// The Mac counterpart of the iOS `ShellModel` (NativeShell.swift), with the same name and the same
// contract, so the shared screens and the shared page script (ShellContract.swift) work unchanged:
// the page announces its destinations for the signed-in account; the window lists exactly those and,
// when one is chosen, runs the page's own action. Roles, routes and rules stay in the web app and the server.

@MainActor
final class ShellModel: ObservableObject {
    static let shared = ShellModel()

    /// The single web view and everything it needs from a Mac window.
    let bridge = MacWebEngine()

    @Published private(set) var destinations: [ShellNavItem] = []
    /// The destination the page itself says it is on.
    @Published private(set) var active: String?
    @Published private(set) var canSearch = false
    @Published var pageReady = false
    @Published private(set) var sectionTitle = "التدريس"
    /// What the sidebar shows as chosen: a destination, or the account / quick search over the page.
    @Published private(set) var selection: String?
    /// True while the page, not a native screen, is in front in the detail column.
    @Published var webInFront = true { didSet { bridge.view.inert = !webInFront } }
    /// The find-in-page bar over the web page (⌘F).
    @Published var findBarShown = false
    @Published private(set) var theme: KitThemeMode = .from(UserDefaults.standard.string(forKey: ShellModel.themeKey))

    static let themeKey = "miras.theme"

    var signedIn: Bool { !destinations.isEmpty }

    func label(for id: String) -> String {
        if id == ShellScript.accountID { return "الحساب والإعدادات" }
        if id == ShellScript.searchID { return "بحث سريع" }
        return destinations.first { $0.id == id }?.label ?? "مِراس"
    }

    var placement: ShellPlacement = .bare {
        didSet { if placement != oldValue { pushPlacement() } }
    }

    private var pending: [() -> Void] = []
    private var started = false

    private init() { Self.apply(theme) }

    /// Called once the window exists.
    func start() {
        guard !started else { return }
        started = true
        Self.apply(theme)   // the saved choice, now that the application object exists
        MirasNative.shared.attach(webView: bridge.view)
        MirasCompanion.shared.start()
        bridge.loadHome()
    }

    // MARK: Web → native

    func receive(_ body: Any) {
        guard let dict = body as? [String: Any] else { return }
        if (dict["kind"] as? String) == "ready" {
            if !pageReady { pageReady = true }
            return
        }
        let wasSignedIn = signedIn
        let list: [ShellNavItem] = (dict["dock"] as? [[String: Any]] ?? []).compactMap { d in
            guard let id = d["id"] as? String, !id.isEmpty else { return nil }
            return ShellNavItem(id: id, label: (d["label"] as? String) ?? id, badge: (d["badge"] as? Int) ?? 0,
                                primary: (d["primary"] as? Bool) ?? false)
        }
        followPageTheme(dict["themePref"] as? String)
        let search = (dict["search"] as? Bool) ?? false
        if search != canSearch { canSearch = search }
        let section = (dict["section"] as? String) ?? "التدريس"
        if section != sectionTitle { sectionTitle = section }
        if list != destinations { destinations = list }
        let a = dict["active"] as? String
        if a != active {
            active = a
            // The page moved on its own (a card, a link, a sign-in): the sidebar follows it.
            let moved = ShellSelection.afterPageMoved(selection: selection, active: a)
            if moved != selection { selection = moved }
        }
        let valid = ShellSelection.valid(selection: selection, active: active, destinations: list.map(\.id),
                                         special: [ShellScript.accountID, ShellScript.searchID])
        if valid != selection { selection = valid }
        if !wasSignedIn && signedIn {
            pageReady = true
            let queue = pending
            pending = []
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { queue.forEach { $0() } }
        }
    }

    // MARK: Theme (auto / light / dark), one choice shared with the page

    /// The page's own choice (its account menu) is the source of truth: the window follows it.
    private func followPageTheme(_ pref: String?) {
        let mode = KitThemeMode.from(pref)
        guard mode != theme else { return }
        theme = mode
        UserDefaults.standard.set(mode.rawValue, forKey: Self.themeKey)
        Self.apply(mode)
    }

    /// Chosen in the Mac Settings window: stored where the page keeps it, so the page and the window
    /// never disagree. The page reads its theme when it starts, so it is reloaded — except during a
    /// proctored exam (no destinations while a session exists), where it applies at the next load.
    func chooseTheme(_ mode: KitThemeMode) {
        guard mode != theme else { return }
        theme = mode
        UserDefaults.standard.set(mode.rawValue, forKey: Self.themeKey)
        Self.apply(mode)
        let examLocked = !signedIn && MirasNative.shared.info != nil
        bridge.view.evaluateJavaScript("try { localStorage.setItem('miras_theme', \(Self.quote(mode.rawValue))); } catch (e) {}") { [weak self] _, _ in
            Task { @MainActor in if !examLocked { self?.bridge.reload() } }
        }
    }

    private static func apply(_ mode: KitThemeMode) {
        // «تلقائي»: no override, so the window and the page's prefers-color-scheme both track macOS.
        NSApp?.appearance = mode == .dark ? NSAppearance(named: .darkAqua) : mode == .light ? NSAppearance(named: .aqua) : nil
    }

    // MARK: Native → web

    func openDestination(_ id: String) {
        if id == ShellScript.accountID { run("window.__nativeShell && window.__nativeShell.account()") }
        else if id == ShellScript.searchID { openSearch() }
        else { run("window.__nativeShell && window.__nativeShell.dock(\(Self.quote(id)))") }
    }

    func openSearch() { run("window.__nativeShell && window.__nativeShell.search()") }

    /// The person chose a row (sidebar, menu bar, ⌘ shortcut, a card in a native screen).
    func choose(_ id: String?) {
        guard let id else { return }
        selection = id
        openDestination(id)
    }

    /// A destination asked for from outside the sidebar. Waits for sign-in when needed.
    func open(_ id: String) { whenSignedIn { self.choose(id) } }

    func whenSignedIn(_ action: @escaping () -> Void) {
        if signedIn { action() } else { pending.append(action) }
    }

    func pushPlacement() {
        ShellScript.placement = placement
        run("window.__nativeShell && window.__nativeShell.place(\(Self.quote(placement.rawValue)))")
    }

    /// ⌘R: the layer in front asks again — the page reloads, a native screen re-reads its data.
    func refresh() {
        if webInFront || !signedIn { bridge.reload() }
        else { Task { await MirasNative.shared.resync(); await MirasData.refreshAll() } }
    }

    /// ⌘F: in the page, a find bar; on a native screen, that screen's own search field in the toolbar.
    func find() {
        if webInFront || !signedIn { findBarShown = true; return }
        let items = NSApp.keyWindow?.toolbar?.items ?? []
        items.compactMap { $0 as? NSSearchToolbarItem }.first?.beginSearchInteraction()
    }

    private func run(_ js: String) { bridge.run(js) }

    private static func quote(_ s: String) -> String {
        let data = (try? JSONSerialization.data(withJSONObject: [s])) ?? Data("[\"\"]".utf8)
        let arr = String(decoding: data, as: UTF8.self)
        return String(arr.dropFirst().dropLast())
    }
}

// MARK: - Outside the window: the Dock badge and the sidebar's «الآن» card

/// The Mac counterpart of the iOS companion (widgets, Live Activity): it keeps the last *reading* the
/// native screens made for the signed-in person. Nothing is fetched here and nothing is invented:
/// with no reading yet there is no card and no badge. Another account never sees the previous one's.
@MainActor
final class MirasCompanion: ObservableObject {
    static let shared = MirasCompanion()

    @Published private(set) var briefing: MirasBriefing?
    private var bag = Set<AnyCancellable>()
    private var started = false

    func start() {
        guard !started else { return }
        started = true
        MirasNative.shared.$info.receive(on: DispatchQueue.main).sink { [weak self] info in
            guard let self else { return }
            if info == nil || self.briefing?.account != info?.identity { self.clear() }
        }.store(in: &bag)
    }

    func update(_ briefing: MirasBriefing) {
        guard let me = MirasNative.shared.info, briefing.account == me.identity else { return }
        if briefing != self.briefing { self.briefing = briefing }
        NSApp.dockTile.badgeLabel = briefing.primaryCount > 0 ? (briefing.primaryCount > 99 ? "99+" : String(briefing.primaryCount)) : nil
    }

    private func clear() {
        if briefing != nil { briefing = nil }
        NSApp.dockTile.badgeLabel = nil
    }
}
