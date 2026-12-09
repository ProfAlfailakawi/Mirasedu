import XCTest
@testable import MacPolicy

/// The Mac app's boundary for top-level documents: the site's own host stays inside, everything else leaves or is refused.
final class MacSitePolicyTests: XCTestCase {
    private func v(_ s: String, popup: Bool = false) -> MacSite.Verdict { MacSite.verdict(for: URL(string: s)!, isPopup: popup) }

    func testOwnHostStaysInApp() {
        XCTAssertEqual(v("https://mirasedu.web.app/"), .inApp)
        XCTAssertEqual(v("https://MirasEdu.web.app/seb/start?x=1#a"), .inApp)
    }

    func testNoBlanketGoogleOrFirebaseHosts() {
        XCTAssertEqual(v("https://www.googleapis.com/x"), .external)
        XCTAssertEqual(v("https://storage.googleapis.com/bucket/file"), .external)
        XCTAssertEqual(v("https://meras-320eb.firebaseapp.com/__/auth/handler"), .external)
        XCTAssertEqual(v("https://accounts.google.com/o/oauth2"), .external)
    }

    func testLookalikeHostsLeaveTheApp() {
        XCTAssertEqual(v("https://mirasedu.web.app.evil.example/"), .external)
        XCTAssertEqual(v("https://evil-mirasedu.web.app/"), .external)
        XCTAssertEqual(v("https://sub.mirasedu.web.app/"), .external)
        XCTAssertEqual(v("http://mirasedu.web.app/"), .external, "plain http is never loaded inside the app")
    }

    func testCredentialsInTheAddressAreRefused() {
        XCTAssertEqual(v("https://user:pass@mirasedu.web.app/"), .refuse)
        XCTAssertEqual(v("https://mirasedu.web.app@evil.example/"), .refuse)
    }

    func testSystemSchemes() {
        XCTAssertEqual(v("mailto:someone@example.com"), .system)
        XCTAssertEqual(v("tel:+96500000000"), .system)
        XCTAssertEqual(v("sebs://mirasedu.web.app/seb/config"), .system)
    }

    func testDangerousSchemesAreRefused() {
        XCTAssertEqual(v("javascript:alert(1)"), .refuse)
        XCTAssertEqual(v("file:///etc/passwd"), .refuse)
        XCTAssertEqual(v("x-apple.systempreferences:com.apple.preference"), .refuse)
        XCTAssertEqual(v("data:text/html,<b>x</b>"), .refuse, "a data: document never replaces the main page")
        XCTAssertEqual(v("about:newtab"), .refuse)
    }

    func testPageBuiltDocuments() {
        XCTAssertEqual(v("about:blank"), .inApp)
        XCTAssertEqual(v("blob:https://mirasedu.web.app/3f1c2e7a-0000-4000-8000-000000000000"), .inApp)
        XCTAssertEqual(v("blob:https://evil.example/3f1c2e7a-0000-4000-8000-000000000000"), .refuse)
        XCTAssertEqual(v("data:text/html,<b>x</b>", popup: true), .inApp, "a child window may show a document the page built")
    }
}

final class ShellSelectionTests: XCTestCase {
    private let special: Set<String> = ["__account", "__search"]
    private let dock = ["home", "sections", "students"]

    func testSignedOutHasNoSelection() {
        XCTAssertNil(ShellSelection.valid(selection: "home", active: "home", destinations: [], special: special))
        XCTAssertNil(ShellSelection.valid(selection: "__account", active: nil, destinations: [], special: special))
    }

    func testKeepsAChosenRowThatStillExists() {
        XCTAssertEqual(ShellSelection.valid(selection: "students", active: "home", destinations: dock, special: special), "students")
        XCTAssertEqual(ShellSelection.valid(selection: "__account", active: "home", destinations: dock, special: special), "__account")
    }

    func testFallsBackWhenTheRowWasWithdrawn() {
        XCTAssertEqual(ShellSelection.valid(selection: "codes", active: "sections", destinations: dock, special: special), "sections")
        XCTAssertEqual(ShellSelection.valid(selection: nil, active: "gone", destinations: dock, special: special), "home")
    }

    func testFollowsThePage() {
        XCTAssertEqual(ShellSelection.afterPageMoved(selection: "home", active: "students"), "students")
        XCTAssertEqual(ShellSelection.afterPageMoved(selection: "__account", active: "sections"), "sections")
        XCTAssertEqual(ShellSelection.afterPageMoved(selection: "home", active: nil), "home")
    }
}

