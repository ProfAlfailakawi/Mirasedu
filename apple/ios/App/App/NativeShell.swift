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

struct ShellNavItem: Identifiable, Hashable {
    let id: String
    let label: String
    let badge: Int
    /// Lives on the iPhone tab bar; the rest are listed under «المزيد».
    var primary = false
}

struct ShellRequest: Equatable {
    let id: String
    let at = Date()
}

/// Where the web view currently sits; the page's stylesheet hides the web
/// controls the native chrome replaces in that position.
enum ShellPlacement: String {
    case bare = ""        // signed out, student, loading: the page as it is today
    case tabs             // root of an iPhone tab
    case stack            // pushed from «المزيد», under a native navigation bar
    case split            // detail column of the split view
}

enum MirasBrand {
    /// #4338CA, the web's --miras-brand.
    static let indigo = Color(red: 67 / 255, green: 56 / 255, blue: 202 / 255)
    static let deep = Color(red: 30 / 255, green: 27 / 255, blue: 75 / 255)
}

@MainActor
final class ShellModel: ObservableObject {
    static let shared = ShellModel()

    let bridge = MainViewController()

    /// Every destination of the teacher's dock, in the web's order, «الرئيسية» first.
    @Published private(set) var destinations: [ShellNavItem] = []
    @Published private(set) var active: String?
    /// The web dock offers quick search (admin teachers).
    @Published private(set) var canSearch = false
    @Published var pageReady = false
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
        else { run("window.__nativeShell && window.__nativeShell.dock(\(Self.quote(id)))") }
    }
    func openSearch() { run("window.__nativeShell && window.__nativeShell.search()") }

    /// A destination asked for from outside the page (menu bar, ⌘ shortcut). Selected as a tap would be.
    func open(_ id: String) { whenSignedIn { self.request = ShellRequest(id: id) } }

    func whenSignedIn(_ action: @escaping () -> Void) {
        if signedIn { action() } else { pending.append(action) }
    }

    func pushPlacement() {
        ShellScript.placement = placement
        run("window.__nativeShell && window.__nativeShell.place(\(Self.quote(placement.rawValue)))")
    }

    private func run(_ js: String) {
        bridge.webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    private static func quote(_ s: String) -> String {
        let data = (try? JSONSerialization.data(withJSONObject: [s])) ?? Data("[\"\"]".utf8)
        let arr = String(decoding: data, as: UTF8.self)
        return String(arr.dropFirst().dropLast())
    }
}

// MARK: - The page script (read the web's own dock; press its own controls)

enum ShellScript {
    static let handlerName = "nativeShell"
    static let moreID = "__more"
    static let accountID = "__account"
    static let searchID = "__search"
    /// Read at document start so a reload keeps the right chrome hidden.
    static var placement: ShellPlacement = .bare
    private static var handler: Handler?

    static func install(on webView: WKWebView) {
        let controller = webView.configuration.userContentController
        controller.removeScriptMessageHandler(forName: handlerName)
        let h = Handler()
        handler = h
        controller.add(h, name: handlerName)
        let js = source.replacingOccurrences(of: "__PLACEMENT__", with: placement.rawValue)
        controller.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        // The first document may already be loading: run once now as well (idempotent).
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    private final class Handler: NSObject, WKScriptMessageHandler {
        func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.frameInfo.isMainFrame else { return }
            let body = message.body
            Task { @MainActor in ShellModel.shared.receive(body) }
        }
    }

