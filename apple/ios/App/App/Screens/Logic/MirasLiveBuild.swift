import Foundation

// The exam / project Live Activity: which moments a person has, which one the card follows and what it says. Pure Foundation, so
// the tests run the file that ships. The same rules run on the server (src/server/live/miras-live.ts) and on Android
// (MirasLiveLogic.java); apple/NativeTests/Tests/NativeCoreTests/miras-live-contract.json is written from the server's code and
// decoded by this app's tests, so a field changed on one side only fails one suite.
//
// What may reach a Lock Screen: the KIND (exam or project), two moments, «handed in» and a language flag. Never an exam or
// project title, a course, a name, a grade, a score or an answer.

/// What the card carries. Dates are seconds since 2001 (Swift's default `Date` coding), which is also what the server pushes.
struct MirasLiveCardState: Codable, Hashable {
    var kind: String          // "exam" | "project"
    var opens: Date?          // when the exam opens (nil for a project)
    var end: Date
    var arabic: Bool
    var done: Bool            // handed in: the card says so for a while, then goes
}

enum MirasLiveRules {
    /// An exam card appears this long before the exam opens.
    static let examLead: TimeInterval = 3600
    /// iOS ends any activity after eight hours: no window is longer than this.
    static let windowMax: TimeInterval = 7 * 3600
    /// A project card appears this long before its deadline.
    static let projectWindow: TimeInterval = 6 * 3600
    /// «Time is over» and «handed in» stay this long, then the card goes.
    static let linger: TimeInterval = 15 * 60
    /// The key of the one card of this app (one live card per key).
    static let cardKey = "miras.live"
}

/// One exam or project of a person that can still say something.
struct MirasLiveMoment: Equatable, Hashable {
    var key: String           // "exam:<id>" / "project:<id>"
    var kind: String
    var start: Date?
    var end: Date
    var showFrom: Date
    var doneAt: Date?

    /// What a card carries of this moment: the kind and the end. Two moments of one kind that end together share it.
    var token: String { MirasLiveHide.token(kind: kind, end: end) }
}

enum MirasLiveBuild {
    static let safeID = try! NSRegularExpression(pattern: "^[A-Za-z0-9._:-]{1,100}$")
    static let maxMoments = 40

    private static func safe(_ id: String) -> Bool {
        safeID.firstMatch(in: id, range: NSRange(id.startIndex..., in: id)) != nil
    }

    static func showFrom(kind: String, start: Date?, end: Date) -> Date {
        if kind == "exam" {
            let lead = start.map { $0.addingTimeInterval(-MirasLiveRules.examLead) } ?? .distantPast
            return max(lead, end.addingTimeInterval(-MirasLiveRules.windowMax))
        }
        return end.addingTimeInterval(-MirasLiveRules.projectWindow)
    }

    // MARK: Moments

    /// A student's: the exams and projects of the courses they may see, as the web's own lists filter them.
    static func studentMoments(state: MRow, now: Date) -> [MirasLiveMoment] {
        let enrollments = state.rows("enrollments")
        let open: (MRow) -> Bool = { MirasStudentView.isLive($0) && MirasStudentView.courseOpen($0.s("courseCode"), enrollments: enrollments) }
        return moments(exams: state.rows("exams").filter(open), projects: state.rows("projects").filter(open),
                       submissions: state.rows("submissions"), student: true, now: now)
    }

    /// A teacher's: the exams they own. No project cards and nothing about hand-ins.
    static func teacherMoments(exams: [MRow], now: Date) -> [MirasLiveMoment] {
        moments(exams: exams.filter { MirasStudentView.isLive($0) }, projects: [], submissions: [], student: false, now: now)
    }

