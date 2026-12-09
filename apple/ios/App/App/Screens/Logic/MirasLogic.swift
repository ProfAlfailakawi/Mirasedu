import Foundation

// MARK: - Text helpers

enum MirasText {
    static func latinDigits(_ s: String) -> String {
        var out = ""
        for ch in s.unicodeScalars {
            switch ch.value {
            case 0x0660...0x0669: out.unicodeScalars.append(Unicode.Scalar(ch.value - 0x0660 + 0x30)!)
            case 0x06F0...0x06F9: out.unicodeScalars.append(Unicode.Scalar(ch.value - 0x06F0 + 0x30)!)
            default: out.unicodeScalars.append(ch)
            }
        }
        return out
    }

    /// For searching Arabic: no diacritics or tatweel, alef/yaa/taa-marbuta folded, digits latin, lower case.
    static func fold(_ s: String) -> String {
        var out = ""
        for ch in latinDigits(s).lowercased().unicodeScalars {
            switch ch.value {
            case 0x064B...0x065F, 0x0670, 0x0640: continue
            case 0x0622, 0x0623, 0x0625: out.unicodeScalars.append(Unicode.Scalar(0x0627)!)
            case 0x0649: out.unicodeScalars.append(Unicode.Scalar(0x064A)!)
            case 0x0629: out.unicodeScalars.append(Unicode.Scalar(0x0647)!)
            default: out.unicodeScalars.append(ch)
            }
        }
        return out.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func matches(_ haystack: [String], query: String) -> Bool {
        let q = fold(query)
        if q.isEmpty { return true }
        let words = q.split(separator: " ").map(String.init)
        let joined = haystack.map(fold).joined(separator: " ")
        return words.allSatisfy { joined.contains($0) }
    }

    /// «٣ أيام», «ساعتان», «٥ دقائق» as a person would say it.
    static func duration(_ seconds: TimeInterval) -> String {
        let s = max(0, Int(seconds))
        let days = s / 86_400, hours = (s % 86_400) / 3600, minutes = (s % 3600) / 60
        func unit(_ n: Int, _ one: String, _ two: String, _ few: String, _ many: String) -> String {
            switch n { case 1: return one; case 2: return two; case 3...10: return "\(n) \(few)"; default: return "\(n) \(many)" }
        }
        if days >= 1 { return unit(days, "يوم", "يومان", "أيام", "يوماً") }
        if hours >= 1 { return unit(hours, "ساعة", "ساعتان", "ساعات", "ساعة") }
        if minutes >= 1 { return unit(minutes, "دقيقة", "دقيقتان", "دقائق", "دقيقة") }
        return "أقل من دقيقة"
    }

    static let kuwait = TimeZone(identifier: "Asia/Kuwait") ?? TimeZone(secondsFromGMT: 3 * 3600)!

    /// «٢٠٢٦/١٢/١٠ · 10:19» in Kuwait's clock, latin digits.
    static func dateTime(_ date: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = kuwait
        f.dateFormat = "yyyy/MM/dd · HH:mm"
        return f.string(from: date)
    }
    static func day(_ date: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = kuwait
        f.dateFormat = "yyyy/MM/dd"
        return f.string(from: date)
    }
}

enum MirasTime {
    private static let withFraction: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]; return f
    }()
    private static let plain: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime]; return f
    }()

    static func parse(_ s: String) -> Date? {
        let t = s.trimmingCharacters(in: .whitespaces)
        if t.isEmpty { return nil }
        if let d = withFraction.date(from: t) ?? plain.date(from: t) { return d }
        // A bare local date-time («2026-12-10T10:00») is Kuwait time.
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = MirasText.kuwait
        for format in ["yyyy-MM-dd'T'HH:mm", "yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd HH:mm", "yyyy-MM-dd"] {
            f.dateFormat = format
            if let d = f.date(from: t) { return d }
        }
        return nil
    }
}

// MARK: - Session cookie (who is signed in)

enum MirasRole: String { case student, teacher, admin
    var isTeacher: Bool { self != .student }
}

struct MirasSessionInfo: Equatable {
    let role: MirasRole
    let userId: String
    let email: String
    let expiresAt: Date

    /// The key the offline cache and the rest of the app know this person by.
    var identity: String { "\(role == .student ? "student" : "teacher"):\(userId)" }
    var isDemo: Bool { email.hasSuffix("@demo.miras.test") }

