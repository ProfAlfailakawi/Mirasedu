import XCTest
@testable import MirasLogic

private func row(_ json: String) -> MRow { try! JSONDecoder().decode(MRow.self, from: Data(json.utf8)) }

/// The exam / project Live Activity's rules on the phone: the same moments, windows and words as the server
/// (src/server/live/miras-live.ts) and Android (MirasLiveLogic). Nothing identifying ever reaches the card.
final class MirasLiveBuildTests: XCTestCase {
    private let now = ISO8601DateFormatter().date(from: "2026-12-11T09:00:00Z")!
    private let secret = "اختبار نهائي سري"

    private func exam(_ id: String = "e1", open: String = "2026-12-11T09:30:00.000Z", close: String = "2026-12-11T10:30:00.000Z") -> MRow {
        row(#"{"id":"\#(id)","title":"\#(secret)","courseCode":"CS-101-secret","open":"\#(open)","close":"\#(close)"}"#)
    }
    private func project(_ extra: String = "") -> MRow {
        row(#"{"id":"p1","title":"\#(secret)","courseCode":"CS-101-secret","dueDate":"2026-12-11T13:00:00.000Z"\#(extra)}"#)
    }
    private func sub(_ kind: String = "exam", status: String = "تم التسليم", at: String = "2026-12-11T09:40:00.000Z") -> MRow {
        row(#"{"kind":"\#(kind)","activityId":"\#(kind == "exam" ? "e1" : "p1")","status":"\#(status)","updatedAt":"\#(at)"}"#)
    }

    func testABareDateIsAKuwaitDayAndBadDatesAreDropped() {
        let ms = MirasLiveBuild.moments(exams: [exam(open: "2026-12-12", close: "2026-12-12")], projects: [], submissions: [], student: true, now: now)
        XCTAssertEqual(ms.first?.start, ISO8601DateFormatter().date(from: "2026-12-11T21:00:00Z"))
        XCTAssertEqual(ms.first.map { Int($0.end.timeIntervalSince1970 * 1000) }, Int(ISO8601DateFormatter().date(from: "2026-12-12T20:59:59Z")!.timeIntervalSince1970 * 1000) + 999)
        XCTAssertTrue(MirasLiveBuild.moments(exams: [exam(close: "soon"), exam("bad id!", close: "2026-12-12")], projects: [], submissions: [], student: true, now: now).isEmpty)
    }

    func testHandedInIsDoneReturnedIsNotAndOldOnesAreGone() {
        let done = MirasLiveBuild.moments(exams: [exam()], projects: [], submissions: [sub()], student: true, now: now)
        XCTAssertNotNil(done.first?.doneAt)
        XCTAssertNil(MirasLiveBuild.current(done, now: now), "a handed-in exam is not followed")
        let back = MirasLiveBuild.moments(exams: [exam()], projects: [], submissions: [sub(status: "معاد للطالب")], student: true, now: now)
        XCTAssertNil(back.first?.doneAt, "a returned submission does not count")
        let old = MirasLiveBuild.moments(exams: [exam()], projects: [], submissions: [sub(at: "2026-12-11T08:00:00.000Z")], student: true, now: now)
        XCTAssertTrue(old.isEmpty)
        XCTAssertTrue(MirasLiveBuild.moments(exams: [], projects: [project()], submissions: [], student: false, now: now).isEmpty, "a teacher has exam cards only")
        let sitting = MirasLiveBuild.moments(exams: [exam()], projects: [], submissions: [sub(status: "دخل الاختبار - قيد الحل الآن")], student: true, now: now)
        XCTAssertTrue(sitting.isEmpty, "an exam being sat is neither shown nor handed in")
    }

    func testProjectsTakeThePersonsExtension() {
        let p = project(#","closeDate":"2026-12-11T08:00:00.000Z","myExtensionUntil":"2026-12-11T12:00:00.000Z""#)
        let ms = MirasLiveBuild.moments(exams: [], projects: [p], submissions: [], student: true, now: now)
        XCTAssertEqual(ms.first?.end, ISO8601DateFormatter().date(from: "2026-12-11T12:00:00Z"))
    }

    func testAReturnedProjectFollowsTheResubmissionWindowWhileItRuns() {
        func returned(_ extra: String) -> MRow {
            row(#"{"kind":"project","activityId":"p1","status":"معاد للطالب","updatedAt":"2026-12-11T08:00:00.000Z"\#(extra)}"#)
        }
        let closed = row(#"{"id":"p1","dueDate":"2026-12-11T06:00:00.000Z"}"#)
        let running = MirasLiveBuild.moments(exams: [], projects: [closed], submissions: [returned(#","returnExceptionUntil":"2026-12-11T11:00:00.000Z""#)], student: true, now: now)
        XCTAssertEqual(running.first?.end, ISO8601DateFormatter().date(from: "2026-12-11T11:00:00Z"))
        XCTAssertNil(running.first?.doneAt, "a returned submission is not handed in")
        XCTAssertTrue(MirasLiveBuild.moments(exams: [], projects: [closed], submissions: [returned(#","returnExceptionUntil":"2026-12-11T08:00:00.000Z""#)], student: true, now: now).isEmpty, "window over")
        XCTAssertTrue(MirasLiveBuild.moments(exams: [], projects: [closed], submissions: [returned("")], student: true, now: now).isEmpty, "no window")
    }

    func testWindows() {
        let e = MirasLiveBuild.moments(exams: [exam()], projects: [], submissions: [], student: true, now: now)[0]
        XCTAssertEqual(e.showFrom, e.start!.addingTimeInterval(-3600))
        let p = MirasLiveBuild.moments(exams: [], projects: [project()], submissions: [], student: true, now: now)[0]
        XCTAssertEqual(p.showFrom, p.end.addingTimeInterval(-6 * 3600))
        let long = MirasLiveBuild.moments(exams: [exam(open: "2026-12-11T00:00:00.000Z", close: "2026-12-12T00:00:00.000Z")], projects: [], submissions: [], student: true, now: now)[0]
        XCTAssertEqual(long.showFrom, long.end.addingTimeInterval(-7 * 3600), "the window never exceeds seven hours")
    }

    func testTheCardNeverCarriesATitleACourseOrAName() throws {
        let m = MirasLiveBuild.moments(exams: [exam()], projects: [], submissions: [], student: true, now: now)[0]
        let state = MirasLiveBuild.state(m, arabic: true)
        let text = String(decoding: try JSONEncoder().encode(state), as: UTF8.self)
        XCTAssertFalse(text.contains(secret))
        XCTAssertFalse(text.contains("CS-101"))
        XCTAssertEqual(Set(try XCTUnwrap(try JSONSerialization.jsonObject(with: try JSONEncoder().encode(state)) as? [String: Any]).keys),
                       ["kind", "opens", "end", "arabic", "done"].filter { $0 != "opens" || state.opens != nil }.reduce(into: Set<String>()) { $0.insert($1) })
    }

    // MARK: Decisions

    private func moments(_ exams: [MRow] = [], subs: [MRow] = []) -> [MirasLiveMoment] {
        MirasLiveBuild.moments(exams: exams, projects: [], submissions: subs, student: true, now: now)
    }

    func testWantedIsTheCurrentMomentUnlessItWasHiddenForThatMomentOnly() {
        let at = now.addingTimeInterval(40 * 60)
        let ms = moments([exam(), exam("e2", open: "2026-12-11T11:00:00.000Z", close: "2026-12-11T12:00:00.000Z")])
        let plan = MirasLiveDecision.plan(moments: ms, cards: [], hidden: nil, arabic: true, now: at)
        XCTAssertEqual(plan.wanted?.key, "exam:e1")
        let hidden = MirasLiveDecision.plan(moments: ms, cards: [], hidden: ms[0].token, arabic: true, now: at)
        XCTAssertNil(hidden.wanted, "the hidden moment stays hidden")
        let next = MirasLiveDecision.plan(moments: ms, cards: [], hidden: ms[0].token, arabic: true, now: now.addingTimeInterval(125 * 60))
        XCTAssertEqual(next.wanted?.key, "exam:e2", "the next one shows again")
    }

    func testHandedInAndTimeOverFinishTheCardInsteadOfStartingAnother() {
        let at = now.addingTimeInterval(40 * 60)
        let ms = moments([exam()], subs: [sub(at: "2026-12-11T09:39:00.000Z")])
        let card = MirasLiveDecision.Card(id: "a", state: MirasLiveBuild.state(ms[0], arabic: true))
        let plan = MirasLiveDecision.plan(moments: ms, cards: [card], hidden: nil, arabic: true, now: at)
        XCTAssertNil(plan.wanted)
        XCTAssertEqual(plan.finishing.count, 1)
        XCTAssertTrue(plan.finishing[0].final.done)
        XCTAssertEqual(plan.finishing[0].linger, 14 * 60, accuracy: 1)
        let said = MirasLiveDecision.Card(id: "a", state: plan.finishing[0].final)
        XCTAssertTrue(MirasLiveDecision.plan(moments: ms, cards: [said], hidden: nil, arabic: true, now: at).finishing.isEmpty, "left to go by itself")

        let open = moments([exam()])
        let late = MirasLiveDecision.plan(moments: open, cards: [MirasLiveDecision.Card(id: "a", state: MirasLiveBuild.state(open[0], arabic: true))], hidden: nil, arabic: true,
                                          now: now.addingTimeInterval(95 * 60))
        XCTAssertEqual(late.finishing.count, 1)
        XCTAssertFalse(late.finishing[0].final.done)
        XCTAssertEqual(late.finishing[0].linger, 10 * 60, accuracy: 1)
    }

    // MARK: The server's own states decode here

    func testTheServersContractDecodesAndKeepsItsMeaning() throws {
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("miras-live-contract.json")
        struct Case: Decodable { var name: String; var state: MirasLiveCardState }
        let cases = try JSONDecoder().decode([Case].self, from: Data(contentsOf: url))
        XCTAssertEqual(cases.map(\.name), ["exam-arabic", "exam-english", "project-no-opening", "exam-done"])
        let exam = try XCTUnwrap(cases.first { $0.name == "exam-arabic" }?.state)
        XCTAssertEqual(exam.kind, "exam")
        XCTAssertEqual(exam.end.timeIntervalSince1970, ISO8601DateFormatter().date(from: "2026-12-11T10:30:00Z")!.timeIntervalSince1970, accuracy: 0.001)
        XCTAssertEqual(exam.opens?.timeIntervalSince1970 ?? 0, ISO8601DateFormatter().date(from: "2026-12-11T09:30:00Z")!.timeIntervalSince1970, accuracy: 0.001)
        XCTAssertTrue(exam.arabic)
        XCTAssertFalse(try XCTUnwrap(cases.first { $0.name == "exam-english" }?.state).arabic)
        XCTAssertNil(try XCTUnwrap(cases.first { $0.name == "project-no-opening" }?.state).opens)
        XCTAssertTrue(try XCTUnwrap(cases.first { $0.name == "exam-done" }?.state).done)
    }
}
