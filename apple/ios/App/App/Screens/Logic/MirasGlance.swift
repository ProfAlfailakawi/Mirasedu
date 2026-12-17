import Foundation

// MARK: - What the Home Screen widgets show
//
// The server's answer (src/server/live/miras-widget.ts) has this shape, and the open app builds the same one from the screens'
// own reading. Kinds, times, course codes and names, and for a teacher how many submissions wait for marking. Never a title,
// a grade, a score, a question or a person's name. Foundation only, so the unit tests run it.

struct MirasGlance: Codable, Equatable, Sendable {
    struct Item: Codable, Equatable, Hashable, Sendable {
        var id: String          // "exam:<id>" | "project:<id>"
        var kind: String        // "exam" | "project"
        var course: String
        var end: Date
        var start: Date? = nil
        var due: Date? = nil
        /// "returned" | "extended"
        var state: String? = nil

        var isExam: Bool { kind == "exam" }
        func running(at now: Date) -> Bool { isExam && (start ?? .distantPast) <= now && end > now }
        /// The instant the countdown runs to. Past `end` there is none: it never counts below zero.
        func target(at now: Date) -> Date? {
            guard end > now else { return nil }
            if let start, start > now { return start }
            if let due, due > now { return due }
            return end
        }
        /// The day it is marked on: an exam when it opens, a project when it is due.
        var mark: Date { isExam ? (start ?? end) : (due ?? end) }
    }
    struct Course: Codable, Equatable, Hashable, Sendable {
        var code: String
        var name: String
    }

    var role: String            // "student" | "teacher"
    var items: [Item]
    var waiting: Int = 0
    var courses: [Course] = []

    static let limits = GlanceLimits(oldMinutes: 12 * 60, expiredMinutes: 48 * 60)
    static let maxItems = 30
    static let automatic = "auto"

    var teacher: Bool { role == "teacher" }

    func ahead(at now: Date) -> [Item] { items.filter { $0.end > now } }

    /// The next exam: one running now first, else the soonest to open.
    func exams(at now: Date) -> [Item] {
        ahead(at: now).filter(\.isExam).sorted {
            let a = $0.running(at: now) ? .distantPast : $0.mark, b = $1.running(at: now) ? .distantPast : $1.mark
            return a == b ? $0.id < $1.id : a < b
        }
    }

    /// The submissions ahead, the nearest deadline first.
    func works(at now: Date) -> [Item] {
        ahead(at: now).filter { !$0.isExam }.sorted {
            let a = $0.target(at: now) ?? $0.end, b = $1.target(at: now) ?? $1.end
            return a == b ? $0.id < $1.id : a < b
        }
    }

    func courseName(_ code: String) -> String { courses.first { $0.code == code }?.name ?? code }

    /// The chosen course. No choice keeps everything; one that is gone falls back to everything (`missing` says so).
    func only(course chosen: String?) -> (reading: MirasGlance, name: String?, missing: Bool) {
        guard let chosen, chosen != Self.automatic else { return (self, nil, false) }
        guard let course = courses.first(where: { $0.code == chosen }) else { return (self, nil, true) }
        var out = self
        out.items = items.filter { $0.course == chosen }
        out.waiting = 0     // The server's count is for all courses: it is never shown under one course's name.
        return (out, course.name, false)
    }

    // MARK: The week

    struct Day: Equatable, Sendable {
        var date: Date
        var exams: Int
        var works: Int
    }