    /// `miras_session` is «<base64url payload>.<signature>». The payload is read, never trusted:
    /// the server verifies the signature on every request; this only tells the app which screens to build.
    static func decode(cookieValue raw: String) -> MirasSessionInfo? {
        let value = raw.removingPercentEncoding ?? raw
        guard let payload = value.split(separator: ".").first else { return nil }
        var b64 = String(payload).replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while b64.count % 4 != 0 { b64 += "=" }
        guard let data = Data(base64Encoded: b64),
              let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let roleRaw = o["role"] as? String, let role = MirasRole(rawValue: roleRaw),
              let userId = o["userId"] as? String, !userId.isEmpty else { return nil }
        let exp = (o["expiresAt"] as? Double) ?? (o["expiresAt"] as? NSNumber)?.doubleValue ?? 0
        let expiresAt = Date(timeIntervalSince1970: exp / 1000)
        if exp > 0, expiresAt < Date() { return nil }
        return MirasSessionInfo(role: role, userId: userId, email: (o["email"] as? String) ?? "", expiresAt: expiresAt)
    }

    static func identity(from cookies: [HTTPCookie], cookieName: String = "miras_session") -> String? {
        guard let c = cookies.first(where: { $0.name == cookieName }) else { return nil }
        return decode(cookieValue: c.value)?.identity
    }
}

// MARK: - Student: what each activity shows

enum ActivityPhase: Equatable {
    case upcoming(Date)       // opens later
    case open(until: Date?)   // can be started now
    case closed               // window over, nothing submitted
    case submitted            // handed in, waiting
    case graded(String)       // handed in and the grade is visible
    case returned             // the teacher gave it back: open again

    var isActionable: Bool { switch self { case .open, .returned: return true; default: return false } }
}

enum MirasActivity {
    static func isReturnedStatus(_ status: String) -> Bool {
        ["معاد للطالب", "معاد لك", "returned", "return", "reopened"].contains(status.trimmingCharacters(in: .whitespaces).lowercased())
    }

    /// The student's latest submission of an activity.
    static func submission(kind: String, activityId: String, in submissions: [MRow]) -> MRow? {
        submissions.filter { $0.s("kind").lowercased() == kind && $0.s("activityId") == activityId }
            .max { MirasTime.parse($0.s("updatedAt")) ?? .distantPast < MirasTime.parse($1.s("updatedAt")) ?? .distantPast }
    }

    static func phase(opens: String, closes: String, submission: MRow?, now: Date = Date()) -> ActivityPhase {
        if let sub = submission {
            if isReturnedStatus(sub.s("status")) { return .returned }
            let g = visibleGrade(sub)
            return g.isEmpty ? .submitted : .graded(g)
        }
        if let o = MirasTime.parse(opens), o > now { return .upcoming(o) }
        if let c = MirasTime.parse(closes) {
            if c <= now { return .closed }
            return .open(until: c)
        }
        return .open(until: nil)
    }

    static func visibleGrade(_ sub: MRow) -> String {
        let g = sub.first("visibleGrade")
        return g
    }

    static func phaseLabel(_ p: ActivityPhase, now: Date = Date()) -> String {
        switch p {
        case .upcoming(let d): return "يبدأ بعد \(MirasText.duration(d.timeIntervalSince(now)))"
        case .open(let until): return until.map { "متاح · يُغلق بعد \(MirasText.duration($0.timeIntervalSince(now)))" } ?? "متاح الآن"
        case .closed: return "أُغلق"
        case .submitted: return "تم التسليم"
        case .graded(let g): return "الدرجة \(g)"
        case .returned: return "أُعيد إليك"
        }
    }

    static func requiresSEB(_ exam: MRow) -> Bool { exam.obj("seb").b("enabled") || exam.b("sebEnabled") }
}

enum MirasEnrollment {
    /// Short Arabic status for a course card, in the order the web decides it.
    static func status(_ e: MRow) -> (text: String, tone: Tone) {
        if e.b("removedFromCourse") { return ("أُزيل من المقرر", .danger) }
        if e.b("isStudentSuspended") || e.b("isSuspended") { return ("موقوف مؤقتاً", .danger) }
        if e.b("isCourseClosed") || e.b("isClosedByTeacher") || (e["isOpen"] != .null && !e.b("isOpen")) { return ("مغلق", .warning) }
        if e.b("pendingActivation") || e.b("requiresJoinCode") || e.b("rosterOnly") { return ("بانتظار التفعيل", .warning) }
        return ("نشط", .good)
    }
    enum Tone { case good, warning, danger, neutral }
}

