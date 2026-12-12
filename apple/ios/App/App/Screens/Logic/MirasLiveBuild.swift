import Foundation

// The exam / project Live Activity: which moments a person has, which one the card follows and what it says. Pure Foundation, so
// the tests run the file that ships. The same rules run on the server (src/server/live/miras-live.ts) and on Android
// (MirasLiveLogic.java); apple/NativeTests/Tests/NativeCoreTests/miras-live-contract.json is written from the server's code and
// decoded by this app's tests, so a field changed on one side only fails one suite.
//
// What may reach a Lock Screen: the KIND (exam, project, returned, extension, hand-ins, grading, grades), up to two moments,
// a few COUNTS (how many sit, hand in or wait: numbers only), «handed in» and a language flag. Never an exam or project title,
// a course, a name, a grade, a score or an answer.

/// What the card carries. Dates are seconds since 2001 (Swift's default `Date` coding), which is also what the server pushes.
/// `due`, `n`, `of`, `m` and `more` are absent from the JSON when they have no value, so a card from an older build or server
/// decodes as it always did.
struct MirasLiveCardState: Codable, Hashable {
    var kind: String          // "exam" | "project" | "returned" | "extension" | "handins" | "grading" | "grades"
    var opens: Date?          // when the exam opens (nil for everything else)
    var end: Date
    var arabic: Bool
    var done: Bool            // handed in: the card says so for a while, then goes
    var due: Date?            // a project's due date, when it is earlier than its close (the grace between them)
    var n: Int?               // a teacher's count: sitting, handed in, waiting for marking, handed in to release
    var of: Int?              // the roster size, when known
    var m: Int?               // flagged (exam) or late attempts (grading)
    var more: Int?            // how many other moments wait behind this card: the chip «و2 غيرها»
    var doneAt: Date? = nil   // when it was handed in (the server's time), on a «handed in» card only: the one moment may celebrate (MirasLiveLook.swift)
}

enum MirasLiveRules {
    /// An exam card appears this long before the exam opens.
    static let examLead: TimeInterval = 3600
    /// iOS ends any activity after eight hours: no exam window is longer than this.
    static let windowMax: TimeInterval = 7 * 3600
    /// A project card appears this long before its deadline. Longer than iOS's eight hours: the card is recycled (`cardLife`).
    static let projectWindow: TimeInterval = 24 * 3600
    /// «Time is over» and «handed in» stay this long, then the card goes.
    static let linger: TimeInterval = 15 * 60
    /// A card older than this is ended on purpose and the next generation started (the system ends one at eight hours).
    static let cardLife: TimeInterval = 7 * 3600 + 15 * 60
    /// A teacher's marking queue lasts this long after a project's due date; the release queue after an exam closes.
    static let gradingDays: TimeInterval = 7 * 86_400
    static let gradesDays: TimeInterval = 3 * 86_400
    /// A count is drawn as old after this long without news (the server's heartbeat is 30 minutes).
    static let countStale: TimeInterval = 35 * 60
    /// The key of the one card of this app (one live card per key).
    static let cardKey = "miras.live"
    /// The kinds of card, in the order of the role's written rank (a smaller number first when two end together).
    static let kinds = ["exam", "project", "returned", "extension", "handins", "grading", "grades"]
    static let rank: [String: Int] = ["returned": 1, "exam": 2, "project": 3, "extension": 4, "handins": 3, "grading": 4, "grades": 5]
    /// The kinds that may make the one sound.
    static let decisive: Set<String> = ["exam", "returned"]
    /// The kinds of a teacher (counts the server holds).
    static let teacherKinds: Set<String> = ["handins", "grading", "grades"]
}

/// One moment of a person that can still say something.
struct MirasLiveMoment: Equatable, Hashable {
    var key: String           // "exam:<id>", "project:<id>", "returned:<id>:<until>", "extension:<id>:<until>", "handins:<id>", ...
    var kind: String
    var start: Date?
    var end: Date
    var showFrom: Date
    var doneAt: Date?
    var due: Date? = nil
    var n: Int? = nil
    var of: Int? = nil
    var m: Int? = nil
    /// 0 ends soonest, 1 needs you (a queue), 2 only follows. Same numbers as the kit's `LivePriorityClass`.
    var cls: Int = 0
    var queue: Bool = false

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