    static var calendar: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Asia/Kuwait") ?? .current
        return c
    }

    /// Seven days starting today (Kuwait), each with its exams and submissions.
    func week(from now: Date) -> [Day] {
        let cal = Self.calendar, today = cal.startOfDay(for: now), live = ahead(at: now)
        return (0..<7).map { offset in
            let day = cal.date(byAdding: .day, value: offset, to: today) ?? today
            // A running exam that opened earlier still belongs to today.
            let on = live.filter { cal.isDate(max($0.mark, today), inSameDayAs: day) }
            return Day(date: day, exams: on.filter(\.isExam).count, works: on.count - on.filter(\.isExam).count)
        }
    }

    static func days(from now: Date, to date: Date) -> Int {
        calendar.dateComponents([.day], from: calendar.startOfDay(for: now), to: calendar.startOfDay(for: date)).day ?? 0
    }

    /// The instants at which something on a widget changes by itself.
    func moments(after now: Date) -> [Date] {
        let cal = Self.calendar, today = cal.startOfDay(for: now)
        let midnights = (1...7).compactMap { cal.date(byAdding: .day, value: $0, to: today) }
        return ahead(at: now).flatMap { [$0.start, $0.due, $0.end].compactMap { $0 } } + midnights
    }

    /// Something close enough to be worth asking the server again sooner.
    func busy(at now: Date) -> Bool { exams(at: now).contains { ($0.target(at: now) ?? .distantFuture).timeIntervalSince(now) < 2 * 3600 } }

    // MARK: From the app's own screens

    private static func whole(_ d: Date?) -> Date? { d.map { Date(timeIntervalSince1970: $0.timeIntervalSince1970.rounded(.down)) } }

    private static func courseList(_ items: [Item], _ own: [MirasBriefing.Course]) -> [Course] {
        var names: [String: String] = [:]
        for c in own where !c.code.isEmpty { names[c.code] = String(c.name.prefix(60)) }
        let codes = Set(items.map(\.course) + own.map(\.code)).filter { !$0.isEmpty }.sorted()
        return codes.prefix(20).map { Course(code: $0, name: names[$0] ?? $0) }
    }

    private static func order(_ items: [Item]) -> [Item] {
        Array(items.sorted { $0.end == $1.end ? $0.id < $1.id : $0.end < $1.end }.prefix(maxItems))
    }

    /// A student's: the card's own moments (the same rules as the server), with each one's course.
    static func student(state: MRow, courses: [MirasBriefing.Course], now: Date) -> MirasGlance {
        var codes: [String: String] = [:]
        for e in state.rows("exams") { codes["exam:" + e.s("id")] = e.s("courseCode") }
        for p in state.rows("projects") { codes["project:" + p.s("id")] = p.s("courseCode") }
        var best: [String: (rank: Int, item: Item)] = [:]
        for m in MirasLiveBuild.studentMoments(state: state, now: now) {
            guard m.doneAt == nil, m.end > now else { continue }
            let kind: String
            switch m.kind {
            case "exam": kind = "exam"
            case "project", "returned", "extension": kind = "project"
            default: continue
            }
            let parts = m.key.split(separator: ":")
            guard parts.count > 1 else { continue }
            let id = "\(kind):\(parts[1])"
            let rank = m.kind == "returned" ? 3 : m.kind == "extension" ? 2 : 1
            if (best[id]?.rank ?? 0) >= rank { continue }
            var item = Item(id: id, kind: kind, course: codes[id] ?? "", end: whole(m.end) ?? m.end, start: whole(m.start), due: whole(m.due))
            if m.kind == "returned" { item.state = "returned" }
            if m.kind == "extension" { item.state = "extended" }
            best[id] = (rank, item)
        }
        let items = order(best.values.map(\.item))
        return MirasGlance(role: "student", items: items, waiting: 0, courses: courseList(items, courses))
    }

    /// A teacher's: their exams still open or ahead, their projects still due, and the marking that waits.
    static func teacher(workspace: MirasWorkspace, courses: [MirasBriefing.Course], waiting: Int, now: Date) -> MirasGlance {
        var items: [Item] = []
        for e in workspace.exams where MirasStudentView.isLive(e) {
            guard let end = MirasTime.deadline(e.s("close")), end > now else { continue }
            items.append(Item(id: "exam:" + e.s("id"), kind: "exam", course: e.s("courseCode"), end: whole(end) ?? end, start: whole(MirasTime.start(e.s("open")))))
        }
        for p in workspace.projects where MirasStudentView.isLive(p) {
            guard let due = MirasTime.deadline(p.first("dueDate", "closeDate")), due > now else { continue }
            items.append(Item(id: "project:" + p.s("id"), kind: "project", course: p.s("courseCode"), end: whole(due) ?? due))
        }
        let out = order(items)
        return MirasGlance(role: "teacher", items: out, waiting: max(0, min(waiting, 9999)), courses: courseList(out, courses))
    }

    /// What an earlier build of the app left behind: a widget already on a Home Screen never goes blank after the update.
    /// Titles are dropped; a submission count is all a teacher's old briefing carries.
    init(briefing b: MirasBriefing) {
        let items = b.items.compactMap { i -> Item? in
            guard i.kind == "exam" || i.kind == "project", let end = i.end else { return nil }
            return Item(id: i.id, kind: i.kind, course: i.course, end: end, start: i.start)
        }
        self.init(role: b.role == "teacher" ? "teacher" : "student", items: Self.order(items),
                  waiting: b.role == "teacher" ? b.primaryCount : 0, courses: Self.courseList(items, b.courses ?? []))
    }

    init(role: String, items: [Item], waiting: Int = 0, courses: [Course] = []) {
        self.role = role; self.items = items; self.waiting = waiting; self.courses = courses
    }

    /// The server's reading (or the app's own, stored the same way); before there is one, the earlier build's briefing.
    static func current(saved: GlanceSaved<MirasGlance>?, briefing: MirasBriefing?) -> (reading: MirasGlance, checkedAt: Date)? {
        if let saved { return (saved.reading, saved.checkedAt) }
        guard let briefing, !briefing.account.isEmpty else { return nil }
        return (MirasGlance(briefing: briefing), briefing.updatedAt)
    }
}

