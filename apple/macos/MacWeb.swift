import AppKit
import AVFoundation
import Combine
import SwiftUI
import UniformTypeIdentifiers
import WebKit

extension MacSite {
    static var home: URL { MirasConfig.baseURL }
}

/// A window the page opened (`window.open`, `target=_blank` on its own host): shown as a sheet.
struct MacPopup: Identifiable {
    let id = UUID()
    let webView: WKWebView
}

struct MacNotice: Identifiable, Equatable {
    enum Tone { case good, warning }
    let id = UUID()
    var text: String
    var tone: Tone = .good
    var file: URL?
}

// MARK: - The page's view

/// While a native screen is drawn above the page, the page stays in the window (it carries the
/// session and the native screens' requests) but must not react to the pointer underneath: no
/// cursor changes over links nobody can see, no clicks, no scrolling, no keyboard focus.
final class MacWebView: WKWebView {
    var inert = false {
        didSet {
            guard inert, inert != oldValue, let window, let responder = window.firstResponder as? NSView,
                  responder === self || responder.isDescendant(of: self) else { return }
            window.makeFirstResponder(nil)
        }
    }
    override func hitTest(_ point: NSPoint) -> NSView? { inert ? nil : super.hitTest(point) }
    override var acceptsFirstResponder: Bool { inert ? false : super.acceptsFirstResponder }
    override func mouseMoved(with event: NSEvent) { if !inert { super.mouseMoved(with: event) } }
    override func mouseEntered(with event: NSEvent) { if !inert { super.mouseEntered(with: event) } }
    override func mouseExited(with event: NSEvent) { if !inert { super.mouseExited(with: event) } }
    override func scrollWheel(with event: NSEvent) { if !inert { super.scrollWheel(with: event) } }
}

// MARK: - The web engine: one WKWebView for the whole app

/// Everything the page needs from a real browser window on the Mac: dialogs, file pickers, pop-ups,
/// downloads, printing, the camera for a proctored exam, and a strict main-frame boundary.
@MainActor
final class MacWebEngine: NSObject, ObservableObject {
    @Published private(set) var loading = true
    @Published private(set) var progress: Double = 0
    @Published private(set) var failure: KitError?
    @Published private(set) var canGoBack = false
    @Published private(set) var canGoForward = false
    /// The one child window. Replacing or clearing it (a second window.open, close, a failure) retires the old one.
    @Published var popup: MacPopup? {
        didSet { if let old = oldValue, old.webView !== popup?.webView { retire(old.webView) } }
    }
    @Published var notice: MacNotice?
    @Published var zoom: Double = MacWebEngine.savedZoom { didSet { applyZoom() } }

    let view: MacWebView
    /// The name the shared native layer knows the web view by (MirasWebTransport, cookies).
    var webView: WKWebView? { view }

    private var bag = Set<AnyCancellable>()
    private var destinations: [ObjectIdentifier: URL] = [:]
    private static let printHandler = "macPrint"

    private static var savedZoom: Double {
        let z = UserDefaults.standard.double(forKey: "miras.webZoom")
        return z >= 0.7 && z <= 1.6 ? z : 1
    }

