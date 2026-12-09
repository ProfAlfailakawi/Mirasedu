import XCTest
@testable import MirasLogic

/// App links (public/.well-known/apple-app-site-association): only the site's own front page, only the keys
/// the page reads, never a Safe Exam Browser link.
final class MirasAppLinkTests: XCTestCase {
    private let base = URL(string: "https://mirasedu.web.app")!
    private func target(_ s: String) -> URL?? { MirasAppLink.target(URL(string: s)!, base: base) }

    func testActivationLinkKeepsOnlyKnownKeys() {
        let out = target("https://mirasedu.web.app/?miras_activation=1&miras_code=AB12-CD34&utm_source=x")
        XCTAssertEqual(out??.absoluteString, "https://mirasedu.web.app/?miras_activation=1&miras_code=AB12-CD34")
    }

    func testPasswordResetLink() {
        XCTAssertEqual(target("https://mirasedu.web.app/?resetToken=abc123")??.absoluteString,
                       "https://mirasedu.web.app/?resetToken=abc123")
    }

    func testSharedDeviceApproval() {
        let token = "AAAAAAAAAAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB"
        XCTAssertEqual(target("https://mirasedu.web.app/#miras-public-login=\(token)")??.absoluteString,
                       "https://mirasedu.web.app/#miras-public-login=\(token)")
    }

    func testFrontPageOpensTheAppAsItIs() {
        let out = target("https://mirasedu.web.app/")
        XCTAssertNotNil(out)
        XCTAssertNil(out!)
    }

    func testRefusesOtherHostsPathsSchemesAndSafeExamBrowser() {
        XCTAssertNil(target("https://evil.example/?miras_code=X"))
        XCTAssertNil(target("http://mirasedu.web.app/?miras_code=X"))
        XCTAssertNil(target("https://mirasedu.web.app/api/health"))
        XCTAssertNil(target("https://mirasedu.web.app/privacy-policy.html"))
        XCTAssertNil(target("https://mirasedu.web.app/?seb=1&exam_id=e1"))
        XCTAssertNil(target("https://mirasedu.web.app/?seb_token=t&miras_code=X"))
        XCTAssertNil(target("https://mirasedu.web.app/#<script>"))
    }
}
