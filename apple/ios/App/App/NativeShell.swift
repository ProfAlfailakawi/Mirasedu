import SwiftUI
import UIKit
import WebKit
import TipKit

// MARK: - Native shell (SwiftUI) around Miras's web screens
//
// The app keeps ONE Capacitor web view (MainViewController): passkeys, print,
// downloads, links and the Duo geometry bridge all live on it and keep working
// unchanged. The SwiftUI shell adds native chrome for every signed-in workspace:
//   · compact width (iPhone, Duo closed): TabView with the system tab bar;
//   · regular width (iPad, Mac, Duo open):  NavigationSplitView with a sidebar.
// The single web view moves into whichever container is on screen.
//
// The shell never decides what a person may open. It reads the destinations the
// web app itself announces for the signed-in account and, when one is chosen,
// runs the same web action its own button runs. Two forms of the same contract:
//   · teacher: the web dock, button.miras-dock-item[data-dock-id], is pressed;
//   · student: the page has no dock, so it publishes window.__mirasNativeNav
//     (src/shared/apple-native-nav.ts) and answers __mirasNativeNavActions.go(id).
// Roles, routes and rules stay in the web app and the server.
//
// Without chrome (the page shown bare, full screen, exactly as before the shell):
//   · signed out, sign-in, activation, OTP, payment, device lock: one linear task with
//     no destination to offer; a tab bar there would only steal height from the keyboard;
//   · a proctored exam (camera) or a Safe Exam Browser session: the page publishes an
//     empty list, so nothing native can distract the student or cover the proctoring UI.
// The native window theme still follows the page's choice in every one of those states.

@MainActor
final class ShellModel: ObservableObject {
    static let shared = ShellModel()

    let bridge = MainViewController()

    /// The system set the tab bar down the trailing side (iPhone Duo closed). Read by the web tabs,
    /// which then show the side bar's top capsule (ShellRailButtons) as the native screens did.
    @Published var tabsOnSide = false
    /// iPhone Duo open: the app draws its own rail (`DuoRailShell`), so no system tab bar is expected and
    /// `tabsOnSide` is held true by the shell while it shows (rules v1.1).
    @Published var customRail = false

    /// Every destination of the teacher's dock, in the web's order, «الرئيسية» first.
    @Published private(set) var destinations: [ShellNavItem] = []
    @Published private(set) var active: String?
    /// The web dock offers quick search (admin teachers).
    @Published private(set) var canSearch = false
    @Published var pageReady = false {
        didSet { if pageReady, !pendingReady.isEmpty { let queue = pendingReady; pendingReady = []; queue.forEach { $0() } } }
    }
    /// Work that needs the page loaded but not a signed-in person (an app link to activation or a password reset).
    private var pendingReady: [() -> Void] = []
    @Published var request: ShellRequest?

    /// Title of the sidebar section: «التدريس» for a teacher, «دراستي» for a student.
    @Published private(set) var sectionTitle = "التدريس"

    /// Signed in = the page announces destinations (the teacher's dock, or the student's
    /// published list). Otherwise, or during an exam, the page is shown bare.
    var signedIn: Bool { !destinations.isEmpty }

    /// The iPhone tab bar: what the page marks as primary (four at most); the rest live under «المزيد».
    var tabs: [ShellNavItem] { Array(destinations.filter(\.primary).prefix(4)) }
    var moreItems: [ShellNavItem] { let t = Set(tabs.map(\.id)); return destinations.filter { !t.contains($0.id) } }

    func label(for id: String) -> String {
        if id == ShellScript.accountID { return "الحساب والإعدادات" }
        if id == ShellScript.searchID { return "بحث سريع" }
        return destinations.first { $0.id == id }?.label ?? "مِراس"
    }

    var placement: ShellPlacement = .bare {
        didSet { if placement != oldValue { pushPlacement() } }
    }

    private var pending: [() -> Void] = []

    // MARK: Web → native

