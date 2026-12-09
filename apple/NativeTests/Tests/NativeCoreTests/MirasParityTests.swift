import XCTest
@testable import NativeKit
@testable import MirasLogic

private func row(_ json: String) -> MRow { try! JSONDecoder().decode(MRow.self, from: Data(json.utf8)) }

/// The student screens read activities and grades exactly as the web page does.
final class MirasParityTests: XCTestCase {
    let now = Date(timeIntervalSince1970: 1_800_000_000) // 2027-01-15 08:00 UTC
    func iso(_ d: TimeInterval) -> String { ISO8601DateFormatter().string(from: now.addingTimeInterval(d)) }

    func testBareDateDeadlineRunsToEndOfKuwaitDay() {
        let end = MirasTime.deadline("2027-01-15")!
        XCTAssertEqual(ISO8601DateFormatter().string(from: end), "2027-01-15T20:59:59Z")
        XCTAssertEqual(MirasTime.start("2027-01-15").map { ISO8601DateFormatter().string(from: $0) }, "2027-01-14T21:00:00Z")
        XCTAssertEqual(MirasTime.deadline("2027-01-15T00:00:00Z"), end)
        // A project due today is still open in the morning (it used to read as closed at midnight).
        if case .open = MirasActivity.phase(opens: "", closes: "2027-01-15", submission: nil, now: now) {} else { XCTFail() }
        XCTAssertEqual(MirasActivity.phase(opens: "", closes: "2027-01-14", submission: nil, now: now), .closed)
    }

    func testPrivateExtensionKeepsProjectOpen() {
        let p = MirasActivity.phase(opens: "", closes: iso(-3600), submission: nil, extensionUntil: iso(7200), now: now)
        XCTAssertEqual(p, .open(until: MirasTime.parse(iso(7200))))
        XCTAssertEqual(MirasActivity.phase(opens: "", closes: iso(-3600), submission: nil, extensionUntil: iso(-60), now: now), .closed)
    }

