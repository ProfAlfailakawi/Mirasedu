import SwiftUI
import WebKit

// MARK: - The shell's contract with the page (shared by the iOS shell and the Mac app)
//
// What the page announces (destinations, the active one, badges, search, theme) and how a
// destination is opened: the same script and the same vocabulary on iPhone, iPad and Mac, so
// roles, routes and rules stay in the web app and the server. Each platform has its own
// `ShellModel` (NativeShell.swift on iOS, apple/macos/MacShell.swift on the Mac) that receives
// what this script posts.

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
            if let dict = body as? [String: Any], dict["kind"] as? String == "upload-progress" {
                let origin = message.frameInfo.securityOrigin
                guard origin.protocol == "https", origin.host == "mirasedu.web.app",
                      origin.port == 0 || origin.port == 443 else { return }
                #if os(iOS) && canImport(ActivityKit)
                if #available(iOS 16.2, *) { Task { @MainActor in await MirasUploadLive.receive(dict) } }
                #endif
                return
            }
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
