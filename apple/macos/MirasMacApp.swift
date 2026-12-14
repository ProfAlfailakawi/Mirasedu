import AppKit
import SwiftUI

// MARK: - مِراس for macOS
//
// A real Mac window around the same product the iPhone and iPad apps show:
//   · a sidebar that lists exactly the sections the page announces for the signed-in account
//     (student, teacher or admin) — the same contract as the iOS shell (ShellContract.swift);
//   · the native SwiftUI screens of the iOS app, compiled from the very same files, reading real
//     data through the page's own requests (MirasWebTransport);
//   · the web page, in the same window, for everything that is not native: sign-in, passkeys,
//     the proctored exam, uploads, print and the account menu.

final class MacAppDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }
}

@main
struct MirasMacApp: App {
    @NSApplicationDelegateAdaptor(MacAppDelegate.self) private var delegate
    @ObservedObject private var model: ShellModel
    @ObservedObject private var engine: MacWebEngine
    @State private var showsMenuBar = UserDefaults.standard.object(forKey: "miras.menuBarStatus") as? Bool ?? true

    static let bundleID = "com.dralfailakawi.miras"
    static let menuBarKey = "miras.menuBarStatus"

    init() {
        MirasConfig.install()
        let model = ShellModel.shared
        self.model = model
        self.engine = model.bridge
    }

    var body: some Scene {
        // One window: the page keeps a single signed-in session, so ⌘N has nothing to duplicate
        // (and can never blank this window). macOS restores the window's frame by itself.
        Window("مِراس", id: "main") {
            MacRoot(model: model, engine: engine)
                .frame(minWidth: 940, minHeight: 620)
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, Locale(identifier: "ar-u-nu-latn"))
                .tint(KitTheme.accent)
                .onContinueUserActivity(KitContinuity.activityType(bundleID: Self.bundleID)) { activity in
                    // Handoff from the iPhone or iPad app: only a safe address on the site's own host.
                    if let url = KitContinuity.incoming(activity, bundleID: Self.bundleID, base: MacSite.home) { engine.load(url) }
                }
        }
        .defaultSize(width: 1320, height: 860)
        .windowResizability(.contentMinSize)
        .windowToolbarStyle(.unified)
        .commands { MacCommands(model: model, engine: engine) }

        Settings {
            MacSettings(model: model, engine: engine, showsMenuBar: $showsMenuBar)
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, Locale(identifier: "ar-u-nu-latn"))
                .tint(KitTheme.accent)
        }

        // «مِراس الآن»: the next or running activity with its countdown, while the app is open.
        MenuBarExtra(isInserted: $showsMenuBar) {
            MacMenuBarStatus(model: model)
        } label: {
            MacMenuBarLabel()
        }
        .menuBarExtraStyle(.window)
    }
}

// MARK: - Menu bar

struct MacCommands: Commands {
    @ObservedObject var model: ShellModel
    @ObservedObject var engine: MacWebEngine

    var body: some Commands {
        CommandGroup(replacing: .newItem) { }
        SidebarCommands()

        CommandGroup(replacing: .printItem) {
            Button("طباعة…") { engine.printPage() }
                .keyboardShortcut("p", modifiers: .command)
                .disabled(!(model.webInFront || engine.popup != nil))
        }

        // Replaces the text system's own Find group, so ⌘F has one meaning in this window.
        CommandGroup(replacing: .textEditing) {
            Button("بحث…") { model.find() }
                .keyboardShortcut("f", modifiers: .command)
            Button("بحث سريع في مِراس") { model.choose(ShellScript.searchID) }
                .keyboardShortcut("k", modifiers: .command)
                .disabled(!(model.signedIn && model.canSearch))
        }

        CommandGroup(after: .toolbar) {
            Button("تحديث") { model.refresh() }
                .keyboardShortcut("r", modifiers: .command)
            Divider()
            Button("تكبير صفحات الويب") { engine.zoomIn() }
                .keyboardShortcut("+", modifiers: .command)
            Button("تصغير صفحات الويب") { engine.zoomOut() }
                .keyboardShortcut("-", modifiers: .command)
            Button("الحجم الفعلي") { engine.zoomReset() }
                .keyboardShortcut("0", modifiers: .command)
            Divider()
        }

        CommandMenu("انتقال") {
            if model.signedIn {
                ForEach(Array(model.destinations.prefix(9).enumerated()), id: \.element.id) { index, item in
                    Button(item.label) { model.open(item.id) }
                        .keyboardShortcut(KeyEquivalent(Character(String(index + 1))), modifiers: .command)
                }
                Divider()
                Button("الحساب والإعدادات في الصفحة") { model.choose(ShellScript.accountID) }
                    .keyboardShortcut("a", modifiers: [.command, .shift])
            } else {
                Button("سجّل الدخول لعرض أقسامك") { }.disabled(true)
            }
            Divider()
            Button("السابق") { engine.back() }
                .keyboardShortcut("[", modifiers: .command)
                .disabled(!(model.webInFront && engine.canGoBack))
            Button("التالي") { engine.forward() }
                .keyboardShortcut("]", modifiers: .command)
                .disabled(!(model.webInFront && engine.canGoForward))
            Divider()
            Button("فتح الصفحة في المتصفح") { engine.openInBrowser() }
                .keyboardShortcut("o", modifiers: [.command, .shift])
        }
    }
}

// MARK: - Settings (⌘,)

struct MacSettings: View {
    @ObservedObject var model: ShellModel
    @ObservedObject var engine: MacWebEngine
    @Binding var showsMenuBar: Bool

    private var version: String {
        let v = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        let b = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""
        return b.isEmpty ? v : "\(v) (\(b))"
    }

    var body: some View {
        Form {
            Section {
                Picker("المظهر", selection: Binding(get: { model.theme }, set: { model.chooseTheme($0) })) {
                    ForEach(KitThemeMode.allCases) { mode in Text(mode.title).tag(mode) }
                }
                .pickerStyle(.segmented)
                Text("«تلقائي» يتبع مظهر macOS. الاختيار نفسه يظهر في قائمة الحساب داخل الصفحة، وتُحدَّث الصفحة عند تغييره.")
                    .font(.footnote).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
            Section {
                HStack {
                    Text("حجم صفحات الويب")
                    Spacer()
                    Button { engine.zoomOut() } label: { Image(systemName: "minus") }.accessibilityLabel("تصغير")
                    Text(verbatim: "\(Int((engine.zoom * 100).rounded()))٪").monospacedDigit().frame(minWidth: 52)
                    Button { engine.zoomIn() } label: { Image(systemName: "plus") }.accessibilityLabel("تكبير")
                    Button("إعادة") { engine.zoomReset() }.disabled(engine.zoom == 1)
                }
            }
            Section {
                Toggle("إظهار «مِراس الآن» في شريط القوائم", isOn: $showsMenuBar)
                Text("النشاط الجاري أو التالي وعدّاده التنازلي، من آخر قراءة لشاشاتك في هذه النافذة.")
                    .font(.footnote).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
            Section {
                LabeledContent("الإصدار", value: version)
                LabeledContent("الخادم", value: MacSite.home.host ?? "")
            }
        }
        .formStyle(.grouped)
        .frame(width: 480)
        .fixedSize(horizontal: false, vertical: true)
        .onChange(of: showsMenuBar) { value in
            UserDefaults.standard.set(value, forKey: MirasMacApp.menuBarKey)
        }
    }
}
