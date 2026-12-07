import UIKit
@preconcurrency import UserNotifications

/// Action buttons on the app's notifications («فتح»، «التنبيهات»). The server marks a push with this category
/// (`aps.category`); a push without it (or an older server) shows no buttons, exactly as before.
/// Both buttons only open the app: no action here changes data, so nothing can be sent twice or without the person.
/// Capacitor's own notification handler stays the delegate: it still gets every tap and the page still opens the
/// linked address; this wrapper only answers its own «التنبيهات» button.
@MainActor
final class ShellNotifications: NSObject, UNUserNotificationCenterDelegate {
    static let shared = ShellNotifications()
    static let categoryID = "MIRAS_ALERT"
    static let openAction = "open"
    static let alertsAction = "alerts"

    // Read from the notification callbacks on whatever queue UserNotifications uses (a weak load is safe); written on the main actor only.
    nonisolated(unsafe) private weak var inner: UNUserNotificationCenterDelegate?

    static func registerCategories() {
        let open = UNNotificationAction(identifier: openAction, title: "فتح", options: [.foreground])
        let alerts = UNNotificationAction(identifier: alertsAction, title: "التنبيهات", options: [.foreground])
        let category = UNNotificationCategory(identifier: categoryID, actions: [open, alerts], intentIdentifiers: [],
                                              hiddenPreviewsBodyPlaceholder: "تنبيه جديد", options: [])
        let center = UNUserNotificationCenter.current()
        center.getNotificationCategories { existing in
            var all = existing.filter { $0.identifier != categoryID }
            all.insert(category)
            center.setNotificationCategories(all)
        }
    }

    /// Wraps Capacitor's router once it is the delegate (and again if Capacitor installs a new one).
    /// Idempotent; safe to call on every page message.
    func installIfNeeded() {
        let center = UNUserNotificationCenter.current()
        guard let current = center.delegate, current !== self else { return }
        inner = current
        center.delegate = self
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                            withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        let target = inner
        if let target, target.responds(to: #selector(UNUserNotificationCenterDelegate.userNotificationCenter(_:willPresent:withCompletionHandler:))) {
            target.userNotificationCenter?(center, willPresent: notification, withCompletionHandler: completionHandler)
        } else {
            completionHandler([.banner, .list])
        }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler completionHandler: @escaping () -> Void) {
        if response.actionIdentifier == Self.alertsAction {
            DispatchQueue.main.async {
                // A student's alerts screen; a teacher's home (their alerts live there). MirasLink refuses anything the role lacks.
                let role = MirasNative.shared.info?.role
                _ = MirasCompanion.shared.open(destination: role == .student ? "alerts" : "home")
                completionHandler()
            }
            return
        }
        let target = inner
        if let target, target.responds(to: #selector(UNUserNotificationCenterDelegate.userNotificationCenter(_:didReceive:withCompletionHandler:))) {
            target.userNotificationCenter?(center, didReceive: response, withCompletionHandler: completionHandler)
        } else { completionHandler() }
    }
}
