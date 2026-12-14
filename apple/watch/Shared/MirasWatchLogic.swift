import Foundation

// MARK: - What the wrist makes of a reading (pure rules; the views and the faces only draw them)
//
// One reading in, one model out: how old it is, what the screen says, what the face says, when the Smart Stack should want it, and the
// one haptic it may cause. Foundation only, so the unit tests run these very files.

// MARK: Age

enum MirasWristTrust {
    /// The reading's own number is dimmed for this long after its trust window, then it is not drawn at all.
    static let grace: TimeInterval = 30 * 60

    enum Level: String, Equatable { case fresh, aging, dim, expired }

    /// How long a reading of this kind still says something true. A student's deadlines change when work is handed in or returned, so
    /// they hold for hours; an exam being sat is looked at again within the hour; a teacher's counts move by the hour.
    static func trust(_ r: MirasWristReading) -> TimeInterval {
        switch r.role {
        case .student: return r.student?.sitting != nil ? 3600 : 6 * 3600
        case .teacher, .supervisor: return 3 * 3600
        case .phone: return 12 * 3600
        }
    }

    static func level(_ r: MirasWristReading, readAt: Date, now: Date) -> Level {
        let age = WatchKitFreshness.age(of: readAt, at: now)
        if age <= WatchKitFreshness.freshFor { return .fresh }
        let t = trust(r)
        if age <= t { return .aging }
        return age <= t + grace ? .dim : .expired
    }
}

// MARK: The model

struct MirasWristModel: Equatable {
    enum Kind: Equatable { case waiting, signedOut, stale, openOnPhone, content }

    var kind: Kind
    var reading: MirasWristReading?
    var readAt: Date?
    var zone: TimeZone
    var level: MirasWristTrust.Level

    var role: MirasWristRole { reading?.role ?? .phone }
    /// The number is drawn faint (its trust window has passed).
    var dimmed: Bool { level == .dim }

    static func make(_ snapshot: WatchSnapshot?, now: Date) -> MirasWristModel {
        guard let s = snapshot else { return MirasWristModel(kind: .waiting, reading: nil, readAt: nil, zone: .current, level: .expired) }
        if s.status == .signedOut { return MirasWristModel(kind: .signedOut, reading: nil, readAt: nil, zone: s.timeZone, level: .expired) }
        guard let r = MirasWristWire.reading(from: s), r.role != .phone, r.isComplete else {
            return MirasWristModel(kind: .openOnPhone, reading: nil, readAt: s.readAt, zone: s.timeZone, level: .fresh)
        }
        let level = MirasWristTrust.level(r, readAt: s.readAt, now: now)
        return MirasWristModel(kind: level == .expired ? .stale : .content, reading: r, readAt: s.readAt, zone: s.timeZone, level: level)
    }

    /// The «last update» line, once a reading is no longer brand new.
    func updatedLine(now: Date, text: MirasWatchText) -> String? {
        guard let readAt, level != .fresh, kind == .content || kind == .stale else { return nil }
        return WatchKitFreshness.updatedLine(readAt, now: now, zone: zone, words: text.kit)
    }
}

extension MirasWristReading {
    /// The role's own facts are present.
    var isComplete: Bool {
        switch role {
        case .student: return student != nil
        case .teacher: return teacher != nil
        case .supervisor: return supervisor != nil
        case .phone: return false
        }
    }
}

extension MirasWristReading.Due {
    /// The moment the person is counting to: an exam's opening until it opens, then its close; a project's close.
    func target(at now: Date) -> Date {
        if kind == .exam, let o = opens, o > now { return o }
        return end
    }

    func isOpening(at now: Date) -> Bool { kind == .exam && (opens.map { $0 > now } ?? false) }
}

extension MirasWristReading.Student {
    /// What is still true at `now`: finished deadlines older than a quarter of an hour are gone, a closed exam being sat is no longer sat,
    /// a returned window that passed is gone, and a «handed in» line lasts a quarter of an hour.
    func effective(at now: Date) -> MirasWristReading.Student {
        var s = self
        s.due = due.filter { $0.end.addingTimeInterval(MirasWristRules.linger) > now }
        if let u = returnedUntil, u.addingTimeInterval(MirasWristRules.linger) <= now { s.returnedUntil = nil }
        if let u = sitting, u <= now { s.sitting = nil }
        if let at = doneAt, at.addingTimeInterval(MirasWristRules.linger) <= now { s.doneAt = nil; s.doneKind = nil }
        return s
    }
}


// MARK: The face (circular, corner, inline, rectangular and the Smart Stack card draw the same few facts)