    override init() {
        MirasConfig.install()   // the theme below reads the app's identity
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.preferences.isElementFullscreenEnabled = true
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        let version = (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? "1"
        configuration.applicationNameForUserAgent = "MirasMac/\(version)"
        view = MacWebView(frame: .zero, configuration: configuration)
        super.init()
        Self.installPrintBridge(on: configuration.userContentController, target: self)
        view.navigationDelegate = self
        view.uiDelegate = self
        view.allowsBackForwardNavigationGestures = true
        view.allowsMagnification = true
        view.underPageBackgroundColor = NSColor(KitTheme.background)
        #if DEBUG
        view.isInspectable = true
        #endif
        ShellScript.install(on: view)
        view.publisher(for: \.estimatedProgress).receive(on: DispatchQueue.main).sink { [weak self] in self?.progress = $0 }.store(in: &bag)
        view.publisher(for: \.canGoBack).receive(on: DispatchQueue.main).sink { [weak self] in self?.canGoBack = $0 }.store(in: &bag)
        view.publisher(for: \.canGoForward).receive(on: DispatchQueue.main).sink { [weak self] in self?.canGoForward = $0 }.store(in: &bag)
        applyZoom()
    }

    // MARK: Commands

    func loadHome() { load(MacSite.home) }

    func load(_ url: URL) {
        guard MacSite.verdict(for: url) == .inApp else { return }
        failure = nil
        loading = true
        view.load(URLRequest(url: url, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 45))
    }

    func reload() {
        failure = nil
        if view.url == nil { loadHome() } else { loading = true; view.reload() }
    }

    func back() { if view.canGoBack { view.goBack() } }
    func forward() { if view.canGoForward { view.goForward() } }
    func openInBrowser() { NSWorkspace.shared.open(KitContinuity.safeURL(view.url, base: MacSite.home) ?? MacSite.home) }

    func zoomIn() { zoom = min(1.6, (zoom + 0.1).rounded(toPlaces: 1)) }
    func zoomOut() { zoom = max(0.7, (zoom - 0.1).rounded(toPlaces: 1)) }
    func zoomReset() { zoom = 1 }
    private func applyZoom() {
        view.pageZoom = zoom
        UserDefaults.standard.set(zoom, forKey: "miras.webZoom")
    }

    func run(_ js: String) { view.evaluateJavaScript(js, completionHandler: nil) }

    // MARK: Find in page

    /// `false` when nothing matched.
    func find(_ text: String, backwards: Bool = false) async -> Bool {
        guard !text.isEmpty else { return true }
        let configuration = WKFindConfiguration()
        configuration.backwards = backwards
        configuration.caseSensitive = false
        configuration.wraps = true
        return await withCheckedContinuation { continuation in
            view.find(text, configuration: configuration) { result in continuation.resume(returning: result.matchFound) }
        }
    }

    // MARK: Printing

    func printPage() { Self.print(popup?.webView ?? view) }

    static func print(_ webView: WKWebView) {
        let info = (NSPrintInfo.shared.copy() as? NSPrintInfo) ?? NSPrintInfo()
        info.horizontalPagination = .fit
        info.verticalPagination = .automatic
        info.isHorizontallyCentered = true
        info.isVerticallyCentered = false
        let operation = webView.printOperation(with: info)
        operation.showsPrintPanel = true
        operation.showsProgressPanel = true
        // WebKit needs a real frame for the operation's view, and a window-modal run.
        operation.view?.frame = NSRect(origin: .zero, size: info.paperSize)
        if let window = webView.window {
            operation.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
        } else {
            operation.run()
        }
    }

    /// `window.print()` does nothing in a WKWebView on the Mac: the page's call is handed to the app.
    private static let printShim = """
    (function () {
      var h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.\(printHandler);
      if (!h || window.__mirasMacPrint) return;
      window.__mirasMacPrint = true;
      window.print = function () { try { h.postMessage('print'); } catch (e) {} };
    })();
    """

    fileprivate static func installPrintBridge(on controller: WKUserContentController, target: MacWebEngine) {
        controller.add(PrintHandler(target: target), name: printHandler)
        // Top documents only: a frame inside the page never gets the print hand-over.
        controller.addUserScript(WKUserScript(source: printShim, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    /// Which web view may ask for the print panel: only the main frame of the app's main web view, or of
    /// the one child window the page opened (its print sheet); never a sub-frame, never anything else.
    fileprivate func mayPrint(from webView: WKWebView?, mainFrame: Bool) -> Bool {
        guard mainFrame, let webView else { return false }
        return webView === view || webView === popup?.webView
    }

    private final class PrintHandler: NSObject, WKScriptMessageHandler {
        weak var target: MacWebEngine?
        init(target: MacWebEngine) { self.target = target }
        func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
            let webView = message.webView
            let mainFrame = message.frameInfo.isMainFrame
            Task { @MainActor [weak target] in
                guard let target, target.mayPrint(from: webView, mainFrame: mainFrame), let webView else { return }
                MacWebEngine.print(webView)
            }
        }
    }

    // MARK: Helpers

    fileprivate func isPopup(_ webView: WKWebView) -> Bool { webView !== view }

    fileprivate func fail(_ error: Error, in webView: WKWebView) {
        guard !isPopup(webView) else { return }
        let ns = error as NSError
        // A navigation the app itself turned into a download or cancelled is not a failure.
        if ns.domain == NSURLErrorDomain && ns.code == NSURLErrorCancelled { loading = false; return }
        if ns.domain == "WebKitErrorDomain" && (ns.code == 102 || ns.code == 204) { loading = false; return }
        loading = false
        failure = KitAPI.classify(error)
    }

    fileprivate func sheetWindow(for webView: WKWebView) -> NSWindow? { webView.window ?? NSApp.keyWindow ?? NSApp.mainWindow }
}

private extension Double {
    func rounded(toPlaces places: Int) -> Double {
        let p = pow(10, Double(places))
        return (self * p).rounded() / p
    }
}

// MARK: - Navigation

extension MacWebEngine: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, preferences: WKWebpagePreferences,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy, WKWebpagePreferences) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel, preferences); return }
        if action.shouldPerformDownload { decisionHandler(.download, preferences); return }
        // The boundary is for the top document only. A frame inside the page (a PDF preview, an
        // embedded player) is the page's own business and loads as it does in a browser.
        // `targetFrame == nil` is a new window: judged as a top document, then given to `createWebViewWith`.
        let topLevel = action.targetFrame?.isMainFrame ?? true
        guard topLevel else { decisionHandler(.allow, preferences); return }
        switch MacSite.verdict(for: url, isPopup: isPopup(webView)) {
        case .inApp:
            decisionHandler(.allow, preferences)
        case .external:
            // The top document is always the site's own page (this very boundary keeps it so), so a
            // top-level move to another host was asked for by that page: it opens in the default browser.
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel, preferences)
            if isPopup(webView), webView.url == nil || webView.url?.absoluteString == "about:blank" { popup = nil }
        case .system:
            // mailto / tel / a Safe Exam Browser configuration link (the page opens that one from script).
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel, preferences)
        case .refuse:
            decisionHandler(.cancel, preferences)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping @MainActor (WKNavigationResponsePolicy) -> Void) {
        if let http = response.response as? HTTPURLResponse,
           let disposition = http.value(forHTTPHeaderField: "Content-Disposition"),
           disposition.lowercased().hasPrefix("attachment") {
            decisionHandler(.download); return
        }
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        guard !isPopup(webView) else { return }
        loading = true
        failure = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard !isPopup(webView) else { return }
        loading = false
        failure = nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { fail(error, in: webView) }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { fail(error, in: webView) }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard !isPopup(webView) else { popup = nil; return }
        reload()
    }
}

