import XCTest
@testable import MirasLogic

private func row(_ json: String) -> MRow { try! JSONDecoder().decode(MRow.self, from: Data(json.utf8)) }

/// The Apple Watch's reading of Miras: kinds, times and counts only; never a person, a course, a title, a question, an answer, a mark,
/// a grade, a note or money. These tests run the very files that ship (the shared wire, rules and words, and the iPhone's builder).
final class MirasWatchTests: XCTestCase {
    private let iso = ISO8601DateFormatter()
    private lazy var now = iso.date(from: "2026-12-12T09:00:00Z")!   // noon in Kuwait
    private func at(_ minutes: Double) -> Date { now.addingTimeInterval(minutes * 60) }
    private func z(_ d: Date) -> String { iso.string(from: d) }

    // MARK: Poisoned fixtures: every one of these must be absent from everything that crosses to, or is drawn on, the wrist

    private let poison = ["اختبار-الميراث-السري", "CS-101-SECRET", "سالم-المطيري", "salem@example.com", "ملاحظة-المعلم-السرية", "سؤال-سري-١", "جواب-سري-٢",
                          "فتوى-سرية", "الورثة-الأخوة", "نصيب-الزوجة", "٩٧٫٥", "97.5", "12345 د.ك", "KWD", "token-abc", "cookie-xyz", "شعبة-أ-السرية"]