// MARK: - Teacher

enum MirasGrade {
    /// Western digits, one decimal at most; nil when it is not a number or is outside 0...max.
    static func parse(_ text: String, max: Double?) -> Double? {
        guard let v = JSONValue.string(text).double, v.isFinite, v >= 0 else { return nil }
        if let m = max, m > 0, v > m { return nil }
        return (v * 100).rounded() / 100
    }

    static func format(_ v: Double) -> String {
        v == v.rounded() ? String(Int(v)) : String(format: "%g", v)
    }

    /// The body the web sends when a teacher records (or clears) a grade: the submission itself with the grade fields changed.
    static func gradeBody(_ sub: MRow, grade: Double?, teacherName: String, teacherEmail: String, now: Date = Date()) -> [String: Any] {
        let at = ISO8601DateFormatter().string(from: now)
        let text = grade.map(format) ?? ""
        let previous = sub.first("grade", "score", "visibleGrade", "teacherGrade", "finalGrade")
        var trail = sub.list("gradeAuditTrail").map(\.any)
        if previous != text {
            trail.append([
                "from": previous, "to": text,
                "reason": grade != nil ? "رصد/مراجعة الدرجة من شاشة التسليمات" : "مسح الدرجة من شاشة التسليمات",
                "changedBy": teacherName.isEmpty ? teacherEmail : teacherName, "changedByEmail": teacherEmail, "changedAt": at
            ])
        }
        return sub.body([
            "grade": text, "visibleGrade": text,
            "status": grade != nil ? "تم رصد الدرجة" : "جاهز للمراجعة",
            "updatedAt": at, "gradedAt": at,
            "teacherGradeOverride": grade != nil,
            "originalGrade": sub.s("originalGrade").isEmpty ? previous : sub.s("originalGrade"),
            "reviewedGrade": text,
            "notifyStudentOnGrade": false, "gradeNotificationCommitted": false,
            "gradeAuditTrail": trail
        ])
    }

    /// The body of «إرجاع للطالب».
    static func returnBody(_ sub: MRow, note: String, teacherEmail: String, exceptionHours: Int?, now: Date = Date()) -> [String: Any] {
        var body: [String: Any] = [
            "kind": sub.s("kind"),
            "submissionId": sub.first("serverSubmissionId", "id"),
            "studentId": sub.s("studentId"),
            "activityId": sub.s("activityId"),
            "teacherEmail": teacherEmail,
            "returnNote": note
        ]
        if let h = exceptionHours, h > 0 {
            body["returnExceptionHours"] = h
            body["returnExceptionUntil"] = ISO8601DateFormatter().string(from: now.addingTimeInterval(Double(h) * 3600))
            body["returnExceptionGrantedAt"] = ISO8601DateFormatter().string(from: now)
        }
        return body
    }
}

enum MirasQuestion {
    static let types: [(id: String, label: String)] = [
        ("multiple-choice", "اختيار من متعدد"), ("true-false", "صح / خطأ"), ("short-answer", "إجابة قصيرة")
    ]

    static func typeLabel(_ id: String) -> String { types.first { $0.id == id }?.label ?? id }

