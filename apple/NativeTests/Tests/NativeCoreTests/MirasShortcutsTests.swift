import XCTest
@testable import MirasLogic

private func row(_ json: String) -> MRow { try! JSONDecoder().decode(MRow.self, from: Data(json.utf8)) }

final class MirasShortcutsTests: XCTestCase {
    private let now = Date(timeIntervalSince1970: 1_800_000_000)

    private func item(_ id: String, _ kind: String = "exam", start: TimeInterval?, end: TimeInterval?) -> MirasBriefing.Item {
        .init(id: id, kind: kind, title: id, course: "ET101", start: start.map { now.addingTimeInterval($0) },
              end: end.map { now.addingTimeInterval($0) }, detail: "")
    }
    private func briefing(_ items: [MirasBriefing.Item], courses: [MirasBriefing.Course]? = nil, role: String = "student") -> MirasBriefing {
        MirasBriefing(account: "student:1", role: role, name: "", updatedAt: now, items: items, primaryCount: 0, primaryLabel: "",
                      secondaryCount: 0, secondaryLabel: "", courses: courses)
    }

    // MARK: Screens → destinations

    func testEveryScreenMapsToADestinationTheRoleHas() {
        for screen in MirasShortcutScreen.allCases {
            XCTAssertNotNil(MirasLink.allowed(screen.destination(for: .student), role: .student), "\(screen) student")
            XCTAssertNotNil(MirasLink.allowed(screen.destination(for: .teacher), role: .teacher), "\(screen) teacher")
            XCTAssertNotNil(MirasLink.allowed(screen.destination(for: .admin), role: .admin), "\(screen) admin")
            XCTAssertFalse(screen.title.isEmpty)
        }
        XCTAssertEqual(MirasShortcutScreen.exams.destination(for: .student), "quizzes")
        XCTAssertEqual(MirasShortcutScreen.courses.destination(for: .student), "overview")
        XCTAssertEqual(MirasShortcutScreen.courses.destination(for: .teacher), "sections")
        XCTAssertEqual(MirasShortcutScreen.submissions.destination(for: .teacher), "submissions")
    }

    func testCourseDestinationOpensTheCourseList() {
        let d = MirasShortcutScreen.courseDestination(code: "ET101-S1", role: .student)
        XCTAssertEqual(d, "overview#course:ET101-S1")
        XCTAssertEqual(MirasLink.allowed(d, role: .student), "overview")
        XCTAssertEqual(MirasLink.allowed(MirasShortcutScreen.courseDestination(code: "X", role: .teacher), role: .teacher), "sections")
    }

    // MARK: Next exam

    func testNextExamPrefersTheRunningOneThenTheSoonest() {
        let b = briefing([item("later", start: 7200, end: 9000), item("soon", start: 600, end: 4200),
                          item("proj", "project", start: nil, end: 300)])
        XCTAssertEqual(MirasNext.exam(b, at: now)?.item.id, "soon")
        XCTAssertEqual(MirasNext.exam(b, at: now)?.running, false)
        XCTAssertEqual(MirasNext.exam(b, at: now.addingTimeInterval(700))?.running, true)
        XCTAssertEqual(MirasNext.exam(b, at: now.addingTimeInterval(5000))?.item.id, "later")
        XCTAssertNil(MirasNext.exam(b, at: now.addingTimeInterval(10_000)))
        XCTAssertNil(MirasNext.exam(nil, at: now))
    }

    func testWidgetItemsFallBackToProjectsOnlyWithoutExams() {
        let withExam = briefing([item("e", start: 600, end: 900), item("p", "project", start: nil, end: 300)])
        XCTAssertEqual(MirasNext.widgetItems(withExam, at: now).map(\.id), ["e"])
        let projectsOnly = briefing([item("p2", "project", start: nil, end: 900), item("p1", "project", start: nil, end: 300)])
        XCTAssertEqual(MirasNext.widgetItems(projectsOnly, at: now).map(\.id), ["p1", "p2"])
    }

    func testCountdownTargetAndProgress() {
        let waiting = item("w", start: 3.5 * 86_400, end: 4 * 86_400)
        XCTAssertEqual(MirasNext.target(waiting, at: now), now.addingTimeInterval(3.5 * 86_400))
        XCTAssertEqual(MirasNext.progress(waiting, at: now), 0.5, accuracy: 0.001)
        XCTAssertEqual(MirasNext.progress(item("far", start: 30 * 86_400, end: 31 * 86_400), at: now), 0)
        let running = item("r", start: -1800, end: 1800)
        XCTAssertEqual(MirasNext.target(running, at: now), now.addingTimeInterval(1800))
        XCTAssertEqual(MirasNext.progress(running, at: now), 0.5, accuracy: 0.001)
    }