    private func poisonedState(examOpen: Date, examClose: Date, projectDue: Date, handedProject: Bool = false) -> MRow {
        let secrets = """
        "title":"اختبار-الميراث-السري","courseCode":"CS-101-SECRET","courseName":"شعبة-أ-السرية","teacherName":"سالم-المطيري","teacherEmail":"salem@example.com",
        "questions":[{"text":"سؤال-سري-١","answer":"جواب-سري-٢","topic":"فتوى-سرية"}],"description":"الورثة-الأخوة نصيب-الزوجة 12345 د.ك KWD"
        """
        let subs = handedProject
            ? #",{"kind":"project","activityId":"p1","status":"تم التسليم","submittedAt":"\#(z(at(-2)))","grade":"٩٧٫٥","score":97.5,"feedback":"ملاحظة-المعلم-السرية","token":"token-abc"}"#
            : ""
        return row(#"""
        {"enrollments":[{"courseCode":"CS-101-SECRET","token":"cookie-xyz"}],
         "exams":[{"id":"e1","open":"\#(z(examOpen))","close":"\#(z(examClose))",\#(secrets)}],
         "projects":[{"id":"p1","dueDate":"\#(z(projectDue))",\#(secrets)}],
         "submissions":[{"kind":"exam","activityId":"zz","status":"تم التسليم","submittedAt":"2026-12-01T09:00:00.000Z","grade":"٩٧٫٥","feedback":"ملاحظة-المعلم-السرية"}\#(subs)]}
        """#)
    }

    private func poisonedWorkspace(requests: Int) -> MirasWorkspace {
        let reqs = (0..<requests).map { _ in #"{"status":"new","studentName":"سالم-المطيري","email":"salem@example.com","message":"فتوى-سرية الورثة-الأخوة"}"# }.joined(separator: ",")
        let json = #"""
        {"exams":[{"id":"t1","open":"\#(z(at(-10)))","close":"\#(z(at(50)))","title":"اختبار-الميراث-السري","courseCode":"CS-101-SECRET"},
                  {"id":"t2","open":"\#(z(at(60 * 30)))","close":"\#(z(at(60 * 31)))","title":"اختبار-الميراث-السري"}],
         "requests":[\#(reqs)],"students":[{"name":"سالم-المطيري","email":"salem@example.com","grade":"٩٧٫٥"}],"teacherEmail":"salem@example.com","totalRegistered":30}
        """#
        return try! JSONDecoder().decode(MirasWorkspace.self, from: Data(json.utf8))
    }

    private func wire(_ r: MirasWristReading, readAt: Date? = nil) -> WatchSnapshot {
        MirasWristWire.snapshot(r, readAt: readAt ?? now, sentAt: now, zone: MirasWristReading.kuwait)
    }

    private func assertClean(_ text: String, _ what: String, file: StaticString = #filePath, line: UInt = #line) {
        for p in poison { XCTAssertFalse(text.contains(p), "«\(p)» leaked into \(what)", file: file, line: line) }
    }

    private func everyReading() -> [(String, MirasWristReading)] {
        let state = poisonedState(examOpen: at(40), examClose: at(100), projectDue: at(300), handedProject: false)
        let teacher = MirasWristReading.teacher(role: "teacher", account: "salem@example.com", workspace: poisonedWorkspace(requests: 4), waiting: 12,
                                                counts: MirasWristServerCounts(sitting: 22, flagged: 2, late: 3, handedIn: 18, roster: 30), now: now)
        return [("student", MirasWristReading.student(state: state, account: "salem@example.com", now: now)),
                ("teacher", teacher),
                ("supervisor", MirasWristReading.teacher(role: "admin", account: "salem@example.com", workspace: poisonedWorkspace(requests: 4), waiting: 9, counts: nil, now: now)),
                ("sample.student", .sample(.student, now: now)), ("sample.teacher", .sample(.teacher, now: now)), ("sample.supervisor", .sample(.supervisor, now: now))]
    }

    func testNothingPoisonedReachesTheWireTheDecodedReadingOrAnyFace() throws {
        for (name, r) in everyReading() {
            let s = wire(r)
            let json = String(decoding: try JSONEncoder().encode(s), as: UTF8.self)
            assertClean(json, "\(name) wire")
            assertClean(String(describing: MirasWristWire.reading(from: s) as Any), "\(name) decoded reading")
            XCTAssertTrue(s.items.allSatisfy { $0.title.isEmpty && $0.place.isEmpty }, "\(name): no title and no place ride the wire")
            XCTAssertTrue(s.items.allSatisfy { $0.code.isEmpty || ($0.code.first.map { "lfr".contains($0) } ?? false) }, "\(name): codes are only «l12»-style counts")
            for arabic in [true, false] {
                let text = MirasWatchText(arabic: arabic)
                for minutes in [0.0, 30, 120, 600, 3000] {
                    let m = MirasWristModel.make(s, now: at(minutes))
                    let f = MirasWristFace.make(m, now: at(minutes), text: text)
                    assertClean([f.big, f.line, f.detail, f.symbol].joined(separator: "|"), "\(name) face +\(minutes)")
                }
            }
        }
    }

    func testTheBuilderOnlyReadsTheStateItNeeds() throws {
        // A row whose every secret is in a field the builder must not read: the reading is the same with or without them.
        let a = MirasWristReading.student(state: poisonedState(examOpen: at(40), examClose: at(100), projectDue: at(300)), account: "a", now: now)
        let plain = row(#"""
        {"enrollments":[{"courseCode":"X"}],"exams":[{"id":"e1","courseCode":"X","open":"\#(z(at(40)))","close":"\#(z(at(100)))"}],
         "projects":[{"id":"p1","courseCode":"X","dueDate":"\#(z(at(300)))"}],"submissions":[]}
        """#)
        XCTAssertEqual(a, MirasWristReading.student(state: plain, account: "a", now: now))
    }

    // MARK: The wire

    func testEveryRoleRoundTripsAndCountsThatAreNotKnownStayUnknown() throws {
        let s = MirasWristReading.Student(due: [.init(kind: .exam, opens: at(40), end: at(100)), .init(kind: .project, opens: nil, end: at(300))],
                                           returnedUntil: at(200), sitting: nil, doneKind: .project, doneAt: at(-3))
        var r = MirasWristReading(role: .student, event: "ab12")
        r.student = s
        XCTAssertEqual(MirasWristWire.reading(from: wire(r)), r)
        var t = MirasWristReading(role: .teacher, event: "ab12")
        t.teacher = .init(grading: 12, late: 3, exam: .init(opens: nil, end: at(50), sitting: 22, flagged: 2), handedIn: 18, roster: 30)
        XCTAssertEqual(MirasWristWire.reading(from: wire(t)), t)
        t.teacher = .init(grading: 0, late: nil, exam: .init(opens: at(30), end: at(90), sitting: nil, flagged: nil), handedIn: nil, roster: nil)
        let back = try XCTUnwrap(MirasWristWire.reading(from: wire(t)))
        XCTAssertEqual(back, t)
        XCTAssertNil(back.teacher?.late, "an unknown count is not a zero")
        XCTAssertNil(back.teacher?.exam?.sitting)
        var a = MirasWristReading(role: .supervisor, event: "ab12")
        a.supervisor = .init(requests: 7)
        XCTAssertEqual(MirasWristWire.reading(from: wire(a)), a)
        XCTAssertEqual(MirasWristWire.reading(from: wire(MirasWristReading(role: .phone, event: "x")))?.role, .phone)
    }

    func testTheWireIsDeterministicSmallAndAnotherRoleIsNotReadAsOurs() throws {
        let r = everyReading()[0].1
        let first = try XCTUnwrap(wire(r).encoded())
        let second = try XCTUnwrap(wire(r).encoded())
        XCTAssertEqual(first, second)
        XCTAssertLessThanOrEqual(wire(r).items.count, MirasWristWire.limit)
        XCTAssertEqual(MirasWristRole.of("student"), .student)
        XCTAssertEqual(MirasWristRole.of("teacher"), .teacher)
        XCTAssertEqual(MirasWristRole.of("admin"), .supervisor)
        for other in ["parent", "guest", "", "owner"] { XCTAssertEqual(MirasWristRole.of(other), .phone, other) }
        var out = wire(r)
        out.status = .signedOut
        XCTAssertNil(MirasWristWire.reading(from: out))
    }

    func testTheHandoffRoutesAreSafeAndNameTheKitsActivityType() {
        for (route, destination) in MirasWristWire.routes {
            XCTAssertEqual(WatchHandoff.route(route), route, "\(route) passes the kit's route rule")
            XCTAssertEqual(MirasWristWire.destination(forRoute: route), destination)
        }
        XCTAssertNil(MirasWristWire.destination(forRoute: "../admin"))
        XCTAssertNil(MirasWristWire.destination(forRoute: "approve"))
        XCTAssertEqual(MirasWristWire.handoffType(bundleID: "com.dralfailakawi.miras"), WatchHandoff.activityType(bundleID: "com.dralfailakawi.miras"))
        XCTAssertEqual(MirasWristWire.routeKey, WatchHandoff.routeKey)
        let r = everyReading()[0].1
        XCTAssertEqual(MirasWristWire.route(for: .student, reading: r), "quizzes", "the nearest is the exam")
        XCTAssertEqual(MirasWristWire.route(for: .teacher), "submissions")
        XCTAssertEqual(MirasWristWire.route(for: .supervisor), "home")
    }

    // MARK: The iPhone's builder

    func testAStudentsDeadlinesAreSortedCappedAndOnlyKindsAndTimes() throws {
        let projects = (1...5).map { #"{"id":"p\#($0)","courseCode":"A","dueDate":"\#(z(at(Double($0) * 100)))"}"# }.joined(separator: ",")
        let state = row(#"{"enrollments":[{"courseCode":"A"}],"exams":[{"id":"e1","courseCode":"A","open":"\#(z(at(40)))","close":"\#(z(at(90)))"}],"projects":[\#(projects)],"submissions":[]}"#)
        let r = MirasWristReading.student(state: state, account: "a", now: now)
        let due = try XCTUnwrap(r.student?.due)
        XCTAssertEqual(due.count, 3, "at most three")
        XCTAssertEqual(due.map(\.kind), [.exam, .project, .project])
        XCTAssertEqual(due[0].opens, at(40), "an exam not yet open keeps its opening")
        XCTAssertNil(due[1].opens)
        XCTAssertEqual(due.map(\.end), due.map(\.end).sorted())
    }

    func testAnExamAlreadyOpenCountsDownToItsCloseAndAnExamBeingSatIsTheOnlyThing() throws {
        let open = poisonedState(examOpen: at(-10), examClose: at(50), projectDue: at(300))
        let r = MirasWristReading.student(state: open, account: "a", now: now)
        XCTAssertNil(r.student?.due.first?.opens)
        XCTAssertNil(r.student?.sitting)
        let sitting = row(#"""
        {"enrollments":[{"courseCode":"A"}],"exams":[{"id":"e1","courseCode":"A","open":"\#(z(at(-10)))","close":"\#(z(at(50)))"}],
         "projects":[],"submissions":[{"kind":"exam","activityId":"e1","status":"دخل الاختبار - قيد الحل الآن"}]}
        """#)
        let s = MirasWristReading.student(state: sitting, account: "a", now: now)
        XCTAssertEqual(s.student?.sitting, at(50))
        XCTAssertEqual(s.student?.due, [], "the exam being sat is not also a deadline")
        let face = MirasWristFace.make(MirasWristModel.make(wire(s), now: now), now: now, text: MirasWatchText(arabic: true))
        XCTAssertEqual(face.line, "اختبار جارٍ")
        XCTAssertEqual(face.big, "50د")
    }

    func testHandedInWorkLeavesTheListAndSaysDoneForAQuarterHour() throws {
        let state = poisonedState(examOpen: at(500), examClose: at(560), projectDue: at(300), handedProject: true)
        let r = MirasWristReading.student(state: state, account: "a", now: now)
        XCTAssertEqual(r.student?.due.map(\.kind), [.exam], "the handed-in project is not a deadline")
        XCTAssertEqual(r.student?.doneKind, .project)
        let later = MirasWristReading.student(state: state, account: "a", now: at(20))
        XCTAssertNil(later.student?.doneKind, "«handed in» fades after a quarter of an hour")
    }

    func testAReturnedProjectShowsTheResubmissionWindow() throws {
        let state = row(#"""
        {"enrollments":[{"courseCode":"A"}],"exams":[],"projects":[{"id":"p1","courseCode":"A","dueDate":"\#(z(at(-300)))"}],
         "submissions":[{"kind":"project","activityId":"p1","status":"معاد للطالب","updatedAt":"\#(z(at(-20)))","returnExceptionUntil":"\#(z(at(180)))","feedback":"ملاحظة-المعلم-السرية"}]}
        """#)
        let r = MirasWristReading.student(state: state, account: "a", now: now)
        XCTAssertEqual(r.student?.returnedUntil, at(180))
        let face = MirasWristFace.make(MirasWristModel.make(wire(r), now: now), now: now, text: MirasWatchText(arabic: true))
        XCTAssertEqual(face.line, "أُرجع لك")
        XCTAssertEqual(face.detail, "أعد التسليم خلال 3 ساعات")
    }

    func testDemoAndDeletedOrClosedCoursesNeverReachTheWrist() throws {
        let closed = row(#"{"enrollments":[{"courseCode":"A","isSuspended":true}],"exams":[{"id":"e1","courseCode":"A","open":"\#(z(at(40)))","close":"\#(z(at(90)))"}],"projects":[],"submissions":[]}"#)
        XCTAssertEqual(MirasWristReading.student(state: closed, account: "a", now: now).student?.due, [])
        let deleted = row(#"{"enrollments":[{"courseCode":"A"}],"exams":[{"id":"e1","courseCode":"A","deleted":true,"open":"\#(z(at(40)))","close":"\#(z(at(90)))"}],"projects":[],"submissions":[]}"#)
        XCTAssertEqual(MirasWristReading.student(state: deleted, account: "a", now: now).student?.due, [])
    }

    func testATeachersCountsAreTheScreensOwnAndTheServersAreOptional() throws {
        let ws = poisonedWorkspace(requests: 4)
        let t = MirasWristReading.teacher(role: "teacher", account: "a", workspace: ws, waiting: 12, counts: nil, now: now)
        XCTAssertEqual(t.role, .teacher)
        XCTAssertEqual(t.teacher?.grading, 12)
        XCTAssertNil(t.teacher?.late)
        let exam = try XCTUnwrap(t.teacher?.exam)
        XCTAssertNil(exam.opens, "the exam running now")
        XCTAssertEqual(exam.end, at(50))
        XCTAssertNil(exam.sitting, "no server count yet")
        let counted = MirasWristReading.teacher(role: "teacher", account: "a", workspace: ws, waiting: 12,
                                                counts: MirasWristServerCounts(sitting: 22, flagged: 2, late: 3, handedIn: 18, roster: 30), now: now)
        XCTAssertEqual(counted.teacher?.exam?.sitting, 22)
        XCTAssertEqual(counted.teacher?.exam?.flagged, 2)
        XCTAssertEqual(counted.teacher?.handedIn, 18)
        // The exam 30 hours away is beyond the half-day horizon.
        XCTAssertNil(MirasWristReading.nextExam([row(#"{"id":"x","open":"\#(z(at(1800)))","close":"\#(z(at(1860)))"}"#)], counts: nil, now: now))
        XCTAssertEqual(MirasWristReading.nextExam([row(#"{"id":"x","open":"\#(z(at(120)))","close":"\#(z(at(180)))"}"#)], counts: nil, now: now)?.opens, at(120))
        let admin = MirasWristReading.teacher(role: "admin", account: "a", workspace: ws, waiting: 99, counts: nil, now: now)
        XCTAssertEqual(admin.role, .supervisor)
        XCTAssertEqual(admin.supervisor?.requests, 4)
        XCTAssertNil(admin.teacher)
        XCTAssertEqual(MirasWristReading.teacher(role: "parent", account: "a", workspace: ws, waiting: 1, counts: nil, now: now).role, .phone)
    }

    func testTheServersMomentsGiveOnlyCounts() {
        let ms = [MirasLiveMoment(key: "exam:e1", kind: "exam", start: nil, end: at(50), showFrom: at(-5), doneAt: nil, n: 22, of: 30, m: 2),
                  MirasLiveMoment(key: "grading", kind: "grading", start: nil, end: at(500), showFrom: at(-5), doneAt: nil, n: 12, m: 3),
                  MirasLiveMoment(key: "handins:p1", kind: "handins", start: nil, end: at(500), showFrom: at(-5), doneAt: nil, n: 18, of: 30)]
        let c = MirasWristServerCounts.from(ms)
        XCTAssertEqual(c, MirasWristServerCounts(sitting: 22, flagged: 2, late: 3, handedIn: 18, roster: 30))
        XCTAssertEqual(MirasWristServerCounts.from([]), MirasWristServerCounts())
    }

    // MARK: States and age

    func testTheSevenStatesAndTheAgeOfAReading() throws {
        let r = everyReading()[0].1
        XCTAssertEqual(MirasWristModel.make(nil, now: now).kind, .waiting)
        XCTAssertEqual(MirasWristModel.make(WatchSnapshot.outgoing(reading: nil, forgotten: true, at: now, zone: MirasWristReading.kuwait), now: now).kind, .signedOut)
        XCTAssertEqual(MirasWristModel.make(wire(MirasWristReading(role: .phone, event: "x")), now: now).kind, .openOnPhone)
        XCTAssertEqual(MirasWristModel.make(wire(r), now: now).level, .fresh)
        XCTAssertEqual(MirasWristModel.make(wire(r), now: at(60)).level, .aging)
        XCTAssertEqual(MirasWristModel.make(wire(r), now: at(6 * 60 + 10)).level, .dim)
        XCTAssertTrue(MirasWristModel.make(wire(r), now: at(6 * 60 + 10)).dimmed)
        XCTAssertEqual(MirasWristModel.make(wire(r), now: at(8 * 60)).kind, .stale)
        var sitting = MirasWristReading(role: .student, event: "x")
        sitting.student = .init(due: [], sitting: at(60))
        XCTAssertEqual(MirasWristModel.make(wire(sitting), now: at(80)).level, .dim, "an exam being sat is trusted for an hour only")
        let old = MirasWristModel.make(wire(r), now: at(8 * 60))
        XCTAssertNotNil(old.updatedLine(now: at(8 * 60), text: MirasWatchText(arabic: true)))
        // A role with no screen of its own, or a role whose facts are missing, never shows content.
        var empty = wire(r)
        empty.items = []
        XCTAssertEqual(MirasWristModel.make(empty, now: now).kind, .content, "a student with nothing due is a calm, true state")
    }

    // MARK: Faces and words

    private func face(_ r: MirasWristReading, at minutes: Double = 0, arabic: Bool = true, readAt: Date? = nil) -> MirasWristFace {
        let d = at(minutes)
        return MirasWristFace.make(MirasWristModel.make(wire(r, readAt: readAt), now: d), now: d, text: MirasWatchText(arabic: arabic))
    }

    func testTheStudentsFaceSaysAKindAndHowLongNeverWhich() {
        var r = MirasWristReading(role: .student, event: "x")
        r.student = .init(due: [.init(kind: .project, opens: nil, end: at(300))])
        XCTAssertEqual(face(r).line, "مشروع · 5 ساعات")
        XCTAssertEqual(face(r).big, "5س")
        XCTAssertEqual(face(r, arabic: false).line, "Project · 5 h")
        r.student = .init(due: [.init(kind: .exam, opens: at(40), end: at(100))])
        XCTAssertEqual(face(r).line, "اختبار · يُفتح بعد 40 دقيقة")
        XCTAssertEqual(face(r, arabic: false).line, "Exam · opens in 40 min")
        XCTAssertEqual(face(r, at: 45).line, "اختبار · 55 دقيقة", "after it opens it counts to its close")
        XCTAssertEqual(face(r, at: 110).line, "انتهى الوقت")
        XCTAssertEqual(face(r, at: 130).line, "لا مواعيد قريبة", "a quarter of an hour after the close it is gone")
        r.student = .init(due: [.init(kind: .project, opens: nil, end: at(-5))])
        XCTAssertEqual(face(r, at: 1).tone, .call)
        r.student = .init(due: [], doneKind: .exam, doneAt: now)
        XCTAssertEqual(face(r).line, "تم التسليم")
        XCTAssertEqual(face(r).symbol, "checkmark.circle.fill")
        XCTAssertEqual(face(r, at: 14).line, "تم التسليم")
        XCTAssertEqual(face(r, at: 20).line, "لا مواعيد قريبة")
    }

    func testTheTeachersAndTheAdministratorsFaces() {
        var t = MirasWristReading(role: .teacher, event: "x")
        t.teacher = .init(grading: 12, late: 3, exam: nil, handedIn: nil, roster: nil)
        XCTAssertEqual(face(t).line, "ينتظر التصحيح: 12")
        XCTAssertEqual(face(t).detail, "3 متأخرة")
        XCTAssertEqual(face(t, arabic: false).line, "12 to mark")
        t.teacher = .init(grading: 0, late: nil, exam: nil, handedIn: nil, roster: nil)
        XCTAssertEqual(face(t).line, "لا شيء بانتظارك")
        t.teacher = .init(grading: 120, late: nil, exam: nil, handedIn: nil, roster: nil)
        XCTAssertEqual(face(t).big, "99+", "a big count is capped")
        var a = MirasWristReading(role: .supervisor, event: "x")
        a.supervisor = .init(requests: 3)
        XCTAssertEqual(face(a).line, "طلبات منتظرة: 3")
        XCTAssertEqual(face(a, arabic: false).line, "3 requests waiting")
    }

    func testEveryStringTheWristCanSay() throws {
        var all: [String] = []
        for arabic in [true, false] {
            let t = MirasWatchText(arabic: arabic)
            all += [t.appName, t.waiting, t.waitingDetail, t.signedOut, t.stale, t.staleDetail, t.openOnPhone, t.openOnPhoneDetail, t.openPhoneShort, t.openToRefresh, t.handoff,
                    t.nothingSoon, t.nothingShort, t.myDeadlines, t.timeIsOver, t.openNow, t.sitting, t.timeLeft, t.returned, t.handedIn, t.examRunning, t.nothingWaiting, t.requestsTitle,
                    t.faceName, t.faceDescription, t.stackName, t.stackDescription, t.actionTitle, t.actionDescription]
            for k in [MirasWristKind.exam, .project, .extended] {
                all += [t.kindName(k), t.dueLine(k, remaining: 5 * 3600), t.dueLine(k, remaining: 3 * 86_400), t.dueLine(k, remaining: 20 * 60), t.opensLine(k, until: 40 * 60)]
            }
            for n in [1, 2, 3, 10, 11, 12, 120] { all += [t.gradingLine(n), t.lateLine(n), t.sittingLine(n), t.alertsLine(n), t.requestsLine(n)] }
            all += [t.returnedLine(remaining: 3 * 3600), t.handedInLine(18, of: 30), t.handedInLine(5, of: 0), t.examOpensAt("14:30"), t.examClosesAt("14:30"),
                    t.compact(5 * 3600), t.compact(20 * 60), t.compact(3 * 86_400)]
        }
        XCTAssertTrue(all.allSatisfy { !$0.isEmpty })
        let banned = try NSRegularExpression(pattern: #"(?i)\b(kwd|usd|price|payment|invoice|grade|score|rank|inherit|heir|share|fatwa)\b|د\.ك|دينار|درجة|درجات|الترتيب|ميراث|الورثة|نصيب|فتوى|فتاوى|ترتيب|مبلغ"#)
        for s in all { XCTAssertNil(banned.firstMatch(in: s, range: NSRange(location: 0, length: (s as NSString).length)), "«\(s)» says something the wrist must not") }
        // The wrist never tells a person to act on it: its only verb is «open on the iPhone».
        for s in all { for verb in ["سلّم الآن", "اعتمد", "ادفع", "صحّح", "Submit", "Approve", "Pay", "Grade"] { XCTAssertFalse(s.contains(verb), s) } }
        if let path = ProcessInfo.processInfo.environment["MIRAS_WRIST_DUMP"] {
            try Array(Set(all)).sorted().joined(separator: "\n").write(toFile: path, atomically: true, encoding: .utf8)
        }
    }

    // MARK: Smart Stack

    func testTheSmartStackWantsTheCardOnlyWhenSomethingIsNearOrWaiting() {
        var r = MirasWristReading(role: .student, event: "x")
        r.student = .init(due: [.init(kind: .project, opens: nil, end: at(300))])
        let s = wire(r)
        XCTAssertEqual(MirasWristRelevance.weight(s, at: now), 0, "five hours away: not yet")
        XCTAssertEqual(MirasWristRelevance.weight(s, at: at(150)), 0.6)
        XCTAssertEqual(MirasWristRelevance.weight(s, at: at(250)), 0.9)
        r.student = .init(due: [], sitting: at(60))
        XCTAssertEqual(MirasWristRelevance.weight(wire(r), at: now), 1)
        var t = MirasWristReading(role: .teacher, event: "x")
        t.teacher = .init(grading: 4, late: nil, exam: nil, handedIn: nil, roster: nil)
        XCTAssertEqual(MirasWristRelevance.weight(wire(t), at: now), 0.3)
        t.teacher = .init(grading: 0, late: nil, exam: nil, handedIn: nil, roster: nil)
        XCTAssertEqual(MirasWristRelevance.weight(wire(t), at: now), 0)
        XCTAssertEqual(MirasWristRelevance.weight(wire(r), at: at(500)), 0, "an old reading is not raised")
        let dates = MirasWristRelevance.timelineDates(s, from: now)
        XCTAssertEqual(dates.first, now)
        XCTAssertEqual(dates, dates.sorted())
        XCTAssertTrue(dates.count <= 60)
        let spans = MirasWristRelevance.spans(s, from: now)
        XCTAssertFalse(spans.isEmpty)
        XCTAssertTrue(spans.allSatisfy { $0.end > $0.start })
        XCTAssertTrue(MirasWristRelevance.spans(wire(MirasWristReading(role: .phone, event: "x")), from: now).isEmpty)
    }

    // MARK: Haptics: three kinds, one tap per event, only at the decisive moment

    private func studentSnap(_ s: MirasWristReading.Student, readAt: Date? = nil) -> WatchSnapshot {
        var r = MirasWristReading(role: .student, event: "acct")
        r.student = s
        return wire(r, readAt: readAt)
    }

    func testTheExamOpeningIsTheOneCallAndItTapsOnce() throws {
        let s = studentSnap(.init(due: [.init(kind: .exam, opens: at(40), end: at(100))]))
        XCTAssertNil(MirasWristHaptics.due(s, now: at(39)))
        let tap = try XCTUnwrap(MirasWristHaptics.due(s, now: at(40.5)))
        XCTAssertEqual(tap.kind, .call)
        XCTAssertEqual(tap, MirasWristHaptics.due(s, now: at(41)), "the same event id every time, so the ledger drops a repeat")
        XCTAssertNil(MirasWristHaptics.due(s, now: at(45)), "a moment that passed is not tapped late")
        var ledger = WatchHapticLedger()
        XCTAssertEqual(WatchHapticPolicy.take(eventID: tap.eventID, at: at(40.5), zone: MirasWristReading.kuwait, ledger: &ledger), .play)
        XCTAssertEqual(WatchHapticPolicy.take(eventID: tap.eventID, at: at(41), zone: MirasWristReading.kuwait, ledger: &ledger), .alreadyPlayed)
        XCTAssertEqual(MirasWristHaptics.nextDue(s, after: now), at(40))
    }

    func testQuietHoursSilenceEvenTheCall() throws {
        let night = iso.date(from: "2026-12-12T19:30:00Z")!   // 22:30 in Kuwait
        let s = studentSnap(.init(due: [.init(kind: .exam, opens: night, end: night.addingTimeInterval(3600))]), readAt: night.addingTimeInterval(-600))
        let tap = try XCTUnwrap(MirasWristHaptics.due(s, now: night.addingTimeInterval(20)))
        var ledger = WatchHapticLedger()
        XCTAssertEqual(WatchHapticPolicy.take(eventID: tap.eventID, at: night.addingTimeInterval(20), zone: MirasWristReading.kuwait, ledger: &ledger), .quiet)
        XCTAssertEqual(WatchHapticPolicy.decide(eventID: tap.eventID, at: now, zone: MirasWristReading.kuwait, ledger: ledger), .play, "the same event in the day would play")
    }

    func testTheHourBeforeAProjectIsAReminderNeverForOneAlreadyInsideItsLastHour() throws {
        let s = studentSnap(.init(due: [.init(kind: .project, opens: nil, end: at(120))]))
        XCTAssertNil(MirasWristHaptics.due(s, now: at(30)))
        XCTAssertEqual(MirasWristHaptics.due(s, now: at(61))?.kind, .reminder)
        XCTAssertNil(MirasWristHaptics.due(s, now: at(80)), "past the reminder's own minutes")
        let inside = studentSnap(.init(due: [.init(kind: .project, opens: nil, end: at(30))]))
        XCTAssertNil(MirasWristHaptics.due(inside, now: at(1)), "already inside its last hour when the reading was made")
        XCTAssertEqual(MirasWristHaptics.nextDue(s, after: now), at(60))
    }

    func testReturnedWorkIsAReminderHandedInIsTheCalmDoneAndAnExamBeingSatTapsNothing() throws {
        let before = studentSnap(.init(due: []))
        let returned = studentSnap(.init(due: [], returnedUntil: at(180)))
        XCTAssertEqual(MirasWristHaptics.onArrival(before: before, after: returned, now: now)?.kind, .reminder)
        XCTAssertNil(MirasWristHaptics.onArrival(before: returned, after: returned, now: now), "already known: no second tap")
        let done = studentSnap(.init(due: [], doneKind: .project, doneAt: at(-1)))
        XCTAssertEqual(MirasWristHaptics.onArrival(before: before, after: done, now: now)?.kind, .done)
        XCTAssertNil(MirasWristHaptics.onArrival(before: nil, after: done, now: now), "a first look is shown, not tapped")
        let sitting = studentSnap(.init(due: [], returnedUntil: at(180), sitting: at(50)))
        XCTAssertNil(MirasWristHaptics.onArrival(before: before, after: sitting, now: now), "nothing taps while an exam is being sat")
        XCTAssertNil(MirasWristHaptics.due(studentSnap(.init(due: [.init(kind: .exam, opens: at(-0.2), end: at(60))], sitting: at(60))), now: now), "nor does the call")
        var other = MirasWristReading(role: .student, event: "someone-else")
        other.student = .init(due: [], returnedUntil: at(180))
        XCTAssertNil(MirasWristHaptics.onArrival(before: before, after: wire(other), now: now), "another account is shown, not tapped")
    }

    func testATeachersTapsAreTheFlaggedRiseAndTheExamClose() throws {
        func snap(_ flagged: Int?) -> WatchSnapshot {
            var t = MirasWristReading(role: .teacher, event: "acct")
            t.teacher = .init(grading: 5, late: nil, exam: .init(opens: nil, end: at(50), sitting: 22, flagged: flagged), handedIn: nil, roster: nil)
            return wire(t)
        }
        XCTAssertEqual(MirasWristHaptics.onArrival(before: snap(1), after: snap(3), now: now)?.kind, .reminder)
        XCTAssertNil(MirasWristHaptics.onArrival(before: snap(3), after: snap(3), now: now))
        XCTAssertNil(MirasWristHaptics.onArrival(before: snap(3), after: snap(1), now: now), "a fall is silent")
        XCTAssertNil(MirasWristHaptics.onArrival(before: snap(nil), after: snap(2), now: now), "no earlier count to compare with")
        XCTAssertEqual(MirasWristHaptics.due(snap(1), now: at(50.5))?.kind, .reminder, "the close of the teacher's own exam")
        XCTAssertNil(MirasWristHaptics.due(snap(1), now: at(40)))
        // No call anywhere but the student's exam opening.
        var admin = MirasWristReading(role: .supervisor, event: "acct")
        admin.supervisor = .init(requests: 2)
        var admin2 = admin
        admin2.supervisor = .init(requests: 9)
        XCTAssertNil(MirasWristHaptics.onArrival(before: wire(admin), after: wire(admin2), now: now))
        XCTAssertNil(MirasWristHaptics.due(wire(admin2), now: now))
        XCTAssertNil(MirasWristHaptics.due(snap(1), now: at(50.5 + 60 * 24)))
    }

    func testAStaleReadingNeverTaps() {
        let old = studentSnap(.init(due: [.init(kind: .exam, opens: at(40), end: at(100))]), readAt: at(-60 * 10))
        XCTAssertNil(MirasWristHaptics.due(old, now: at(40.5)), "a reading beyond its trust and grace says nothing")
    }
}