    /// Why a draft cannot be saved yet (nil = it can).
    static func problem(type: String, text: String, options: [String], correctIndex: Int, trueIsCorrect: Bool, points: Double?) -> String? {
        if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "اكتب نص السؤال." }
        guard let p = points, p > 0 else { return "الدرجة يجب أن تكون رقماً أكبر من صفر." }
        _ = p
        if type == "multiple-choice" {
            let filled = options.map { $0.trimmingCharacters(in: .whitespaces) }
            if filled.contains(where: \.isEmpty) { return "أكمل كل الخيارات." }
            if Set(filled).count != filled.count { return "الخيارات يجب أن تكون مختلفة." }
            if !filled.indices.contains(correctIndex) { return "اختر الإجابة الصحيحة." }
        }
        return nil
    }

    static func body(type: String, text: String, options: [String], correctIndex: Int, trueIsCorrect: Bool, shortAnswer: String, points: Double, chapterId: String, existing: MRow?) -> [String: Any] {
        let opts = options.map { $0.trimmingCharacters(in: .whitespaces) }
        let answer: String
        switch type {
        case "multiple-choice": answer = opts.indices.contains(correctIndex) ? opts[correctIndex] : ""
        case "true-false": answer = trueIsCorrect ? "صح" : "خطأ"
        default: answer = shortAnswer.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "إجابة نموذجية مفتوحة" : shortAnswer
        }
        var out = existing?.body() ?? [:]
        out["type"] = type
        out["questionText"] = text.trimmingCharacters(in: .whitespacesAndNewlines)
        out["correctAnswer"] = answer
        out["points"] = points
        if type == "multiple-choice" { out["options"] = opts }
        else if type == "true-false" { out["options"] = ["صح", "خطأ"] }
        else { out.removeValue(forKey: "options") }
        if existing == nil {
            out["difficulty"] = "beginner"
            out["createdAt"] = ISO8601DateFormatter().string(from: Date())
            if !chapterId.isEmpty { out["chapterId"] = chapterId }
        }
        return out
    }
}

enum MirasCourse {
    static func body(code: String, name: String, semester: String, isOpen: Bool) -> [String: Any] {
        ["code": code.trimmingCharacters(in: .whitespaces), "courseName": name.trimmingCharacters(in: .whitespaces),
         "semester": semester.trimmingCharacters(in: .whitespaces), "isOpen": isOpen]
    }
    static func problem(code: String, name: String) -> String? {
        if code.trimmingCharacters(in: .whitespaces).isEmpty { return "اكتب رمز المقرر." }
        if name.trimmingCharacters(in: .whitespaces).isEmpty { return "اكتب اسم المقرر." }
        return nil
    }
    /// Path component for `/api/teacher/sections/:code`.
    static func pathCode(_ code: String) -> String {
        code.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed.subtracting(CharacterSet(charactersIn: "/"))) ?? code
    }
}

/// What the teacher's home shows, taken from `GET /api/teacher/workspace`. The answer carries each
/// student's password hash and device list for the web's own use; none of that is read or kept here.
struct MirasWorkspace: Codable, Equatable {
    var sections: [MRow] = []
    var exams: [MRow] = []
    var projects: [MRow] = []
    var requests: [MRow] = []
    var totalRegistered = 0
    var totalAllowed = 0
    var percentCompleted = 0
    var deviceViolationCount = 0
    var struggling: [MRow] = []
    var chapterStats: [MRow] = []
    var students: [MRow] = []
    var allowedStudents: [MRow] = []
    var teacherEmail = ""

    init() {}
    init(from decoder: Decoder) throws {
        let root = try MRow(from: decoder)
        // A saved copy (this type's own encoding) reads back the same way.
        func rows(_ k: String) -> [MRow] { root.rows(k) }
        sections = rows("sections"); exams = rows("exams"); projects = rows("projects")
        requests = rows("requests").filter { $0.s("status") == "new" || $0.s("status").isEmpty }
        teacherEmail = root.s("teacherEmail")
        let r = root["reports"].object.isEmpty ? root : root.obj("reports")
        totalRegistered = r.i("totalRegistered") ?? 0
        totalAllowed = r.i("totalAllowed") ?? 0
        percentCompleted = r.i("percentCompleted") ?? 0
        deviceViolationCount = r.i("deviceViolationCount") ?? 0
        struggling = r.rows("inactiveOrStruggling").isEmpty ? r.rows("struggling") : r.rows("inactiveOrStruggling")
        chapterStats = r.rows("chapterStats")
        allowedStudents = r.rows("allowedStudents")
        let keep = ["id", "name", "email", "sectionCode", "semester", "isPaid", "isActivated", "progress", "score",
                    "activatedCourseCodes", "lastLoginDate", "deviceCount", "strengths", "weaknesses", "isAccessBlocked", "pendingDeviceTransfer"]
        students = r.rows("students").map { st in
            var f = st.fields.filter { keep.contains($0.key) }
            f["deviceCount"] = .number(Double(st.list("devices").count))
            // Only what a course row needs: which course, and whether the student is suspended in it.
            f["enrollments"] = .array(st.rows("enrollments").map { e in
                .object(["courseCode": .string(e.first("courseCode", "sectionCode")),
                         "isSuspended": .bool(e.b("isStudentSuspended") || e.b("isSuspended")),
                         "courseName": .string(e.s("courseName"))])
            })
            return MRow(f)
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: AnyKey.self)
        func put(_ k: String, _ v: [MRow]) throws { try c.encode(v, forKey: AnyKey(k)) }
        try put("sections", sections); try put("exams", exams); try put("projects", projects); try put("requests", requests)
        try c.encode(teacherEmail, forKey: AnyKey("teacherEmail"))
        var r = c.nestedContainer(keyedBy: AnyKey.self, forKey: AnyKey("reports"))
        try r.encode(totalRegistered, forKey: AnyKey("totalRegistered")); try r.encode(totalAllowed, forKey: AnyKey("totalAllowed"))
        try r.encode(percentCompleted, forKey: AnyKey("percentCompleted")); try r.encode(deviceViolationCount, forKey: AnyKey("deviceViolationCount"))
        try r.encode(struggling, forKey: AnyKey("inactiveOrStruggling")); try r.encode(chapterStats, forKey: AnyKey("chapterStats"))
        try r.encode(students, forKey: AnyKey("students")); try r.encode(allowedStudents, forKey: AnyKey("allowedStudents"))
    }