struct MirasWristFace: Equatable {
    enum Tone: Equatable { case calm, near, call }

    var symbol: String
    /// The one number or word: «5س» · «12» · «3».
    var big: String
    /// «مشروع · 5 ساعات» · «ينتظر التصحيح: 12».
    var line: String
    /// The quiet second line.
    var detail: String
    var tone: Tone
    var dimmed: Bool
    /// A state with no number (waiting, signed out, stale, open on the iPhone).
    var isState: Bool

    static func make(_ m: MirasWristModel, now: Date, text: MirasWatchText) -> MirasWristFace {
        func state(_ symbol: String, _ line: String) -> MirasWristFace {
            MirasWristFace(symbol: symbol, big: "", line: line, detail: "", tone: .calm, dimmed: false, isState: true)
        }
        switch m.kind {
        case .waiting: return state("iphone", text.openPhoneShort)
        case .signedOut: return state("person.crop.circle.badge.exclamationmark", text.signedOut)
        case .stale: return state("clock.arrow.circlepath", text.openPhoneShort)
        case .openOnPhone: return state("iphone", text.openPhoneShort)
        case .content: break
        }
        guard let r = m.reading else { return state("iphone", text.openPhoneShort) }
        var f = MirasWristFace(symbol: "graduationcap", big: "", line: "", detail: "", tone: .calm, dimmed: m.dimmed, isState: false)
        switch r.role {
        case .student:
            let s = (r.student ?? MirasWristReading.Student()).effective(at: now)
            if let close = s.sitting {
                // An exam is being sat: the counter and nothing else.
                f.symbol = "timer"
                f.big = text.compact(close.timeIntervalSince(now))
                f.line = text.sitting
                f.detail = text.span(close.timeIntervalSince(now))
                f.tone = .near
            } else if let back = s.returnedUntil {
                f.symbol = "arrow.uturn.backward.circle"
                f.big = text.compact(back.timeIntervalSince(now))
                f.line = text.returned
                f.detail = text.returnedLine(remaining: back.timeIntervalSince(now))
                f.tone = WatchDeadline.tone(deadline: back, now: now) == .comfortable ? .near : .call
            } else if let d = s.due.first {
                let tone = WatchDeadline.tone(deadline: d.target(at: now), now: now)
                f.symbol = d.kind == .exam ? "checklist" : "paperplane"
                f.tone = tone == .comfortable ? .calm : (tone == .near ? .near : .call)
                if d.isOpening(at: now), let o = d.opens {
                    f.big = text.compact(o.timeIntervalSince(now))
                    f.line = text.opensLine(d.kind, until: o.timeIntervalSince(now))
                } else if d.end > now {
                    f.big = text.compact(d.end.timeIntervalSince(now))
                    f.line = text.dueLine(d.kind, remaining: d.end.timeIntervalSince(now))
                } else {
                    f.big = "0"
                    f.line = text.timeIsOver
                    f.detail = text.kindName(d.kind)
                }
            } else if let k = s.doneKind {
                f.symbol = "checkmark.circle.fill"
                f.big = "✓"
                f.line = text.handedIn
                f.detail = text.kindName(k)
            } else {
                f.big = "—"
                f.line = text.nothingSoon
            }
        case .teacher:
            let t = r.teacher ?? MirasWristReading.Teacher()
            f.symbol = "tray.full"
            if t.grading > 0 {
                f.big = WatchWaiting.shown(t.grading)
                f.line = text.gradingLine(t.grading)
                if let late = t.late, late > 0 { f.detail = text.lateLine(late); f.tone = .near }
            } else {
                f.big = "—"
                f.line = text.nothingWaiting
            }
            if let e = t.exam, e.opens.map({ $0 <= now }) ?? true, e.end > now {
                if f.detail.isEmpty { f.detail = text.examRunning }
                if (e.flagged ?? 0) > 0 { f.tone = .near }
            }
        case .supervisor:
            let s = r.supervisor ?? MirasWristReading.Supervisor()
            f.symbol = "tray.full"
            if s.requests > 0 {
                f.big = WatchWaiting.shown(s.requests)
                f.line = text.requestsLine(s.requests)
                f.tone = .near
            } else {
                f.big = "—"
                f.line = text.nothingWaiting
            }
        case .phone:
            return state("iphone", text.openPhoneShort)
        }
        return f
    }
}

// MARK: Smart Stack and the face's timeline