    func testGradeIsShownOnlyWhenTheWebShowsIt() {
        // A stored grade with no release is hidden.
        XCTAssertEqual(MirasSubmission.grade(row(#"{"kind":"exam","activityId":"e","grade":"7","status":"بانتظار"}"#), activity: nil), "")
        // The exam's review settings release it, with the full mark.
        let exam = row(#"{"id":"e","points":10,"review":{"showGrade":true}}"#)
        XCTAssertEqual(MirasSubmission.grade(row(#"{"kind":"exam","activityId":"e","grade":"7","status":"بانتظار"}"#), activity: exam), "7/10")
        // Recorded by the teacher.
        XCTAssertEqual(MirasSubmission.grade(row(#"{"kind":"project","grade":"9","status":"تم رصد الدرجة"}"#), activity: nil), "9")
        // Returned or still solving: no grade.
        XCTAssertEqual(MirasSubmission.grade(row(#"{"visibleGrade":"9","status":"معاد للطالب"}"#), activity: nil), "")
        XCTAssertEqual(MirasSubmission.grade(row(#"{"visibleGrade":"9","status":"دخل الاختبار - قيد الحل الآن"}"#), activity: nil), "")
        XCTAssertEqual(MirasActivity.phase(opens: "", closes: "", submission: row(#"{"kind":"exam","grade":"7"}"#), now: now), .submitted)
    }

    func testStepper() {
        let graded = MirasSubmission.steps(row(#"{"kind":"project","visibleGrade":"9","status":"تم رصد الدرجة","submittedAt":"2027-01-01"}"#), activity: nil)
        XCTAssertEqual(graded.map(\.state), [.done, .done, .done, .done])
        let waiting = MirasSubmission.steps(row(#"{"kind":"project","status":"تم التسليم","submittedAt":"2027-01-01"}"#), activity: nil)
        XCTAssertEqual(waiting.map(\.state), [.done, .done, .pending, .pending])
        let solving = MirasSubmission.steps(row(#"{"kind":"exam","status":"دخل الاختبار - قيد الحل الآن"}"#), activity: nil)
        XCTAssertEqual(solving.map(\.state), [.current, .pending, .pending, .pending])
        let returned = MirasSubmission.steps(row(#"{"kind":"exam","status":"معاد للطالب"}"#), activity: nil, returns: 2)
        XCTAssertEqual(returned[1].state, .returned); XCTAssertEqual(returned[1].badge, 2)
        let withdrawn = MirasSubmission.steps(row(#"{"kind":"exam","status":"انسحاب من الاختبار"}"#), activity: nil)
        XCTAssertEqual(withdrawn[1].state, .blocked); XCTAssertEqual(withdrawn[1].label, "انسحاب")
    }

    func testListsDropCancelledAndSuspendedCourses() {
        let state = row(#"""
        {"enrollments":[{"courseCode":"A"},{"courseCode":"B","isSuspended":true}],
         "exams":[{"id":"1","courseCode":"A"},{"id":"2","courseCode":"B"},{"id":"3","courseCode":"A","status":"cancelled"}],
         "projects":[{"id":"p1","courseCode":"A","dueDate":"2027-01-10"},{"id":"p2","courseCode":"A","dueDate":"2027-01-10","myExtensionUntil":"\#(iso(3600))"}],
         "submissions":[]}
        """#)
        XCTAssertEqual(MirasStudentView.exams(state).map(\.id), ["1"])
        XCTAssertEqual(MirasStudentView.projects(state, now: now).map(\.id), ["p2"])
    }

    func testTimelineAndCounts() {
        let state = row(#"""
        {"enrollments":[{"courseCode":"A"}],
         "exams":[{"id":"e1","courseCode":"A","close":"\#(iso(3600))"}],
         "projects":[],
         "submissions":[
           {"id":"s1","kind":"project","activityId":"p","status":"تم التسليم","submittedAt":"\#(iso(-500))"},
           {"id":"s1","kind":"project","activityId":"p","status":"تم رصد الدرجة","visibleGrade":"8","submittedAt":"\#(iso(-500))"},
           {"id":"s2","kind":"exam","activityId":"x","status":"معاد للطالب","submittedAt":"\#(iso(-50))"}]}
        """#)
        let t = MirasSubmission.timeline(state.rows("submissions"))
        XCTAssertEqual(t.map { $0.s("activityId") }, ["x", "p"])
        let c = MirasStudentView.counts(state, now: now)
        XCTAssertEqual(c.total, 2); XCTAssertEqual(c.graded, 1); XCTAssertEqual(c.needs, 2) // e1 open + x returned
    }

    func testQuizListMatchesTheWeb() {
        let state = row(#"""
        {"enrollments":[{"courseCode":"A"}],
         "exams":[{"id":"open","courseCode":"A","close":"\#(iso(3600))"},
                  {"id":"graded","courseCode":"A","close":"\#(iso(3600))","points":10},
                  {"id":"returned","courseCode":"A","close":"\#(iso(-3600))"},
                  {"id":"later","courseCode":"A","open":"\#(iso(3600))"}],
         "submissions":[{"kind":"exam","activityId":"graded","status":"تم رصد الدرجة","visibleGrade":"9"},
                        {"kind":"exam","activityId":"returned","status":"معاد للطالب"}]}
        """#)
        XCTAssertEqual(MirasStudentView.quizList(state, now: now).map(\.id), ["open", "returned"])
    }

    func testCourseOpenNeedsAnActiveEnrolment() {
        let e = [row(#"{"courseCode":"A"}"#), row(#"{"courseCode":"P","pendingActivation":true}"#), row(#"{"courseCode":"I","isActive":false}"#)]
        XCTAssertTrue(MirasStudentView.courseOpen("A", enrollments: e))
        XCTAssertFalse(MirasStudentView.courseOpen("Z", enrollments: e))
        XCTAssertFalse(MirasStudentView.courseOpen("P", enrollments: e))
        XCTAssertFalse(MirasStudentView.courseOpen("I", enrollments: e))
    }

    func testGradeAlertKeepsFullMarkForUnlistedProject() {
        let state = row(#"""
        {"enrollments":[{"courseCode":"A"}],
         "projects":[{"id":"p","courseCode":"A","dueDate":"2027-01-01","points":10}],
         "submissions":[{"id":"s","kind":"project","activityId":"p","activityTitle":"م","status":"تم رصد الدرجة","visibleGrade":"9"}]}
        """#)
        let a = MirasAlerts.build(state: state, inbox: [], now: now).first { $0.id.hasPrefix("grade:") }
        XCTAssertEqual(a?.body, "م — 9/10")
    }

    func testReturnNotice() {
        XCTAssertTrue(MirasNotice.isReturnNotice("إعادة اختبار — تمت إتاحة الاختبار لك من جديد."))
        XCTAssertFalse(MirasNotice.isReturnNotice("درجتك متاحة"))
    }
}

final class MirasEncyclopediaTests: XCTestCase {
    func testEntry() {
        let off = try! JSONDecoder().decode(MRow.self, from: Data(#"{"enabled":false}"#.utf8))
        XCTAssertFalse(MirasEncyclopedia.enabled(off))
        let on = try! JSONDecoder().decode(MRow.self, from: Data(#"{"enabled":true,"progress":{"u1":true,"u3":1,"u11":true}}"#.utf8))
        XCTAssertTrue(MirasEncyclopedia.enabled(on))
        XCTAssertEqual(MirasEncyclopedia.done(on).filter { $0 }.count, 2)
        XCTAssertEqual(MirasEncyclopedia.subtitle(on), "راجعت 2 من 10 محطات")
    }
}
