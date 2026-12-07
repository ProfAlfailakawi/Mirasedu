import UIKit
import Capacitor
import CoreSpotlight

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        // SwiftUI shell (tab bar / sidebar) around the single Capacitor web view.
        #if DEBUG
        // Debug-only comparison switch: launch with `-NativeShellOff YES` to see the previous root.
        window?.rootViewController = UserDefaults.standard.bool(forKey: "NativeShellOff")
            ? MainViewController() : ShellHostingController()
        #else
        window?.rootViewController = ShellHostingController()
        #endif
        window?.makeKeyAndVisible()

        #if DEBUG
        // Local-only visual review of the first-use TipKit hint. This supplies shell
        // navigation state in memory and never calls the demo or production APIs.
        if ProcessInfo.processInfo.arguments.contains("-MirasTipPreview") {
            ShellModel.shared.receive(["dock": [
                ["id": "home", "label": "الرئيسية", "badge": 0, "primary": true],
                ["id": "lessons", "label": "الحصص", "badge": 0, "primary": true],
                ["id": "account", "label": "الحساب", "badge": 0, "primary": false]
            ], "active": "home", "themePref": "auto", "section": "مساحة العمل"])
            ShellModel.shared.receive(["kind": "ready"])
        }
        #endif

        // Quick actions, miras:// links and Spotlight results open a destination once the person is signed in.
        MirasCompanion.shared.start()
        if let shortcut = connectionOptions.shortcutItem { _ = MirasCompanion.shared.handle(shortcut: shortcut) }
        for context in connectionOptions.urlContexts { _ = MirasCompanion.shared.handle(url: context.url) }
        for activity in connectionOptions.userActivities { _ = MirasCompanion.shared.handle(activity: activity) }

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        // miras://open/<screen> (widgets, Live Activity) is the shell's own; every other URL goes on as before.
        let others = URLContexts.filter { !MirasCompanion.shared.handle(url: $0.url) }
        if !others.isEmpty { SceneDelegateProxy.shared.scene(scene, openURLContexts: others) }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        if MirasCompanion.shared.handle(activity: userActivity) { return }
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem,
                     completionHandler: @escaping (Bool) -> Void) {
        completionHandler(MirasCompanion.shared.handle(shortcut: shortcutItem))
    }
}