    func receive(_ body: Any) {
        guard let dict = body as? [String: Any] else { return }
        if let webView = bridge.webView { MirasNative.shared.attach(webView: webView) }
        if (dict["kind"] as? String) == "ready" {
            if !pageReady { pageReady = true }
            if !railMark.isEmpty { pushRailMark() }
            if barShown { pushBarMark() }
            #if DEBUG
            // Debug-only, for simulator review (launch with `-MirasDemo YES`): open the isolated
            // demo sandbox as a teacher, as the sign-in screen's reviewer entry would. Not in release builds.
            // `-MirasDemoRole student` opens the sandbox's student account instead of the teacher's.
            if UserDefaults.standard.bool(forKey: "MirasDemo"), !signedIn {
                let student = UserDefaults.standard.string(forKey: "MirasDemoRole") == "student"
                run("""
                (async () => { const student = \(student ? "true" : "false");
                  if (localStorage.getItem(student ? 'miras_student_session' : 'miras_teacher_session')) return;
                  const r = await fetch('/api/demo/enter', { method: 'POST' }); if (!r.ok) return;
                  const d = await r.json(); sessionStorage.setItem('miras_demo_session', d.sessionId);
                  if (student) {
                    const q = await fetch('/api/demo/role', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'student' }) });
                    if (!q.ok) return; const k = await q.json();
                    localStorage.removeItem('miras_teacher_session');
                    localStorage.setItem('miras_student_session', JSON.stringify(k.student));
                    localStorage.setItem('miras_onboarding_student_v3:' + k.student.id, 'done');
                  } else { localStorage.setItem('miras_teacher_session', JSON.stringify(d.teacher)); }
                  location.reload(); })()
                """)
            }
            #endif
            return
        }
        let wasSignedIn = signedIn
        let list: [ShellNavItem] = (dict["dock"] as? [[String: Any]] ?? []).compactMap { d in
            guard let id = d["id"] as? String, !id.isEmpty else { return nil }
            return ShellNavItem(id: id, label: (d["label"] as? String) ?? id, badge: (d["badge"] as? Int) ?? 0,
                                primary: (d["primary"] as? Bool) ?? false)
        }
        applyTheme(dict["themePref"] as? String)
        ShellContinuity.shared.pageChanged()
        ShellNotifications.shared.installIfNeeded()
        let search = (dict["search"] as? Bool) ?? false
        if list.map(\.id) != destinations.map(\.id) || search != canSearch {
            DispatchQueue.main.async { UIMenuSystem.main.setNeedsRebuild() }
        }
        if search != canSearch { canSearch = search }
        let section = (dict["section"] as? String) ?? "التدريس"
        if section != sectionTitle { sectionTitle = section }
        if list != destinations { destinations = list }
        let a = dict["active"] as? String
        if a != active { active = a }
        if !wasSignedIn && signedIn {
            pageReady = true
            let queue = pending
            pending = []
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { queue.forEach { $0() } }
        }
    }

    /// The page's theme choice (account menu): «تلقائي» is the default and follows the
    /// device. The native bars follow it so they never disagree with the page. Under
    /// «تلقائي» the window stays unspecified, so the page's prefers-color-scheme keeps tracking.
    private var appliedThemePref = ""
    private func applyTheme(_ pref: String?) {
        let p = pref ?? "auto"
        let style: UIUserInterfaceStyle = p == "dark" ? .dark : p == "auto" ? .unspecified : .light
        let windows = bridge.viewIfLoaded?.window?.windowScene?.windows ?? []
        guard p != appliedThemePref || windows.contains(where: { $0.overrideUserInterfaceStyle != style }) else { return }
        appliedThemePref = p
        for w in windows { w.overrideUserInterfaceStyle = style }
    }

    // MARK: Native → web

    func openDestination(_ id: String) {
        if id == ShellScript.accountID { run("window.__nativeShell && window.__nativeShell.account()") }
        else if id == ShellScript.searchID { openSearch() }
        else {
            run("window.__nativeShell && window.__nativeShell.dock(\(Self.quote(id)))")
            DuoTabLoading.shared.track(bridge.webView)
        }
    }
    func openSearch() { run("window.__nativeShell && window.__nativeShell.search()") }

    /// A destination asked for from outside the page (menu bar, ⌘ shortcut). Selected as a tap would be.
    func open(_ id: String) { whenSignedIn { self.request = ShellRequest(id: id) } }

    func whenSignedIn(_ action: @escaping () -> Void) {
        if signedIn { action() } else { pending.append(action) }
    }

    func whenPageReady(_ action: @escaping () -> Void) {
        if pageReady { action() } else { pendingReady.append(action) }
    }

    func pushPlacement() {
        ShellScript.placement = placement
        run("window.__nativeShell && window.__nativeShell.place(\(Self.quote(placement.rawValue)))")
    }

    /// What the rail capsule draws on the page's behalf right now (html[data-native-rail]).
    private(set) var railMark = ""
    func markRail(_ mark: String) {
        guard mark != railMark else { return }
        railMark = mark
        pushRailMark()
    }
    func pushRailMark() { run(ShellTabRail.markScript(railMark)) }
    private var railOwner = ShellRailMarkOwner()

    /// The native title bar is above the page (html[data-native-bar]): the page drops its own title.
    private(set) var barShown = false
    func markBar(_ shown: Bool) {
        guard shown != barShown else { return }
        barShown = shown
        pushBarMark()
    }
    private func pushBarMark() { run("document.documentElement.toggleAttribute('data-native-bar', \(barShown))") }
    /// A top-level web tab with this identity is on screen (its rail mark may be empty).
    func showRail(_ who: String, mark: String) { markRail(railOwner.show(who, mark: mark)) }
    /// That tab left the screen («المزيد», another tab, a native screen): its mark goes with it.
    func hideRail(_ who: String) { markRail(railOwner.hide(who)) }

