import Foundation
#if canImport(CoreSpotlight)
import CoreSpotlight
#endif

// MARK: - Handoff (NSUserActivity) and one Spotlight vocabulary for every app
//
// No server, no App Group: Handoff hands the *address of the page the person is on* to their other device
// (or Safari on the Mac). Nothing private travels: only an https address on the app's own host, never a
// query string, and only a short route-looking fragment. The receiving app opens that address inside its own web view.

enum KitContinuity {
    /// `<bundle id>.browsing`, declared in Info.plist `NSUserActivityTypes`.
    static func activityType(bundleID: String) -> String { bundleID + ".browsing" }

    /// The address that may leave this device, or nil. Same host as the app, https, no credentials, no query,
    /// and a fragment only if it looks like a route («#/journey», «#overview»). Paths that name a secret are refused.
    static func safeURL(_ url: URL?, base: URL, deny: [String] = ["token", "secret", "password", "code=", "/share/", "/s/", "/board", "#board"]) -> URL? {
        guard let url, var c = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        guard c.scheme == "https", let host = c.host, host == base.host else { return nil }
        c.user = nil; c.password = nil; c.query = nil; c.port = nil
        if let f = c.fragment {
            let ok = f.count <= 80 && f.range(of: #"^[A-Za-z0-9/_.\-]*$"#, options: .regularExpression) != nil
            if !ok { c.fragment = nil }
        }
        guard let out = c.url else { return nil }
        let lowered = out.absoluteString.lowercased()
        if deny.contains(where: { lowered.contains($0.lowercased()) }) { return nil }
        return out
    }

    /// The activity for the page the person is on; nil when the address is not one that may leave the device.
    static func activity(bundleID: String, title: String, page: URL?, base: URL) -> NSUserActivity? {
        guard let url = safeURL(page, base: base) else { return nil }
        let a = NSUserActivity(activityType: activityType(bundleID: bundleID))
        a.title = title
        a.webpageURL = url
        a.isEligibleForHandoff = true
        a.isEligibleForSearch = false
        a.isEligibleForPublicIndexing = false
        return a
    }

    /// The address a continued activity asks to open: only this app's own type, only a safe address.
    static func incoming(_ activity: NSUserActivity, bundleID: String, base: URL) -> URL? {
        guard activity.activityType == activityType(bundleID: bundleID) else { return nil }
        return safeURL(activity.webpageURL, base: base)
    }
}

// MARK: - Spotlight

/// One vocabulary for every app: ids are «shell:<destination>», each domain is replaced whole (so nothing of
/// the previous person or reading stays), and every item expires. Anything private is the caller's to leave out.
enum KitSpotlight {
    struct Entry: Equatable {
        var id: String
        var title: String
        var detail: String
        var keywords: [String] = []
    }

    static let prefix = "shell:"

    /// `shell:<id>` → `<id>`; nil for any other identifier.
    static func routeID(fromUniqueIdentifier uid: String) -> String? {
        guard uid.hasPrefix(prefix), uid.count > prefix.count else { return nil }
        return String(uid.dropFirst(prefix.count))
    }

    #if canImport(CoreSpotlight)
    static func routeID(from activity: NSUserActivity) -> String? {
        guard activity.activityType == CSSearchableItemActionType,
              let uid = activity.userInfo?[CSSearchableItemActivityIdentifier] as? String else { return nil }
        return routeID(fromUniqueIdentifier: uid)
    }

    static func items(_ entries: [Entry], domain: String, appName: String, ttlDays: Int = 14) -> [CSSearchableItem] {
        entries.map { e in
            let a = CSSearchableItemAttributeSet(contentType: .content)
            a.title = e.title
            a.contentDescription = e.detail
            a.keywords = Array(Set([appName] + e.keywords + [e.title]))
            let item = CSSearchableItem(uniqueIdentifier: prefix + e.id, domainIdentifier: domain, attributeSet: a)
            item.expirationDate = Date().addingTimeInterval(TimeInterval(ttlDays) * 24 * 3600)
            return item
        }
    }

    /// The previous list goes first; an empty list clears the domain.
    static func replace(domain: String, appName: String, entries: [Entry]) {
        let index = CSSearchableIndex.default()
        let items = items(entries, domain: domain, appName: appName)
        index.deleteSearchableItems(withDomainIdentifiers: [domain]) { _ in
            if !items.isEmpty { index.indexSearchableItems(items) { _ in } }
        }
    }

    static func clear(domain: String) {
        CSSearchableIndex.default().deleteSearchableItems(withDomainIdentifiers: [domain]) { _ in }
    }
    #endif
}

// MARK: - A calm change of page

import SwiftUI

extension KitMotion {
    /// Page-to-page: a soft cross-fade with a barely-there settle. With Reduce Motion: a plain fade, no movement.
    static func page(reduce: Bool) -> AnyTransition {
        reduce ? .opacity : .opacity.combined(with: .scale(scale: 0.992))
    }
    static let pageAnimation = Animation.easeInOut(duration: 0.22)
}