    private struct AnyKey: CodingKey {
        var stringValue: String; var intValue: Int? { nil }
        init(_ s: String) { stringValue = s }
        init?(stringValue: String) { self.stringValue = stringValue }
        init?(intValue: Int) { nil }
    }

    var activatedCount: Int { students.filter { $0.b("isActivated") }.count }
    var openExams: [MRow] {
        let now = Date()
        return exams.filter { e in
            let o = MirasTime.parse(e.s("open")), c = MirasTime.parse(e.s("close"))
            return (o ?? .distantPast) <= now && (c ?? .distantFuture) > now
        }
    }
}

// MARK: - Shared reading for the widgets, Spotlight and the Live Activity

/// A short list of what is next for this person. The app writes it, the widget extension reads it.
struct MirasBriefing: Codable, Equatable {
    struct Item: Codable, Equatable, Identifiable, Hashable {
        var id: String
        var kind: String       // "exam" | "project" | "submission" | "course"
        var title: String
        var course: String
        var start: Date?
        var end: Date?
        var detail: String
    }
    var account: String
    var role: String           // "student" | "teacher"
    var name: String
    var updatedAt: Date
    var items: [Item]          // next first
    /// Student: unread alerts. Teacher: submissions waiting for a grade.
    var primaryCount: Int
    var primaryLabel: String
    var secondaryCount: Int
    var secondaryLabel: String
    /// The person's own courses (student: enrolments; teacher: the courses they teach). Code and name only.
    /// Optional so a reading stored by an earlier build still decodes.
    var courses: [Course]? = nil

    struct Course: Codable, Equatable, Hashable, Identifiable {
        var code: String
        var name: String
        var id: String { code }
    }

    /// What the widget leads with at `date`: the activity running now, else the next one.
    func focus(at date: Date) -> (item: Item, running: Bool)? {
        let timed = items.filter { $0.start != nil }
        if let now = timed.filter({ ($0.start ?? .distantPast) <= date && ($0.end ?? .distantFuture) > date }).min(by: { ($0.end ?? .distantFuture) < ($1.end ?? .distantFuture) }) { return (now, true) }
        if let next = timed.filter({ ($0.start ?? .distantPast) > date }).min(by: { ($0.start ?? .distantFuture) < ($1.start ?? .distantFuture) }) { return (next, false) }
        return nil
    }