    private func run(_ js: String) {
        bridge.webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    private static func quote(_ s: String) -> String {
        let data = (try? JSONSerialization.data(withJSONObject: [s])) ?? Data("[\"\"]".utf8)
        let arr = String(decoding: data, as: UTF8.self)
        return String(arr.dropFirst().dropLast())
    }
}

// MARK: - The slot that hosts the single web view

/// A container that takes the shared web view when it appears on screen.
final class WebSlotController: UIViewController {
    var placement: ShellPlacement = .bare
    /// iPhone tabs: the page ends above the glass tab bar, so no web control sits under it.
    var stopsAtBottomBar = false
    private var bottom: NSLayoutConstraint?
    private var bottomIsOverBar = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "ShellBackground") ?? .systemBackground
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        adopt()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        adopt()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        // Safety net: a slot that is on screen while the web view is nowhere takes it.
        let web = ShellModel.shared.bridge
        if view.window != nil, web.viewIfLoaded?.window == nil { adopt() }
        pinBottom()
        // A fold or a sidebar can change the page's width without a window transition reaching
        // this slot (half-open iPhone Duo kept a squeezed home page). Any real size change of
        // the web view tells the page to lay out again.
        if web.parent === self {
            let size = web.view.bounds.size
            if size.width > 0, size != lastWebSize {
                lastWebSize = size
                relayoutPage()
            }
        }
    }
    private var lastWebSize: CGSize = .zero

    /// The page stops above the tab bar only while that bar runs along the bottom. When the
    /// system sets the tabs down the side (iPhone Duo closed), the page reaches the bottom edge.
    private var bottomOverBar: Bool {
        guard stopsAtBottomBar, let bar = tabBarController?.tabBar else { return false }
        let frame = bar.convert(bar.bounds, to: view)
        return ShellTabRail.tabsAtBottom(barVisible: !bar.isHidden && bar.alpha > 0.01, inWindow: bar.window != nil,
                                         width: Double(frame.width), height: Double(frame.height),
                                         minY: Double(frame.minY), midY: Double(view.bounds.midY))
    }

    private func pinBottom() {
        // Tabs down the side (iPhone Duo closed): the web tabs show the rail's top capsule then. Positive
        // evidence only (ShellTabRail.tabsOnSide): a missing, hidden or unplaced bar never counts as «side».
        if stopsAtBottomBar, view.window != nil, !ShellModel.shared.customRail {
            let bar = tabBarController?.tabBar
            let frame = bar.map { $0.convert($0.bounds, to: view) } ?? .zero
            let side = ShellTabRail.tabsOnSide(barVisible: bar.map { !$0.isHidden && $0.alpha > 0.01 } ?? false,
                                               inWindow: bar?.window != nil,
                                               width: Double(frame.width), height: Double(frame.height))
            if ShellModel.shared.tabsOnSide != side { DispatchQueue.main.async { ShellModel.shared.tabsOnSide = side } }
        }
        let web = ShellModel.shared.bridge
        guard web.parent === self, let current = bottom else { return }
        let overBar = bottomOverBar
        if overBar == bottomIsOverBar { return }
        current.isActive = false
        let b = web.view.bottomAnchor.constraint(equalTo: overBar ? view.safeAreaLayoutGuide.bottomAnchor : view.bottomAnchor)
        b.isActive = true
        bottom = b
        bottomIsOverBar = overBar
    }

    func adopt() {
        let model = ShellModel.shared
        let web = model.bridge
        model.placement = placement
        #if DEBUG
        NSLog("[NativeShell] adopt placement=%@ already=%d", placement.rawValue, web.parent === self ? 1 : 0)
        #endif
        guard web.parent !== self else { return }
        if web.parent != nil {
            web.willMove(toParent: nil)
            web.view.removeFromSuperview()
            web.removeFromParent()
        }
        addChild(web)
        web.view.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web.view)
        let bottomAnchor = stopsAtBottomBar ? view.safeAreaLayoutGuide.bottomAnchor : view.bottomAnchor
        let b = web.view.bottomAnchor.constraint(equalTo: bottomAnchor)
        bottom = b
        bottomIsOverBar = stopsAtBottomBar
        NSLayoutConstraint.activate([
            // Inside the shell the page starts under the status bar, never behind it: the web
            // header has no safe-area padding of its own. Signed out, the page is shown as before.
            web.view.topAnchor.constraint(equalTo: placement == .bare ? view.topAnchor : view.safeAreaLayoutGuide.topAnchor),
            web.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            b
        ])
        web.didMove(toParent: self)
        relayoutPage()
    }

    override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
        super.viewWillTransition(to: size, with: coordinator)
        coordinator.animate(alongsideTransition: nil) { [weak self] _ in self?.relayoutPage() }
    }

    /// A page that measured itself while the web view was elsewhere (another slot, another
    /// screen of a foldable) can keep that layout: tell it, the way a window resize would.
    private func relayoutPage() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
            guard let self, ShellModel.shared.bridge.parent === self else { return }
            guard let webView = ShellModel.shared.bridge.webView else { return }
            webView.setNeedsLayout()
            webView.layoutIfNeeded()
            webView.evaluateJavaScript("window.dispatchEvent(new Event('resize'))", completionHandler: nil)
        }
    }
}

