import Foundation

// MARK: - What crosses to the wrist (the iPhone builds it, the watch reads it)
//
// The kit's `WatchSnapshot` is generic: a list of items with a state word, a count and two times. Miras's reading is a handful of
// KINDS, TIMES and COUNTS per role, so each fact rides in one item, found by its fixed id. Nothing here is a person or a piece of work:
// no name, no email, no course, no title of an exam or a project, no question, no answer, no mark, no grade, no note. The wrist
// says «مشروع · 5 ساعات», never which project. The iPhone side is `MirasWristReading.student` / `.teacher` (Screens/Logic/MirasWatchBuild.swift);
// the watch and its faces read it back with `MirasWristWire.reading(from:)`. Foundation only, so the unit tests run it.

/// The roles that have a wrist screen. Every other (or unknown) role gets the plain «open on the iPhone» state.
enum MirasWristRole: String, Codable, Equatable {
    case student, teacher, supervisor, phone

    /// The app's own role names (`MirasRole` in Screens/Logic/MirasLogic.swift: student, teacher, admin).
    static func of(_ appRole: String) -> MirasWristRole {
        switch appRole {
        case "student": return .student
        case "teacher": return .teacher
        case "admin": return .supervisor
        default: return .phone
        }
    }
}

/// What a deadline is, in one word: never which one.
enum MirasWristKind: String, Codable, Equatable {
    case exam, project
    /// The teacher's private extension of a project.
    case extended = "extension"
}

struct MirasWristReading: Codable, Equatable {
    // MARK: Student

    struct Due: Codable, Equatable {
        var kind: MirasWristKind
        /// When an exam opens (nil for everything else).
        var opens: Date?
        var end: Date
    }

    struct Student: Codable, Equatable {
        /// The nearest three, soonest first (an exam not yet open counts from its opening).
        var due: [Due] = []
        /// «أُرجع لك»: the moment the returned work must be handed in again.
        var returnedUntil: Date?
        /// An exam is being sat right now: when it closes. The wrist shows the counter and nothing else.
        var sitting: Date?
        /// Handed in a moment ago (the kit's calm «done»): the kind and when.
        var doneKind: MirasWristKind?
        var doneAt: Date?
    }

    // MARK: Teacher

    struct Exam: Codable, Equatable {
        var opens: Date?
        var end: Date
        /// How many are sitting it and how many of them are flagged: the server's own counts (see `MirasWatchLink.serverMoments`), nil until it answers.
        var sitting: Int?
        var flagged: Int?
    }

    struct Teacher: Codable, Equatable {
        /// Handed-in work with no mark yet.
        var grading = 0
        /// Of those, how many are late: the server's own count, nil until it answers.
        var late: Int?
        /// The teacher's own exam that is running now, else the next one within half a day.
        var exam: Exam?
        /// A project's hand-ins «سلّم 18 من 30»: the server's own counts, nil until it answers.
        var handedIn: Int?
        var roster: Int?
    }

    // MARK: Supervisor

    struct Supervisor: Codable, Equatable {
        /// Requests waiting for the administrator (the same count the home screen shows).
        var requests = 0
    }

    var role: MirasWristRole = .phone
    /// A short hash of the account: only for the haptic ledger's event ids. Never shown.
    var event = ""
    var student: Student?
    var teacher: Teacher?
    var supervisor: Supervisor?
}

/// The few numbers both sides agree on (the phone's builder and the wrist's rules).
enum MirasWristRules {
    /// «Time is over» and «handed in» stay this long, as on the Lock Screen card.
    static let linger: TimeInterval = 15 * 60
    /// A cue is tapped only while it is this young (seconds past its moment).
    static let callFreshness: TimeInterval = 120
    static let reminderFreshness: TimeInterval = 300
    /// The reminder before a deadline.
    static let hourBefore: TimeInterval = 3600
    /// A teacher's next exam counts when it starts within this.
    static let examHorizon: TimeInterval = 12 * 3600
}

enum MirasWristWire {
    /// The kit keeps at most this many items; the wrist needs a handful.
    static let limit = WatchSnapshot.limit
    static let dueCap = 3

    // Item ids (the wire format: add, never rename).
    static let due = "due.", returned = "ret", sitting = "sit", done = "done"
    static let grading = "grading", exam = "exam", hand = "hand", requests = "requests"

    /// A 32-bit FNV hash for the haptic ledger's event ids. It is NOT secrecy: it only keeps ids short and stable, and nothing sensitive is
    /// ever hashed to hide it.
    static func hash(_ text: String) -> String {
        var h: UInt32 = 2_166_136_261
        for b in text.utf8 { h = (h ^ UInt32(b)) &* 16_777_619 }
        return String(h, radix: 16)
    }

    /// A fixed moment for facts that carry no time, so that the same reading is always the same bytes.
    private static func still(_ order: Int) -> (Date, Date) {
        (Date(timeIntervalSince1970: Double(order)), Date(timeIntervalSince1970: Double(order) + 1))
    }

    private static func fact(_ id: String, order: Int, code: String = "", state: String = "", count: Int = 0, from: Date? = nil, to: Date? = nil) -> WatchItem {
        let s = still(order)
        let start = from ?? s.0
        var end = to ?? s.1
        if end <= start { end = start.addingTimeInterval(1) }
        return WatchItem(id: id, source: id, title: "", code: String(code.prefix(24)), place: "", start: start, end: end,
                         symbol: "", state: String(state.prefix(24)), count: max(count, 0))
    }

    // MARK: The iPhone's side