    static func student(account: String, name: String, state: MRow, unread: Int, now: Date = Date()) -> MirasBriefing {
        let submissions = state.rows("submissions")
        var items: [Item] = []
        for e in state.rows("exams") {
            let sub = MirasActivity.submission(kind: "exam", activityId: e.s("id"), in: submissions)
            let phase = MirasActivity.phase(opens: e.s("open"), closes: e.s("close"), submission: sub, now: now)
            switch phase {
            case .upcoming, .open, .returned:
                items.append(Item(id: "exam:" + e.s("id"), kind: "exam", title: e.s("title"), course: e.s("courseCode"),
                                  start: MirasTime.parse(e.s("open")), end: MirasTime.parse(e.s("close")), detail: MirasActivity.phaseLabel(phase, now: now)))
            default: break
            }
        }
        for p in state.rows("projects") {
            let sub = MirasActivity.submission(kind: "project", activityId: p.s("id"), in: submissions)
            let phase = MirasActivity.phase(opens: "", closes: p.first("closeDate", "dueDate"), submission: sub, now: now)
            switch phase {
            case .open, .returned:
                items.append(Item(id: "project:" + p.s("id"), kind: "project", title: p.s("title"), course: p.s("courseCode"),
                                  start: nil, end: MirasTime.parse(p.first("dueDate", "closeDate")), detail: MirasActivity.phaseLabel(phase, now: now)))
            default: break
            }
        }
        items.sort { ($0.end ?? .distantFuture) < ($1.end ?? .distantFuture) }
        let waiting = submissions.filter { MirasActivity.visibleGrade($0).isEmpty && !MirasActivity.isReturnedStatus($0.s("status")) }.count
        return MirasBriefing(account: account, role: "student", name: name, updatedAt: now, items: Array(items.prefix(8)),
                             primaryCount: unread, primaryLabel: "تنبيهات جديدة", secondaryCount: waiting, secondaryLabel: "بانتظار الدرجة",
                             courses: MirasCourses.fromEnrollments(state.rows("enrollments")))
    }

    static func teacher(account: String, name: String, workspace: MirasWorkspace, waiting: Int, now: Date = Date()) -> MirasBriefing {
        var items: [Item] = []
        for e in workspace.exams {
            let o = MirasTime.parse(e.s("open")), c = MirasTime.parse(e.s("close"))
            guard (c ?? .distantFuture) > now else { continue }
            items.append(Item(id: "exam:" + e.s("id"), kind: "exam", title: e.s("title"), course: e.s("courseCode"), start: o, end: c,
                              detail: (o ?? .distantPast) <= now ? "مفتوح الآن" : "يبدأ لاحقاً"))
        }
        items.sort { ($0.start ?? .distantPast) < ($1.start ?? .distantPast) }
        return MirasBriefing(account: account, role: "teacher", name: name, updatedAt: now, items: Array(items.prefix(8)),
                             primaryCount: waiting, primaryLabel: "تسليمات بانتظار التقييم",
                             secondaryCount: workspace.requests.count, secondaryLabel: "طلبات كلمة المرور",
                             courses: MirasCourses.fromSections(workspace.sections))
    }
}

/// The person's own courses for Shortcuts and Spotlight: code and name, nothing about other people.
enum MirasCourses {
    /// Student: one entry per enrolment (course code, else section code), in the page's order.
    static func fromEnrollments(_ rows: [MRow]) -> [MirasBriefing.Course] {
        unique(rows.map { ($0.first("courseCode", "sectionCode"), $0.s("courseName")) })
    }
    /// Teacher: the courses (sections) they teach.
    static func fromSections(_ rows: [MRow]) -> [MirasBriefing.Course] {
        unique(rows.map { ($0.first("code", "sectionCode", "courseCode"), $0.s("courseName")) })
    }
    private static func unique(_ pairs: [(String, String)]) -> [MirasBriefing.Course] {
        var seen = Set<String>()
        var out: [MirasBriefing.Course] = []
        for (rawCode, rawName) in pairs {
            let code = rawCode.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !code.isEmpty, seen.insert(code).inserted else { continue }
            let name = rawName.trimmingCharacters(in: .whitespacesAndNewlines)
            out.append(.init(code: code, name: name.isEmpty ? code : name))
        }
        return Array(out.prefix(40))
    }
}

/// Home Screen quick actions and `miras://` links: which destination each opens.
enum MirasLink {
    static let scheme = "miras"
    static let studentDestinations: Set<String> = ["overview", "quizzes", "projects", "alerts", "timeline"]
    static let teacherDestinations: Set<String> = ["home", "sections", "students", "questions", "submissions", "codes"]

