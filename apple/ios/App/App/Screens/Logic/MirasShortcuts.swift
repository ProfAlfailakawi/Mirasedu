import Foundation

// MARK: - Shortcuts, Siri, Spotlight and the interactive widget: the pure rules
//
// One student/teacher app, one vocabulary: the person names a *kind* of screen («امتحاناتي», «مقرراتي»)
// and the signed-in role decides which of its own screens that is. Nothing here reaches the network or
// reads anything the person's own screens did not already show; exam questions and other people's data
// are never part of a reading, so they cannot reach Siri, Spotlight or a widget.

/// The screens a shortcut can open, named role-neutrally.
enum MirasShortcutScreen: String, CaseIterable, Codable, Sendable {
    case home, courses, exams, projects, alerts, timeline, students, questions, submissions, codes

    var title: String {
        switch self {
        case .home: return "الرئيسية"
        case .courses: return "المقررات"
        case .exams: return "الاختبارات"
        case .projects: return "المشاريع"
        case .alerts: return "التنبيهات"
        case .timeline: return "السجل"
        case .students: return "الطلبة"
        case .questions: return "بنك الأسئلة"
        case .submissions: return "التسليمات"
        case .codes: return "أكواد التفعيل"
        }
    }

    var symbol: String {
        switch self {
        case .home: return "house"
        case .courses: return "book.closed"
        case .exams: return "checklist"
        case .projects: return "paperplane"
        case .alerts: return "bell"
        case .timeline: return "clock.arrow.circlepath"
        case .students: return "person.2"
        case .questions: return "questionmark.bubble"
        case .submissions: return "tray.full"
        case .codes: return "ticket"
        }
    }

    /// The destination this screen is for the signed-in role (always one the role has: see MirasLink).
    func destination(for role: MirasRole) -> String {
        if role == .student {
            switch self {
            case .home, .courses, .codes, .students, .questions: return "overview"
            case .exams: return "quizzes"
            case .projects: return "projects"
            case .alerts: return "alerts"
            case .timeline, .submissions: return "timeline"
            }
        }
        switch self {
        case .home, .exams, .alerts, .timeline: return "home"
        case .courses: return "sections"
        case .projects, .submissions: return "submissions"
        case .students: return "students"
        case .questions: return "questions"
        case .codes: return "codes"
        }
    }

    /// The destination for one course: the screen that lists the person's courses.
    static func courseDestination(code: String, role: MirasRole) -> String {
        MirasShortcutScreen.courses.destination(for: role) + "#course:" + code
    }
}

/// «امتحاني القادم» and the widget's pages: what is next, read from the stored briefing.
enum MirasNext {
    /// Items still ahead (or running) at `date`, the running ones first, then by start (or due date).
    static func upcoming(_ b: MirasBriefing?, at date: Date, examsOnly: Bool = false) -> [MirasBriefing.Item] {
        guard let b else { return [] }
        let live = b.items.filter { ($0.end ?? .distantFuture) > date && (!examsOnly || $0.kind == "exam") }
        func key(_ i: MirasBriefing.Item) -> Date { i.start.map { $0 <= date ? .distantPast : $0 } ?? (i.end ?? .distantFuture) }
        return live.sorted { a, c in
            let ka = key(a), kc = key(c)
            if ka != kc { return ka < kc }
            return (a.end ?? .distantFuture) < (c.end ?? .distantFuture)
        }
    }

    /// The pages of the «امتحاني القادم» widget: the exams ahead; with none, whatever else is ahead (projects).
    static func widgetItems(_ b: MirasBriefing?, at date: Date) -> [MirasBriefing.Item] {
        let exams = upcoming(b, at: date, examsOnly: true)
        return exams.isEmpty ? upcoming(b, at: date) : exams
    }

    /// The next exam (running or upcoming) for the signed-in person.
    static func exam(_ b: MirasBriefing?, at date: Date) -> (item: MirasBriefing.Item, running: Bool)? {
        guard let first = upcoming(b, at: date, examsOnly: true).first else { return nil }
        return (first, isRunning(first, at: date))
    }

    static func isRunning(_ i: MirasBriefing.Item, at date: Date) -> Bool {
        guard let s = i.start else { return i.kind != "exam" }
        return s <= date && (i.end ?? .distantFuture) > date
    }

