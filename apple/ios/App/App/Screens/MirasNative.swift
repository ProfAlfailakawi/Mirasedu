import SwiftUI
import WebKit
import Combine

// MARK: - Miras's identity for the shared kit

enum MirasConfig {
    /// The address the web view loads (capacitor.config.json `server.url`): the app's own server.
    static let baseURL: URL = {
        if let url = Bundle.main.url(forResource: "capacitor.config", withExtension: "json"),
           let data = try? Data(contentsOf: url),
           let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let s = (o["server"] as? [String: Any])?["url"] as? String, let u = URL(string: s) { return u }
        return URL(string: "https://mirasedu.web.app")!
    }()

    /// Call once at launch, before anything reads `KitConfig.current` or `KitTheme`.
    /// The colours are the web's own tokens (index.css `--miras-*`), not new ones.
    static func install() {
        KitConfig.current = KitConfig(
            appName: "مِراس", baseURL: baseURL,
            accentLight: "#4338CA", accentDark: "#8B80FF",
            backgroundLight: "#F5F7FB", backgroundDark: "#0A0A12",
            cacheNamespace: "miras", sessionCookieName: "miras_session")
        KitTheme.palette = KitPalette(
            surface: ("#FFFFFF", "#12121C"), surfaceRaised: ("#EDF1F8", "#1B1B29"),
            separator: ("#E6EAF2", "#262636"),
            textPrimary: ("#0B1020", "#F2F4FA"), textSecondary: ("#46506A", "#AFB6C9"),
            success: ("#166534", "#4ADE80"), warning: ("#92400E", "#FBBF24"),
            danger: ("#B91C1C", "#F87171"), info: ("#1D4ED8", "#93C5FD"))
    }
}

// MARK: - Requests travel through the page

/// Every native request is made by the page itself (`window.fetch` in the web view), not by a second
/// network stack. Miras binds a student's account to one browser surface (device id, user agent,
/// display mode) and answers a request from any other surface with a lock — and writes an audit
/// entry about it. Going through the page keeps the surface exactly the one the web app uses, so the
/// native screens can never trip the device lock, and the demo header, cookies and renewed sessions
/// behave exactly as for the web's own requests. Sign-in, passkeys and the proctored exam stay in the page.
final class MirasWebTransport: URLProtocol {
    override class func canInit(with request: URLRequest) -> Bool {
        guard let host = request.url?.host, host == KitConfig.current.baseURL.host else { return false }
        return request.value(forHTTPHeaderField: "X-Kit-Direct") == nil
    }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() { work?.cancel() }

    private var work: Task<Void, Never>?