struct WebSlot: UIViewControllerRepresentable {
    var placement: ShellPlacement
    var stopsAtBottomBar = false

    func makeUIViewController(context: Context) -> WebSlotController {
        let c = WebSlotController()
        c.placement = placement
        c.stopsAtBottomBar = stopsAtBottomBar
        return c
    }

    func updateUIViewController(_ c: WebSlotController, context: Context) {
        if c.placement != placement || c.stopsAtBottomBar != stopsAtBottomBar {
            c.placement = placement
            c.stopsAtBottomBar = stopsAtBottomBar
            if c.view.window != nil {
                // Re-pin with the new placement.
                let web = ShellModel.shared.bridge
                if web.parent === c {
                    web.willMove(toParent: nil); web.view.removeFromSuperview(); web.removeFromParent()
                }
                c.adopt()
            }
        }
    }
}


// MARK: - SwiftUI root

struct ShellRoot: View {
    @ObservedObject var model: ShellModel
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var curtain = true

    var body: some View {
        ZStack {
            Group {
                if !model.signedIn {
                    WebSlot(placement: .bare).ignoresSafeArea()
                } else if sizeClass == .regular && UIDevice.current.userInterfaceIdiom != .phone {
                    SplitShell(model: model)
                } else {
                    // iPhone: Duo open (regular width) gets the same rail as Duo closed, drawn by the app.
                    TabsShell(model: model, railMode: sizeClass == .regular)
                }
            }
            if curtain {
                LaunchCurtain()
                    .transition(reduceMotion ? .opacity : .asymmetric(insertion: .identity,
                                                                     removal: .opacity.combined(with: .scale(scale: 1.08))))
                    .zIndex(1)
            }
        }
        .onReceive(model.$pageReady) { ready in if ready { lift(after: 0.35) } }
        .onAppear { lift(after: 15) }   // never hold the page hostage
        .duoTypeCap()
        .tint(Color("ShellAccent"))
        .environment(\.layoutDirection, .rightToLeft)
        .environment(\.locale, Locale(identifier: "ar-u-nu-latn"))
    }

    private func lift(after delay: Double) {
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
            guard curtain else { return }
            withAnimation(reduceMotion ? .easeOut(duration: 0.2) : .spring(response: 0.6, dampingFraction: 0.9)) { curtain = false }
        }
    }
}

/// Holds the OS launch frame until the page has drawn, then lifts away (no second splash).
struct LaunchCurtain: View {
    // The same flat frame the OS already shows from LaunchScreen.storyboard, so the only
    // splash the person sees is the web one. No re-drawn letter, no second logo.
    var body: some View {
        // The picture is drawn INSIDE a layout-neutral frame. A bare `scaledToFill` image reports
        // its filled size (the splash is square, so a screen-high width), which made the ZStack of
        // ShellRoot wider than the window while the curtain was up: the page was laid out and
        // clipped at that wider width, then jumped into place when the curtain lifted.
        Color.clear
            .overlay { Image("Splash").resizable().scaledToFill() }
            .clipped()
            .ignoresSafeArea()
            .accessibilityHidden(true)
    }
}

private func selectionHaptic() {
    UISelectionFeedbackGenerator().selectionChanged()
}

/// iPhone (and Duo closed): the system tab bar.
struct TabsShell: View {
    @ObservedObject var model: ShellModel
    /// iPhone Duo open: the same rail as closed, drawn by the app (rules v1.1).
    var railMode = false
    @State private var selection: String
    @State private var morePath: [String] = []

    init(model: ShellModel, railMode: Bool = false) {
        self.model = model
        self.railMode = railMode
        let tabs = model.tabs.map(\.id)
        _selection = State(initialValue: model.active.flatMap { tabs.contains($0) ? $0 : nil } ?? tabs.first ?? "home")
    }

    var body: some View {
        Group { if railMode { railBody } else { tabBar } }
            .onAppear { setRail(railMode); follow(model.active) }
            .onChange(of: railMode) { setRail($0) }
            .onDisappear { if railMode { setRail(false) } }
            .onReceive(model.$active) { follow($0) }
            .onReceive(model.$request) { r in
                guard let r else { return }
                if model.tabs.contains(where: { $0.id == r.id }) {
                    if selection == r.id { model.openDestination(r.id) } else { choose(r.id) }
                } else {
                    selection = ShellScript.moreID
                    morePath = [r.id]
                }
            }
    }

