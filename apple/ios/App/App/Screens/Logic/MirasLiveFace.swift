import Foundation

// What the card SAYS, as plain values: one face per state and moment in time, for every surface (Lock Screen, island,
// Always-On, Smart Stack, stand). The widget draws a face (MirasLiveFaceView.swift) and the gallery draws the same face, so what
// the pictures show is what ships. Pure Foundation: the tests run the file that ships.
//
// The Lock Screen is read by anyone who picks up the phone, so everything a face can say is in this file (`vocabulary`): a kind
// word, a time word, a number of people, a language. Never a title, a course, a name, a grade, a score or an answer.

struct MirasLiveFace: Equatable {
    enum Tone: Equatable { case calm, attention, urgent, done, muted }
    enum Hero: Equatable {
        /// A countdown the system keeps ticking by itself (`Text(timerInterval:)`).
        case countdown(Date)
        /// A count of people, Latin digits («18/30», «22»).
        case number(String)
        /// A status word («Time is over», «Handed in»): never `0:00`.
        case word(String)
    }
    enum Progress: Equatable {
        /// Time elapsed between two dates; `mark` (0...1) is where the due date sits on the bar (the grace after it is the rest).
        case time(since: Date, until: Date, mark: Double?)
        case count(Double)
    }
    enum Compact: Equatable { case countdown(Date), text(String), glyph(String) }
    struct Foot: Equatable { var label: String; var countdownTo: Date? }

    var kind: String
    var title: String
    /// Small words before the hero («ينتهي بعد»).
    var caption: String?
    var hero: Hero
    var foot: Foot?
    /// One more small badge («مخالفتان»).
    var flag: String?
    var tone: Tone
    var symbol: String
    /// «و2 غيرها», from the calm engine's chip.
    var chip: String?
    /// A count that is older than its stale date: drawn dimmed and said to be old, never as current.
    var old: Bool
    /// One word for the state a colour shows, so it is not carried by colour alone.
    var stateWord: String?
    var progress: Progress?
    var compact: Compact
    var showHide: Bool
    var arabic: Bool

    /// The card as one sentence, for VoiceOver.
    func spoken() -> String {
        var parts: [String?] = [title, caption]
        switch hero {
        case let .number(n): parts.append(n)
        case let .word(w): parts.append(w)
        case .countdown: break   // the countdown's own spoken value follows
        }
        parts += [foot?.label, flag, stateWord, chip, old ? Words.pick(arabic, "العدد قديم", "Count is old") : nil]
        return LiveSentence.join(parts.compactMap { $0 }.filter { !$0.isEmpty }, english: !arabic)
    }

    // MARK: Words

    enum Words {
        static func pick(_ arabic: Bool, _ ar: String, _ en: String) -> String { arabic ? ar : en }
        static func open(_ arabic: Bool) -> String { pick(arabic, "افتح", "Open") }
        static func hide(_ arabic: Bool) -> String { pick(arabic, "إخفاء", "Hide") }
        static func title(_ kind: String, arabic: Bool) -> String {
            switch kind {
            case "exam": return pick(arabic, "اختبار", "Exam")
            case "project": return pick(arabic, "مشروع", "Project")
            case "returned": return pick(arabic, "أُرجع لك", "Returned to you")
            case "extension": return pick(arabic, "تمديدك", "Your extension")
            case "handins": return pick(arabic, "تسليمات المشروع", "Project hand-ins")
            case "grading": return pick(arabic, "بانتظار التقدير", "Waiting for marking")
            default: return pick(arabic, "الدرجات غير منشورة", "Grades not released")
            }
        }
        /// Arabic counted nouns: 1 and 2 are the dual forms, 3 to 10 the plural, 11 and more the singular after the number.
        static func flagged(_ n: Int, arabic: Bool) -> String {
            switch n {
            case 1: return "مخالفة واحدة"
            case 2: return "مخالفتان"
            case 3...10: return "\(n) مخالفات"
            default: return "\(n) مخالفة"
            }
        }
        static func late(_ n: Int, arabic: Bool) -> String {
            switch n {
            case 1: return "متأخر واحد"
            case 2: return "متأخران"
            case 3...10: return "\(n) متأخرين"
            default: return "\(n) متأخرًا"
            }
        }
        static func symbol(_ kind: String) -> String {
            switch kind {
            case "exam": return "checklist"
            case "project": return "paperplane"
            case "returned": return "arrow.uturn.backward.circle"
            case "extension": return "clock.badge.checkmark"
            case "handins": return "tray.and.arrow.down"
            case "grading": return "square.and.pencil"
            default: return "chart.bar.doc.horizontal"
            }
        }
    }

    // MARK: Building a face