    static func snapshot(_ r: MirasWristReading, readAt: Date, sentAt: Date, zone: TimeZone) -> WatchSnapshot {
        var items: [WatchItem] = []
        switch r.role {
        case .student:
            if let s = r.student {
                for (i, d) in s.due.prefix(dueCap).enumerated() {
                    // An exam keeps its opening (a span longer than a second says it is real); a project has only its end.
                    items.append(fact(due + String(i), order: 10 + i, state: d.kind.rawValue, from: d.opens ?? d.end.addingTimeInterval(-1), to: d.end))
                }
                if let u = s.returnedUntil { items.append(fact(returned, order: 20, from: u.addingTimeInterval(-1), to: u)) }
                if let u = s.sitting { items.append(fact(sitting, order: 21, from: u.addingTimeInterval(-1), to: u)) }
                if let k = s.doneKind, let at = s.doneAt { items.append(fact(done, order: 22, state: k.rawValue, from: at, to: at.addingTimeInterval(1))) }
            }
        case .teacher:
            if let t = r.teacher {
                items.append(fact(grading, order: 0, code: t.late.map { "l\($0)" } ?? "", count: t.grading))
                if let e = t.exam {
                    items.append(fact(exam, order: 1, code: e.flagged.map { "f\($0)" } ?? "", state: e.sitting == nil ? "" : "counted", count: e.sitting ?? 0,
                                      from: e.opens ?? e.end.addingTimeInterval(-1), to: e.end))
                }
                if let h = t.handedIn { items.append(fact(hand, order: 2, code: t.roster.map { "r\($0)" } ?? "", state: "counted", count: h)) }
            }
        case .supervisor:
            if let s = r.supervisor { items.append(fact(requests, order: 0, count: s.requests)) }
        case .phone:
            break
        }
        let kept = Array(items.prefix(limit))
        return WatchSnapshot(status: .signedIn, readAt: readAt, sentAt: sentAt, zone: zone.identifier,
                             term: "\(r.role.rawValue).\(r.event)", weekend: false, items: kept, total: kept.count, beyond: 0, badge: nil)
    }

    // MARK: The watch's side

    static func reading(from s: WatchSnapshot) -> MirasWristReading? {
        guard s.status == .signedIn else { return nil }
        let parts = s.term.split(separator: ".", maxSplits: 1, omittingEmptySubsequences: false).map(String.init)
        guard let first = parts.first, let role = MirasWristRole(rawValue: first) else { return nil }
        var r = MirasWristReading(role: role, event: parts.count > 1 ? parts[1] : "")
        let byID = Dictionary(s.items.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        func number(_ code: String, _ prefix: Character) -> Int? { code.first == prefix ? Int(code.dropFirst()) : nil }
        func realSpan(_ i: WatchItem) -> Bool { i.end.timeIntervalSince(i.start) > 1.5 }
        switch role {
        case .student:
            var x = MirasWristReading.Student()
            let rows = s.items.filter { $0.id.hasPrefix(due) }.sorted { $0.id < $1.id }
            x.due = rows.compactMap { i in
                MirasWristKind(rawValue: i.state).map { MirasWristReading.Due(kind: $0, opens: realSpan(i) ? i.start : nil, end: i.end) }
            }
            x.returnedUntil = byID[returned]?.end
            x.sitting = byID[sitting]?.end
            if let d = byID[done], let k = MirasWristKind(rawValue: d.state) { x.doneKind = k; x.doneAt = d.start }
            r.student = x
        case .teacher:
            var x = MirasWristReading.Teacher()
            x.grading = byID[grading]?.count ?? 0
            x.late = byID[grading].flatMap { number($0.code, "l") }
            if let e = byID[exam] {
                x.exam = MirasWristReading.Exam(opens: realSpan(e) ? e.start : nil, end: e.end,
                                                 sitting: e.state == "counted" ? e.count : nil, flagged: number(e.code, "f"))
            }
            if let h = byID[hand], h.state == "counted" { x.handedIn = h.count; x.roster = number(h.code, "r") }
            r.teacher = x
        case .supervisor:
            r.supervisor = MirasWristReading.Supervisor(requests: byID[requests]?.count ?? 0)
        case .phone:
            break
        }
        return r
    }

    // MARK: Handoff routes (`WatchHandoff.route` allows letters, digits, - _ /)

    /// What the watch offers for Handoff, and the app destination the iPhone opens for it (the app still checks it against the signed-in role).
    static let routes: [String: String] = ["quizzes": "quizzes", "projects": "projects", "alerts": "alerts", "submissions": "submissions", "home": "home"]

    static func destination(forRoute route: String) -> String? { routes[route] }

    /// The route a role's «open on the iPhone» button names.
    static func route(for role: MirasWristRole, reading r: MirasWristReading? = nil, now: Date = Date()) -> String {
        switch role {
        case .student:
            if r?.student?.sitting != nil { return "quizzes" }
            if r?.student?.returnedUntil != nil { return "projects" }
            return (r?.student?.due.first?.kind ?? .exam) == .exam ? "quizzes" : "projects"
        case .teacher: return "submissions"
        case .supervisor: return "home"
        case .phone: return "alerts"
        }
    }

    /// The `NSUserActivity` type of the watch's handoff and the key of its route: the kit's `WatchHandoff` rule
    /// (`<iPhone bundle id>.watch.open`, `route`), repeated here because the iPhone app does not build the kit's pattern file.
    /// A unit test holds the two together. The type is declared in the app's Info.plist (`NSUserActivityTypes`).
    static func handoffType(bundleID: String) -> String { "\(bundleID).watch.open" }
    static let routeKey = "route"
}

extension MirasWristReading {
    /// The platform's clock: every time on the wrist is read in it, wherever the watch is.
    static let kuwait = TimeZone(identifier: "Asia/Kuwait") ?? .current
}