// MARK: - Dialogs, file pickers, pop-ups, camera

extension MacWebEngine: WKUIDelegate {
    private func alert(_ message: String, in webView: WKWebView) -> NSAlert {
        let alert = NSAlert()
        alert.messageText = KitConfig.current.appName
        alert.informativeText = message
        alert.alertStyle = .informational
        return alert
    }

    private func present(_ alert: NSAlert, for webView: WKWebView, then: @escaping (NSApplication.ModalResponse) -> Void) {
        if let window = sheetWindow(for: webView) { alert.beginSheetModal(for: window, completionHandler: then) }
        else { then(alert.runModal()) }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping @MainActor () -> Void) {
        let a = alert(message, in: webView)
        a.addButton(withTitle: "حسناً")
        present(a, for: webView) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping @MainActor (Bool) -> Void) {
        let a = alert(message, in: webView)
        a.addButton(withTitle: "موافق")
        a.addButton(withTitle: "إلغاء")
        present(a, for: webView) { completionHandler($0 == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (String?) -> Void) {
        let a = alert(prompt, in: webView)
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
        field.stringValue = defaultText ?? ""
        field.alignment = .natural
        a.accessoryView = field
        a.addButton(withTitle: "موافق")
        a.addButton(withTitle: "إلغاء")
        a.window.initialFirstResponder = field
        present(a, for: webView) { completionHandler($0 == .alertFirstButtonReturn ? field.stringValue : nil) }
    }

    /// `<input type="file">`: the system's own picker; the page receives only what the person chose.
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping @MainActor ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.prompt = "اختيار"
        let done: (NSApplication.ModalResponse) -> Void = { completionHandler($0 == .OK ? panel.urls : nil) }
        if let window = sheetWindow(for: webView) { panel.beginSheetModal(for: window, completionHandler: done) }
        else { done(panel.runModal()) }
    }

    /// A window the page opens. Its own documents (a print sheet built with `document.write`, a blob,
    /// a page on the site) open in a child web view inside the app; anything else goes to the browser.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        let url = action.request.url
        let blank = url == nil || url?.absoluteString.isEmpty == true
        if let url, !blank {
            switch MacSite.verdict(for: url, isPopup: true) {
            case .inApp: break
            case .external, .system: NSWorkspace.shared.open(url); return nil
            case .refuse: return nil
            }
        }
        // One child window at a time: a second window.open replaces the first, which is stopped and
        // detached cleanly (no delegates, no script handler left pointing at it).
        popup = nil
        // The child must not speak for the main page: it gets its own script channel (print only),
        // never the shell's bridge that reports destinations and the signed-in state.
        let controller = WKUserContentController()
        configuration.userContentController = controller
        Self.installPrintBridge(on: controller, target: self)
        let child = WKWebView(frame: NSRect(x: 0, y: 0, width: 960, height: 720), configuration: configuration)
        child.navigationDelegate = self
        child.uiDelegate = self
        child.pageZoom = zoom
        #if DEBUG
        child.isInspectable = true
        #endif
        // `window.open('about:blank')` followed by `document.write`: the start-of-document script may
        // not have run for that first empty document, so the print hand-over is installed directly too.
        child.evaluateJavaScript(Self.printShim, completionHandler: nil)
        popup = MacPopup(webView: child)
        return child
    }

    func webViewDidClose(_ webView: WKWebView) {
        if popup?.webView === webView { popup = nil }
    }

