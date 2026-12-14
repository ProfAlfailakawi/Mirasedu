import Foundation

// MARK: - The iPhone's reading for the wrist (built from what the screens already hold; nothing new is asked of the server)
//
// Only KINDS, TIMES and COUNTS. This file never reads a person, an email, a course, a title, a question, an answer, a mark or a grade,
// a note or a message: the guard test (MirasWatchGuardTests) lists the few fields it may read and scans it for the rest.
// Foundation only, so the unit tests run it.

/// The teacher's counts the SERVER holds (`/api/miras-live/moments`: how many sit the exam, how many are flagged, how many handed in,
/// how many marks are late). They reach the wrist only when the app passes those moments to `MirasWatchLink.serverMoments(_:)`.
struct MirasWristServerCounts: Equatable {
    var sitting: Int?
    var flagged: Int?
    var late: Int?
    var handedIn: Int?
    var roster: Int?

    /// From the same moments the Live Activity follows: the counts only (`n`, `of`, `m`), never a key or an id.
    static func from(_ moments: [MirasLiveMoment]) -> MirasWristServerCounts {
        var c = MirasWristServerCounts()
        if let e = moments.filter({ $0.kind == "exam" && $0.n != nil }).min(by: { $0.end < $1.end }) { c.sitting = e.n; c.flagged = e.m }
        if let g = moments.first(where: { $0.kind == "grading" }) { c.late = g.m }
        if let h = moments.filter({ $0.kind == "handins" }).min(by: { $0.end < $1.end }) { c.handedIn = h.n; c.roster = h.of }
        return c
    }
}

extension MirasWristReading {
    /// At most this many deadlines reach the wrist.
    static let dueCap = MirasWristWire.dueCap

    /// A student's reading from the student state the screens already loaded. `account` is the signed-in identity (hashed for event ids).
    static func student(state: MRow, account: String, now: Date) -> MirasWristReading {
        var r = MirasWristReading(role: .student, event: MirasWristWire.hash(account))
        var s = Student()
        let moments = MirasLiveBuild.studentMoments(state: state, now: now)
        var rows: [(sort: Date, due: Due)] = []
        for m in moments {
            switch m.kind {
            case "exam", "project", "extension":
                if m.doneAt != nil { continue }
                guard m.end > now else { continue }
                let kind: MirasWristKind = m.kind == "exam" ? .exam : (m.kind == "project" ? .project : .extended)
                let opens = (kind == .exam && (m.start.map { $0 > now } ?? false)) ? m.start : nil
                rows.append((opens ?? m.end, Due(kind: kind, opens: opens, end: m.end)))
            case "returned":
                if m.end > now, s.returnedUntil.map({ m.end < $0 }) ?? true { s.returnedUntil = m.end }
            default:
                break
            }
        }
        s.due = rows.sorted { $0.sort < $1.sort }.prefix(dueCap).map(\.due)
        // Handed in a moment ago: the kit's calm «done» (the moment's own kind and when).
        if let d = moments.filter({ $0.doneAt != nil && ($0.kind == "exam" || $0.kind == "project") })
            .max(by: { ($0.doneAt ?? .distantPast) < ($1.doneAt ?? .distantPast) }), let at = d.doneAt,
           at.addingTimeInterval(MirasWristRules.linger) > now {
            s.doneKind = d.kind == "exam" ? .exam : .project
            s.doneAt = at
        }
        s.sitting = sitting(state: state, now: now)
        r.student = s
        return r
    }

    /// The close of an exam the student is sitting right now (the proctored page owns the screen), or nil.
    static func sitting(state: MRow, now: Date) -> Date? {
        let subs = state.rows("submissions")
        var latest: Date?
        for e in MirasStudentView.exams(state) {
            guard let sub = MirasActivity.submission(kind: "exam", activityId: e.s("id"), in: subs), sub.s("status").contains("قيد الحل"),
                  let close = MirasTime.deadline(e.s("close")), close > now else { continue }
            if latest.map({ close < $0 }) ?? true { latest = close }
        }
        return latest
    }

    /// A teacher's or an administrator's reading. `waiting` is the number of hand-ins with no mark yet (the same count the home screen shows),
    /// `workspace` is what the home screen loaded; `counts` are the server's (nil until it answered).
    static func teacher(role: String, account: String, workspace: MirasWorkspace, waiting: Int, counts: MirasWristServerCounts?, now: Date) -> MirasWristReading {
        let wrist = MirasWristRole.of(role)
        var r = MirasWristReading(role: wrist, event: MirasWristWire.hash(account))
        switch wrist {
        case .supervisor:
            r.supervisor = Supervisor(requests: max(workspace.requests.count, 0))
        case .teacher:
            var t = Teacher()
            t.grading = max(waiting, 0)
            t.late = counts?.late
            t.exam = nextExam(workspace.exams, counts: counts, now: now)
            t.handedIn = counts?.handedIn
            t.roster = counts?.roster
            r.teacher = t
        default:
            break
        }
        return r
    }

    /// The teacher's own exam running now, else the next one within half a day (times only).
    static func nextExam(_ exams: [MRow], counts: MirasWristServerCounts?, now: Date) -> Exam? {
        var running: (Date, Date?)?
        var next: (Date, Date)?
        for e in exams where MirasStudentView.isLive(e) {
            guard let close = MirasTime.deadline(e.s("close")), close > now else { continue }
            let open = MirasTime.start(e.s("open"))
            if (open ?? .distantPast) <= now {
                if running.map({ close < $0.0 }) ?? true { running = (close, open) }
            } else if let open, open.timeIntervalSince(now) <= MirasWristRules.examHorizon {
                if next.map({ open < $0.0 }) ?? true { next = (open, close) }
            }
        }
        if let (close, _) = running { return Exam(opens: nil, end: close, sitting: counts?.sitting, flagged: counts?.flagged) }
        if let (open, close) = next { return Exam(opens: open, end: close, sitting: nil, flagged: nil) }
        return nil
    }
}