enum MirasGlanceState: Equatable {
    case signedOut
    case reading(MirasGlance, age: GlanceAge, checkedAt: Date)

    static func of(_ current: (reading: MirasGlance, checkedAt: Date)?, now: Date) -> MirasGlanceState {
        guard let current else { return .signedOut }
        return .reading(current.reading, age: MirasGlance.limits.age(of: current.checkedAt, at: now), checkedAt: current.checkedAt)
    }
    /// The reading while its numbers may still be shown.
    var shown: MirasGlance? { if case .reading(let g, let age, _) = self, age != .expired { return g }; return nil }
    var old: Bool { if case .reading(_, .old, _) = self { return true }; return false }
    var oldSince: Date? { if case .reading(_, .old, let at) = self { return at }; return nil }
    var teacher: Bool { if case .reading(let g, _, _) = self { return g.teacher }; return false }
}

enum MirasGlanceWords {
    static func exams(_ n: Int) -> String {
        switch n { case 0: return "لا اختبارات"; case 1: return "اختبار"; case 2: return "اختباران"; case 3...10: return "\(n) اختبارات"; default: return "\(n) اختباراً" }
    }
    static func works(_ n: Int) -> String {
        switch n { case 0: return "لا تسليمات"; case 1: return "تسليم"; case 2: return "تسليمان"; case 3...10: return "\(n) تسليمات"; default: return "\(n) تسليماً" }
    }
    /// «اختبار · تسليمان», or a calm sentence.
    static func week(_ days: [MirasGlance.Day]) -> String {
        let e = days.reduce(0) { $0 + $1.exams }, w = days.reduce(0) { $0 + $1.works }
        if e == 0 && w == 0 { return "أسبوع هادئ" }
        return [e > 0 ? exams(e) : nil, w > 0 ? works(w) : nil].compactMap { $0 }.joined(separator: " · ")
    }

    static func heading(_ i: MirasGlance.Item, at now: Date) -> String {
        if i.isExam { return i.running(at: now) ? "اختبار يجري الآن" : "الاختبار القادم" }
        if i.state == "returned" { return "أُرجع لك" }
        if i.state == "extended" { return "تمديدك" }
        return "التسليم القادم"
    }

    /// The word before the countdown.
    static func until(_ i: MirasGlance.Item, at now: Date) -> String {
        if i.isExam { return i.running(at: now) ? "ينتهي بعد" : "يبدأ بعد" }
        if i.state == "returned" { return "أعد التسليم خلال" }
        if let due = i.due, due <= now { return "تنتهي المهلة بعد" }
        return "يُسلَّم بعد"
    }

    /// Days from the calendar, for anything a day or more away.
    static func days(_ n: Int) -> (number: String, unit: String) {
        switch n {
        case ...1: return ("1", "يوم")
        case 2: return ("2", "يومان")
        case 3...10: return ("\(n)", "أيام")
        default: return ("\(n)", "يوماً")
        }
    }

    private static func formatter(_ format: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: "ar_KW@numbers=latn")
        f.calendar = MirasGlance.calendar
        f.timeZone = MirasGlance.calendar.timeZone
        f.dateFormat = format
        return f
    }
    static func weekday(_ d: Date) -> String { formatter("EEEEE").string(from: d) }
    static func dayNumber(_ d: Date) -> String { formatter("d").string(from: d) }
    static func when(_ d: Date) -> String { formatter("EEEE d/M · H:mm").string(from: d) }
    /// «آخر تحديث أمس 14:05»: a fixed moment, so a widget drawn once never goes wrong with time.
    static func stale(_ at: Date, now: Date) -> String {
        let days = MirasGlance.days(from: at, to: now)
        let stamp = days <= 0 ? formatter("H:mm").string(from: at) : days == 1 ? "أمس " + formatter("H:mm").string(from: at) : formatter("d/M").string(from: at)
        return "آخر تحديث " + stamp
    }
}