    /// The app's own rail is up (or gone): the page marks and the side-bar evidence follow it.
    private func setRail(_ on: Bool) {
        guard model.customRail != on else { return }
        model.customRail = on
        model.tabsOnSide = on
    }

    private var railTabs: [DuoRailTab] {
        model.tabs.map { DuoRailTab(id: $0.id, symbol: ShellSymbols.symbol(for: $0.id), label: $0.label, badge: $0.badge) }
            + [DuoRailTab(id: ShellScript.moreID, symbol: ShellSymbols.symbol(for: ShellScript.moreID), label: "المزيد",
                          badge: model.moreItems.reduce(0) { $0 + $1.badge })]
    }

    private var railBody: some View {
        DuoRailShell(tabs: railTabs, selection: selection, select: { choose($0) }) {
            // One page on screen: the app has a single web view that moves into the slot being shown.
            if selection == ShellScript.moreID {
                MoreView(model: model, path: $morePath)
            } else {
                MirasContent(model: model, id: selection, placement: .tabs).id(selection)
            }
        } commands: {
            ShellRailButtons(inRail: true)
        }
    }

    private var tabBar: some View {
        TabView(selection: Binding(get: { selection }, set: choose)) {
            ForEach(model.tabs) { item in
                MirasContent(model: model, id: item.id, placement: .tabs, stopsAtBottomBar: true)
                    .tabItem { Label(item.label, systemImage: ShellSymbols.symbol(for: item.id)) }
                    .tag(item.id)
                    .badge(item.badge)
            }
            MoreView(model: model, path: $morePath)
                .tabItem { Label("المزيد", systemImage: ShellSymbols.symbol(for: ShellScript.moreID)) }
                .tag(ShellScript.moreID)
                .badge(model.moreItems.reduce(0) { $0 + $1.badge })
        }
    }

    private func choose(_ new: String) {
        if new == selection {
            if new == ShellScript.moreID { morePath = [] }   // re-tap: back to the list
            return
        }
        selection = new
        selectionHaptic()
        if new == ShellScript.moreID { morePath = [] } else { model.openDestination(new) }
    }

    /// The page moved on its own (a card, a link): the tab follows, without navigating again.
    private func follow(_ active: String?) {
        guard let active, selection != ShellScript.moreID, active != selection,
              model.tabs.contains(where: { $0.id == active }) else { return }
        selection = active
    }
}

/// A single first-use hint, drawn only as the first inline row of the «المزيد» list (never over a
/// page, the home screen or the tab bar). Shown once at most (`MaxDisplayCount(1)`), retired when
/// closed or when a row is tapped, and marked done the first time the list appears.
@available(iOS 17.0, *)
private struct MirasMoreTip: Tip {
    var title: Text { Text("أقسام إضافية") }
    var message: Text? { Text("بقية أقسام مساحة العمل والبحث السريع وإعدادات الحساب هنا.") }
    var image: Image? { Image(systemName: "ellipsis.circle") }
    var options: [TipOption] { Tips.MaxDisplayCount(1) }
}

/// The once-only bookkeeping for the «المزيد» hint.
enum MoreHint {
    static let doneKey = "shell.moreHintDone"
    /// Called from the list's onAppear: true only the very first time (then it is marked done).
    static func takeFirstAppearance(_ defaults: UserDefaults = .standard) -> Bool {
        guard !defaults.bool(forKey: doneKey) else { return false }
        defaults.set(true, forKey: doneKey)
        return true
    }
    static func retire() {
        if #available(iOS 17.0, *) { MirasMoreTip().invalidate(reason: .actionPerformed) }
    }
}

/// «المزيد»: the rest of the teacher's destinations, search, and the account.
struct MoreView: View {
    @ObservedObject var model: ShellModel
    @Binding var path: [String]
    /// The hint row is shown only during the list's first appearance, then never again.
    @State private var hintVisible = false