enum MirasWristRelevance {
    /// The moments at which what a face says can change: the reading getting old, an exam opening, the hour before a deadline, a deadline,
    /// the end of «handed in», midnight.
    static func timelineDates(_ s: WatchSnapshot, from now: Date, limit: Int = 60) -> [Date] {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = s.timeZone
        let midnight = cal.date(byAdding: .day, value: 1, to: cal.startOfDay(for: now)) ?? now.addingTimeInterval(24 * 3600)
        var dates: Set<Date> = [midnight]
        if let r = MirasWristWire.reading(from: s), r.role != .phone {
            let t = MirasWristTrust.trust(r)
            for d in [WatchKitFreshness.freshFor, t, t + MirasWristTrust.grace] { dates.insert(s.readAt.addingTimeInterval(d)) }
            if let st = r.student {
                for d in st.due {
                    if let o = d.opens { dates.formUnion([o, o.addingTimeInterval(-MirasWristRules.hourBefore), o.addingTimeInterval(-900)]) }
                    dates.formUnion([d.end, d.end.addingTimeInterval(-MirasWristRules.hourBefore), d.end.addingTimeInterval(-900), d.end.addingTimeInterval(MirasWristRules.linger)])
                }
                for d in [st.returnedUntil, st.sitting] { if let d { dates.formUnion([d, d.addingTimeInterval(MirasWristRules.linger)]) } }
                if let at = st.doneAt { dates.insert(at.addingTimeInterval(MirasWristRules.linger)) }
            }
            if let e = r.teacher?.exam {
                if let o = e.opens { dates.insert(o) }
                dates.insert(e.end)
            }
        }
        let later = dates.filter { $0 > now && $0 <= midnight }.sorted()
        return [now] + later.prefix(max(limit - 1, 0))
    }

    /// How much the Smart Stack should want the card at `date`, from 0 to 1.
    static func weight(_ s: WatchSnapshot, at date: Date) -> Float {
        let m = MirasWristModel.make(s, now: date)
        guard m.kind == .content, let r = m.reading else { return 0 }
        switch r.role {
        case .student:
            let st = (r.student ?? MirasWristReading.Student()).effective(at: date)
            if st.sitting != nil { return 1 }
            if st.returnedUntil != nil { return 0.9 }
            guard let d = st.due.first else { return st.doneKind == nil ? 0 : 0.3 }
            let lead = d.target(at: date).timeIntervalSince(date)
            if lead <= 3600 { return 0.9 }
            if lead <= 3 * 3600 { return 0.6 }
            return 0
        case .teacher:
            let t = r.teacher ?? MirasWristReading.Teacher()
            if let e = t.exam, (e.opens.map { $0 <= date } ?? true), e.end > date { return 0.8 }
            return t.grading > 0 ? 0.3 : 0
        case .supervisor:
            return (r.supervisor?.requests ?? 0) > 0 ? 0.4 : 0
        case .phone: return 0
        }
    }

    /// The spans in which the card is worth suggesting.
    static func spans(_ s: WatchSnapshot, from now: Date) -> [DateInterval] {
        guard let r = MirasWristWire.reading(from: s), r.role != .phone else { return [] }
        let end = s.readAt.addingTimeInterval(MirasWristTrust.trust(r) + MirasWristTrust.grace)
        let live = end > now ? [DateInterval(start: now, end: end)] : []
        switch r.role {
        case .student:
            let st = (r.student ?? MirasWristReading.Student()).effective(at: now)
            var out: [DateInterval] = []
            if st.sitting != nil || st.returnedUntil != nil { out += live }
            for d in st.due {
                let stop = min(d.end.addingTimeInterval(MirasWristRules.linger), end)
                let from = max(d.target(at: now).addingTimeInterval(-3 * 3600), now)
                if stop > from { out.append(DateInterval(start: from, end: stop)) }
            }
            return out
        case .teacher:
            guard let e = r.teacher?.exam, e.end > now else { return [] }
            let from = max((e.opens ?? e.end.addingTimeInterval(-3600)).addingTimeInterval(-900), now)
            let stop = min(e.end, end)
            return stop > from ? [DateInterval(start: from, end: stop)] : []
        case .supervisor:
            return (r.supervisor?.requests ?? 0) > 0 ? live : []
        case .phone: return []
        }
    }
}

// MARK: The haptics (three kinds, one tap per event, only at the decisive moment)

struct MirasWristTap: Equatable {
    var kind: WatchHapticKind
    var eventID: String
}

enum MirasWristHaptics {
    private static func tag(_ date: Date) -> String { String(Int(date.timeIntervalSince1970)) }

