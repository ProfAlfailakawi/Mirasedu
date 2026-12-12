import XCTest
@testable import MirasLogic

/// Phase 10 for Mirasedu's Live Activity: the one celebration («تم التسليم») and the season's touch. Mirasedu is exam software, so
/// the tests hold what must NOT happen as hard as what must: no moment on a running exam, a count or an integrity card, none for old
/// news, none twice, none when the person switched it off, and nothing that sounds.
final class MirasLiveLookTests: XCTestCase {
    private let now = ISO8601DateFormatter().date(from: "2026-12-11T09:00:00Z")!
    private let on = MirasLiveLook()

    private func state(_ kind: String = "project", done: Bool = true, doneAgo: TimeInterval? = 10, n: Int? = nil, m: Int? = nil) -> MirasLiveCardState {
        MirasLiveCardState(kind: kind, opens: nil, end: now.addingTimeInterval(3600), arabic: true, done: done, due: nil, n: n, of: nil, m: m, more: nil,
                           doneAt: doneAgo.map { now.addingTimeInterval(-$0) })
    }
    private func store() -> LiveCalmStore {
        let d = UserDefaults(suiteName: "miras.look.test.\(UUID().uuidString)")!
        return LiveCalmStore(prefix: "t", defaults: d)
    }

    // MARK: Celebration: which endings

    func testAHandedInProjectOrExamCelebratesWithTheHandedInEnding() throws {
        for kind in ["project", "exam"] {
            let r = try XCTUnwrap(MirasLiveLookPolicy.celebration(state: state(kind), look: on, slot: "lock", stale: false), kind)
            XCTAssertEqual(r.ending, .handedIn)
            XCTAssertEqual(r.ending.word(english: false), "تم التسليم")
            XCTAssertEqual(r.slot, "lock")
            XCTAssertEqual(r.finalAt, now.addingTimeInterval(-10))
            XCTAssertFalse(r.eventKey.isEmpty)
            XCTAssertEqual(LiveCelebration.verdict(r, now: now, alreadyPlayed: false), .celebrate)
        }
    }

    func testARunningExamNeverCelebratesNorAnIntegrityOrCountCard() {
        XCTAssertNil(MirasLiveLookPolicy.celebration(state: state("exam", done: false), look: on, slot: "lock", stale: false), "a running exam session")
        XCTAssertNil(MirasLiveLookPolicy.celebration(state: state("exam", done: true, m: 2), look: on, slot: "lock", stale: false), "flagged (integrity) count")
        XCTAssertNil(MirasLiveLookPolicy.celebration(state: state("exam", done: true, n: 22), look: on, slot: "lock", stale: false), "a teacher's count")
        for kind in ["returned", "extension", "handins", "grading", "grades"] {
            XCTAssertNil(MirasLiveLookPolicy.celebration(state: state(kind), look: on, slot: "lock", stale: false), "\(kind) never celebrates")
        }
        XCTAssertNil(MirasLiveLookPolicy.celebration(state: state("project", done: false), look: on, slot: "lock", stale: false), "not handed in")
    }

    func testNoHandInTimeFromThePushMeansNoMoment() {
        XCTAssertNil(MirasLiveLookPolicy.celebration(state: state(doneAgo: nil), look: on, slot: "lock", stale: false))
    }

    func testTheSwitchOffMeansNothing() {
        XCTAssertNil(MirasLiveLookPolicy.celebration(state: state(), look: MirasLiveLook(celebrationEnabled: false), slot: "lock", stale: false))
        XCTAssertNotNil(MirasLiveLookPolicy.celebration(state: state(), look: MirasLiveLook(celebrationEnabled: true, seasonsEnabled: false), slot: "lock", stale: false), "the seasons switch does not touch it")
        XCTAssertEqual(MirasLiveLookPolicy.season(state: state(), look: MirasLiveLook(celebrationEnabled: false, seasonsEnabled: true), now: ramadan, timeZone: utc), .ramadan, "nor the other way round")
        XCTAssertTrue(MirasLiveLookPolicy.celebrationAvailable && MirasLiveLookPolicy.seasonsAvailable, "the hard switches ship on; reverting one line turns the feature off")
    }

    // MARK: The kit's gate: never old news, once per hand-in, one per slot

    func testNeverOnOldNewsOrStaleDataAndOncePerHandInAndSlot() throws {
        let store = store()
        let fresh = try XCTUnwrap(MirasLiveLookPolicy.celebration(state: state(doneAgo: 10), look: on, slot: "lock", stale: false))
        XCTAssertTrue(LiveCelebrationGate.shouldPlay(fresh, now: now, store: store))
        XCTAssertFalse(LiveCelebrationGate.shouldPlay(fresh, now: now, store: store), "once per hand-in")
        let expanded = try XCTUnwrap(MirasLiveLookPolicy.celebration(state: state(doneAgo: 10), look: on, slot: "expanded", stale: false))
        XCTAssertTrue(LiveCelebrationGate.shouldPlay(expanded, now: now, store: store), "the expanded island plays its own moment once")
        XCTAssertFalse(LiveCelebrationGate.shouldPlay(expanded, now: now, store: store))
        let old = try XCTUnwrap(MirasLiveLookPolicy.celebration(state: state(doneAgo: 300), look: on, slot: "lock", stale: false))
        XCTAssertEqual(LiveCelebration.verdict(old, now: now, alreadyPlayed: false), .skip(.tooOld), "a relaunch five minutes later")
        XCTAssertFalse(LiveCelebrationGate.shouldPlay(old, now: now, store: store))
        let stale = try XCTUnwrap(MirasLiveLookPolicy.celebration(state: state(doneAgo: 5), look: on, slot: "lock", stale: true))
        XCTAssertEqual(LiveCelebration.verdict(stale, now: now, alreadyPlayed: false), .skip(.staleData))
        let next = try XCTUnwrap(MirasLiveLookPolicy.celebration(state: state(doneAgo: 4), look: on, slot: "lock", stale: false))
        XCTAssertNotEqual(next.eventKey, fresh.eventKey, "a later hand-in is a new event")
    }