    var body: some View {
        NavigationStack(path: $path) {
            List {
                if hintVisible, #available(iOS 17.0, *) {
                    TipView(MirasMoreTip()) { _ in retireHint() }
                        .listRowInsets(EdgeInsets(top: 4, leading: 4, bottom: 4, trailing: 4))
                        .listRowBackground(Color.clear)
                        .simultaneousGesture(TapGesture().onEnded { retireHint() })
                }
                Section {
                    ForEach(model.moreItems) { item in
                        NavigationLink(value: item.id) { ShellRow(item: item) }
                    }
                }
                if model.canSearch {
                    Section {
                        NavigationLink(value: ShellScript.searchID) {
                            ShellRow(item: ShellNavItem(id: ShellScript.searchID, label: "بحث سريع", badge: 0))
                        }
                    }
                }
                Section {
                    NavigationLink(value: ShellScript.accountID) {
                        ShellRow(item: ShellNavItem(id: ShellScript.accountID, label: "الحساب والإعدادات", badge: 0), neutral: true)
                    }
                } footer: {
                    Text("السمة، البصمة، البيئة التجريبية وتسجيل الخروج — كما في قائمة الحساب في الموقع.")
                }
                // The administrator teaches too: the page is everyone's (an admin's cards are their own courses').
                Section {
                    NavigationLink(value: MirasLockScreen.id) { MirasLockRow() }
                }
            }
            .navigationTitle("المزيد")
            .onAppear { if MoreHint.takeFirstAppearance() { hintVisible = true } }
            .onChange(of: path) { p in if !p.isEmpty { retireHint() } }   // a row was tapped
            .navigationDestination(for: String.self) { id in
                if id == MirasLockScreen.id { MirasLockScreen() } else {
                MirasContent(model: model, id: id, placement: .stack, stopsAtBottomBar: true, embedded: true)
                    .navigationTitle(model.label(for: id))
                    .navigationBarTitleDisplayMode(.inline)
                    .onAppear {
                        selectionHaptic()
                        // The account sheet and search open over the page the teacher was on.
                        model.openDestination(id)
                    }
                    // A new screen asked for while another is pushed is a new view, so it opens too.
                    .id(id)
                }
            }
        }
    }

    private func retireHint() {
        guard hintVisible else { return }
        hintVisible = false
        MoreHint.retire()
    }
}

struct MirasLockRow: View {
    var body: some View {
        HStack(spacing: 12) {
            IconTile(symbol: MirasLockScreen.row, neutral: true)
            Text(MirasLockScreen.title)
        }
    }
}

struct ShellRow: View {
    let item: ShellNavItem
    var neutral = false
    var body: some View {
        HStack(spacing: 12) {
            IconTile(symbol: ShellSymbols.symbol(for: item.id), neutral: neutral)
            Text(item.label)
            Spacer(minLength: 8)
            if item.badge > 0 {
                Text(item.badge > 99 ? "99+" : "\(item.badge)")
                    .font(.caption.weight(.semibold).monospacedDigit())
                    .padding(.horizontal, 7).padding(.vertical, 2)
                    .background(Capsule().fill(Color.accentColor))
                    .foregroundStyle(.white)
                    .accessibilityLabel("\(item.badge) جديدة")
            }
        }
    }
}

/// iPad, Mac and Duo open: a sidebar with every destination.
struct SplitShell: View {
    @ObservedObject var model: ShellModel
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var visibility: NavigationSplitViewVisibility = .all
    @State private var hingeSidebarWidth: CGFloat?
    @State private var width: CGFloat = 0
    /// «شاشة القفل» covers the detail column (the page under it keeps its place).
    @State private var lockScreen = false

    /// Too narrow for the sidebar and the page side by side (an iPad in portrait, a narrow
    /// Stage Manager window): the sidebar slides over the page, so it gives the page back once
    /// a destination is chosen. A hinge always keeps both columns. 900: an 11" iPad in portrait
    /// (834) slides the sidebar over; an iPhone Duo opened flat (951) keeps both columns.
    private var overlaysPage: Bool { Self.overlays(width: width, hinge: hingeSidebarWidth) }
    private static func overlays(width: CGFloat, hinge: CGFloat?) -> Bool { width > 0 && width < 900 && hinge == nil }