    /// The moment the countdown runs to: the start while waiting, else the end.
    static func target(_ i: MirasBriefing.Item, at date: Date) -> Date? {
        if let s = i.start, s > date { return s }
        return i.end
    }

    /// 0…1 for the countdown ring. Running: the share of the window already gone. Waiting: how close the
    /// start is within the last week (a week away or more reads as an empty ring).
    static func progress(_ i: MirasBriefing.Item, at date: Date) -> Double {
        if let s = i.start, s > date {
            let week: TimeInterval = 7 * 86_400
            return min(1, max(0, 1 - s.timeIntervalSince(date) / week))
        }
        guard let e = i.end else { return 0 }
        let s = i.start ?? e.addingTimeInterval(-7 * 86_400)
        let total = e.timeIntervalSince(s)
        guard total > 0 else { return 1 }
        return min(1, max(0, date.timeIntervalSince(s) / total))
    }

    /// The widget's page after a step (wraps both ways; 0 when there is nothing).
    static func page(_ current: Int, step: Int, count: Int) -> Int {
        guard count > 0 else { return 0 }
        return ((current + step) % count + count) % count
    }

    /// The screen an item opens.
    static func destination(for i: MirasBriefing.Item, role: MirasRole) -> String {
        if role == .student { return i.kind == "project" ? "projects" : "quizzes" }
        return i.kind == "project" ? "submissions" : "home"
    }
}

/// What Spotlight indexes for this person: the role's screens, their own upcoming items (title, course code
/// and when), and their own courses. Never a question, an answer, a grade or another person's name.
enum MirasSpotlightPlan {
    struct Entry: Equatable {
        var id: String
        var title: String
        var detail: String
        var keywords: [String]
    }

    static func entries(_ b: MirasBriefing, role: MirasRole, screens: [(id: String, title: String)]) -> [Entry] {
        var out = screens.map { Entry(id: $0.id, title: "مِراس — " + $0.title, detail: "افتح \($0.title)", keywords: [$0.title]) }
        for i in b.items {
            // One identifier per item (destination#item): entries of the same destination must not replace one another.
            out.append(Entry(id: MirasNext.destination(for: i, role: role) + "#" + i.id, title: i.title,
                             detail: [i.course, i.detail].filter { !$0.isEmpty }.joined(separator: " · "), keywords: [i.course].filter { !$0.isEmpty }))
        }
        for c in b.courses ?? [] {
            out.append(Entry(id: MirasShortcutScreen.courseDestination(code: c.code, role: role), title: c.name,
                             detail: c.name == c.code ? "مقرر" : "مقرر · \(c.code)", keywords: [c.code, "مقرر", "course"]))
        }
        return out
    }
}

/// The Control Center control («مراقبة الاختبار» / «اختباري القادم»): one button whose target follows the
/// signed-in role. A teacher lands on the exam monitor (the teacher home, where open exams are followed);
/// a student lands on the exams screen at their next exam. It only opens a screen: it never starts an exam.
enum MirasExamControl {
    static func destination(_ b: MirasBriefing?, role: MirasRole, at date: Date) -> String {
        guard role == .student else { return MirasShortcutScreen.exams.destination(for: role) }
        guard let next = MirasNext.exam(b, at: date) else { return MirasShortcutScreen.exams.destination(for: .student) }
        return MirasNext.destination(for: next.item, role: .student) + "#" + next.item.id
    }

    /// The label the control shows: the stored reading's role, else the student wording.
    static func isTeacher(_ b: MirasBriefing?) -> Bool { b?.role == "teacher" }
    static func title(isTeacher: Bool) -> String { isTeacher ? "مراقبة الاختبار" : "اختباري القادم" }
    static func symbol(isTeacher: Bool) -> String { isTeacher ? "eye" : "hourglass" }
}

/// «إخفاء» on the Live Activity: the person hides the activity for *this* exam or project only; the next one
/// still shows. The key is the item's title and end, the same fields the activity itself carries.
enum MirasLiveHide {
    static let defaultsKey = "miras.liveHidden"
    static func key(title: String, end: Date) -> String { "\(title)|\(Int(end.timeIntervalSince1970))" }
    static func isHidden(_ item: MirasBriefing.Item, stored: String?) -> Bool {
        guard let stored, let end = item.end else { return false }
        return stored == key(title: item.title, end: end)
    }
}
