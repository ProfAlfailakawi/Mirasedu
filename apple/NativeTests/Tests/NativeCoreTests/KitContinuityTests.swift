import XCTest
@testable import NativeKit

final class KitContinuityTests: XCTestCase {
    private let base = URL(string: "https://example.web.app")!
    private let bundle = "com.example.app"

    func testSafeURLKeepsOnlyRouteOnOwnHost() {
        XCTAssertEqual(KitContinuity.safeURL(URL(string: "https://example.web.app/projects#/journey"), base: base)?.absoluteString, "https://example.web.app/projects#/journey")
        XCTAssertEqual(KitContinuity.safeURL(URL(string: "https://example.web.app/a?code=A-101&x=1"), base: base)?.absoluteString, "https://example.web.app/a", "a code in the query never leaves")
        XCTAssertEqual(KitContinuity.safeURL(URL(string: "https://example.web.app/a?x=1"), base: base)?.absoluteString, "https://example.web.app/a", "the query never leaves")
        XCTAssertNil(KitContinuity.safeURL(URL(string: "https://evil.example.com/a"), base: base))
        XCTAssertNil(KitContinuity.safeURL(URL(string: "http://example.web.app/a"), base: base))
        XCTAssertNil(KitContinuity.safeURL(URL(string: "capacitor://localhost/a"), base: base))
        XCTAssertNil(KitContinuity.safeURL(nil, base: base))
    }

    func testSafeURLDropsOddFragmentsAndCredentials() {
        XCTAssertEqual(KitContinuity.safeURL(URL(string: "https://u:p@example.web.app/a#id=1&secret"), base: base)?.absoluteString, "https://example.web.app/a", "an odd fragment and the credentials are dropped")
        XCTAssertEqual(KitContinuity.safeURL(URL(string: "https://u:p@example.web.app/a#x y?z"), base: base)?.absoluteString, "https://example.web.app/a")
        XCTAssertNil(KitContinuity.safeURL(URL(string: "https://example.web.app/share/abc"), base: base), "public share links are not handed off")
        XCTAssertNil(KitContinuity.safeURL(URL(string: "https://example.web.app/#board"), base: base), "hall displays are not handed off")
    }

    func testActivityAndIncoming() throws {
        let a = try XCTUnwrap(KitContinuity.activity(bundleID: bundle, title: "T", page: URL(string: "https://example.web.app/x#/y"), base: base))
        XCTAssertEqual(a.activityType, "com.example.app.browsing")
        XCTAssertTrue(a.isEligibleForHandoff)
        XCTAssertFalse(a.isEligibleForPublicIndexing)
        XCTAssertEqual(KitContinuity.incoming(a, bundleID: bundle, base: base)?.absoluteString, "https://example.web.app/x#/y")
        XCTAssertNil(KitContinuity.incoming(a, bundleID: "com.other", base: base), "another app's activity is not ours")
        let foreign = NSUserActivity(activityType: "com.example.app.browsing")
        foreign.webpageURL = URL(string: "https://evil.example.com/")
        XCTAssertNil(KitContinuity.incoming(foreign, bundleID: bundle, base: base), "a foreign address is never opened")
        XCTAssertNil(KitContinuity.activity(bundleID: bundle, title: "T", page: URL(string: "https://example.web.app/token/abc"), base: base))
    }

    func testSpotlightRouteIDsAndItems() {
        XCTAssertEqual(KitSpotlight.routeID(fromUniqueIdentifier: "shell:journey"), "journey")
        XCTAssertNil(KitSpotlight.routeID(fromUniqueIdentifier: "shell:"))
        XCTAssertNil(KitSpotlight.routeID(fromUniqueIdentifier: "other:journey"))
        let items = KitSpotlight.items([.init(id: "journey", title: "دورك", detail: "في الطابور")], domain: "d", appName: "ميزان")
        XCTAssertEqual(items.first?.uniqueIdentifier, "shell:journey")
        XCTAssertEqual(items.first?.domainIdentifier, "d")
        XCTAssertNotNil(items.first?.expirationDate)
        XCTAssertTrue(items.first?.attributeSet.keywords?.contains("ميزان") ?? false)
    }
}