    /// - `staleDate`: the card's stale date, when it is known (a count older than it is drawn as old, and much older not at all).
    /// - `stale`: what a widget gets from the system (`context.isStale`): the count is old, how old is not known.
    static func make(state s: MirasLiveCardState, now: Date, staleDate: Date? = nil, stale: Bool = false) -> MirasLiveFace {
        let ar = s.arabic
        let w = Words.pick
        let title = Words.title(s.kind, arabic: ar)
        let symbol = Words.symbol(s.kind)
        let chip = s.more.flatMap { $0 > 0 ? LivePick(primary: nil, others: Array(repeating: placeholder, count: min($0, 99_999))).chip(english: !ar) : nil }
        let counts = MirasLiveRules.teacherKinds.contains(s.kind) || (s.kind == "exam" && s.n != nil)
        var freshness: LiveNumberDisplay = counts ? LiveFreshness.display(staleDate: staleDate, now: now) : .fresh
        if counts, stale, freshness == .fresh { freshness = .old }
        let over = s.end <= now
        let left = s.end.timeIntervalSince(now)

        func face(caption: String?, hero: Hero, foot: Foot? = nil, flag: String? = nil, tone: Tone, progress: Progress?, compact: Compact,
                  state: String? = nil, hide: Bool = true, symbolOverride: String? = nil) -> MirasLiveFace {
            MirasLiveFace(kind: s.kind, title: title, caption: caption, hero: hero, foot: foot, flag: flag,
                          tone: freshness == .old || freshness == .hidden ? .muted : tone, symbol: symbolOverride ?? symbol, chip: chip,
                          old: freshness != .fresh, stateWord: state, progress: freshness == .fresh ? progress : nil, compact: compact, showHide: hide, arabic: ar)
        }

        if s.done {
            return face(caption: nil, hero: .word(w(ar, "تم التسليم", "Handed in")), tone: .done, progress: nil, compact: .glyph("checkmark"),
                        hide: false, symbolOverride: "checkmark.circle.fill")
        }
        func timeUp(_ word: String) -> MirasLiveFace {
            face(caption: nil, hero: .word(word), tone: .urgent, progress: nil, compact: .glyph("hourglass.bottomhalf.filled"),
                 state: w(ar, "انتهى", "Over"), symbolOverride: "hourglass.bottomhalf.filled")
        }

        switch s.kind {
        case "exam":
            if let n = s.n, !over, s.opens.map({ $0 <= now }) ?? true {
                // A teacher's exam that is being sat: how many sit it, how many are flagged, and the time left.
                let shown = display(n, freshness)
                let flagged = s.m.flatMap { $0 > 0 && freshness == .fresh ? w(ar, Words.flagged($0, arabic: true), "\($0) flagged") : nil }
                return face(caption: w(ar, "يختبرون الآن", "Sitting now"), hero: .number(shown), foot: .init(label: w(ar, "ينتهي بعد", "Ends in"), countdownTo: s.end),
                            flag: flagged, tone: s.m.map { $0 > 0 } == true ? .attention : .calm, progress: nil, compact: .text(shown))
            }
            if over { return timeUp(w(ar, "انتهى الوقت", "Time is over")) }
            if let o = s.opens, o > now {
                return face(caption: w(ar, "يبدأ بعد", "Starts in"), hero: .countdown(o), tone: .calm,
                            progress: .time(since: o.addingTimeInterval(-MirasLiveRules.examLead), until: o, mark: nil), compact: .countdown(o))
            }
            let tone: Tone = left <= 600 ? .urgent : (left <= 1800 ? .attention : .calm)
            return face(caption: w(ar, "ينتهي بعد", "Ends in"), hero: .countdown(s.end), tone: tone,
                        progress: .time(since: s.opens ?? s.end.addingTimeInterval(-MirasLiveRules.windowMax), until: s.end, mark: nil),
                        compact: .countdown(s.end), state: tone == .urgent ? w(ar, "عاجل", "Urgent") : nil)
        case "project":
            if over { return timeUp(w(ar, "انتهى الوقت", "Time is over")) }
            let since = s.end.addingTimeInterval(-MirasLiveRules.projectWindow)
            if let due = s.due, due < s.end {
                let mark = min(1, max(0, due.timeIntervalSince(since) / s.end.timeIntervalSince(since)))
                if due > now {
                    // Zone 1: before the due date.
                    return face(caption: w(ar, "موعد التسليم بعد", "Due in"), hero: .countdown(due), tone: due.timeIntervalSince(now) <= 3600 ? .attention : .calm,
                                progress: .time(since: since, until: s.end, mark: mark), compact: .countdown(due))
                }
                // Zone 2: after the due date, before the close (accepted lateness).
                return face(caption: w(ar, "المهلة تنتهي بعد", "Grace ends in"), hero: .countdown(s.end), tone: left <= 3600 ? .urgent : .attention,
                            progress: .time(since: since, until: s.end, mark: mark), compact: .countdown(s.end), state: w(ar, "مهلة", "Grace"))
            }
            return face(caption: w(ar, "ينتهي بعد", "Ends in"), hero: .countdown(s.end), tone: left <= 900 ? .urgent : (left <= 3600 ? .attention : .calm),
                        progress: .time(since: since, until: s.end, mark: nil), compact: .countdown(s.end))
        case "returned", "extension":
            if over { return timeUp(w(ar, "انتهى الوقت", "Time is over")) }
            let caption = s.kind == "returned" ? w(ar, "أعد التسليم خلال", "Resubmit within") : w(ar, "ينتهي بعد", "Ends in")
            return face(caption: caption, hero: .countdown(s.end), tone: left <= 900 ? .urgent : .attention,
                        progress: .time(since: s.end.addingTimeInterval(-MirasLiveRules.projectWindow), until: s.end, mark: nil), compact: .countdown(s.end))
        case "handins":
            let n = s.n ?? 0
            let shown = display(n, freshness, of: s.of)
            let fraction = (s.of ?? 0) > 0 ? min(1, Double(n) / Double(s.of!)) : nil
            return face(caption: w(ar, "سلّموا", "Handed in"), hero: .number(shown),
                        foot: over ? nil : .init(label: w(ar, "الموعد بعد", "Due in"), countdownTo: s.end), tone: left <= 3600 && !over ? .attention : .calm,
                        progress: fraction.map { .count($0) }, compact: .text(display(n, freshness)))
        case "grading":
            let n = s.n ?? 0
            let late = s.m.flatMap { $0 > 0 && freshness == .fresh ? w(ar, Words.late($0, arabic: true), "\($0) late") : nil }
            return face(caption: w(ar, "تسليم ينتظر", "Awaiting you"), hero: .number(display(n, freshness)), flag: late,
                        tone: late == nil ? .calm : .attention, progress: nil, compact: .text(display(n, freshness)))
        default:
            let n = s.n ?? 0
            return face(caption: w(ar, "تسليمات بانتظار النشر", "Awaiting release"), hero: .number(display(n, freshness)), tone: .calm, progress: nil, compact: .text(display(n, freshness)))
        }
    }