    /// Every moment that can still say something, soonest end first. A past one lingers for `linger` (the card says «time is
    /// over»); a handed-in one lingers as «done»; anything older is gone.
    static func moments(exams: [MRow], projects: [MRow], submissions: [MRow], student: Bool, now: Date) -> [MirasLiveMoment] {
        var out: [MirasLiveMoment] = []
        let linger = MirasLiveRules.linger
        func doneDate(_ sub: MRow) -> Date {
            MirasTime.parse(sub.s("submittedAt")) ?? MirasTime.parse(sub.s("updatedAt")) ?? now
        }
        for e in exams.prefix(200) {
            let id = e.s("id")
            guard safe(id), let end = MirasTime.deadline(e.s("close")) else { continue }
            let sub = student ? MirasActivity.submission(kind: "exam", activityId: id, in: submissions) : nil
            // Being sat right now: the proctored page owns the screen, so the card steps aside (it is not «handed in»).
            if let sub, sub.s("status").contains("قيد الحل") { continue }
            let handedIn = sub.map { !MirasSubmission.isReturned($0) } ?? false
            let done = handedIn ? sub.map(doneDate) : nil
            if let done { if done.addingTimeInterval(linger) <= now { continue } }
            else if end.addingTimeInterval(linger) <= now { continue }
            let start = MirasTime.start(e.s("open"))
            out.append(MirasLiveMoment(key: "exam:" + id, kind: "exam", start: start, end: end,
                                       showFrom: showFrom(kind: "exam", start: start, end: end), doneAt: done))
        }
        if student {
            for p in projects.prefix(200) {
                let id = p.s("id")
                guard safe(id) else { continue }
                let sub = MirasActivity.submission(kind: "project", activityId: id, in: submissions)
                let returned = sub.map(MirasSubmission.isReturned) ?? false
                let handedIn = sub != nil && !returned
                let close = MirasTime.deadline(p.first("closeDate", "dueDate"))
                let ext = MirasTime.parse(p.s("myExtensionUntil"))
                var end: Date? = close
                if let ext, ext > (close ?? .distantPast), ext > now { end = ext }
                if returned {
                    end = MirasTime.deadline(p.first("dueDate", "closeDate"))
                    // The teacher's resubmission window after a return: the card follows it while it is still running.
                    if let until = sub.flatMap({ MirasTime.parse($0.s("returnExceptionUntil")) }), until > now, until > (end ?? .distantPast) { end = until }
                }
                guard let end else { continue }
                let done = handedIn ? sub.map(doneDate) : nil
                if let done { if done.addingTimeInterval(linger) <= now { continue } }
                else if end.addingTimeInterval(linger) <= now { continue }
                out.append(MirasLiveMoment(key: "project:" + id, kind: "project", start: nil, end: end,
                                           showFrom: showFrom(kind: "project", start: nil, end: end), doneAt: done))
            }
        }
        return Array(out.sorted { $0.end < $1.end }.prefix(maxMoments))
    }

    /// The moment a card follows now: inside its window, not over, not handed in; the soonest end first.
    static func current(_ moments: [MirasLiveMoment], now: Date) -> MirasLiveMoment? {
        moments.first { $0.doneAt == nil && $0.showFrom <= now && now < $0.end }
    }

    /// What the card says for `moment`.
    static func state(_ moment: MirasLiveMoment, arabic: Bool, done: Bool = false) -> MirasLiveCardState {
        MirasLiveCardState(kind: moment.kind, opens: moment.start, end: moment.end, arabic: arabic, done: done)
    }

    /// What the card shows when it is a state that has no moment behind it any more (the card lived on past a deleted exam).
    static func moment(matching token: String, in moments: [MirasLiveMoment]) -> MirasLiveMoment? {
        moments.first { $0.token == token }
    }
}

/// «إخفاء» (or a swipe) on the card: hides THIS exam or project only; the next one shows. The token is the kind and the end,
/// the same two fields the card itself carries, so it also names a card the server started.
enum MirasLiveHide {
    static let defaultsKey = "miras.liveHidden"
    static func token(kind: String, end: Date) -> String { "\(kind)|\(Int(end.timeIntervalSince1970))" }
    static func isHidden(_ moment: MirasLiveMoment, stored: String?) -> Bool {
        guard let stored, !stored.isEmpty else { return false }
        return stored == moment.token
    }
}

/// What the person's own screen decides for a card, apart from ActivityKit: the moment to show, and the cards to finish.
enum MirasLiveDecision {
    struct Card: Equatable { var id: String; var state: MirasLiveCardState }
    struct Plan: Equatable {
        /// The moment a card is wanted for (nil: none).
        var wanted: MirasLiveMoment?
        /// Cards to finish now with «handed in» or «time is over», and how long they stay.
        var finishing: [(card: Card, final: MirasLiveCardState, linger: TimeInterval)] = []
        static func == (a: Plan, b: Plan) -> Bool {
            a.wanted == b.wanted && a.finishing.map { [$0.card.id, "\($0.linger)"] } == b.finishing.map { [$0.card.id, "\($0.linger)"] }
        }
    }

    static func plan(moments: [MirasLiveMoment], cards: [Card], hidden: String?, arabic: Bool, now: Date) -> Plan {
        var plan = Plan()
        for card in cards {
            guard let m = MirasLiveBuild.moment(matching: MirasLiveHide.token(kind: card.state.kind, end: card.state.end), in: moments) else { continue }
            if card.state.done { continue }   // already saying «handed in»: left to go by itself
            if let done = m.doneAt {
                plan.finishing.append((card, MirasLiveBuild.state(m, arabic: arabic, done: true), max(1, done.addingTimeInterval(MirasLiveRules.linger).timeIntervalSince(now))))
            } else if m.end <= now {
                let left = m.end.addingTimeInterval(MirasLiveRules.linger).timeIntervalSince(now)
                if left > 0 { plan.finishing.append((card, MirasLiveBuild.state(m, arabic: arabic), left)) }
            }
        }
        // A card that is saying «handed in» or «time is over» is not touched again, and no new one starts over it.
        let lingering = cards.contains { $0.state.done } || !plan.finishing.isEmpty
        if !lingering, let m = MirasLiveBuild.current(moments, now: now), !MirasLiveHide.isHidden(m, stored: hidden) { plan.wanted = m }
        return plan
    }
}