    private static func sec(_ date: Date) -> Int { Int(date.timeIntervalSince1970) }

    // MARK: Moments

    /// A student's: the exams and projects of the courses they may see, as the web's own lists filter them.
    static func studentMoments(state: MRow, now: Date) -> [MirasLiveMoment] {
        let enrollments = state.rows("enrollments")
        let open: (MRow) -> Bool = { MirasStudentView.isLive($0) && MirasStudentView.courseOpen($0.s("courseCode"), enrollments: enrollments) }
        return moments(exams: state.rows("exams").filter(open), projects: state.rows("projects").filter(open),
                       submissions: state.rows("submissions"), student: true, now: now)
    }

    /// A teacher's: the server's own moments (`GET /api/miras-live/moments`: counts only the server holds). Until the server
    /// has answered, the teacher's own exams stand in, without counts.
    static func teacherMoments(exams: [MRow], now: Date) -> [MirasLiveMoment] {
        moments(exams: exams.filter { MirasStudentView.isLive($0) }, projects: [], submissions: [], student: false, now: now)
    }

    /// The server's answer, as moments. Anything that is not a well-formed moment is dropped; times are milliseconds.
    static func serverMoments(_ rows: [[String: Any]], now: Date) -> [MirasLiveMoment] {
        func date(_ v: Any?) -> Date? { (v as? NSNumber).map { Date(timeIntervalSince1970: $0.doubleValue / 1000) } }
        func int(_ v: Any?) -> Int? { (v as? NSNumber).map { max(0, min($0.intValue, 99_999)) } }
        var out: [MirasLiveMoment] = []
        for r in rows.prefix(maxMoments) {
            guard let key = r["key"] as? String, safe(key), let kind = r["kind"] as? String, MirasLiveRules.kinds.contains(kind),
                  let end = date(r["end"]), let showFrom = date(r["showFrom"]) else { continue }
            out.append(MirasLiveMoment(key: key, kind: kind, start: date(r["start"]), end: end, showFrom: showFrom, doneAt: date(r["done"]),
                                       due: date(r["due"]), n: int(r["n"]), of: int(r["of"]), m: int(r["m"]),
                                       cls: (r["cls"] as? NSNumber)?.intValue == 1 ? 1 : 0, queue: (r["queue"] as? Bool) == true))
        }
        return out.sorted(by: order)
    }

    private static func order(_ a: MirasLiveMoment, _ b: MirasLiveMoment) -> Bool { a.end == b.end ? a.key < b.key : a.end < b.end }