    var body: some View {
        NavigationSplitView(columnVisibility: $visibility) {
            List(selection: Binding(get: { lockScreen ? MirasLockScreen.id : model.active }, set: choose)) {
                Section(model.sectionTitle) {
                    ForEach(model.destinations) { item in ShellRow(item: item).tag(Optional(item.id)) }
                }
                Section {
                    ShellRow(item: ShellNavItem(id: ShellScript.accountID, label: "الحساب والإعدادات", badge: 0), neutral: true)
                        .tag(Optional(ShellScript.accountID))
                    MirasLockRow().tag(Optional(MirasLockScreen.id))
                }
            }
            .navigationTitle("مِراس")
            .toolbar {
                if model.canSearch {
                    ToolbarItem(placement: .primaryAction) {
                        Button { model.openSearch() } label: { Image(systemName: "magnifyingglass") }
                            .accessibilityLabel("بحث سريع")
                    }
                }
            }
            .navigationSplitViewColumnWidth(min: 240, ideal: hingeSidebarWidth ?? 280, max: max(340, hingeSidebarWidth ?? 0))
        } detail: {
            // Top and bottom only: the sidebar reports itself as a side safe area, so the page
            // stops at it rather than run underneath.
            MirasContent(model: model, id: model.active ?? "", placement: .split, ignoredEdges: .vertical)
                .toolbar(.hidden, for: .navigationBar)
                .overlay {
                    if lockScreen {
                        NavigationStack {
                            MirasLockScreen()
                                // With the sidebar away the title bar above already names the page.
                                .toolbar(visibility == .detailOnly ? .hidden : .visible, for: .navigationBar)
                        }
                    }
                }
                // Sidebar away: its button sits in a title bar above the page, never over the content.
                .duoMenuBar(shown: visibility == .detailOnly, title: lockScreen ? MirasLockScreen.title : model.label(for: model.active ?? ""), open: {
                    selectionHaptic()
                    withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.25)) { visibility = .all }
                }, trailing: { ShellRailButtons() })
                .onAppear { model.markBar(visibility == .detailOnly) }
                .onChange(of: visibility) { model.markBar($0 == .detailOnly) }
                .onDisappear { model.markBar(false) }
        }
        .navigationSplitViewStyle(.balanced)
        .background(HingeReader(sidebarWidth: $hingeSidebarWidth))
        .background(GeometryReader { g in
            Color.clear
                .onAppear {
                    width = g.size.width
                    if overlaysPage { visibility = .detailOnly }
                    // A split view ignores a visibility set before its first layout: say it again once laid out.
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                        if overlaysPage { visibility = .detailOnly }
                    }
                }
                .onChange(of: g.size.width) { w in
                    width = w
                    visibility = Self.overlays(width: w, hinge: hingeSidebarWidth) ? .detailOnly : .all
                }
                .onChange(of: hingeSidebarWidth) { h in
                    visibility = Self.overlays(width: g.size.width, hinge: h) ? .detailOnly : .all
                }
        })
        .onReceive(model.$request) { r in
            guard let r else { return }
            choose(r.id)
        }
    }

    private func choose(_ id: String?) {
        guard let id else { return }
        if id == MirasLockScreen.id {
            selectionHaptic()
            lockScreen = true
        } else {
            let wasCovered = lockScreen
            lockScreen = false
            if id != ShellScript.accountID && id == model.active && !wasCovered { return }
            selectionHaptic()
            if id != model.active || id == ShellScript.accountID { model.openDestination(id) }
        }
        if overlaysPage { withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.25)) { visibility = .detailOnly } }
    }
}

/// iPhone Duo open: when the screen reports a vertical division (the hinge), the
/// sidebar ends exactly at it, so the hinge falls between the two columns and
/// never across a control. Verified against the iOS 27.2 SDK: UIView.reservedRegions(kind: .division).
struct HingeReader: UIViewRepresentable {
    @Binding var sidebarWidth: CGFloat?

    func makeUIView(context: Context) -> Probe { Probe { sidebarWidth = $0 } }
    func updateUIView(_ uiView: Probe, context: Context) {}

    final class Probe: UIView {
        let report: (CGFloat?) -> Void
        private var lastValue: CGFloat?? = .none
        init(report: @escaping (CGFloat?) -> Void) {
            self.report = report
            super.init(frame: .zero)
            isUserInteractionEnabled = false
        }
        required init?(coder: NSCoder) { fatalError() }

        override func layoutSubviews() {
            super.layoutSubviews()
            var width: CGFloat?
            if #available(iOS 27.1, *) {
                let bounds: CGRect = self.bounds
                var best: CGRect?
                for region in reservedRegions(kind: .division) where region.isActive {
                    let r: CGRect = region.frame.intersection(bounds)
                    guard r.height > r.width, r.width > 0 else { continue }
                    if best == nil || r.height > best!.height { best = r }
                }
                if let d = best {
                    // RTL: the sidebar sits on the right of the hinge.
                    let rtl: Bool = effectiveUserInterfaceLayoutDirection == .rightToLeft
                    let w: CGFloat = rtl ? bounds.maxX - d.maxX : d.minX
                    if w >= 200 { width = w }
                }
            }
            if case .some(let previous) = lastValue, previous == width { return }
            lastValue = .some(width)
            DispatchQueue.main.async { [report] in report(width) }
        }
    }
}


/// One quiet tile per destination: Miras indigo for every screen, neutral grey for the account row.
struct IconTile: View {
    let symbol: String
    var neutral = false
    @ScaledMetric(relativeTo: .body) private var side: CGFloat = 29
    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: side * 0.5, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: side, height: side)
            .background(
                RoundedRectangle(cornerRadius: side * 0.26, style: .continuous)
                    .fill((neutral ? Color.gray : MirasBrand.indigo).gradient)
            )
            .accessibilityHidden(true)
    }
}