    // CSS: only hides the web dock the native chrome now provides, and only while
    // the page is inside the native shell (html[data-native-shell]).
    private static let source = #"""
    (function () {
      if (window.__nativeShell) return;
      var MH = window.webkit && window.webkit.messageHandlers;
      if (!MH || !MH.nativeShell) return;
      var root = document.documentElement;
      var STYLE = [
        'html[data-native-shell] nav.miras-teacher-nav-shell{display:none!important}',
        'html[data-native-shell] .miras-dock-quick-menu{display:none!important}'
      ].join('\n');
      function ensureStyle() {
        if (document.getElementById('native-shell-style')) return;
        var s = document.createElement('style');
        s.id = 'native-shell-style';
        s.textContent = STYLE;
        (document.head || root).appendChild(s);
      }
      function place(p) {
        if (p) root.setAttribute('data-native-shell', p); else root.removeAttribute('data-native-shell');
        schedule();
      }
      function num(t) { var m = String(t || '').match(/\d+/); return m ? parseInt(m[0], 10) : 0; }
      var TEACHER_TABS = { home: 1, sections: 1, questions: 1, submissions: 1 };
      // A student has no dock: the page publishes its destinations (src/shared/apple-native-nav.ts).
      function published() {
        var N = window.__mirasNativeNav, A = window.__mirasNativeNavActions;
        return (N && N.items && A && typeof A.go === 'function') ? N : null;
      }
      function read() {
        var dock = [], seen = {}, active = null, search = false, section = 'التدريس';
        var N = window.__mirasNativeNav;
        if (N && N.items) {
          // Published list (student). An empty list (exam, SEB, signed out) means: no native chrome.
          N.items.forEach(function (it) {
            if (!it || !it.id || seen[it.id]) return;
            seen[it.id] = 1;
            dock.push({ id: String(it.id), label: String(it.label || it.id).trim(), badge: (it.badge | 0), primary: !!it.tab });
          });
          if (dock.length) { active = N.active || null; search = !!N.search; section = N.section || 'دراستي'; }
        } else {
          document.querySelectorAll('button.miras-dock-item[data-dock-id]').forEach(function (el) {
            var id = el.getAttribute('data-dock-id');
            if (!id || seen[id]) return;
            seen[id] = 1;
            var label = ((el.querySelector('.miras-dock-label') || {}).textContent || el.getAttribute('aria-label') || id).trim();
            var b = el.querySelector('.miras-dock-badge');
            var badge = b ? num(b.textContent) : (el.querySelector('.miras-dock-dot') ? 1 : 0);
            dock.push({ id: id, label: label, badge: badge, primary: !!TEACHER_TABS[id] });
          });
          if (dock.length) dock.unshift({ id: 'home', label: 'الرئيسية', badge: 0, primary: true });
          active = dock.length ? (root.getAttribute('data-miras-teacher-tab') || null) : null;
          search = !!document.querySelector('button.miras-dock-search-btn');
        }
        var themePref = 'auto';
        try { var tp = localStorage.getItem('miras_theme'); if (tp === 'dark' || tp === 'light' || tp === 'auto') themePref = tp; } catch (e) {}
        return { dock: dock, active: active, themePref: themePref, search: search, section: section };
      }
      var last = '', timer = 0;
      function send() {
        timer = 0;
        var json = JSON.stringify(read());
        if (json === last) return;
        last = json;
        post(JSON.parse(json));
      }
      function schedule() { if (!timer) timer = setTimeout(send, 120); }
      function post(msg) { try { MH.nativeShell.postMessage(msg); } catch (e) {} }
      // ── First paint: the native launch screen steps aside only when the page has drawn ──
      function watchReady() {
        var tries = 0;
        (function look() {
          var r = document.getElementById('root');
          if (r && r.firstElementChild && r.textContent.trim().length > 0) {
            requestAnimationFrame(function () { requestAnimationFrame(function () { post({ kind: 'ready' }); }); });
            return;
          }
          if (++tries < 300) setTimeout(look, 100); else post({ kind: 'ready' });
        })();
      }
      function press(el) { if (!el) return false; el.click(); schedule(); return true; }
      function CSS_ESC(s) { return (window.CSS && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/"/g, '\\"'); }
      window.__nativeShell = {
        place: place,
        dock: function (id) {
          var N = published();
          if (N) { try { window.__mirasNativeNavActions.go(id); } catch (e) {} schedule(); return; }
          if (id === 'home') {
            if (window.__mirasNative && window.__mirasNative.openTab) { window.__mirasNative.openTab('home'); schedule(); }
            return;
          }
          press(document.querySelector('button.miras-dock-item[data-dock-id="' + CSS_ESC(id) + '"]'));
        },
        search: function () {
          var A = window.__mirasNativeNavActions;
          if (published() && typeof A.search === 'function') { try { A.search(); } catch (e) {} schedule(); return; }
          press(document.querySelector('button.miras-dock-search-btn'));
        },
        account: function () { press(document.querySelector('.miras-acct-button')); },
        refresh: function () { last = ''; schedule(); }
      };
      function start() {
        ensureStyle();
        place('__PLACEMENT__');
        new MutationObserver(schedule).observe(document.body || root, {
          subtree: true, childList: true, attributes: true,
          attributeFilter: ['class', 'aria-current', 'data-dock-id', 'data-miras-teacher-tab']
        });
        new MutationObserver(schedule).observe(root, { attributes: true, attributeFilter: ['data-miras-teacher-tab', 'class'] });
        window.addEventListener('storage', schedule);
        schedule();
        watchReady();
      }
      if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
    })();
    """#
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
        guard stopsAtBottomBar, let bar = tabBarController?.tabBar, !bar.isHidden, bar.window != nil else { return false }
        let frame = bar.convert(bar.bounds, to: view)
        return frame.width > frame.height && frame.minY > view.bounds.midY
    }

    private func pinBottom() {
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


// MARK: - Icons for the web's destinations (visual only; unknown ones get a neutral glyph)

enum ShellSymbols {
    static func symbol(for id: String) -> String {
        switch id {
        case "home", "overview": return "house"
        case "quizzes": return "checklist"
        case "projects": return "paperplane"
        case "timeline": return "clock.arrow.circlepath"
        case "alerts": return "bell"
        case "sections": return "book.closed"
        case "students": return "person.2"
        case "questions": return "square.stack.3d.up"
        case "submissions": return "tray.full"
        case "codes": return "key"
        case "analytics": return "chart.line.uptrend.xyaxis"
        case ShellScript.searchID: return "magnifyingglass"
        case ShellScript.moreID: return "ellipsis.circle"
        case ShellScript.accountID: return "person.crop.circle"
        default: return "square.grid.2x2"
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
                } else if sizeClass == .regular {
                    SplitShell(model: model)
                } else {
                    TabsShell(model: model)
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
    @State private var selection: String
    @State private var morePath: [String] = []

    init(model: ShellModel) {
        self.model = model
        let tabs = model.tabs.map(\.id)
        _selection = State(initialValue: model.active.flatMap { tabs.contains($0) ? $0 : nil } ?? tabs.first ?? "home")
    }

    var body: some View {
        withNavigationTip(tabBar)
            .onAppear { follow(model.active) }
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

    @ViewBuilder
    private func withNavigationTip<V: View>(_ view: V) -> some View {
        if #available(iOS 17.0, *) {
            view.popoverTip(MirasMoreTip(), arrowEdge: .bottom)
        } else {
            view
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

/// A single, dismissible first-use hint for the extra destinations on the tab bar.
@available(iOS 17.0, *)
private struct MirasMoreTip: Tip {
    var title: Text { Text("أقسام إضافية") }
    var message: Text? { Text("ستجد هنا بقية أقسام مساحة العمل والبحث السريع وإعدادات الحساب.") }
    var image: Image? { Image(systemName: "ellipsis.circle") }
}

/// «المزيد»: the rest of the teacher's destinations, search, and the account.
struct MoreView: View {
    @ObservedObject var model: ShellModel
    @Binding var path: [String]

    var body: some View {
        NavigationStack(path: $path) {
            List {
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
            }
            .navigationTitle("المزيد")
            .navigationDestination(for: String.self) { id in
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

/// Brings the sidebar back when it has slid away. Glass, like the system chrome.
struct SidebarButton: View {
    let action: () -> Void
    var body: some View {
        Button(action: { selectionHaptic(); action() }) {
            Image(systemName: "sidebar.right")
                .font(.system(size: 18, weight: .semibold))
                .frame(width: 48, height: 48)
        }
        .buttonStyle(.plain)
        .foregroundStyle(Color("ShellAccent"))
        .modifier(GlassCircle())
        .shadow(color: .black.opacity(0.12), radius: 10, y: 4)
        .accessibilityLabel("القائمة")
        .accessibilityHint("يُظهر الشريط الجانبي بكل الصفحات")
    }
}

private struct GlassCircle: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.glassEffect(.regular.interactive(), in: .circle)
        } else {
            content.background(.regularMaterial, in: Circle())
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

    /// Too narrow for the sidebar and the page side by side (an iPad in portrait, a narrow
    /// Stage Manager window): the sidebar slides over the page, so it gives the page back once
    /// a destination is chosen. A hinge always keeps both columns. 900: an 11" iPad in portrait
    /// (834) slides the sidebar over; an iPhone Duo opened flat (951) keeps both columns.
    private var overlaysPage: Bool { Self.overlays(width: width, hinge: hingeSidebarWidth) }
    private static func overlays(width: CGFloat, hinge: CGFloat?) -> Bool { width > 0 && width < 900 && hinge == nil }

    var body: some View {
        NavigationSplitView(columnVisibility: $visibility) {
            List(selection: Binding(get: { model.active }, set: choose)) {
                Section(model.sectionTitle) {
                    ForEach(model.destinations) { item in ShellRow(item: item).tag(Optional(item.id)) }
                }
                Section {
                    ShellRow(item: ShellNavItem(id: ShellScript.accountID, label: "الحساب والإعدادات", badge: 0), neutral: true)
                        .tag(Optional(ShellScript.accountID))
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
                .overlay(alignment: .bottom) {
                    if visibility == .detailOnly {
                        SidebarButton { withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.25)) { visibility = .all } }
                            .padding(16)
                            .transition(reduceMotion ? .opacity : .scale.combined(with: .opacity))
                    }
                }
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
        if id != ShellScript.accountID && id == model.active { return }
        selectionHaptic()
        model.openDestination(id)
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
    /// Off where the screen already has its own bell (مجال).
    var bell = true
    @ObservedObject private var shell = ShellModel.shared

    private var alerts: ShellNavItem? {
        let keys = ["notification", "alert", "inbox", "bell", "إشعار", "تنبيه"]
        return shell.destinations.first { item in
            !shell.tabs.contains(where: { $0.id == item.id })
                && keys.contains { item.id.lowercased().contains($0) || item.label.contains($0) }
        }
    }

    var body: some View {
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

/// On iOS 26 and later: the options button stands in its own glass circle at the top of the side
/// bar, with search and alerts in a capsule beneath it, then the tabs. Earlier systems keep one group.
struct ShellRailSpacer: ToolbarContent {
    var body: some ToolbarContent {
        if #available(iOS 26.0, *) {
            ToolbarSpacer(.fixed, placement: .primaryAction)
        }
    }
}