    /// `miras://open/<destination>` → the destination id.
    static func destination(from url: URL) -> String? {
        guard url.scheme == scheme, url.host == "open" else { return nil }
        let id = url.pathComponents.dropFirst().first ?? ""
        return (studentDestinations.union(teacherDestinations)).contains(id) ? id : nil
    }
    static func url(_ id: String) -> URL { URL(string: "\(scheme)://open/\(id)")! }
    /// The destination a person with this role may be sent to; nil when the role has no such screen.
    static func allowed(_ id: String, role: MirasRole) -> String? {
        let set = role == .student ? studentDestinations : teacherDestinations
        // A Spotlight result for one item is «<destination>#<item id>»: it opens the destination only.
        let destination = id.split(separator: "#", maxSplits: 1, omittingEmptySubsequences: false).first.map(String.init) ?? id
        return set.contains(destination) ? destination : nil
    }
}

// MARK: - The student's alerts

struct MirasAlert: Identifiable, Hashable {
    enum Tone { case info, warning, good, neutral }
    let id: String
    let title: String
    let body: String
    let date: Date?
    let symbol: String
    let tone: Tone
    /// The student destination this alert is about («quizzes», «projects»…).
    let link: String?
    /// Server notifications carry their own read flag; derived ones are read once the student opened this screen.
    let serverRead: Bool?
    var isFromServer: Bool { serverRead != nil }
    /// The key sent to the server's «seen» list for a server notification (the web keys them by their text).
    var seenKeys: [String] { isFromServer ? [id, "concise:\(title) — \(body)"] : [id] }
}

enum MirasAlerts {
    static func build(state: MRow, inbox: [MRow], now: Date = Date()) -> [MirasAlert] {
        var out: [MirasAlert] = []
        let submissions = state.rows("submissions")
        for n in inbox {
            let type = n.s("type")
            let link: String? = type.hasPrefix("exam") ? "quizzes" : (type.hasPrefix("project") || type.hasPrefix("exercise")) ? "projects" : nil
            out.append(MirasAlert(id: "inbox:" + n.s("id"), title: n.s("title"), body: n.s("body"),
                                  date: MirasTime.parse(n.first("createdAt", "updatedAt")),
                                  symbol: link == "quizzes" ? "checklist" : link == "projects" ? "paperplane" : "bell",
                                  tone: .info, link: link, serverRead: n.b("read")))
        }
        for e in state.rows("exams") {
            let sub = MirasActivity.submission(kind: "exam", activityId: e.s("id"), in: submissions)
            let phase = MirasActivity.phase(opens: e.s("open"), closes: e.s("close"), submission: sub, now: now)
            switch phase {
            case .open(let until?) where until.timeIntervalSince(now) < 86_400:
                out.append(MirasAlert(id: "closing:exam:" + e.s("id"), title: "اختبار يُغلق قريباً", body: "\(e.s("title")) — يُغلق بعد \(MirasText.duration(until.timeIntervalSince(now)))",
                                      date: now, symbol: "hourglass", tone: .warning, link: "quizzes", serverRead: nil))
            case .returned:
                out.append(MirasAlert(id: "returned:exam:" + e.s("id"), title: "أُعيد إليك اختبار", body: e.s("title"), date: MirasTime.parse(sub?.s("returnedAt") ?? ""),
                                      symbol: "arrow.uturn.backward.circle", tone: .warning, link: "quizzes", serverRead: nil))
            default: break
            }
        }
        for p in state.rows("projects") {
            let sub = MirasActivity.submission(kind: "project", activityId: p.s("id"), in: submissions)
            let due = MirasTime.parse(p.first("dueDate", "closeDate"))
            let phase = MirasActivity.phase(opens: "", closes: p.first("closeDate", "dueDate"), submission: sub, now: now)
            if case .open = phase, let due, due > now, due.timeIntervalSince(now) < 3 * 86_400 {
                out.append(MirasAlert(id: "due:project:" + p.s("id"), title: "موعد تسليم قريب", body: "\(p.s("title")) — بعد \(MirasText.duration(due.timeIntervalSince(now)))",
                                      date: now, symbol: "calendar.badge.clock", tone: .warning, link: "projects", serverRead: nil))
            } else if case .returned = phase {
                out.append(MirasAlert(id: "returned:project:" + p.s("id"), title: "أُعيد إليك مشروع", body: p.s("title"), date: nil,
                                      symbol: "arrow.uturn.backward.circle", tone: .warning, link: "projects", serverRead: nil))
            }
        }
        for s in submissions where !MirasActivity.visibleGrade(s).isEmpty {
            out.append(MirasAlert(id: "grade:" + s.first("id", "activityId"), title: "درجتك متاحة", body: "\(s.first("activityTitle", "examTitle", "projectTitle")) — \(MirasActivity.visibleGrade(s))",
                                  date: MirasTime.parse(s.first("gradedAt", "updatedAt")), symbol: "checkmark.seal", tone: .good,
                                  link: s.s("kind") == "exam" ? "quizzes" : "projects", serverRead: nil))
        }
        var seen = Set<String>()
        return out.filter { seen.insert($0.id).inserted }
            .sorted { ($0.date ?? .distantPast) > ($1.date ?? .distantPast) }
    }
}