    override func startLoading() {
        let request = self.request
        work = Task { [weak self] in
            let outcome = await Self.run(request)
            guard let self, !Task.isCancelled else { return }
            switch outcome {
            case .failure(let code):
                self.client?.urlProtocol(self, didFailWithError: URLError(code))
            case .success(let status, let type, let data):
                let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: "HTTP/1.1",
                                               headerFields: ["Content-Type": type])!
                self.client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
                self.client?.urlProtocol(self, didLoad: data)
                self.client?.urlProtocolDidFinishLoading(self)
            }
        }
    }

    /// A body may carry this in place of the device id; the page swaps in its own (the app never learns it).
    static let deviceMarker = "__MIRAS_DEVICE_ID__"

    enum Outcome { case success(Int, String, Data); case failure(URLError.Code) }

    static func body(of request: URLRequest) -> String? {
        if let d = request.httpBody { return String(decoding: d, as: UTF8.self) }
        guard let stream = request.httpBodyStream else { return nil }
        stream.open(); defer { stream.close() }
        var data = Data(); var buffer = [UInt8](repeating: 0, count: 8192)
        while stream.hasBytesAvailable {
            let n = stream.read(&buffer, maxLength: buffer.count)
            if n <= 0 { break }
            data.append(buffer, count: n)
        }
        return String(decoding: data, as: UTF8.self)
    }

    @MainActor
    static func run(_ request: URLRequest) async -> Outcome {
        guard let url = request.url, let webView = ShellModel.shared.bridge.webView else { return .failure(.notConnectedToInternet) }
        let role = MirasNative.shared.info?.role == .student ? "student" : "teacher"
        var headers: [String: String] = [:]
        for (k, v) in request.allHTTPHeaderFields ?? [:] where ["accept", "accept-language", "content-type", "x-csrf-token"].contains(k.lowercased()) { headers[k] = v }
        let path = (url.path.isEmpty ? "/" : url.path) + (url.query.map { "?" + $0 } ?? "")
        let args: [String: Any] = [
            "method": request.httpMethod ?? "GET", "path": path, "headers": headers,
            "body": body(of: request).map { $0 as Any } ?? NSNull(), "role": role,
            "host": url.host ?? "", "timeout": max(5, request.timeoutInterval), "marker": deviceMarker
        ]
        do {
            let any = try await webView.callAsyncJavaScript(script, arguments: args, in: nil, contentWorld: .page)
            guard let d = any as? [String: Any], let status = (d["status"] as? NSNumber)?.intValue else { return .failure(.networkConnectionLost) }
            switch status {
            case -1: return .failure(.notConnectedToInternet)
            case -2: return .failure(.timedOut)
            case -3: return .failure(.networkConnectionLost)
            default:
                return .success(status, (d["type"] as? String) ?? "application/json", Data(((d["text"] as? String) ?? "").utf8))
            }
        } catch {
            // The page was navigating or reloading while we asked.
            return .failure(.networkConnectionLost)
        }
    }

    /// Runs inside the page. Mirrors the headers the web's own `jsonHeaders()` sends.
    static let script = #"""
    if (location.hostname !== host) return { status: -1 };
    const read = (k) => { try { const p = JSON.parse(localStorage.getItem(k) || 'null'); return p && p.authToken ? String(p.authToken) : ''; } catch (e) { return ''; } };
    let dev = '';
    try { const v = localStorage.getItem('mirasDeviceTokenV1'); if (v && v.indexOf('miras-') === 0) dev = v; } catch (e) {}
    if (!dev) { try { const m = document.cookie.match(/(^| )mirasDeviceTokenV1=([^;]+)/); if (m && m[2].indexOf('miras-') === 0) dev = m[2]; } catch (e) {} }
    const h = Object.assign({}, headers);
    if (dev) h['x-miras-device-id'] = dev;
    let mode = 'browser';
    try { if ((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true) mode = 'pwa'; } catch (e) {}
    h['x-miras-display-mode'] = mode;
    const tok = role === 'student' ? read('miras_student_session') : read('miras_teacher_session');
    if (tok) h['Authorization'] = 'Bearer ' + tok;
    var payload = body;
    if (payload !== null) payload = payload.split(marker).join(dev);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout * 1000);
    try {
      const init = { method: method, headers: h, credentials: 'same-origin', cache: 'no-store', signal: ctl.signal };
      if (payload !== null && method !== 'GET' && method !== 'HEAD') init.body = payload;
      const r = await fetch(path, init);
      const text = await r.text();
      return { status: r.status, type: r.headers.get('content-type') || 'application/json', text: text };
    } catch (e) {
      return { status: (e && e.name === 'AbortError') ? -2 : -3 };
    } finally { clearTimeout(timer); }
    """#
}

// MARK: - The signed-in person, as the native screens see them

@MainActor
final class MirasNative: ObservableObject {
    static let shared = MirasNative()

    let session: KitSession
    /// Who the session cookie belongs to (nil: nobody, or not synced from the page yet).
    @Published private(set) var info: MirasSessionInfo?
    /// The page's own identity cookie has been looked at once (so «no session» is a fact, not a wait).
    @Published private(set) var settled = false
    private var bag = Set<AnyCancellable>()
    private var attached = false

    var api: KitAPI { session.api }
    var store: KitStore { session.store }

    init() {
        MirasConfig.install()
        let cfg = URLSessionConfiguration.default
        cfg.protocolClasses = [MirasWebTransport.self] + (cfg.protocolClasses ?? [])
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        session = KitSession(config: KitConfig.current, configuration: cfg)
        session.identityFromCookies = { MirasSessionInfo.identity(from: $0) }
        session.$identity.receive(on: DispatchQueue.main).sink { [weak self] _ in self?.refreshInfo() }.store(in: &bag)
        refreshInfo()
        #if canImport(UIKit)
        // Web-first: no native screen polls any more, so the widgets' briefing is read again each time the app comes back.
        NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in
                Task { @MainActor in await MirasData.refreshAll() }
                self?.startTeacherLoop()
            }
            .store(in: &bag)
        NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in self?.teacherLoop?.cancel(); self?.teacherLoop = nil }
            .store(in: &bag)
        #endif
    }

    #if canImport(UIKit)
    /// While the app is open a teacher's workspace is read again every thirty seconds (as the native screens'
    /// TeacherLoop did), so the widgets, Spotlight and the Live Activity of an exam about to start stay current.
    private var teacherLoop: Task<Void, Never>?
    private func startTeacherLoop() {
        teacherLoop?.cancel()
        teacherLoop = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: Self.teacherLoopSeconds * 1_000_000_000)
                if Task.isCancelled { break }
                guard UIApplication.shared.applicationState == .active,
                      self?.info?.role.isTeacher == true else { continue }
                await TeacherData.shared.loadAll(force: true)
            }
        }
    }
    static let teacherLoopSeconds: UInt64 = 30
    #endif

    /// Start mirroring the page's cookies (both ways). Safe to call again.
    func attach(webView: WKWebView) {
        guard !attached else { return }
        attached = true
        session.attach(webCookieStore: webView.configuration.websiteDataStore.httpCookieStore)
        // Settle even when the page never signs in.
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { [weak self] in
            Task { @MainActor in await self?.session.pullFromWeb(); self?.settled = true; self?.refreshInfo() }
        }
    }

    func resync() async { await session.pullFromWeb(); refreshInfo() }

    private func refreshInfo() {
        let cookie = (session.cookies.cookies(for: session.config.baseURL) ?? []).first { $0.name == "miras_session" }
        let next = cookie.flatMap { MirasSessionInfo.decode(cookieValue: $0.value) }
        if next != info {
            info = next
            // Every screen is the web page now (web-first), so the briefing that feeds the widgets, Spotlight,
            // Siri parameters and the Live Activity is read here once per sign-in, for both roles.
            if let role = next?.role {
                if role.isTeacher { Task { @MainActor in await TeacherData.shared.loadAll() } }
                else { Task { @MainActor in await StudentData.shared.load() } }
            }
        }
        if next != nil { settled = true }
    }
}

// MARK: - Reading one endpoint with the offline cache

extension MirasNative {
    /// The cache key of a read: stable per endpoint, separate per person (the store is already per person).
    func key(_ path: String) -> String { path }
}