    // MARK: Seasons

    private var utc: TimeZone { TimeZone(identifier: "UTC")! }
    private let ramadan = ISO8601DateFormatter().date(from: "2026-03-01T12:00:00Z")!

    func testRamadanTintsHandInAndProjectCardsButNeverARunningExamOrAnIntegrityCard() {
        XCTAssertEqual(MirasLiveLookPolicy.season(state: state("project", done: false), look: on, now: ramadan, timeZone: utc), .ramadan)
        XCTAssertEqual(MirasLiveLookPolicy.season(state: state("project", done: true), look: on, now: ramadan, timeZone: utc), .ramadan)
        XCTAssertEqual(MirasLiveLookPolicy.season(state: state("exam", done: true), look: on, now: ramadan, timeZone: utc), .ramadan, "the exam is handed in: the session is over")
        XCTAssertEqual(MirasLiveLookPolicy.season(state: state("exam", done: false), look: on, now: ramadan, timeZone: utc), .none, "a running exam session")
        XCTAssertEqual(MirasLiveLookPolicy.season(state: state("exam", done: true, m: 1), look: on, now: ramadan, timeZone: utc), .none, "an integrity card")
        XCTAssertEqual(MirasLiveLookPolicy.season(state: state("exam", done: false, n: 18), look: on, now: ramadan, timeZone: utc), .none, "a teacher's exam count")
    }

    func testTeacherReturnedAndExtensionKindsNeverCarryASeasonEvenWithoutCounts() {
        for kind in ["handins", "grading", "grades", "returned", "extension"] {
            XCTAssertEqual(MirasLiveLookPolicy.season(state: state(kind, done: false, doneAgo: nil), look: on, now: ramadan, timeZone: utc), .none, kind)
        }
    }

    func testNoSeasonOutsideRamadanOrWhenSwitchedOffAndNoInjectedWindows() {
        let december = ISO8601DateFormatter().date(from: "2026-12-11T12:00:00Z")!
        XCTAssertEqual(MirasLiveLookPolicy.season(state: state("project", done: false), look: on, now: december, timeZone: utc), .none)
        XCTAssertEqual(MirasLiveLookPolicy.season(state: state("project", done: false), look: MirasLiveLook(seasonsEnabled: false), now: ramadan, timeZone: utc), .none)
        // The exam season is never injected: the card knows only its own moment, not the person's calendar.
        for d in ["2026-12-20T12:00:00Z", "2027-01-05T12:00:00Z", "2027-05-20T12:00:00Z"] {
            let day = ISO8601DateFormatter().date(from: d)!
            XCTAssertEqual(MirasLiveLookPolicy.season(state: state("project", done: false), look: on, now: day, timeZone: utc), .none, d)
        }
    }

    // MARK: Wiring facts

    func testThePersonsSwitchesDefaultOnAndRoundTrip() throws {
        XCTAssertTrue(MirasLiveLook().celebrationEnabled && MirasLiveLook().seasonsEnabled)
        XCTAssertEqual(try JSONDecoder().decode(MirasLiveLook.self, from: Data("{}".utf8)), MirasLiveLook(), "an old or missing value means on")
        let off = MirasLiveLook(celebrationEnabled: false, seasonsEnabled: false)
        XCTAssertEqual(try JSONDecoder().decode(MirasLiveLook.self, from: JSONEncoder().encode(off)), off)
    }

    func testTheBuiltHandedInStateCarriesTheHandInTimeAndNothingElseChanges() {
        let moment = MirasLiveMoment(key: "project:p1", kind: "project", start: nil, end: now.addingTimeInterval(3600), showFrom: now, doneAt: now.addingTimeInterval(-20))
        let done = MirasLiveBuild.state(moment, arabic: true, done: true)
        XCTAssertEqual(done.doneAt, now.addingTimeInterval(-20))
        XCTAssertNil(MirasLiveBuild.state(moment, arabic: true).doneAt, "a card that is not handed in has no hand-in time")
        // The wire: an older push without the key decodes, and a state without the time encodes without the key.
        let wire = Data(#"{"kind":"project","end":1,"arabic":true,"done":true}"#.utf8)
        XCTAssertNil((try? JSONDecoder().decode(MirasLiveCardState.self, from: wire))?.doneAt)
        let json = String(data: (try? JSONEncoder().encode(MirasLiveBuild.state(moment, arabic: true))) ?? Data(), encoding: .utf8) ?? ""
        XCTAssertFalse(json.contains("doneAt"))
    }

    func testNothingInThePolicyCanSoundOrSpeak() throws {
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("Sources/MirasLogic/MirasLiveLook.swift")
        let text = try String(contentsOf: url, encoding: .utf8)
        for word in ["import AVFoundation", "import AudioToolbox", "AVSpeech", "AVAudio", "AudioServices", "UIImpact", "UINotificationFeedback"] {
            XCTAssertFalse(text.contains(word), word)
        }
    }
}