    /// Every moment that can still say something, soonest end first. A past one lingers for `linger` (the card says «time is
    /// over»); a handed-in one lingers as «done»; anything older is gone. The same rules as the server's `liveMoments`.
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
                let dueRaw = MirasTime.deadline(p.s("dueDate"))
                let ext = MirasTime.parse(p.s("myExtensionUntil"))
                let extActive = close != nil && ext != nil && ext! > close! && ext! > now
                // The teacher's resubmission window after a return: its own card («أُرجع لك»), which replaces the project's.
                if returned, let until = sub.flatMap({ MirasTime.parse($0.s("returnExceptionUntil")) }), until > now {
                    let end = max(until, close ?? .distantPast)
                    let back = sub.flatMap { MirasTime.parse($0.s("returnedAt")) ?? MirasTime.parse($0.s("updatedAt")) } ?? now
                    out.append(MirasLiveMoment(key: "returned:\(id):\(sec(until))", kind: "returned", start: nil, end: end,
                                               showFrom: min(now, max(back, end.addingTimeInterval(-MirasLiveRules.projectWindow))), doneAt: nil))
                    continue
                }
                guard let end = close else { continue }
                let done = handedIn ? sub.map(doneDate) : nil
                let alive = done.map { $0.addingTimeInterval(linger) > now } ?? (end.addingTimeInterval(linger) > now)
                // Once the project has closed and the person has a private extension, the extension's card replaces «time is over».
                if alive, !(extActive && done == nil && now >= end) {
                    out.append(MirasLiveMoment(key: "project:" + id, kind: "project", start: nil, end: end,
                                               showFrom: showFrom(kind: "project", start: nil, end: end), doneAt: done,
                                               due: (dueRaw != nil && dueRaw! < end) ? dueRaw : nil))
                }
                if extActive, done == nil, let ext {
                    out.append(MirasLiveMoment(key: "extension:\(id):\(sec(ext))", kind: "extension", start: nil, end: ext, showFrom: end, doneAt: nil))
                }
            }
        }
        return Array(out.sorted(by: order).prefix(maxMoments))
    }

    /// The moment a card follows now: the calm engine's pick (see MirasLiveCalm.swift). Without the person's memory and
    /// switches, which the controller adds.
    static func current(_ moments: [MirasLiveMoment], now: Date) -> MirasLiveMoment? {
        let key = MirasLiveCalm.pick(moments, now: now, hide: LiveHideMemory(), settings: LiveCalmSettings()).primary?.key
        return moments.first { $0.key == key }
    }

    /// What the card says for `moment`. `more` is the number of other moments behind it (the chip).
    static func state(_ moment: MirasLiveMoment, arabic: Bool, done: Bool = false, more: Int = 0) -> MirasLiveCardState {
        MirasLiveCardState(kind: moment.kind, opens: moment.start, end: moment.end, arabic: arabic, done: done, due: moment.due,
                           n: moment.n.map { max(0, min($0, 99_999)) }, of: moment.of.map { max(0, min($0, 99_999)) },
                           m: moment.m.map { max(0, min($0, 99_999)) }, more: more > 0 ? min(more, 99_999) : nil,
                           doneAt: done ? moment.doneAt : nil)
    }

    /// What the card shows when it is a state that has no moment behind it any more (the card lived on past a deleted exam).
    static func moment(matching token: String, in moments: [MirasLiveMoment]) -> MirasLiveMoment? {
        moments.first { $0.token == token }
    }

    /// The phase a card is in when its words change without any field changing: an exam that has opened, a project past its
    /// due date. A change of phase is one silent update (the server's `momentPhase`).
    static func phase(_ moment: MirasLiveMoment, now: Date) -> Int {
        switch moment.kind {
        case "exam": return (moment.start.map { $0 <= now } ?? false) ? 1 : 0
        case "project": return (moment.due.map { $0 <= now } ?? false) ? 1 : 0
        default: return 0
        }
    }

    /// The same, from what a card carries (for a card that is already on the screen).
    static func phase(_ state: MirasLiveCardState, now: Date) -> Int {
        switch state.kind {
        case "exam": return (state.opens.map { $0 <= now } ?? false) ? 1 : 0
        case "project": return (state.due.map { $0 <= now } ?? false) ? 1 : 0
        default: return 0
        }
    }
}

/// «إخفاء» (or a swipe) on the card: hides THIS moment only (`LiveHideMemory`, keyed by the moment's key, so a NEW event of the
/// same kind shows again); the next one shows. The token is the kind and the end, the same two fields the card itself carries,
/// so it also names a card the server started.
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
        /// The moment a card is wanted for (nil: none), and how many others wait behind it.
        var wanted: MirasLiveMoment?
        var others = 0
        /// A card older than `cardLife` is ended on purpose and the next generation started.
        var recycle: [String] = []
        /// Cards to finish now with «handed in» or «time is over», and how long they stay.
        var finishing: [(card: Card, final: MirasLiveCardState, linger: TimeInterval)] = []
        static func == (a: Plan, b: Plan) -> Bool {
            a.wanted == b.wanted && a.others == b.others && a.recycle == b.recycle
                && a.finishing.map { [$0.card.id, "\($0.linger)"] } == b.finishing.map { [$0.card.id, "\($0.linger)"] }
        }
    }

    static func plan(moments: [MirasLiveMoment], cards: [Card], hide: LiveHideMemory, settings: LiveCalmSettings, arabic: Bool, now: Date,
                     cardAge: [String: TimeInterval] = [:]) -> Plan {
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
        if !lingering {
            let pick = MirasLiveCalm.pick(moments, now: now, hide: hide, settings: settings)
            if let primary = pick.primary, let m = moments.first(where: { $0.key == primary.key }) {
                plan.wanted = m
                plan.others = pick.othersCount
                plan.recycle = cards.filter { (cardAge[$0.id] ?? 0) >= MirasLiveRules.cardLife }.map(\.id)
            }
        }
        return plan
    }
}
