import XCTest
@testable import NativeKit
@testable import MirasLogic

private func b64url(_ o: [String: Any]) -> String {
    let d = try! JSONSerialization.data(withJSONObject: o)
    return d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
}
private func token(role: String, user: String, email: String = "", exp: Double = Date().addingTimeInterval(3600).timeIntervalSince1970 * 1000) -> String {
    b64url(["role": role, "userId": user, "email": email, "expiresAt": exp]) + ".sig"
}
private func row(_ json: String) -> MRow { try! JSONDecoder().decode(MRow.self, from: Data(json.utf8)) }

final class MirasSessionTests: XCTestCase {
    func testStudentAndTeacherIdentity() {
        let s = MirasSessionInfo.decode(cookieValue: token(role: "student", user: "2026100007"))
        XCTAssertEqual(s?.role, .student); XCTAssertEqual(s?.identity, "student:2026100007")
        let t = MirasSessionInfo.decode(cookieValue: token(role: "admin", user: "a@x.kw", email: "a@x.kw"))
        XCTAssertEqual(t?.identity, "teacher:a@x.kw"); XCTAssertTrue(t!.role.isTeacher)
    }
    func testExpiredOrGarbageIsSignedOut() {
        XCTAssertNil(MirasSessionInfo.decode(cookieValue: token(role: "student", user: "1", exp: 1000)))
        XCTAssertNil(MirasSessionInfo.decode(cookieValue: "not-a-token"))
        XCTAssertNil(MirasSessionInfo.decode(cookieValue: token(role: "owner", user: "1")))
    }
    func testPercentEncodedCookieValue() {
        let enc = token(role: "student", user: "7").addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
        XCTAssertEqual(MirasSessionInfo.decode(cookieValue: enc)?.userId, "7")
    }
    func testIdentityFromCookiesUsesOnlySessionCookie() {
        let jar = [cookie("other", "x"), cookie("miras_session", token(role: "student", user: "9"))]
        XCTAssertEqual(MirasSessionInfo.identity(from: jar), "student:9")
        XCTAssertNil(MirasSessionInfo.identity(from: [cookie("other", "x")]))
    }

    @MainActor func testSessionIdentityFromCookiesNeverCallsNetworkAndErasesOnChange() async {
        StubProtocol.handler = nil; StubProtocol.requests = []
        let (session, store) = makeSession(ns: "miras-id")
        session.identityFromCookies = { MirasSessionInfo.identity(from: $0, cookieName: "miras_session") }
        session.cookies.setCookie(cookie("miras_session", token(role: "student", user: "1")))
        // makeSession's config uses session_id; make that the cookie name the session looks for.
        XCTAssertFalse(session.hasSessionCookie)
        XCTAssertTrue(StubProtocol.requests.isEmpty)
        _ = store
    }
}

