# مِراس for macOS

A native Mac app (SwiftUI, App Sandbox) for the same product as the iPhone/iPad app, with the same bundle ID
(`com.dralfailakawi.miras`, universal purchase) and the same marketing version as `apple/ios`.

## What is in the window

- **Sidebar** (`NavigationSplitView`): exactly the sections the page announces for the signed-in account
  (student, teacher or admin), with badges, plus «بحث سريع» and «الحساب والإعدادات». It is the same contract the
  iOS shell reads (`apple/ios/App/App/ShellContract.swift`), so roles and permissions stay in the web app and the server.
- **Native screens**: the iOS app's SwiftUI screens, compiled from the very same files
  (`apple/ios/App/App/NativeKit`, `Screens`, `Screens/Logic`). They read real data through the page's own requests
  (`MirasWebTransport`), never a second network stack and never sample data.
  Student: نظرة عامة، الاختبارات، المشاريع، التنبيهات، السجل الزمني. Teacher: المقررات، الطلبة (الرئيسية والأسئلة والتسليمات والأكواد تعرض صفحة الويب لأنها أوسع من الشاشة الأصلية).
- **The page**, in the same window, for everything else: sign-in (password or passkey), activation, payment,
  the proctored exam, uploads, analytics, the account menu, and «افتح هذه الشاشة في الويب» from any native screen.

## Files

| File | Role |
|---|---|
| `MirasMacApp.swift` | App, the single `Window`, menu-bar commands, Settings (theme auto/light/dark, web zoom) |
| `MacShell.swift` | `ShellModel` (Mac counterpart of the iOS one), theme sync with the page, Dock badge |
| `MacWeb.swift` | The one `WKWebView`: JS dialogs, file picker, pop-ups as sheets, downloads, print, camera, main-frame allowlist |
| `MacViews.swift` | Sidebar, detail, launch / failure / signed-out states, find bar, notices |
| `Policy/` | Pure rules (navigation boundary, sidebar selection), unit-tested in `apple/NativeTests` |

## Boundaries

- Main-frame navigation is allowed only on `mirasedu.web.app` (plus `about:blank` / same-origin `blob:` documents the
  page builds). Other https links open in the default browser. Sub-resources are not restricted.
- Entitlements: sandbox, outgoing network, user-selected files (uploads, saving downloads), camera (proctored exam,
  video only), print, and `webcredentials:mirasedu.web.app` (passkeys). No microphone, no ATS exceptions.

## Build and test

```sh
xcodebuild -project apple/macos/MirasMac.xcodeproj -scheme MirasMac -destination 'platform=macOS' CODE_SIGNING_ALLOWED=NO build
cd apple/NativeTests && swift test
```
