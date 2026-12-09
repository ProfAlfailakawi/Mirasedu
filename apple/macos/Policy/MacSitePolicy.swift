import Foundation

// MARK: - Where the Mac app may go

enum MacSite {
    /// MAIN-FRAME navigations stay inside the app only on the site's own host. Scripts, images,
    /// uploads and API calls to other hosts are sub-resources and are never judged here.
    static let allowedHosts: Set<String> = ["mirasedu.web.app"]

    /// Schemes handed to the system (Mail, FaceTime, Safe Exam Browser).
    static let systemSchemes: Set<String> = ["mailto", "tel", "sebs", "seb"]

    enum Verdict: Equatable { case inApp, external, system, refuse }

    /// Pure, tested by `MacSitePolicyTests`.
    static func verdict(for url: URL, isPopup: Bool = false) -> Verdict {
        let scheme = (url.scheme ?? "").lowercased()
        switch scheme {
        case "https":
            guard let host = url.host?.lowercased(), url.user == nil, url.password == nil else { return .refuse }
            return allowedHosts.contains(host) ? .inApp : .external
        case "http":
            return .external
        case "about":
            return url.absoluteString.lowercased().hasPrefix("about:blank") || url.absoluteString.lowercased() == "about:srcdoc" ? .inApp : .refuse
        case "blob":
            // A document the page itself built (a print sheet, an export): only from the site's own origin.
            let inner = String(url.absoluteString.dropFirst("blob:".count))
            guard let origin = URL(string: inner), origin.scheme?.lowercased() == "https",
                  let host = origin.host?.lowercased(), allowedHosts.contains(host) else { return .refuse }
            return .inApp
        case "data":
            return isPopup ? .inApp : .refuse
        default:
            return systemSchemes.contains(scheme) ? .system : .refuse
        }
    }
}
