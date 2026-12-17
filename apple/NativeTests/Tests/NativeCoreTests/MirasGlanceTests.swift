import Foundation
import XCTest
@testable import MirasLogic

final class MirasGlanceTests: XCTestCase {
    private let now = Date(timeIntervalSince1970: 1_800_000_000)
    private func at(_ hours: Double) -> Date { now.addingTimeInterval(hours * 3600) }

    private var reading: MirasGlance {
        MirasGlance(role: "student", items: [
            .init(id: "exam:later", kind: "exam", course: "ET205", end: at(75), start: at(74)),
            .init(id: "exam:run", kind: "exam", course: "ET101", end: at(0.5), start: at(-0.5)),
            .init(id: "project:p", kind: "project", course: "ET101", end: at(50), due: at(26)),
        ], courses: [.init(code: "ET101", name: "A"), .init(code: "ET205", name: "B")])
    }

    func testRunningExamLeadsAndNothingCountsBelowZero() {
        XCTAssertEqual(reading.exams(at: now).map(\.id), ["exam:run", "exam:later"])
        XCTAssertEqual(reading.exams(at: at(1)).map(\.id), ["exam:later"])
        XCTAssertNil(reading.items[1].target(at: at(1)))
        XCTAssertEqual(reading.works(at: now).first?.target(at: now), at(26))
        XCTAssertEqual(reading.works(at: now).first?.target(at: at(27)), at(50))
    }

    func testAgeTurnsOldThenExpiredByItself() {
        func state(_ h: Double) -> MirasGlanceState { .of((reading, now), now: at(h)) }
        XCTAssertFalse(state(11).old)
        XCTAssertTrue(state(13).old)
        XCTAssertNil(state(49).shown)
        let dates = GlanceSchedule.dates(now: now, updatedAt: now, limits: MirasGlance.limits, moments: reading.moments(after: now))
        XCTAssertTrue(dates.contains(at(12)) && dates.contains(at(48)) && dates.contains(at(0.5)))
    }

    func testTheWeekIsSevenKuwaitDaysAndPastItemsLeave() {
        let week = reading.week(from: now)
        XCTAssertEqual(week.count, 7)
        XCTAssertEqual(week.reduce(0) { $0 + $1.exams }, 2)
        XCTAssertEqual(week.reduce(0) { $0 + $1.works }, 1)
        XCTAssertEqual(reading.week(from: at(200)).reduce(0) { $0 + $1.exams + $1.works }, 0)
    }

    func testAChosenCourseThatIsGoneFallsBack() {
        XCTAssertEqual(reading.only(course: nil).reading.items.count, 3)
        XCTAssertEqual(reading.only(course: "ET205").reading.items.map(\.id), ["exam:later"])
        let gone = reading.only(course: "ET999")
        XCTAssertTrue(gone.missing)
        XCTAssertEqual(gone.reading.items.count, 3)
    }

    func testTheOldBriefingKeepsAWidgetFilledWithoutTitlesOrNames() throws {
        let briefing = MirasBriefing(account: "student:1", role: "student", name: "Person Name", updatedAt: at(-1),
            items: [.init(id: "exam:1", kind: "exam", title: "SECRET TITLE", course: "ET101", start: at(1), end: at(2), detail: "d")],
            primaryCount: 4, primaryLabel: "x", secondaryCount: 1, secondaryLabel: "y")
        let current = try XCTUnwrap(MirasGlance.current(saved: nil, briefing: briefing))
        XCTAssertEqual(current.checkedAt, at(-1))
        XCTAssertEqual(current.reading.items.map(\.id), ["exam:1"])
        let text = String(decoding: try JSONEncoder().encode(current.reading), as: UTF8.self)
        XCTAssertFalse(text.contains("SECRET") || text.contains("Person"))
        XCTAssertNil(MirasGlance.current(saved: nil, briefing: nil))
    }

    func testTheAppsStudentReadingCarriesNoTitleOrGradeAndSkipsHandedIn() throws {
        let iso = ISO8601DateFormatter()
        func row(_ d: [String: String]) -> JSONValue { .object(d.mapValues { JSONValue.string($0) }) }
        let state = MRow([
            "enrollments": .array([row(["courseCode": "ET101"])]),
            "exams": .array([row(["id": "1", "title": "SECRET", "courseCode": "ET101", "open": iso.string(from: at(5)), "close": iso.string(from: at(6))]),
                             row(["id": "2", "title": "SECRET", "courseCode": "ET101", "close": iso.string(from: at(9))])]),
            "projects": .array([]),
            "submissions": .array([row(["kind": "exam", "activityId": "2", "status": "submitted", "submittedAt": iso.string(from: at(-1)), "grade": "99"])]),
        ])
        let g = MirasGlance.student(state: state, courses: [.init(code: "ET101", name: "A")], now: now)
        XCTAssertEqual(g.items.map(\.id), ["exam:1"])
        XCTAssertEqual(g.items.first?.course, "ET101")
        let text = String(decoding: try JSONEncoder().encode(g), as: UTF8.self)
        XCTAssertFalse(text.contains("SECRET") || text.contains("99"))
    }

    /// The server's own answer, written by tests/miras-widget.test.ts, decoded the way the widget decodes it.
    func testTheServersReadingDecodes() throws {
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("miras-widget-contract.json")
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .secondsSince1970
        for g in try decoder.decode([MirasGlance].self, from: Data(contentsOf: url)) {
            XCTAssertFalse(g.items.isEmpty)
            XCTAssertFalse(g.courses.isEmpty)
        }
    }
}