// MARK: - Join codes (the same rules as the web's formatJoinCode / isUnifiedJoinCode)

enum MirasJoinCode {
    static let prefix = "LAB"

    static func format(_ value: String) -> String {
        let cleaned = MirasText.latinDigits(value).trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let compact = String(cleaned.filter { ($0 >= "A" && $0 <= "Z") || ($0 >= "0" && $0 <= "9") })
        guard compact.hasPrefix(prefix) else { return cleaned }
        let rawBody = String(compact.dropFirst(prefix.count))
        let legacy = rawBody.map { $0 == "O" ? "0" : $0 == "I" ? "1" : String($0) }.joined().filter(\.isNumber)
        if !rawBody.isEmpty, rawBody.allSatisfy({ "0123456789OI".contains($0) }), !legacy.isEmpty, legacy.count <= 8 {
            let a = String(legacy.prefix(4)), b = String(legacy.dropFirst(4).prefix(4))
            return [prefix, a, b].filter { !$0.isEmpty }.joined(separator: "-")
        }
        let body = String(rawBody.replacingOccurrences(of: "0", with: "O").replacingOccurrences(of: "1", with: "I")
            .filter { ($0 >= "A" && $0 <= "Z") || ($0 >= "2" && $0 <= "9") }.prefix(12))
        if body.isEmpty { return prefix }
        var groups: [String] = []
        var i = body.startIndex
        while i < body.endIndex { let j = body.index(i, offsetBy: 4, limitedBy: body.endIndex) ?? body.endIndex; groups.append(String(body[i..<j])); i = j }
        return ([prefix] + groups).joined(separator: "-")
    }

    static func isValid(_ value: String) -> Bool {
        let f = format(value)
        func match(_ p: String) -> Bool { f.range(of: p, options: .regularExpression) != nil }
        return match("^LAB-[0-9]{4}-[0-9]{4}$") || match("^LAB-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$")
    }

    /// A code inside whatever a QR carries (a bare code, or a link with the code in it).
    static func extract(fromScan text: String) -> String? {
        if isValid(text) { return format(text) }
        let pattern = "LAB-[A-Z0-9]{4}-[A-Z0-9]{4}(-[A-Z0-9]{4})?"
        guard let r = text.uppercased().range(of: pattern, options: .regularExpression) else { return nil }
        let found = String(text.uppercased()[r])
        return isValid(found) ? format(found) : nil
    }
}

/// How the code was entered, as the web reports it to the server's anti-automation check.
struct MirasTyping {
    private(set) var startedAt: Date?
    private(set) var keyEvents = 0
    private(set) var corrections = 0
    private(set) var pasted = false
    private(set) var typed = false
    /// True when the code came from the camera scanner: a real scan is instant by nature, so it is reported as a scan
    /// (field `qr-scan`) with its true timing instead of pretending someone typed for a few seconds.
    private(set) var scan = false

    mutating func changed(from old: String, to new: String, now: Date = Date()) {
        if startedAt == nil { startedAt = now }
        let grew = new.count - old.count
        if grew > 3 { pasted = true } else if grew > 0 { typed = true; keyEvents += grew }
        if grew < 0 { corrections += 1; keyEvents += 1 }
    }
    mutating func scanned(now: Date = Date()) { if startedAt == nil { startedAt = now }; pasted = true; scan = true }

    func telemetry(field: String, now: Date = Date()) -> [String: Any] {
        let ms = max(0, Int(now.timeIntervalSince(startedAt ?? now) * 1000))
        return ["fieldName": scan ? "qr-scan" : field, "durationMs": ms, "keyEvents": keyEvents, "correctionEvents": corrections,
                "pasted": pasted, "typed": typed, "looksAutomated": !scan && ms > 0 && ms < 600 && keyEvents <= 2]
    }
}