    /// What the arrival of `after` says, given what the watch already had. At most one tap.
    ///  • student: work returned is a REMINDER, handed in is the kit's calm DONE, and nothing taps while an exam is being sat;
    ///  • teacher: a flagged count that rose on the teacher's own exam is a REMINDER (the count is the server's, see `MirasWatchLink`);
    ///  • the CALL belongs to one moment only: an exam opening (see `due`).
    /// A first look at a person's reading (nothing before it, or another account) is shown, never tapped.
    static func onArrival(before: WatchSnapshot?, after: WatchSnapshot, now: Date) -> MirasWristTap? {
        guard after.status == .signedIn, let new = MirasWristWire.reading(from: after) else { return nil }
        let age = WatchKitFreshness.age(of: after.readAt, at: now)
        guard let old = before.flatMap(MirasWristWire.reading(from:)), old.event == new.event, old.role == new.role else { return nil }
        switch new.role {
        case .student:
            guard let s = new.student?.effective(at: now), s.sitting == nil else { return nil }
            let was = old.student?.effective(at: now)
            if let back = s.returnedUntil, was?.returnedUntil != back, age <= MirasWristRules.reminderFreshness {
                return MirasWristTap(kind: .reminder, eventID: "ret.\(new.event).\(tag(back))")
            }
            if let at = s.doneAt, was?.doneAt != at, age <= MirasWristRules.reminderFreshness {
                return MirasWristTap(kind: .done, eventID: "done.\(new.event).\(tag(at))")
            }
            return nil
        case .teacher:
            guard let e = new.teacher?.exam, let flagged = e.flagged, age <= MirasWristRules.reminderFreshness,
                  let was = old.teacher?.exam, let prev = was.flagged, flagged > prev, was.end == e.end else { return nil }
            return MirasWristTap(kind: .reminder, eventID: "flag.\(new.event).\(tag(e.end)).\(flagged)")
        case .supervisor, .phone:
            return nil
        }
    }

    /// The timed cues (a reading that is still believable, a cue whose moment is young):
    ///  • student: an exam opening is the CALL (the one call of this app); the hour before any deadline is a REMINDER;
    ///    while an exam is being sat nothing taps;
    ///  • teacher: the close of the teacher's own exam is a REMINDER.
    /// One tap at a time: the call before the reminder.
    static func due(_ s: WatchSnapshot, now: Date) -> MirasWristTap? {
        guard s.status == .signedIn, let r = MirasWristWire.reading(from: s) else { return nil }
        guard WatchKitFreshness.age(of: s.readAt, at: now) <= MirasWristTrust.trust(r) + MirasWristTrust.grace else { return nil }
        switch r.role {
        case .student:
            guard let st = r.student, st.sitting == nil || st.sitting! <= now else { return nil }
            var reminder: MirasWristTap?
            for d in st.due {
                if d.kind == .exam, let o = d.opens, now >= o, now.timeIntervalSince(o) <= MirasWristRules.callFreshness {
                    return MirasWristTap(kind: .call, eventID: "open.\(r.event).\(tag(o))")
                }
                // Exam opening is this app's single call; do not turn its later closing hour into a second cue.
                guard d.kind != .exam else { continue }
                let cue = d.end.addingTimeInterval(-MirasWristRules.hourBefore)
                // Only a deadline that was still more than an hour away when the reading was made: never for one already inside its last hour.
                if reminder == nil, now >= cue, now < d.end, now.timeIntervalSince(cue) <= MirasWristRules.reminderFreshness,
                   s.readAt <= cue.addingTimeInterval(MirasWristRules.reminderFreshness), !(d.opens.map { $0 > now } ?? false) {
                    reminder = MirasWristTap(kind: .reminder, eventID: "hour.\(r.event).\(tag(d.end))")
                }
            }
            return reminder
        case .teacher:
            guard let e = r.teacher?.exam, now >= e.end, now.timeIntervalSince(e.end) <= MirasWristRules.reminderFreshness else { return nil }
            return MirasWristTap(kind: .reminder, eventID: "close.\(r.event).\(tag(e.end))")
        case .supervisor, .phone:
            return nil
        }
    }

    /// The next moment a timed cue could come due after `now` (the watch app wakes itself for it while it is on screen).
    static func nextDue(_ s: WatchSnapshot, after now: Date) -> Date? {
        guard let r = MirasWristWire.reading(from: s) else { return nil }
        var c: [Date] = []
        switch r.role {
        case .student:
            for d in r.student?.due ?? [] {
                if let o = d.opens { c.append(o) }
                c.append(d.end.addingTimeInterval(-MirasWristRules.hourBefore))
            }
        case .teacher:
            if let e = r.teacher?.exam { c.append(e.end) }
        case .supervisor, .phone:
            break
        }
        return c.filter { $0 > now }.min()
    }
}