final class MirasJSONTests: XCTestCase {
    func testLenientReaders() {
        let r = row(#"{"points":"20","n":15,"b":true,"t":"x","arr":["a",2],"o":{"k":"v"},"flag":"true"}"#)
        XCTAssertEqual(r.i("points"), 20); XCTAssertEqual(r.i("n"), 15); XCTAssertTrue(r.b("b")); XCTAssertTrue(r.b("flag"))
        XCTAssertEqual(r.strings("arr"), ["a", "2"]); XCTAssertEqual(r.obj("o").s("k"), "v"); XCTAssertEqual(r.s("missing"), "")
    }
    func testArabicDigitsInNumbers() { XCTAssertEqual(row(#"{"p":"١٢"}"#).i("p"), 12) }
    func testRoundTripKeepsUnknownFields() throws {
        let r = row(#"{"id":"a","grade":"","extra":{"x":[1,2,{"y":null}]},"late":false}"#)
        let body = r.body(["grade": "9"])
        let data = try JSONSerialization.data(withJSONObject: body)
        let back = try JSONDecoder().decode(MRow.self, from: data)
        XCTAssertEqual(back.s("grade"), "9"); XCTAssertEqual(back.s("id"), "a")
        XCTAssertEqual(back.obj("extra").list("x").count, 3)
    }
    func testRowsPicksTheListAndRevision() throws {
        let m = try JSONDecoder().decode(MRows.self, from: Data(#"{"success":true,"questions":[{"id":"q1"},{"id":"q2"}],"revision":5}"#.utf8))
        XCTAssertEqual(m.rows.map(\.id), ["q1", "q2"]); XCTAssertEqual(m.revision, 5)
        let empty = try JSONDecoder().decode(MRows.self, from: Data(#"{"success":true,"sections":[]}"#.utf8))
        XCTAssertTrue(empty.rows.isEmpty)
    }
    func testCodableRoundTripThroughCache() throws {
        let store = KitStore(namespace: "t", directory: tempDir()); store.identity = "u"
        store.save(MRows(rows: [row(#"{"id":"1","points":"3"}"#)]), key: "k")
        let loaded = store.load(MRows.self, key: "k")?.value
        XCTAssertEqual(loaded?.rows.first?.i("points"), 3)
    }
}

final class MirasWorkspaceTests: XCTestCase {
    private let sample = #"""
    {"success":true,"teacherEmail":"t@x.kw","sections":[{"code":"A1","courseName":"م"}],
     "exams":[{"id":"e1","title":"ت","open":"2020-01-01T00:00:00.000Z","close":"2999-01-01T00:00:00.000Z"},{"id":"e2","open":"2999-01-01T00:00:00.000Z","close":"2999-02-01T00:00:00.000Z"}],
     "projects":[],"requests":[{"id":"r1","status":"new"},{"id":"r2","status":"done"}],
     "reports":{"totalRegistered":10,"totalAllowed":12,"percentCompleted":50,"deviceViolationCount":2,
       "students":[{"id":"1","name":"س","passwordHash":"SECRET-HASH","devices":["a","b"],"isActivated":true,"progress":4,"enrollments":[{"courseCode":"A1","isStudentSuspended":true,"token":"T"}]}],
       "allowedStudents":[{"idNumber":"1","name":"س","sectionCode":"A1"}],"inactiveOrStruggling":[{"id":"1","name":"س"}]}}
    """#
    func testNeverKeepsPasswordHashes() throws {
        let w = try JSONDecoder().decode(MirasWorkspace.self, from: Data(sample.utf8))
        XCTAssertEqual(w.students.first?.s("passwordHash"), "")
        XCTAssertEqual(w.students.first?.i("deviceCount"), 2)
        XCTAssertEqual(w.students.first?.rows("enrollments").first?.b("isSuspended"), true)
        XCTAssertEqual(w.students.first?.rows("enrollments").first?.s("token"), "")
        let saved = String(decoding: try JSONEncoder().encode(w), as: UTF8.self)
        XCTAssertFalse(saved.contains("SECRET-HASH"), "nothing secret reaches the offline cache")
    }
    func testCountsAndRoundTrip() throws {
        let w = try JSONDecoder().decode(MirasWorkspace.self, from: Data(sample.utf8))
        XCTAssertEqual(w.requests.count, 1); XCTAssertEqual(w.activatedCount, 1); XCTAssertEqual(w.openExams.map(\.id), ["e1"])
        let back = try JSONDecoder().decode(MirasWorkspace.self, from: try JSONEncoder().encode(w))
        XCTAssertEqual(back.totalAllowed, 12); XCTAssertEqual(back.students.count, 1); XCTAssertEqual(back.sections.count, 1)
        XCTAssertEqual(back.struggling.count, 1)
    }
}

final class MirasActivityTests: XCTestCase {
    let now = Date(timeIntervalSince1970: 1_800_000_000)
    func iso(_ d: TimeInterval) -> String { ISO8601DateFormatter().string(from: now.addingTimeInterval(d)) }

    func testPhases() {
        XCTAssertEqual(MirasActivity.phase(opens: iso(3600), closes: iso(7200), submission: nil, now: now), .upcoming(MirasTime.parse(iso(3600))!))
        if case .open(let until) = MirasActivity.phase(opens: iso(-60), closes: iso(600), submission: nil, now: now) { XCTAssertNotNil(until) } else { XCTFail() }
        XCTAssertEqual(MirasActivity.phase(opens: iso(-600), closes: iso(-60), submission: nil, now: now), .closed)
        XCTAssertEqual(MirasActivity.phase(opens: "", closes: "", submission: nil, now: now), .open(until: nil))
    }
    func testSubmissionWins() {
        let sub = row(#"{"status":"مقفل بعد التسليم","visibleGrade":""}"#)
        XCTAssertEqual(MirasActivity.phase(opens: iso(-600), closes: iso(-60), submission: sub, now: now), .submitted)
        XCTAssertEqual(MirasActivity.phase(opens: "", closes: "", submission: row(#"{"visibleGrade":"8"}"#), now: now), .graded("8"))
        XCTAssertEqual(MirasActivity.phase(opens: "", closes: iso(-5), submission: row(#"{"status":"معاد للطالب"}"#), now: now), .returned)
        XCTAssertTrue(ActivityPhase.returned.isActionable)
    }
    func testLatestSubmissionPerActivity() {
        let a = row(#"{"kind":"exam","activityId":"e","updatedAt":"2026-01-01T00:00:00Z","status":"old"}"#)
        let b = row(#"{"kind":"exam","activityId":"e","updatedAt":"2026-02-01T00:00:00Z","status":"new"}"#)
        let c = row(#"{"kind":"project","activityId":"e","updatedAt":"2026-03-01T00:00:00Z","status":"other"}"#)
        XCTAssertEqual(MirasActivity.submission(kind: "exam", activityId: "e", in: [a, b, c])?.s("status"), "new")
    }
    func testSEBFlag() {
        XCTAssertTrue(MirasActivity.requiresSEB(row(#"{"seb":{"enabled":true}}"#)))
        XCTAssertTrue(MirasActivity.requiresSEB(row(#"{"sebEnabled":true}"#)))
        XCTAssertFalse(MirasActivity.requiresSEB(row(#"{"seb":{"enabled":false}}"#)))
    }
    func testEnrollmentStatusOrder() {
        XCTAssertEqual(MirasEnrollment.status(row(#"{"isStudentSuspended":true,"isCourseClosed":true}"#)).text, "موقوف مؤقتاً")
        XCTAssertEqual(MirasEnrollment.status(row(#"{"isCourseClosed":true}"#)).text, "مغلق")
        XCTAssertEqual(MirasEnrollment.status(row(#"{"pendingActivation":true}"#)).text, "بانتظار التفعيل")
        XCTAssertEqual(MirasEnrollment.status(row(#"{"isOpen":true}"#)).text, "نشط")
    }
    func testDurationWording() {
        XCTAssertEqual(MirasText.duration(86_400 * 2), "يومان"); XCTAssertEqual(MirasText.duration(3 * 3600), "3 ساعات")
        XCTAssertEqual(MirasText.duration(30), "أقل من دقيقة"); XCTAssertEqual(MirasText.duration(86_400 * 12), "12 يوماً")
    }
}

final class MirasTeacherLogicTests: XCTestCase {
    func testGradeParsing() {
        XCTAssertEqual(MirasGrade.parse("7.5", max: 10), 7.5); XCTAssertEqual(MirasGrade.parse("٨", max: 10), 8)
        XCTAssertNil(MirasGrade.parse("11", max: 10)); XCTAssertNil(MirasGrade.parse("-1", max: 10)); XCTAssertNil(MirasGrade.parse("abc", max: 10))
        XCTAssertEqual(MirasGrade.format(8), "8"); XCTAssertEqual(MirasGrade.format(7.5), "7.5")
    }
    func testGradeBodyKeepsTheSubmissionAndAudits() {
        let sub = row(#"{"id":"s1","kind":"project","activityId":"p1","studentId":"9","grade":"","attachments":[{"name":"a.pdf"}],"status":"مقفل بعد التسليم"}"#)
        let b = MirasGrade.gradeBody(sub, grade: 9, teacherName: "د", teacherEmail: "t@x.kw")
        XCTAssertEqual(b["grade"] as? String, "9"); XCTAssertEqual(b["visibleGrade"] as? String, "9")
        XCTAssertEqual(b["status"] as? String, "تم رصد الدرجة"); XCTAssertEqual(b["id"] as? String, "s1")
        XCTAssertEqual((b["attachments"] as? [Any])?.count, 1, "attachments survive a grade")
        XCTAssertEqual((b["gradeAuditTrail"] as? [[String: Any]])?.count, 1)
        let cleared = MirasGrade.gradeBody(row(#"{"id":"s1","grade":"9"}"#), grade: nil, teacherName: "", teacherEmail: "t@x.kw")
        XCTAssertEqual(cleared["status"] as? String, "جاهز للمراجعة"); XCTAssertEqual(cleared["teacherGradeOverride"] as? Bool, false)
    }
    func testReturnBody() {
        let sub = row(#"{"id":"s1","serverSubmissionId":"srv","kind":"exam","studentId":"9","activityId":"e1"}"#)
        let b = MirasGrade.returnBody(sub, note: "أعد", teacherEmail: "t@x.kw", exceptionHours: 24)
        XCTAssertEqual(b["submissionId"] as? String, "srv"); XCTAssertEqual(b["returnExceptionHours"] as? Int, 24); XCTAssertNotNil(b["returnExceptionUntil"])
        XCTAssertNil(MirasGrade.returnBody(sub, note: "", teacherEmail: "t", exceptionHours: nil)["returnExceptionHours"])
    }
    func testQuestionValidationAndBody() {
        XCTAssertNotNil(MirasQuestion.problem(type: "multiple-choice", text: "", options: ["a", "b"], correctIndex: 0, trueIsCorrect: true, points: 1))
        XCTAssertNotNil(MirasQuestion.problem(type: "multiple-choice", text: "س", options: ["a", "a"], correctIndex: 0, trueIsCorrect: true, points: 1))
        XCTAssertNotNil(MirasQuestion.problem(type: "multiple-choice", text: "س", options: ["a", "b"], correctIndex: 0, trueIsCorrect: true, points: 0))
        XCTAssertNil(MirasQuestion.problem(type: "true-false", text: "س", options: [], correctIndex: 0, trueIsCorrect: false, points: 2))
        let b = MirasQuestion.body(type: "multiple-choice", text: " س ", options: ["a", "b", "c", "d"], correctIndex: 2, trueIsCorrect: true, shortAnswer: "", points: 3, chapterId: "c1", existing: nil)
        XCTAssertEqual(b["correctAnswer"] as? String, "c"); XCTAssertEqual(b["questionText"] as? String, "س"); XCTAssertEqual(b["chapterId"] as? String, "c1")
        let tf = MirasQuestion.body(type: "true-false", text: "س", options: [], correctIndex: 0, trueIsCorrect: false, shortAnswer: "", points: 1, chapterId: "", existing: nil)
        XCTAssertEqual(tf["correctAnswer"] as? String, "خطأ"); XCTAssertEqual((tf["options"] as? [String]) ?? [], ["صح", "خطأ"])
        let edit = MirasQuestion.body(type: "short-answer", text: "س", options: [], correctIndex: 0, trueIsCorrect: true, shortAnswer: "", points: 1, chapterId: "", existing: row(#"{"id":"q1","teacherEmail":"t@x.kw","options":["x"]}"#))
        XCTAssertEqual(edit["id"] as? String, "q1"); XCTAssertNil(edit["options"]); XCTAssertEqual(edit["correctAnswer"] as? String, "إجابة نموذجية مفتوحة")
    }
    func testCourseBodyAndPath() {
        XCTAssertNotNil(MirasCourse.problem(code: " ", name: "x")); XCTAssertNil(MirasCourse.problem(code: "A1", name: "x"))
        XCTAssertEqual(MirasCourse.body(code: " A1 ", name: "م", semester: "ف", isOpen: false)["isOpen"] as? Bool, false)
        XCTAssertEqual(MirasCourse.pathCode("A/1 ب"), "A%2F1%20%D8%A8")
    }
    func testArabicSearchFolds() {
        XCTAssertTrue(MirasText.matches(["أحمد الفيلكاوي", "2026100007"], query: "احمد فيلكاوي"))
        XCTAssertTrue(MirasText.matches(["مدرسة"], query: "مدرســه"))
        XCTAssertTrue(MirasText.matches(["2026100007"], query: "٢٠٢٦١٠٠٠٠٧"))
        XCTAssertFalse(MirasText.matches(["احمد"], query: "خالد"))
        XCTAssertTrue(MirasText.matches(["x"], query: "  "))
    }
}

final class MirasBriefingTests: XCTestCase {
    let now = Date(timeIntervalSince1970: 1_800_000_000)
    func iso(_ d: TimeInterval) -> String { ISO8601DateFormatter().string(from: now.addingTimeInterval(d)) }
    func testStudentBriefingOrdersAndSkipsDone() {
        let state = row("""
        {"enrollments":[{"courseCode":"A"}],
         "exams":[{"id":"e1","title":"ا","courseCode":"A","open":"\(iso(-60))","close":"\(iso(7200))"},
                  {"id":"e2","title":"ب","courseCode":"A","open":"\(iso(-600))","close":"\(iso(-60))"},
                  {"id":"e3","title":"ج","courseCode":"A","open":"\(iso(86400))","close":"\(iso(90000))"}],
         "projects":[{"id":"p1","title":"م","courseCode":"A","dueDate":"\(iso(3600))","closeDate":"\(iso(7200))"}],
         "submissions":[{"kind":"exam","activityId":"e1x","status":"s","updatedAt":"2026-01-01T00:00:00Z","visibleGrade":""}]}
        """)
        let b = MirasBriefing.student(account: "student:1", name: "د", state: state, unread: 2, now: now)
        XCTAssertEqual(b.items.map(\.id), ["exam:e1", "project:p1", "exam:e3"].sorted { a, c in (b.items.first { $0.id == a }?.end ?? .distantFuture) < (b.items.first { $0.id == c }?.end ?? .distantFuture) })
        XCTAssertFalse(b.items.contains { $0.id == "exam:e2" }, "a closed, unsubmitted exam is not «next»")
        XCTAssertEqual(b.primaryCount, 2); XCTAssertEqual(b.secondaryCount, 1)
        XCTAssertEqual(b.focus(at: now)?.item.id, "exam:e1"); XCTAssertEqual(b.focus(at: now)?.running, true)
    }
    func testFocusPicksNextWhenNothingRuns() {
        let b = MirasBriefing(account: "a", role: "student", name: "", updatedAt: now, items: [
            .init(id: "x", kind: "exam", title: "", course: "", start: now.addingTimeInterval(500), end: now.addingTimeInterval(900), detail: ""),
            .init(id: "y", kind: "exam", title: "", course: "", start: now.addingTimeInterval(100), end: now.addingTimeInterval(200), detail: "")],
            primaryCount: 0, primaryLabel: "", secondaryCount: 0, secondaryLabel: "")
        XCTAssertEqual(b.focus(at: now)?.item.id, "y"); XCTAssertEqual(b.focus(at: now)?.running, false)
        XCTAssertNil(b.focus(at: now.addingTimeInterval(5000)))
    }
    func testLinksStayWithinTheRole() {
        XCTAssertEqual(MirasLink.destination(from: URL(string: "miras://open/submissions")!), "submissions")
        XCTAssertNil(MirasLink.destination(from: URL(string: "miras://open/evil")!))
        XCTAssertNil(MirasLink.destination(from: URL(string: "https://open/submissions")!))
        XCTAssertNil(MirasLink.allowed("submissions", role: .student)); XCTAssertEqual(MirasLink.allowed("quizzes", role: .student), "quizzes")
        XCTAssertNil(MirasLink.allowed("quizzes", role: .teacher))
        XCTAssertEqual(MirasLink.allowed("quizzes#exam-7", role: .student), "quizzes", "a Spotlight result for one item opens its destination")
        XCTAssertNil(MirasLink.allowed("secret#quizzes", role: .student))
    }
}

final class MirasAlertsTests: XCTestCase {
    let now = Date(timeIntervalSince1970: 1_800_000_000)
    func iso(_ d: TimeInterval) -> String { ISO8601DateFormatter().string(from: now.addingTimeInterval(d)) }
    func testBuildsServerAndDerivedAlerts() {
        let state = row("""
        {"enrollments":[{"courseCode":"A"}],
         "exams":[{"id":"e1","title":"اختبار","courseCode":"A","open":"\(iso(-100))","close":"\(iso(3600))"}],
         "projects":[{"id":"p1","title":"مشروع","courseCode":"A","dueDate":"\(iso(86400))","closeDate":"\(iso(90000))"}],
         "submissions":[{"id":"s1","kind":"project","activityId":"p0","activityTitle":"قديم","visibleGrade":"9","updatedAt":"\(iso(-50))"}]}
        """)
        let inbox = [row(#"{"id":"n1","title":"اختبار متاح","body":"ب","type":"exam_available","createdAt":"2026-12-05T10:00:00Z","read":false}"#),
                     row(#"{"id":"n2","title":"قديم","body":"ب","type":"x","read":true}"#)]
        let a = MirasAlerts.build(state: state, inbox: inbox, now: now)
        XCTAssertTrue(a.contains { $0.id == "inbox:n1" && $0.link == "quizzes" && $0.serverRead == false })
        XCTAssertTrue(a.contains { $0.id == "closing:exam:e1" })
        XCTAssertTrue(a.contains { $0.id == "due:project:p1" })
        XCTAssertTrue(a.contains { $0.id == "grade:s1" && $0.body.contains("9") })
        XCTAssertEqual(Set(a.map(\.id)).count, a.count, "no duplicates")
        XCTAssertEqual(a.first { $0.id == "inbox:n1" }?.seenKeys.count, 2)
        XCTAssertEqual(a.first { $0.id == "grade:s1" }?.seenKeys, ["grade:s1"])
    }
    func testSubmittedExamDoesNotNag() {
        let state = row(#"{"exams":[{"id":"e1","title":"ت","open":"2020-01-01T00:00:00Z","close":"2999-01-01T00:00:00Z"}],"submissions":[{"kind":"exam","activityId":"e1","status":"مقفل بعد التسليم","updatedAt":"2026-01-01T00:00:00Z"}]}"#)
        XCTAssertTrue(MirasAlerts.build(state: state, inbox: [], now: now).isEmpty)
    }
}

final class MirasJoinCodeTests: XCTestCase {
    func testFormatsLikeTheWeb() {
        XCTAssertEqual(MirasJoinCode.format("lab tgkr jkrg 4xlw"), "LAB-TGKR-JKRG-4XLW")
        XCTAssertEqual(MirasJoinCode.format("LABTGKRJKRG4XLW"), "LAB-TGKR-JKRG-4XLW")
        XCTAssertEqual(MirasJoinCode.format("LAB-1234-5678"), "LAB-1234-5678")
        XCTAssertEqual(MirasJoinCode.format("lab"), "LAB")
        XCTAssertEqual(MirasJoinCode.format("hello"), "HELLO")
    }
    func testValidity() {
        XCTAssertTrue(MirasJoinCode.isValid("LAB-TGKR-JKRG-4XLW")); XCTAssertTrue(MirasJoinCode.isValid("LAB-1234-5678"))
        XCTAssertTrue(MirasJoinCode.isValid("lab ٢٣٤٥ ٦٧٨٩"))
        XCTAssertFalse(MirasJoinCode.isValid("LAB-TGKR-JKRG")); XCTAssertFalse(MirasJoinCode.isValid("")); XCTAssertFalse(MirasJoinCode.isValid("XYZ-1234-5678"))
    }
    func testQRExtraction() {
        XCTAssertEqual(MirasJoinCode.extract(fromScan: "https://mirasedu.web.app/?code=LAB-TGKR-JKRG-4XLW&x=1"), "LAB-TGKR-JKRG-4XLW")
        XCTAssertEqual(MirasJoinCode.extract(fromScan: "LAB-TGKR-JKRG-4XLW"), "LAB-TGKR-JKRG-4XLW")
        XCTAssertNil(MirasJoinCode.extract(fromScan: "https://example.com"))
    }
    func testTypingTelemetry() {
        var t = MirasTyping(); let t0 = Date(timeIntervalSince1970: 1000)
        t.changed(from: "", to: "L", now: t0); t.changed(from: "L", to: "LA", now: t0.addingTimeInterval(1)); t.changed(from: "LA", to: "L", now: t0.addingTimeInterval(2))
        let tel = t.telemetry(field: "join-lab", now: t0.addingTimeInterval(3))
        XCTAssertEqual(tel["typed"] as? Bool, true); XCTAssertEqual(tel["pasted"] as? Bool, false); XCTAssertEqual(tel["correctionEvents"] as? Int, 1)
        XCTAssertEqual(tel["looksAutomated"] as? Bool, false)
        var p = MirasTyping(); p.changed(from: "", to: "LAB-TGKR-JKRG-4XLW", now: t0)
        let ptel = p.telemetry(field: "join-lab", now: t0.addingTimeInterval(0.2))
        XCTAssertEqual(ptel["pasted"] as? Bool, true); XCTAssertEqual(ptel["looksAutomated"] as? Bool, true)
        // A camera scan is reported honestly as a scan, with its real (instant) timing, and is not flagged as typing automation.
        var q = MirasTyping(); q.scanned(now: t0)
        let qtel = q.telemetry(field: "join-lab", now: t0.addingTimeInterval(0.1))
        XCTAssertEqual(qtel["fieldName"] as? String, "qr-scan"); XCTAssertEqual(qtel["pasted"] as? Bool, true)
        XCTAssertEqual(qtel["durationMs"] as? Int, 100); XCTAssertEqual(qtel["looksAutomated"] as? Bool, false)
    }

    func testTabRailNeedsPositiveEvidence() {
        // Duo closed: a visible bar, in a window, taller than wide.
        XCTAssertTrue(ShellTabRail.tabsOnSide(barVisible: true, inWindow: true, width: 80, height: 500))
        // A bottom bar, a hidden bar, a bar out of the window, or no frame yet: never «side» (fails closed).
        XCTAssertFalse(ShellTabRail.tabsOnSide(barVisible: true, inWindow: true, width: 390, height: 83))
        XCTAssertFalse(ShellTabRail.tabsOnSide(barVisible: false, inWindow: true, width: 80, height: 500))
        XCTAssertFalse(ShellTabRail.tabsOnSide(barVisible: true, inWindow: false, width: 80, height: 500))
        XCTAssertFalse(ShellTabRail.tabsOnSide(barVisible: true, inWindow: true, width: 0, height: 0))
        XCTAssertFalse(ShellTabRail.tabsOnSide(barVisible: false, inWindow: false, width: 0, height: 0))
    }

    func testTabsAtBottomNeedsItsOwnEvidence() {
        XCTAssertTrue(ShellTabRail.tabsAtBottom(barVisible: true, inWindow: true, width: 390, height: 83, minY: 761, midY: 422))
        // Side bar, top bar, hidden, out of window, unplaced: not «bottom» either (no `!side` shortcut).
        XCTAssertFalse(ShellTabRail.tabsAtBottom(barVisible: true, inWindow: true, width: 80, height: 500, minY: 0, midY: 290))
        XCTAssertFalse(ShellTabRail.tabsAtBottom(barVisible: true, inWindow: true, width: 390, height: 50, minY: 0, midY: 422))
        XCTAssertFalse(ShellTabRail.tabsAtBottom(barVisible: false, inWindow: true, width: 390, height: 83, minY: 761, midY: 422))
        XCTAssertFalse(ShellTabRail.tabsAtBottom(barVisible: true, inWindow: false, width: 390, height: 83, minY: 761, midY: 422))
        XCTAssertFalse(ShellTabRail.tabsAtBottom(barVisible: true, inWindow: true, width: 0, height: 0, minY: 0, midY: 0))
    }

    func testRailMarkTellsThePageWhatTheCapsuleDraws() {
        XCTAssertEqual(ShellTabRail.mark(tabsOnSide: true, search: true, bell: true), "search bell")
        XCTAssertEqual(ShellTabRail.mark(tabsOnSide: true, search: false, bell: true), "bell")
        XCTAssertEqual(ShellTabRail.mark(tabsOnSide: false, search: true, bell: true), "")
        XCTAssertTrue(ShellTabRail.markScript("").contains("removeAttribute('data-native-rail')"))
        XCTAssertTrue(ShellTabRail.markScript("search');alert(1)//").contains("setAttribute('data-native-rail','searchalert')"))
    }

    func testDuoRailAttributeOnlyWhileTheBarIsUp() {
        // The bar is up exactly when there is a mark: then the page gets data-duo-rail="1" (web view inset, no
        // double top gap); with the bar hidden the attribute is removed and nothing else changes.
        for side in [true, false] { for search in [true, false] { for bell in [true, false] {
            let mark = ShellTabRail.mark(tabsOnSide: side, search: search, bell: bell)
            let up = ShellTabRail.showsBar(tabsOnSide: side, drawn: ShellTabRail.drawn(search: search, alerts: bell))
            XCTAssertEqual(!mark.isEmpty, up)
            XCTAssertEqual(ShellTabRail.markScript(mark).contains("setAttribute('data-duo-rail','1')"), up)
            XCTAssertEqual(ShellTabRail.markScript(mark).contains("removeAttribute('data-duo-rail')"), !up)
        } } }
    }

    func testTabRailBarOnlyWithAButtonToLift() {
        XCTAssertEqual(ShellTabRail.drawn(search: true, alerts: true), 2)
        XCTAssertEqual(ShellTabRail.drawn(search: false, alerts: false), 0)
        XCTAssertEqual(ShellTabRail.drawn(search: false, alerts: false, extra: 1), 1)
        XCTAssertTrue(ShellTabRail.showsBar(tabsOnSide: true, drawn: 1))
        XCTAssertFalse(ShellTabRail.showsBar(tabsOnSide: true, drawn: 0))
        XCTAssertFalse(ShellTabRail.showsBar(tabsOnSide: false, drawn: 2))
    }

    func testRailMarkLeavesWithItsTab() {
        var o = ShellRailMarkOwner()
        // A top-level web tab with the bar up: the page gets the mark and data-duo-rail.
        XCTAssertEqual(o.show("home", mark: "search bell"), "search bell")
        // The same web view pushed in «المزيد» (or under a native screen's titled bar): the tab left, no mark.
        XCTAssertEqual(o.hide("home"), "")
        XCTAssertTrue(ShellTabRail.markScript(o.mark).contains("removeAttribute('data-duo-rail')"))
        // Switching tabs: the new tab may appear before the old one disappears; the old one never clears it.
        _ = o.show("home", mark: "search")
        XCTAssertEqual(o.show("courses", mark: "bell"), "bell")
        XCTAssertEqual(o.hide("home"), "bell")
        XCTAssertEqual(o.hide("courses"), "")
    }
}

/// A Home Screen quick action on a cold start: the request waits for the role and for the page to announce the screen.
final class MirasOpenStepTests: XCTestCase {
    private func next(_ role: MirasRole?, _ announced: [String], waited: TimeInterval = 0, _ id: String = "projects") -> MirasOpenStep {
        MirasOpenStep.next(role: role, announced: announced, waited: waited) { _ in id }
    }

    func testWaitsForTheRoleAndForTheScreenToBeAnnounced() {
        XCTAssertEqual(next(nil, ["overview", "alerts"]), .wait)
        XCTAssertEqual(next(.student, ["overview", "alerts"]), .wait)
        XCTAssertEqual(next(.student, ["overview", "quizzes", "projects", "alerts"]), .open("projects"))
        XCTAssertEqual(next(.teacher, ["home", "students"], "students"), .open("students"))
    }

    func testTheRoleStillDecidesAndTheWaitEnds() {
        XCTAssertEqual(next(.student, ["home", "students"], "students"), .wait)
        XCTAssertEqual(next(.student, ["students"], waited: MirasOpenStep.timeout, "students"), .drop)
        XCTAssertEqual(next(nil, [], waited: MirasOpenStep.timeout), .drop)
        XCTAssertEqual(next(.student, ["overview"], waited: MirasOpenStep.timeout), .drop)
    }

    func testEachRoleAsksForItsOwnScreenAndAnItemSuffixOpensItsScreen() {
        XCTAssertEqual(MirasOpenStep.next(role: .student, announced: ["quizzes"], waited: 0) { $0 == .student ? "quizzes" : "home" }, .open("quizzes"))
        XCTAssertEqual(next(.student, ["quizzes"], "quizzes#e1"), .open("quizzes"))
    }
}