/// Root view controller for the scene.
final class ShellHostingController: UIHostingController<ShellRoot> {
    init() {
        super.init(rootView: ShellRoot(model: ShellModel.shared))
        // The page handles the keyboard itself, as it did before the shell.
        if #available(iOS 16.4, *) { safeAreaRegions = .container }
    }
    @MainActor required dynamic init?(coder: NSCoder) { fatalError() }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.semanticContentAttribute = .forceRightToLeft
        view.backgroundColor = UIColor(named: "ShellBackground") ?? .systemBackground
    }
}

// MARK: - Menu bar (Mac) and keyboard shortcuts (iPad, Mac)

/// «انتقال» in the Mac menu bar, also listed when ⌘ is held on an iPad keyboard: ⌘1…⌘7 for the
/// teacher's destinations, ⌘K for quick search. Rebuilt whenever the destinations change.
@MainActor
enum ShellMenu {
    static let identifier = UIMenu.Identifier("com.dralfailakawi.miras.go")

    static func build(_ builder: UIMenuBuilder) {
        let model = ShellModel.shared
        guard builder.system == .main, model.signedIn else { return }
        let items: [UIMenuElement] = model.destinations.prefix(9).enumerated().map { i, item in
            UIKeyCommand(title: item.label, image: UIImage(systemName: ShellSymbols.symbol(for: item.id)),
                         action: #selector(AppDelegate.shellOpen(_:)), input: "\(i + 1)",
                         modifierFlags: .command, propertyList: item.id)
        }
        var tools: [UIMenuElement] = []
        if model.canSearch {
            tools.append(UIKeyCommand(title: "بحث سريع", image: UIImage(systemName: "magnifyingglass"),
                                      action: #selector(AppDelegate.shellOpen(_:)), input: "k",
                                      modifierFlags: .command, propertyList: ShellScript.searchID))
        }
        tools.append(UICommand(title: "الحساب والإعدادات", image: UIImage(systemName: "person.crop.circle"),
                               action: #selector(AppDelegate.shellOpen(_:)), propertyList: ShellScript.accountID))
        let menu = UIMenu(title: "انتقال", identifier: identifier, children: [
            UIMenu(options: .displayInline, children: items),
            UIMenu(options: .displayInline, children: tools)
        ])
        builder.remove(menu: identifier)
        builder.insertSibling(menu, afterMenu: .view)
    }
}

// MARK: - The side bar's top capsule (iPhone Duo closed), as in الجدول

/// Search and notifications next to a screen's «المزيد» menu, the way الجدول lays out its
/// toolbar. On iPhone Duo closed the system sets the tab bar down the trailing side and stacks
/// this group in its own glass capsule at the top, above the tabs. A button shows only when the
/// page offers it, and the bell never repeats a tab that is already in the tab bar.
struct ShellRailButtons: View {
    /// Drawn by the app's own rail (iPhone Duo open). Everywhere else the buttons hide while that rail
    /// is up, so a function shows once per screen.
    var inRail = false
    /// Off where the screen already has its own bell (مجال).
    var bell = true
    @ObservedObject private var shell = ShellModel.shared

    private var alerts: ShellNavItem? { Self.alertsItem(in: shell) }

    static func alertsItem(in shell: ShellModel) -> ShellNavItem? {
        let keys = ["notification", "alert", "inbox", "bell", "إشعار", "تنبيه"]
        return shell.destinations.first { item in
            !shell.tabs.contains(where: { $0.id == item.id })
                && keys.contains { item.id.lowercased().contains($0) || item.label.contains($0) }
        }
    }

    /// How many buttons this capsule draws right now (plus any the caller adds next to it).
    static func drawnCount(bell: Bool = true, extra: Int = 0, shell: ShellModel = .shared) -> Int {
        ShellTabRail.drawn(search: shell.canSearch, alerts: bell && alertsItem(in: shell) != nil, extra: extra)
    }
    /// The page's mark for what the capsule draws (see ShellTabRail.mark). `ownBell`: a bell the caller draws.
    static func railMark(bell: Bool = true, ownBell: Bool = false, shell: ShellModel = .shared) -> String {
        ShellTabRail.mark(tabsOnSide: shell.tabsOnSide, search: shell.canSearch,
                          bell: ownBell || (bell && alertsItem(in: shell) != nil))
    }

    var body: some View {
        if !shell.customRail || inRail { buttons }
    }

    @ViewBuilder private var buttons: some View {
        if shell.canSearch {
            Button {
                UISelectionFeedbackGenerator().selectionChanged()
                shell.openSearch()
            } label: { Image(systemName: "magnifyingglass") }
            .accessibilityLabel("بحث")
        }
        if bell, let alerts {
            Button {
                UISelectionFeedbackGenerator().selectionChanged()
                shell.open(alerts.id)
            } label: { Image(systemName: alerts.badge > 0 ? "bell.badge" : "bell") }
            .accessibilityLabel(alerts.badge > 0 ? "\(alerts.label)، \(alerts.badge) جديدة" : alerts.label)
        }
    }
}

