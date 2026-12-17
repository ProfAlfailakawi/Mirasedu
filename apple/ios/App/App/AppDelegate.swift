import UIKit
import Capacitor
import TipKit

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        if #available(iOS 17.0, *) { try? Tips.configure() }
        ShellNotifications.registerCategories()
        // Cleans up cards left by a forced quit and receives the tokens of cards the server starts (a background launch).
        MirasLive.start()
        // The Apple Watch: answers its requests and sends the reading (also in a background launch).
        MirasWatchLink.shared.activate()
        return true
    }

    // إشعارات النظام (APNs): نمرّر توكن الجهاز إلى إضافة Capacitor Push
    // ليصل إلى الصفحة عبر حدث "registration".
    func application(_ application: UIApplication,
                     didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        // iOS 17 to 25: the widgets' silent refresh uses the token the app already receives. It never asks for one.
        GlanceSilent.received(deviceToken: deviceToken)
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications,
                                        object: deviceToken)
    }

    /// The server's silent widget refresh. Any other push is left as it was.
    func application(_ application: UIApplication, didReceiveRemoteNotification userInfo: [AnyHashable: Any],
                     fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void) {
        guard GlanceSilent.isRefresh(userInfo) else { completionHandler(.noData); return }
        Task { @MainActor in completionHandler(await MirasWidgetLink.shared.refresh(force: true) ? .newData : .noData) }
    }

    func application(_ application: UIApplication,
                     didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications,
                                        object: error)
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    // Menu bar on the Mac and the ⌘ shortcut list on iPad: see ShellMenu.
    override func buildMenu(with builder: UIMenuBuilder) {
        super.buildMenu(with: builder)
        ShellMenu.build(builder)
    }

    @objc func shellOpen(_ sender: UICommand) {
        guard let id = sender.propertyList as? String else { return }
        ShellModel.shared.open(id)
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}
