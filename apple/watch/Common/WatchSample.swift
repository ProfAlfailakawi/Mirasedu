import Foundation

// MARK: - The gallery's sample, and the debug demo (never real data)

extension MirasWristReading {
    /// One reading per role for the widget gallery and, in debug builds only, for reviewing the screens on a simulator.
    static func sample(_ role: MirasWristRole, now: Date) -> MirasWristReading {
        var r = MirasWristReading(role: role, event: "sample")
        switch role {
        case .student:
            r.student = Student(due: [Due(kind: .project, opens: nil, end: now.addingTimeInterval(5 * 3600)),
                                      Due(kind: .exam, opens: now.addingTimeInterval(26 * 3600), end: now.addingTimeInterval(27 * 3600)),
                                      Due(kind: .project, opens: nil, end: now.addingTimeInterval(3 * 86_400))])
        case .teacher:
            r.teacher = Teacher(grading: 12, late: 3, exam: Exam(opens: nil, end: now.addingTimeInterval(40 * 60), sitting: 22, flagged: 2), handedIn: 18, roster: 30)
        case .supervisor:
            r.supervisor = Supervisor(requests: 3)
        case .phone:
            break
        }
        return r
    }

    static func sampleSnapshot(_ role: MirasWristRole, now: Date, readAt: Date? = nil) -> WatchSnapshot {
        MirasWristWire.snapshot(sample(role, now: now), readAt: readAt ?? now, sentAt: now, zone: kuwait)
    }
}

extension MirasWristReading {
    /// A named demo for the simulator (`-MirasWatchRole <key>`, debug builds only): the scenarios the screens have to survive.
    static func demoSnapshot(_ key: String, now: Date, readAt: Date) -> WatchSnapshot? {
        func snap(_ r: MirasWristReading) -> WatchSnapshot { MirasWristWire.snapshot(r, readAt: readAt, sentAt: now, zone: kuwait) }
        var r = sample(.student, now: now)
        switch key {
        case "signedout": return WatchSnapshot.outgoing(reading: nil, forgotten: true, at: now, zone: kuwait)
        case "waiting": return nil
        case "student": return snap(r)
        case "student.exam":
            r.student = Student(due: [Due(kind: .exam, opens: now.addingTimeInterval(40 * 60), end: now.addingTimeInterval(100 * 60))])
        case "student.sitting":
            r.student = Student(due: [], sitting: now.addingTimeInterval(45 * 60))
        case "student.returned":
            r.student = Student(due: [Due(kind: .project, opens: nil, end: now.addingTimeInterval(5 * 3600))], returnedUntil: now.addingTimeInterval(5 * 3600))
        case "student.done":
            r.student = Student(due: [], doneKind: .project, doneAt: now.addingTimeInterval(-60))
        case "student.late":
            r.student = Student(due: [Due(kind: .project, opens: nil, end: now.addingTimeInterval(-300))])
        case "student.none":
            r.student = Student()
        case "teacher": return snap(sample(.teacher, now: now))
        case "teacher.none":
            r = MirasWristReading(role: .teacher, event: "sample")
            r.teacher = Teacher()
        case "teacher.plain":
            r = MirasWristReading(role: .teacher, event: "sample")
            r.teacher = Teacher(grading: 12, late: nil, exam: Exam(opens: nil, end: now.addingTimeInterval(40 * 60), sitting: nil, flagged: nil))
        case "supervisor": return snap(sample(.supervisor, now: now))
        case "supervisor.none":
            r = MirasWristReading(role: .supervisor, event: "sample")
            r.supervisor = Supervisor(requests: 0)
        case "phone":
            return snap(MirasWristReading(role: .phone, event: "sample"))
        default:
            return nil
        }
        return snap(r)
    }
}