    func testPagesWrapBothWays() {
        XCTAssertEqual(MirasNext.page(0, step: 1, count: 3), 1)
        XCTAssertEqual(MirasNext.page(2, step: 1, count: 3), 0)
        XCTAssertEqual(MirasNext.page(0, step: -1, count: 3), 2)
        XCTAssertEqual(MirasNext.page(5, step: 1, count: 0), 0)
    }

    // MARK: Courses and Spotlight

    func testCoursesComeFromTheirOwnEnrolmentsAndSections() {
        let enrolments = [row(#"{"courseCode":"ET101","courseName":"الدوائر"}"#), row(#"{"sectionCode":"ET202"}"#),
                          row(#"{"courseCode":"ET101","courseName":"مكرر"}"#), row(#"{"courseName":"بلا رمز"}"#)]
        XCTAssertEqual(MirasCourses.fromEnrollments(enrolments), [.init(code: "ET101", name: "الدوائر"), .init(code: "ET202", name: "ET202")])
        XCTAssertEqual(MirasCourses.fromSections([row(#"{"code":"S1","courseName":"آلات","students":[{"name":"طالب آخر"}]}"#)]),
                       [.init(code: "S1", name: "آلات")])
    }

    func testBriefingFromAnEarlierBuildStillDecodes() throws {
        let old = #"{"account":"student:1","role":"student","name":"","updatedAt":0,"items":[],"primaryCount":0,"primaryLabel":"","secondaryCount":0,"secondaryLabel":""}"#
        let d = JSONDecoder(); d.dateDecodingStrategy = .secondsSince1970
        let b = try d.decode(MirasBriefing.self, from: Data(old.utf8))
        XCTAssertNil(b.courses)
    }

    func testSpotlightIndexesOnlyOwnScreensItemsAndCourses() {
        let b = briefing([item("exam:1", start: 600, end: 900), item("project:2", "project", start: nil, end: 900)],
                         courses: [.init(code: "ET101", name: "الدوائر")])
        let entries = MirasSpotlightPlan.entries(b, role: .student, screens: [(id: "quizzes", title: "الاختبارات")])
        XCTAssertEqual(entries.map(\.id), ["quizzes", "quizzes#exam:1", "projects#project:2", "overview#course:ET101"])
        for e in entries { XCTAssertNotNil(MirasLink.allowed(e.id, role: .student), e.id) }
        XCTAssertEqual(entries.last?.title, "الدوائر")
        let teacher = MirasSpotlightPlan.entries(briefing([item("exam:9", start: 60, end: 90)], courses: [.init(code: "S1", name: "S1")], role: "teacher"),
                                                 role: .teacher, screens: [])
        XCTAssertEqual(teacher.map(\.id), ["home#exam:9", "sections#course:S1"])
        XCTAssertEqual(teacher.last?.detail, "مقرر")
    }

    // MARK: Control Center

    func testExamControlSendsTheTeacherToTheMonitorAndTheStudentToTheNextExam() {
        let b = briefing([item("exam:late", start: 7200, end: 9000), item("exam:soon", start: 600, end: 4200)])
        XCTAssertEqual(MirasExamControl.destination(b, role: .teacher, at: now), "home")
        XCTAssertEqual(MirasExamControl.destination(b, role: .admin, at: now), "home")
        XCTAssertEqual(MirasExamControl.destination(b, role: .student, at: now), "quizzes#exam:soon")
        XCTAssertEqual(MirasLink.allowed(MirasExamControl.destination(b, role: .student, at: now), role: .student), "quizzes")
        XCTAssertEqual(MirasExamControl.destination(nil, role: .student, at: now), "quizzes")
        XCTAssertEqual(MirasExamControl.destination(b, role: .student, at: now.addingTimeInterval(10_000)), "quizzes")
    }

    func testExamControlLabelFollowsTheStoredRole() {
        XCTAssertTrue(MirasExamControl.isTeacher(briefing([], role: "teacher")))
        XCTAssertFalse(MirasExamControl.isTeacher(briefing([])))
        XCTAssertFalse(MirasExamControl.isTeacher(nil))
        XCTAssertEqual(MirasExamControl.title(isTeacher: true), "مراقبة الاختبار")
        XCTAssertEqual(MirasExamControl.title(isTeacher: false), "اختباري القادم")
    }

    func testLiveHideCoversOnlyTheHiddenItem() {
        let a = item("exam:a", start: 0, end: 600), b = item("exam:b", start: 700, end: 900)
        let stored = MirasLiveHide.key(title: a.title, end: a.end!)
        XCTAssertTrue(MirasLiveHide.isHidden(a, stored: stored))
        XCTAssertFalse(MirasLiveHide.isHidden(b, stored: stored))
        XCTAssertFalse(MirasLiveHide.isHidden(a, stored: nil))
        XCTAssertFalse(MirasLiveHide.isHidden(item("p", "project", start: nil, end: nil), stored: stored))
    }
}
