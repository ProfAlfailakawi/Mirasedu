import XCTest

/// What must never reach Miras's wrist, scanned over every shipped file of the watch app, its widgets, the shared kit and the iPhone's
/// sender and builder (the scan is `WatchGuard`, one file shared with the kit's own tests).
final class MirasWatchGuardTests: XCTestCase {
    private let apple: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    private var roots: [URL] {
        [apple.appendingPathComponent("watch"), apple.appendingPathComponent("WatchKit/Sources"),
         apple.appendingPathComponent("ios/App/App/WatchLink.swift"), apple.appendingPathComponent("ios/App/App/Screens/Logic/MirasWatchBuild.swift")]
    }

    func testTheShippedWatchFilesAreFound() throws {
        let names = try WatchGuard.swiftFiles(under: roots).map(\.lastPathComponent)
        for expected in ["MirasWatchApp.swift", "MirasWatchViews.swift", "MirasWatchWidgets.swift", "MirasWatchText.swift", "WatchKitSnapshot.swift", "WatchLink.swift", "MirasWatchBuild.swift"] {
            XCTAssertTrue(names.contains(expected), "\(expected) is scanned")
        }
    }

    func testNoMoneyGradesSpeechLoudEffectsOrNetworkOnTheWrist() throws {
        XCTAssertEqual(try WatchGuard.violations(under: roots), [])
    }

    func testOnlyTheKitsOneFunctionTapsTheWrist() throws {
        XCTAssertEqual(try WatchGuard.deviceCallSites(under: roots), ["WatchKitHapticPlayer.swift": 1])
    }

    /// The strictest reading of the education rules: the builder and the sender never read a person, a course, a title, a question,
    /// an answer, a mark, a grade, a note or a notification's text. The words below are the fields of the app's rows that carry them.
    func testTheBuilderAndTheSenderNeverTouchPeopleCoursesTitlesQuestionsOrMarks() throws {
        for file in ["ios/App/App/WatchLink.swift", "ios/App/App/Screens/Logic/MirasWatchBuild.swift"] {
            let code = try WatchGuard.code(of: apple.appendingPathComponent(file)).lowercased()
            for word in ["\"title\"", "\"name\"", "\"email\"", "\"course", "\"courseid\"", "\"question", "\"answer", "\"mark", "\"grade", "\"score", "\"note", "\"feedback", "\"body\"", "\"message\"",
                         "\"text\"", "\"student", "\"teacher", "\"fullname", "\"uid\"", "\"token", "cookie", "password", "notification", "urlsession", ".rows(\"questions", "\"questions\"",
                         "\"answers\"", "\"fatwa", "\"heir"] {
                let hits = code.components(separatedBy: word).count - 1
                XCTAssertEqual(hits, 0, "\(file) mentions «\(word)»")
            }
        }
    }

    /// The only keys the builder may read from the app's rows are the ones that carry a KIND, a TIME or a STATE word.
    func testTheBuilderReadsOnlyTimeAndStateFields() throws {
        let code = try WatchGuard.code(of: apple.appendingPathComponent("ios/App/App/Screens/Logic/MirasWatchBuild.swift"))
        let regex = try NSRegularExpression(pattern: #"\.s\("([A-Za-z_]+)"\)|\.rows\("([A-Za-z_]+)"\)"#)
        let ns = code as NSString
        var keys: Set<String> = []
        for m in regex.matches(in: code, range: NSRange(location: 0, length: ns.length)) {
            for g in 1...2 where m.range(at: g).location != NSNotFound { keys.insert(ns.substring(with: m.range(at: g))) }
        }
        XCTAssertEqual(keys, ["id", "status", "close", "open", "submissions"])
    }

    /// Nothing on the wrist (words, models, faces) may ask a person to act on something: it only shows a state and opens the iPhone.
    func testTheWristNeverNamesAnActionThatChangesAnything() throws {
        let files = try WatchGuard.swiftFiles(under: [apple.appendingPathComponent("watch")])
        let regex = try NSRegularExpression(pattern: ##"(?i)\b(submit|submits|approve|approves|approval|regrade|publish|delete|deletes|pay|pays|grade)\b|sendMessage\(\s*""##)
        for f in files {
            let code = try WatchGuard.code(of: f)
            let hits = regex.matches(in: code, range: NSRange(location: 0, length: (code as NSString).length)).map { (code as NSString).substring(with: $0.range) }
            XCTAssertEqual(hits, [], "\(f.lastPathComponent) names an action that changes something")
        }
    }

    /// No heavy or audit-writing call: the iPhone's sender never touches the app's network client or its write endpoints.
    func testTheSenderMakesNoServerCall() throws {
        for file in ["ios/App/App/WatchLink.swift", "ios/App/App/Screens/Logic/MirasWatchBuild.swift"] {
            let code = try WatchGuard.code(of: apple.appendingPathComponent(file))
            for word in ["KitAPI", "URLSession", "URLRequest", "fetch(", ".post(", ".put(", ".delete(", "/api/"] {
                XCTAssertFalse(code.contains(word), "\(file) must not contain \(word)")
            }
        }
    }
}