    private static let placeholder = LiveCandidate(key: "x", kind: "x", priority: .followOnly)

    /// «18/30», «18», or «—» when the number is too old to show at all.
    private static func display(_ n: Int, _ freshness: LiveNumberDisplay, of total: Int? = nil) -> String {
        if freshness == .hidden { return "—" }
        if let total, total > 0 { return "\(n)/\(max(total, n))" }
        return "\(n)"
    }

    // MARK: Everything the Lock Screen can say

    /// Every string a face can put on a Lock Screen, in one language: for the privacy review and its test. Numbers are shown as
    /// examples (the digits vary; no other text does).
    static func vocabulary(arabic: Bool, now: Date = Date(timeIntervalSince1970: 1_800_000_000)) -> [String] {
        let end = now.addingTimeInterval(3600 * 3), opens = now.addingTimeInterval(1800)
        func s(_ kind: String, opens: Date? = nil, end: Date, done: Bool = false, due: Date? = nil, n: Int? = nil, of: Int? = nil, m: Int? = nil, more: Int? = nil) -> MirasLiveCardState {
            MirasLiveCardState(kind: kind, opens: opens, end: end, arabic: arabic, done: done, due: due, n: n, of: of, m: m, more: more)
        }
        let past = now.addingTimeInterval(-60)
        let states = [
            s("exam", opens: opens, end: end), s("exam", opens: past, end: end), s("exam", opens: past, end: now.addingTimeInterval(300)), s("exam", opens: past, end: past),
            s("exam", opens: past, end: end, done: true), s("exam", opens: past, end: end, n: 22, m: 2, more: 2),
            s("project", end: end), s("project", end: end, due: now.addingTimeInterval(1800)), s("project", end: end, due: past), s("project", end: past), s("project", end: end, done: true),
            s("returned", end: end), s("extension", end: end),
            s("handins", end: end, n: 18, of: 30), s("handins", end: end, n: 18), s("grading", end: end, n: 12, m: 3), s("grades", end: end, n: 40),
        ] + [1, 2, 5, 11].flatMap { m in [s("exam", opens: past, end: end, n: 22, m: m), s("grading", end: end, n: 20, m: m)] }
        var out: [String] = [Words.open(arabic), Words.hide(arabic)]
        for state in states {
            for staleDate in [nil, now.addingTimeInterval(-60), now.addingTimeInterval(-3 * 3600)] {
                let f = make(state: state, now: now, staleDate: staleDate)
                out += [f.title, f.caption, f.foot?.label, f.flag, f.chip, f.stateWord].compactMap { $0 }
                if case let .word(w) = f.hero { out.append(w) }
                if f.old { out.append(Words.pick(arabic, "العدد قديم", "Count is old")) }
            }
        }
        return Array(Set(out)).filter { !$0.isEmpty }.sorted()
    }
}
