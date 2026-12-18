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
        XCTAssertEqual(p.showFrom, p.end.addingTimeInterval(-24 * 3600), "a project shows a day before; the card is recycled before iOS's eight hours")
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

    private func decide(_ ms: [MirasLiveMoment], _ cards: [MirasLiveDecision.Card], _ at: Date, hide: LiveHideMemory = LiveHideMemory(),
                        settings: LiveCalmSettings = LiveCalmSettings(), ages: [String: TimeInterval] = [:]) -> MirasLiveDecision.Plan {
        MirasLiveDecision.plan(moments: ms, cards: cards, hide: hide, settings: settings, arabic: true, now: at, cardAge: ages)
    }

    private func moments(_ exams: [MRow] = [], subs: [MRow] = []) -> [MirasLiveMoment] {
        MirasLiveBuild.moments(exams: exams, projects: [], submissions: subs, student: true, now: now)
    }

    func testWantedIsTheCurrentMomentUnlessItWasHiddenForThatMomentOnly() {
        let at = now.addingTimeInterval(40 * 60)
        let ms = moments([exam(), exam("e2", open: "2026-12-11T11:00:00.000Z", close: "2026-12-11T12:00:00.000Z")])
        let plan = decide(ms, [], at)
        XCTAssertEqual(plan.wanted?.key, "exam:e1")
        XCTAssertEqual(plan.others, 0, "e2 is not inside its window yet")
        var hide = LiveHideMemory()
        _ = hide.hide(eventKey: "exam:e1", kind: "exam", now: at)
        XCTAssertNil(decide(ms, [], at, hide: hide).wanted, "the hidden moment stays hidden")
        XCTAssertEqual(decide(ms, [], now.addingTimeInterval(125 * 60), hide: hide).wanted?.key, "exam:e2", "the next one shows again")
    }

    func testHandedInAndTimeOverFinishTheCardInsteadOfStartingAnother() {
        let at = now.addingTimeInterval(40 * 60)
        let ms = moments([exam()], subs: [sub(at: "2026-12-11T09:39:00.000Z")])
        let card = MirasLiveDecision.Card(id: "a", state: MirasLiveBuild.state(ms[0], arabic: true))
        let plan = decide(ms, [card], at)
        XCTAssertNil(plan.wanted)
        XCTAssertEqual(plan.finishing.count, 1)
        XCTAssertTrue(plan.finishing[0].final.done)
        XCTAssertEqual(plan.finishing[0].linger, 14 * 60, accuracy: 1)
        let said = MirasLiveDecision.Card(id: "a", state: plan.finishing[0].final)
        XCTAssertTrue(decide(ms, [said], at).finishing.isEmpty, "left to go by itself")

        let open = moments([exam()])
        let late = decide(open, [MirasLiveDecision.Card(id: "a", state: MirasLiveBuild.state(open[0], arabic: true))], now.addingTimeInterval(95 * 60))
        XCTAssertEqual(late.finishing.count, 1)
        XCTAssertFalse(late.finishing[0].final.done)
        XCTAssertEqual(late.finishing[0].linger, 10 * 60, accuracy: 1)
    }

    // MARK: The server's own states decode here

    func testTheServersContractDecodesAndKeepsItsMeaning() throws {
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("miras-live-contract.json")
        struct Case: Decodable { var name: String; var state: MirasLiveCardState }
        let cases = try JSONDecoder().decode([Case].self, from: Data(contentsOf: url))
        XCTAssertEqual(cases.map(\.name), ["exam-arabic", "exam-english", "project-no-opening", "exam-done", "exam-done-at", "project-with-grace", "returned-with-chip", "extension",
                                          "teacher-exam-sitting", "teacher-handins", "teacher-grading", "teacher-grades"])
        func state(_ name: String) throws -> MirasLiveCardState { try XCTUnwrap(cases.first { $0.name == name }?.state) }
        let exam = try state("exam-arabic")
        XCTAssertEqual(exam.kind, "exam")
        XCTAssertEqual(exam.end.timeIntervalSince1970, ISO8601DateFormatter().date(from: "2026-12-11T10:30:00Z")!.timeIntervalSince1970, accuracy: 0.001)
        XCTAssertEqual(exam.opens?.timeIntervalSince1970 ?? 0, ISO8601DateFormatter().date(from: "2026-12-11T09:30:00Z")!.timeIntervalSince1970, accuracy: 0.001)
        XCTAssertTrue(exam.arabic)
        XCTAssertNil(exam.due); XCTAssertNil(exam.n); XCTAssertNil(exam.more)
        XCTAssertFalse(try state("exam-english").arabic)
        XCTAssertNil(try state("project-no-opening").opens)
        XCTAssertTrue(try state("exam-done").done)
        XCTAssertNil(try state("exam-done").doneAt)   // no hand-in time known: no celebration (the policy needs the time)
        let doneAt = try state("exam-done-at")
        XCTAssertTrue(doneAt.done)
        XCTAssertEqual(doneAt.doneAt?.timeIntervalSince1970 ?? 0, ISO8601DateFormatter().date(from: "2026-12-11T10:12:00Z")!.timeIntervalSince1970, accuracy: 0.001)
        let grace = try state("project-with-grace")
        XCTAssertEqual(grace.due?.timeIntervalSince1970 ?? 0, ISO8601DateFormatter().date(from: "2026-12-11T12:00:00Z")!.timeIntervalSince1970, accuracy: 0.001)
        let returned = try state("returned-with-chip")
        XCTAssertEqual([returned.kind, "\(returned.more ?? 0)"], ["returned", "2"])
        XCTAssertEqual(try state("extension").kind, "extension")
        let sitting = try state("teacher-exam-sitting")
        XCTAssertEqual([sitting.n, sitting.m], [22, 2])
        let handins = try state("teacher-handins")
        XCTAssertEqual([handins.n, handins.of], [18, 30])
        let grading = try state("teacher-grading")
        XCTAssertEqual([grading.n, grading.m], [12, 3])
        XCTAssertEqual(try state("teacher-grades").n, 40)
        // Every state the server can build is a state this app can say, in both languages.
        for c in cases { for arabic in [true, false] {
            var st = c.state; st.arabic = arabic
            let face = MirasLiveFace.make(state: st, now: ISO8601DateFormatter().date(from: "2026-12-11T09:45:00Z")!)
            XCTAssertFalse(face.title.isEmpty, c.name)
        } }
    }

    // MARK: The calm charter, against the server's own picks and verdicts

    private struct CalmContract: Decodable {
        struct Candidate: Decodable { var key: String; var kind: String; var cls: Int; var endsAt: Double?; var rank: Int? }
        struct Pick: Decodable { var name: String; var candidates: [Candidate]; var primary: String?; var others: [String] }
        struct Verdict: Decodable { var name: String; var kind: String; var at: String; var quiet: String; var tz: Int; var mute: String; var verdict: String }
        var picks: [Pick]
        var verdicts: [Verdict]
    }
    private func calmContract() throws -> CalmContract {
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("miras-live-calm-contract.json")
        return try JSONDecoder().decode(CalmContract.self, from: Data(contentsOf: url))
    }

    func testTheEnginePicksWhatTheServerPicks() throws {
        let t0 = ISO8601DateFormatter().date(from: "2026-12-11T09:00:00Z")!
        for c in try calmContract().picks {
            let candidates = c.candidates.map {
                LiveCandidate(key: $0.key, kind: $0.kind, priority: LivePriorityClass(rawValue: $0.cls)!, endsAt: $0.endsAt.map { t0.addingTimeInterval($0) },
                              rank: $0.rank ?? MirasLiveRules.rank[$0.kind]!, tiebreak: "", eventKey: $0.key)
            }
            let pick = LivePriorityEngine.pick(candidates.reversed())
            XCTAssertEqual(pick.primary?.key, c.primary, c.name)
            XCTAssertEqual(pick.others.map(\.key), c.others, c.name)
        }
    }

    func testTheSoundVerdictIsTheServersVerdict() throws {
        for c in try calmContract().verdicts {
            var settings = LiveCalmSettings()
            for k in c.mute.split(separator: ",") { settings.setAlerts(String(k), on: false) }
            let parts = c.quiet.split(separator: "-").compactMap { Int($0) }
            if parts.count == 2 { settings.quiet = LiveQuietHours(enabled: true, startMinute: parts[0], endMinute: parts[1]) }
            var cal = Calendar(identifier: .gregorian)
            cal.timeZone = TimeZone(secondsFromGMT: c.tz)!
            let at = ISO8601DateFormatter().date(from: c.at)!
            let word: String
            switch MirasLiveCalm.verdict(kind: c.kind, settings: settings, now: at, calendar: cal) {
            case .alert: word = "alert"
            case .silent(.notDecisive): word = "notDecisive"
            case .silent(.kindMuted): word = "kindMuted"
            case .silent(.quietHours): word = "quietHours"
            case .silent(.extraQuiet): word = "extraQuiet"
            }
            XCTAssertEqual(word, c.verdict, c.name)
        }
    }

    func testTheRegistrationCarriesTheSameSilenceToTheServer() {
        var settings = LiveCalmSettings()
        XCTAssertEqual(MirasLiveCalm.serverFields(settings: settings, tz: TimeZone(secondsFromGMT: 10800)!).keys.sorted(), ["tz"])
        settings.setAlerts("returned", on: false)
        settings.setAlerts("project", on: false)   // a kind that never makes a sound is not sent
        settings.quiet = LiveQuietHours(enabled: true, startMinute: 1320, endMinute: 420)
        let f = MirasLiveCalm.serverFields(settings: settings, tz: TimeZone(secondsFromGMT: 10800)!)
        XCTAssertEqual(f["mute"], "returned"); XCTAssertEqual(f["quiet"], "1320-420"); XCTAssertEqual(f["tz"], "10800")
    }

    // MARK: Mandatory scenarios (charter section 10)

    func testTwoMomentsAtOnceGiveOneCardAndAChip() {
        let ms = [MirasLiveMoment(key: "exam:e1", kind: "exam", start: now.addingTimeInterval(-600), end: now.addingTimeInterval(1800), showFrom: now.addingTimeInterval(-4000), doneAt: nil),
                  MirasLiveMoment(key: "returned:p1:9", kind: "returned", start: nil, end: now.addingTimeInterval(7200), showFrom: now.addingTimeInterval(-60), doneAt: nil),
                  MirasLiveMoment(key: "project:p2", kind: "project", start: nil, end: now.addingTimeInterval(7200), showFrom: now.addingTimeInterval(-60), doneAt: nil)]
        let plan = decide(ms, [], now)
        XCTAssertEqual([plan.wanted?.key, "\(plan.others)"], ["exam:e1", "2"])
        let state = MirasLiveBuild.state(plan.wanted!, arabic: true, more: plan.others)
        XCTAssertEqual(MirasLiveFace.make(state: state, now: now).chip, "و2 غيرها")
        var en = state; en.arabic = false
        XCTAssertEqual(MirasLiveFace.make(state: en, now: now).chip, "+2 more")
        // The exam is handed in: the next ranks by its end, then by the written rank (returned before project).
        let after = decide(Array(ms.dropFirst()), [], now)
        XCTAssertEqual([after.wanted?.key, "\(after.others)"], ["returned:p1:9", "1"])
    }

    func testHideThenANewEventShowsAgainAndTheThirdHideAsksOnce() {
        let m1 = MirasLiveMoment(key: "returned:p1:100", kind: "returned", start: nil, end: now.addingTimeInterval(7200), showFrom: now.addingTimeInterval(-60), doneAt: nil)
        var hide = LiveHideMemory()
        XCTAssertEqual(hide.hide(eventKey: m1.key, kind: "returned", now: now), .hidden)
        XCTAssertNil(decide([m1], [], now, hide: hide).wanted)
        // The teacher returns it again with a new window: a NEW event, so it shows.
        let m2 = MirasLiveMoment(key: "returned:p1:200", kind: "returned", start: nil, end: now.addingTimeInterval(9000), showFrom: now, doneAt: nil)
        XCTAssertEqual(decide([m1, m2], [], now, hide: hide).wanted?.key, "returned:p1:200")
        XCTAssertEqual(hide.hide(eventKey: "returned:p1:200", kind: "returned", now: now), .hidden)
        XCTAssertEqual(hide.hide(eventKey: "returned:p1:300", kind: "returned", now: now), .askToStop(kind: "returned"))
        XCTAssertEqual(hide.hide(eventKey: "returned:p1:400", kind: "returned", now: now), .hidden, "asked once, never twice")
        // «Stop» turns the kind off for good.
        var settings = LiveCalmSettings(); settings.setCard("returned", on: false)
        XCTAssertNil(decide([m2], [], now, settings: settings).wanted)
    }

    func testACardNearingEightHoursIsRecycled() {
        let m = MirasLiveMoment(key: "project:p1", kind: "project", start: nil, end: now.addingTimeInterval(20 * 3600), showFrom: now.addingTimeInterval(-4 * 3600), doneAt: nil)
        let card = MirasLiveDecision.Card(id: "a", state: MirasLiveBuild.state(m, arabic: true))
        XCTAssertEqual(decide([m], [card], now, ages: ["a": 3 * 3600]).recycle, [])
        XCTAssertEqual(decide([m], [card], now, ages: ["a": MirasLiveRules.cardLife]).recycle, ["a"])
        XCTAssertLessThan(MirasLiveRules.cardLife, 8 * 3600)
    }

    func testPermissionIsAskedAtTheFirstWorthyEventOnly() {
        let exam = MirasLiveMoment(key: "exam:e1", kind: "exam", start: nil, end: now.addingTimeInterval(60), showFrom: now, doneAt: nil)
        let handins = MirasLiveMoment(key: "handins:p1", kind: "handins", start: nil, end: now.addingTimeInterval(60), showFrom: now, doneAt: nil, n: 3)
        func worthy(_ m: MirasLiveMoment) -> Bool { MirasLiveCalm.worthyEvent(LivePick(primary: MirasLiveCalm.candidate(m), others: [])) }
        XCTAssertTrue(worthy(exam)); XCTAssertFalse(worthy(handins))
        var state = LivePermissionState()
        XCTAssertEqual(state.decide(worthyEvent: worthy(handins), status: .notDetermined), .skip(.noWorthyEvent))
        XCTAssertEqual(state.decide(worthyEvent: worthy(exam), status: .notDetermined), .ask)
        state.recordAsked(now: now)
        XCTAssertEqual(state.decide(worthyEvent: true, status: .notDetermined), .skip(.alreadyAsked))
    }

    func testAnExistingPhoneKeepsItsCardsAndAFreshInstallIsAsked() {
        // An update never takes the card away from a phone that already ran the first release.
        XCTAssertEqual(MirasLiveCalm.permissionStatus(answeredYes: nil, switchValue: nil, hadFirstRelease: true), .allowed)
        XCTAssertEqual(MirasLiveCalm.permissionStatus(answeredYes: nil, switchValue: true, hadFirstRelease: false), .allowed)
        // Only a fresh install is undetermined, and it is then asked at the first worthy event.
        let fresh = MirasLiveCalm.permissionStatus(answeredYes: nil, switchValue: nil, hadFirstRelease: false)
        XCTAssertEqual(fresh, .notDetermined)
        XCTAssertEqual(LivePermissionState().decide(worthyEvent: true, status: fresh), .ask)
        // The person's own answer and switch always win over the footprint.
        XCTAssertEqual(MirasLiveCalm.permissionStatus(answeredYes: false, switchValue: nil, hadFirstRelease: true), .denied)
        XCTAssertEqual(MirasLiveCalm.permissionStatus(answeredYes: nil, switchValue: false, hadFirstRelease: true), .denied)
    }

    func testTheQuestionIsNotBurnedWhenNothingCouldShowIt() {
        let state = LivePermissionState()
        let missed = MirasLiveCalm.recordingAsked(state, shown: false, now: now)
        XCTAssertNil(missed.askedAt)
        XCTAssertEqual(missed.decide(worthyEvent: true, status: .notDetermined), .ask)
        let shown = MirasLiveCalm.recordingAsked(state, shown: true, now: now)
        XCTAssertEqual(shown.askedAt, now)
        XCTAssertEqual(shown.decide(worthyEvent: true, status: .notDetermined), .skip(.alreadyAsked))
    }

    func testArabicCountedNounsAgree() {
        XCTAssertEqual(MirasLiveFace.Words.flagged(1, arabic: true), "مخالفة واحدة")
        XCTAssertEqual(MirasLiveFace.Words.flagged(2, arabic: true), "مخالفتان")
        XCTAssertEqual(MirasLiveFace.Words.flagged(7, arabic: true), "7 مخالفات")
        XCTAssertEqual(MirasLiveFace.Words.flagged(12, arabic: true), "12 مخالفة")
        XCTAssertEqual(MirasLiveFace.Words.late(2, arabic: true), "متأخران")
        XCTAssertEqual(MirasLiveFace.Words.late(4, arabic: true), "4 متأخرين")
        XCTAssertEqual(MirasLiveFace.Words.late(11, arabic: true), "11 متأخرًا")
    }

    func testCountersKnowOnlyTheKindsOfThisApp() {
        var m = LiveMetrics()
        for k in MirasLiveRules.kinds { XCTAssertTrue(m.record(.shown, kind: MirasLiveCalm.metricKind(k), allowed: MirasLiveCalm.metricKinds), k) }
        XCTAssertFalse(m.record(.shown, kind: "miras.20250001", allowed: MirasLiveCalm.metricKinds), "an id is never a kind")
        XCTAssertFalse(m.record(.hidden, kind: "order", allowed: MirasLiveCalm.metricKinds))
        XCTAssertEqual(m.export().kinds.count, MirasLiveRules.kinds.count)
    }

    // MARK: The faces

    private func face(_ state: MirasLiveCardState, at: Date? = nil, stale: Date? = nil) -> MirasLiveFace { MirasLiveFace.make(state: state, now: at ?? now, staleDate: stale) }
    private func state(_ kind: String, end: Double, opens: Double? = nil, due: Double? = nil, n: Int? = nil, of: Int? = nil, m: Int? = nil, done: Bool = false, arabic: Bool = true) -> MirasLiveCardState {
        MirasLiveCardState(kind: kind, opens: opens.map { now.addingTimeInterval($0) }, end: now.addingTimeInterval(end), arabic: arabic, done: done,
                           due: due.map { now.addingTimeInterval($0) }, n: n, of: of, m: m, more: nil)
    }

    func testAProjectHasThreeZonesAndNeverZeroZero() {
        let s = state("project", end: 4 * 3600, due: 2 * 3600)
        XCTAssertEqual(face(s).hero, .countdown(s.due!)); XCTAssertEqual(face(s).caption, "موعد التسليم بعد"); XCTAssertEqual(face(s).tone, .calm)
        let grace = face(s, at: now.addingTimeInterval(2.5 * 3600))
        XCTAssertEqual(grace.hero, .countdown(s.end)); XCTAssertEqual(grace.caption, "المهلة تنتهي بعد"); XCTAssertEqual(grace.tone, .attention)
        XCTAssertEqual(face(s, at: now.addingTimeInterval(3.5 * 3600)).tone, .urgent, "the last hour of the grace")
        let over = face(s, at: now.addingTimeInterval(4 * 3600))
        XCTAssertEqual(over.hero, .word("انتهى الوقت")); XCTAssertEqual(over.compact, .glyph("hourglass.bottomhalf.filled"))
        XCTAssertEqual(face(state("project", end: 4 * 3600, arabic: false), at: now.addingTimeInterval(4 * 3600)).hero, .word("Time is over"))
        // The phase flips when the due date passes: the one silent update.
        let m = MirasLiveMoment(key: "project:p", kind: "project", start: nil, end: s.end, showFrom: now, doneAt: nil, due: s.due)
        XCTAssertEqual([MirasLiveBuild.phase(m, now: now), MirasLiveBuild.phase(m, now: s.due!.addingTimeInterval(1))], [0, 1])
        XCTAssertEqual(MirasLiveBuild.phase(s, now: now.addingTimeInterval(3 * 3600)), 1)
    }

    func testCountsAreDrawnOldAndThenHiddenNeverAsCurrent() {
        let s = state("handins", end: 5 * 3600, n: 18, of: 30)
        XCTAssertEqual(face(s, stale: now.addingTimeInterval(60)).hero, .number("18/30"))
        XCTAssertFalse(face(s, stale: now.addingTimeInterval(60)).old)
        let old = face(s, stale: now.addingTimeInterval(-60))
        XCTAssertEqual(old.hero, .number("18/30")); XCTAssertTrue(old.old); XCTAssertEqual(old.tone, .muted)
        XCTAssertTrue(old.spoken().contains("العدد قديم"))
        XCTAssertNil(old.progress, "an old count must not present a current progress bar")
        XCTAssertNotNil(face(s, stale: now.addingTimeInterval(60)).progress)
        let gone = face(s, stale: now.addingTimeInterval(-3600))
        XCTAssertEqual(gone.hero, .number("—"), "a number that old is not shown at all")
        XCTAssertEqual(gone.compact, .text("—"))
        // Without a roster there is no made-up total.
        XCTAssertEqual(face(state("handins", end: 3600, n: 7)).hero, .number("7"))
        // A time card makes no claim about counts.
        XCTAssertFalse(face(state("exam", end: 3600, opens: -60), stale: now.addingTimeInterval(-3600)).old)
    }

    func testTeacherFacesSayNumbersOnly() {
        let sit = face(state("exam", end: 3600, opens: -600, n: 22, m: 2))
        XCTAssertEqual(sit.hero, .number("22")); XCTAssertEqual(sit.flag, "مخالفتان"); XCTAssertEqual(sit.foot?.countdownTo, now.addingTimeInterval(3600))
        XCTAssertEqual(face(state("grading", end: 86_400, n: 12, m: 3)).flag, "3 متأخرين")
        XCTAssertEqual(face(state("grades", end: 86_400, n: 40, arabic: false)).title, "Grades not released")
        XCTAssertFalse(face(state("grading", end: 86_400, n: 12)).showHide == false)
        XCTAssertFalse(face(state("exam", end: 3600, opens: -60, done: true)).showHide, "«handed in» has nothing to hide")
    }

    func testEveryLockScreenStringIsAKindWordATimeWordOrANumber() throws {
        // The privacy review's list, and its guard: nothing here can be a title, a course, a name, a grade or a score.
        let forbidden = [secret, "CS-101", "secret", "20250001", "درجة", "Grade ", "score", "pay", "دفع", "فاتورة", "invoice"]
        for arabic in [true, false] {
            let words = MirasLiveFace.vocabulary(arabic: arabic)
            XCTAssertGreaterThan(words.count, 20)
            for w in words {
                XCTAssertLessThan(w.count, 40, w)
                for bad in forbidden { XCTAssertFalse(w.localizedCaseInsensitiveContains(bad), "\(w) vs \(bad)") }
            }
            if let dir = ProcessInfo.processInfo.environment["MIRAS_LIVE_STRINGS_DIR"] {
                try words.joined(separator: "\n").write(toFile: dir + "/lock-screen-strings-\(arabic ? "ar" : "en").txt", atomically: true, encoding: .utf8)
            }
        }
    }

    func testTheServersMomentsDecodeAndBadOnesAreDropped() {
        let ms = 1_800_000_000_000.0
        let rows: [[String: Any]] = [
            ["key": "handins:p1", "kind": "handins", "start": NSNull(), "end": ms + 3_600_000, "showFrom": ms - 3_600_000, "done": NSNull(), "n": 18, "of": 30, "m": NSNull(), "cls": 0, "queue": false],
            ["key": "grading:p1", "kind": "grading", "end": ms + 86_400_000, "showFrom": ms, "n": 12, "m": 3, "cls": 1, "queue": true],
            ["key": "bad key!", "kind": "exam", "end": ms, "showFrom": ms],
            ["key": "x:1", "kind": "payment", "end": ms, "showFrom": ms],
        ]
        let out = MirasLiveBuild.serverMoments(rows, now: now)
        XCTAssertEqual(out.map(\.key), ["handins:p1", "grading:p1"])
        XCTAssertEqual([out[0].n, out[0].of], [18, 30]); XCTAssertEqual(out[1].queue, true); XCTAssertEqual(out[1].cls, 1)
    }

    // MARK: The «شاشة القفل» page

    func testTheOffSwitchAllowsNoCardAndKeepsTheChoices() {
        var stored = LiveCalmSettings(); stored.setCard("returned", on: false)
        let off = MirasLiveCalm.screenSettings(stored, switchOn: false, teacher: false)
        for kind in MirasLiveRules.kinds { XCTAssertFalse(off.cardAllowed(kind: kind), kind) }
        let on = MirasLiveCalm.screenSettings(off, switchOn: true, teacher: false)
        XCTAssertTrue(on.cardAllowed(kind: "exam"))
        XCTAssertFalse(on.cardAllowed(kind: "returned"), "the per-kind choice comes back")
    }

    func testEveryKindOffReadsAsOffAndTheMainSwitchBringsThemBack() {
        var stored = LiveCalmSettings()
        for kind in MirasLiveCalm.kinds(teacher: true) { stored.setCard(kind, on: false) }
        let shown = MirasLiveCalm.screenSettings(stored, switchOn: true, teacher: true)
        XCTAssertTrue(shown.allOff)
        var edited = shown; edited.allOff = false
        let on = MirasLiveCalm.storing(edited, shown: shown, teacher: true)
        XCTAssertFalse(MirasLiveCalm.screenSettings(on, switchOn: true, teacher: true).allOff)
    }

    func testEveryRoleKindIsOneTheCardKnowsAndSwitchedOffKindsReachTheServer() {
        for teacher in [true, false] {
            for kind in MirasLiveCalm.kinds(teacher: teacher) { XCTAssertTrue(MirasLiveRules.kinds.contains(kind), kind) }
        }
        var settings = LiveCalmSettings(); settings.setCard("project", on: false); settings.setCard("exam", on: false)
        XCTAssertEqual(MirasLiveCalm.serverFields(settings: settings)["off"], "exam,project")
    }

    /// The administrator teaches too, quietly: only their own running exam is on at first; a teacher and a student keep everything.
    func testAdminStartsWithOnlyTheirExamCard() {
        let admin = MirasLiveCalm.defaultSettings(admin: true)
        XCTAssertTrue(admin.cardAllowed(kind: "exam"))
        for kind in ["handins", "grading", "grades"] { XCTAssertFalse(admin.cardAllowed(kind: kind), kind) }
        XCTAssertEqual(MirasLiveCalm.serverFields(settings: admin)["off"], "grades,grading,handins")
        XCTAssertFalse(MirasLiveCalm.screenSettings(admin, switchOn: true, teacher: true).allOff)
        XCTAssertEqual(MirasLiveCalm.defaultSettings(admin: false), LiveCalmSettings())
    }
}