    /// A child web view that is going away: stop it and cut every link back to the app.
    fileprivate func retire(_ child: WKWebView) {
        guard child !== view else { return }
        child.stopLoading()
        child.navigationDelegate = nil
        child.uiDelegate = nil
        child.configuration.userContentController.removeScriptMessageHandler(forName: Self.printHandler)
        child.configuration.userContentController.removeAllUserScripts()
    }

    /// The camera is used by the proctored exam and the page's QR reader (video only; the site never
    /// asks for sound). Granted only to the site's own origin, and only after macOS itself has asked the person.
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo,
                 type: WKMediaCaptureType, decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void) {
        // Only the site's own top document in the main web view: never a frame inside it (an embed), never
        // a child window, and both the requesting origin and the frame's own origin must be the site.
        guard type == .camera, webView === view, frame.isMainFrame,
              origin.protocol == "https", MacSite.allowedHosts.contains(origin.host.lowercased()),
              frame.securityOrigin.protocol == "https", MacSite.allowedHosts.contains(frame.securityOrigin.host.lowercased()) else {
            decisionHandler(.deny); return
        }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            decisionHandler(.grant)
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { granted in
                Task { @MainActor in decisionHandler(granted ? .grant : .deny) }
            }
        default:
            decisionHandler(.deny)
            notice = MacNotice(text: "الكاميرا غير مسموحة لمِراس. فعّلها من إعدادات النظام ‹ الخصوصية والأمان ‹ الكاميرا.", tone: .warning)
        }
    }
}

// MARK: - Downloads

extension MacWebEngine: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                  completionHandler: @escaping @MainActor (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        panel.nameFieldStringValue = suggestedFilename.isEmpty ? "miras-download" : suggestedFilename
        panel.canCreateDirectories = true
        panel.prompt = "حفظ"
        let key = ObjectIdentifier(download)
        let done: (NSApplication.ModalResponse) -> Void = { [weak self] response in
            guard response == .OK, let url = panel.url else { completionHandler(nil); return }
            // WKDownload refuses an existing file; the person has just agreed to replace it in the panel.
            try? FileManager.default.removeItem(at: url)
            self?.destinations[key] = url
            completionHandler(url)
        }
        let host = popup?.webView.window ?? view.window ?? NSApp.keyWindow
        if let host { panel.beginSheetModal(for: host, completionHandler: done) } else { done(panel.runModal()) }
    }

    func downloadDidFinish(_ download: WKDownload) {
        let url = destinations.removeValue(forKey: ObjectIdentifier(download))
        notice = MacNotice(text: url.map { "تم حفظ «\($0.lastPathComponent)»." } ?? "اكتمل التنزيل.", file: url)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        destinations.removeValue(forKey: ObjectIdentifier(download))
        let ns = error as NSError
        if ns.domain == NSURLErrorDomain && ns.code == NSURLErrorCancelled { return }
        notice = MacNotice(text: "تعذّر إكمال التنزيل. تحقق من الاتصال ثم أعد المحاولة.", tone: .warning)
    }
}

// MARK: - The slot that hosts the single web view

/// Takes the shared web view when it is in a window. The same name and shape as the iOS slot, so the
/// shared screens (`MirasHost`, `MirasContent`) place the page without knowing the platform.
struct WebSlot: NSViewRepresentable {
    var placement: ShellPlacement
    var stopsAtBottomBar = false

    func makeNSView(context: Context) -> Container {
        let c = Container()
        c.placement = placement
        return c
    }

    func updateNSView(_ c: Container, context: Context) {
        if c.placement != placement { c.placement = placement; c.adopt() }
    }

    final class Container: NSView {
        var placement: ShellPlacement = .bare

        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            adopt()
        }

        override func layout() {
            super.layout()
            // Safety net: a slot that is on screen while the web view is nowhere takes it.
            if window != nil, ShellModel.shared.bridge.view.window == nil { adopt() }
        }

        func adopt() {
            guard window != nil else { return }
            let model = ShellModel.shared
            let web = model.bridge.view
            model.placement = placement
            guard web.superview !== self else { return }
            web.removeFromSuperview()
            web.translatesAutoresizingMaskIntoConstraints = false
            addSubview(web)
            NSLayoutConstraint.activate([
                web.topAnchor.constraint(equalTo: topAnchor), web.bottomAnchor.constraint(equalTo: bottomAnchor),
                web.leadingAnchor.constraint(equalTo: leadingAnchor), web.trailingAnchor.constraint(equalTo: trailingAnchor)
            ])
        }
    }
}

/// A child web view inside a sheet.
struct MacPopupWebView: NSViewRepresentable {
    let webView: WKWebView
    func makeNSView(context: Context) -> WKWebView { webView }
    func updateNSView(_ nsView: WKWebView, context: Context) {}
}
