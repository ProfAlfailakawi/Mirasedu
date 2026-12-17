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

extension MirasTime {
    /// «2026-12-10», optionally «T00:00[:00[.000]]» and «Z»/«+00:00»: a calendar day in Kuwait (the web's date-only pattern).
    private static func kuwaitDay(_ s: String) -> (y: Int, m: Int, d: Int)? {
        let t = MirasText.latinDigits(s).trimmingCharacters(in: .whitespaces)
        let pattern = #"^(\d{4})-(\d{2})-(\d{2})(?:T00:00(?::00(?:\.000)?)?(?:Z|\+00:00)?)?$"#
        guard let re = try? NSRegularExpression(pattern: pattern),
              let m = re.firstMatch(in: t, range: NSRange(t.startIndex..., in: t)), m.numberOfRanges == 4 else { return nil }
        func part(_ i: Int) -> Int { Int((t as NSString).substring(with: m.range(at: i))) ?? 0 }
        return (part(1), part(2), part(3))
    }
    private static func utc(_ y: Int, _ m: Int, _ d: Int, _ h: Int, _ mi: Int, _ sec: Int, _ ms: Int) -> Date? {
        var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "UTC")!
        guard let day = c.date(from: DateComponents(year: y, month: m, day: d)) else { return nil }
        return day.addingTimeInterval(Double(h) * 3600 + Double(mi) * 60 + Double(sec) + Double(ms) / 1000)
    }
    /// When an activity opens (the web's `mirasDateStartMs`): a bare date opens at midnight Kuwait time.
    static func start(_ s: String) -> Date? {
        if let k = kuwaitDay(s) { return utc(k.y, k.m, k.d, -3, 0, 0, 0) }
        return parse(s)
    }
    /// When a deadline passes (the web's `mirasDeadlineEndMs`): a bare date runs to 23:59:59.999 Kuwait time.
    static func deadline(_ s: String) -> Date? {
        if let k = kuwaitDay(s) { return utc(k.y, k.m, k.d, 20, 59, 59, 999) }
        return parse(s)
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

    /// Where an activity stands for the student, as the web decides it.
    /// `closes` is read as the web reads a deadline: a bare date («2026-12-10») runs to the end of that Kuwait day.
    /// `extensionUntil` is the teacher's private extension for this student (`myExtensionUntil`), which keeps it open.
    /// `activity` is the exam or project itself: its points complete the grade («8/10»), its review settings release it.
    static func phase(opens: String, closes: String, submission: MRow?, extensionUntil: String = "", activity: MRow? = nil, now: Date = Date()) -> ActivityPhase {
        if let sub = submission {
            if MirasSubmission.isReturned(sub) { return .returned }
            let g = MirasSubmission.grade(sub, activity: activity)
            return g.isEmpty ? .submitted : .graded(g)
        }
        if let o = MirasTime.start(opens), o > now { return .upcoming(o) }
        let ext = MirasTime.parse(extensionUntil).flatMap { $0 > now ? $0 : nil }
        if let c = MirasTime.deadline(closes) {
            if let ext, ext > c { return .open(until: ext) }
            if c <= now { return .closed }
            return .open(until: c)
        }
        return .open(until: nil)
    }

    /// The grade the student may see (the web's `studentSubmissionGradeForDisplay`); empty when it is not released.
    static func visibleGrade(_ sub: MRow) -> String { MirasSubmission.grade(sub, activity: nil) }
    /// The released grade field as stored, for the teacher's own screens.
    static func storedVisibleGrade(_ sub: MRow) -> String { sub.first("visibleGrade") }

    static func phaseLabel(_ p: ActivityPhase, now: Date = Date()) -> String {
        switch p {
        case .upcoming(let d): return "يبدأ بعد \(MirasText.duration(d.timeIntervalSince(now)))"
        case .open(let until): return until.map { "متاح · يُغلق بعد \(MirasText.duration($0.timeIntervalSince(now)))" } ?? "متاح الآن"
        case .closed: return "انتهى الوقت"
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

// MARK: - Student: one submission as the web describes it

/// The web's reading of a submission for its own student (App.tsx: normalizedTeacherExamState,
/// studentSubmissionGradeForDisplay, studentSubmissionStatusForDisplay, studentSubmissionLifecycleSteps).
/// Only what the web shows the student is ever produced here.
enum MirasSubmission {
    static let inProgressStatus = "دخل الاختبار - قيد الحل الآن"
    static let exitedStatus = "خرج من الاختبار قبل التسليم"
    static let withdrawnStatus = "انسحاب من الاختبار"
    static let cheatingStatus = "محاولة غش"
    static let timeExpiredStatus = "انتهى الوقت"
    static let gradedStatus = "تم رصد الدرجة"

    enum State: Equatable { case idle, returned, cheating, exited, withdrawn, completed, active }

    /// The teacher gave it back (status says so, or an older record carries only `returnedAt`).
    static func isReturned(_ sub: MRow) -> Bool {
        let status = sub.s("status").trimmingCharacters(in: .whitespaces)
        if MirasActivity.isReturnedStatus(status) { return true }
        if !status.isEmpty { return false }
        return !sub.s("returnedAt").isEmpty || sub.s("returnNote").contains("إرجاع")
    }

    static func state(_ sub: MRow) -> State {
        let status = sub.s("status").trimmingCharacters(in: .whitespaces)
        if MirasActivity.isReturnedStatus(status) || !sub.s("returnedAt").isEmpty { return .returned }
        let lower = status.lowercased()
        let text = sub.s("answerText").trimmingCharacters(in: .whitespaces)
        let terminal = ["terminalStatus", "attemptStatus", "sessionStatus", "presenceStatus", "finishReason", "exitReason"]
            .map { sub.s($0).trimmingCharacters(in: .whitespaces).lowercased() }.filter { !$0.isEmpty }.joined(separator: " ")
        func word(_ words: [String], in t: String) -> Bool {
            words.contains { t.range(of: "\\b\($0)\\b", options: .regularExpression) != nil }
        }
        if status == cheatingStatus || text.contains("حاول الطالب الغش") || word(["cheating", "violation", "violated", "expelled"], in: terminal)
            || terminal.contains("landscape_orientation") || terminal.contains("orientation_violation") { return .cheating }
        if status == exitedStatus || lower == "exit" || lower == "exited" || lower.contains("exited_before_submit")
            || status.contains("خرج من الاختبار قبل التسليم") || word(["exited", "expelled"], in: terminal) { return .exited }
        if status == withdrawnStatus || status == "انسحاب" || text.contains("انسحب الطالب") || text.contains("انسحاب من الاختبار")
            || text.contains("انقطعت جلسته") || text.contains("أغلق شاشة الاختبار") || terminal.contains("withdrawn") { return .withdrawn }
        if status == timeExpiredStatus || status == gradedStatus || status == "بانتظار رصد الدرجات" || status == "درجة معتمدة"
            || word(["finished", "completed", "submitted", "graded"], in: terminal) { return .completed }
        let sebStart = (lower.contains("seb") || lower.contains("safe exam"))
            && (lower.contains("start") || lower.contains("session") || lower.contains("active") || status.contains("قيد") || status.contains("نشط"))
        let sebText = (text.lowercased().contains("seb") || text.contains("Safe Exam")) && (text.contains("بدأ") || text.contains("نشط") || text.contains("قيد"))
        if status == inProgressStatus || ["active", "started", "solving"].contains(lower) || lower.contains("progress")
            || status.contains("دخل الاختبار") || status.contains("قيد الحل") || status.contains("يحل") || sebStart
            || text.contains("دخل الاختبار") || text.contains("قيد الحل") || sebText { return .active }
        if !sub.s("submittedAt").isEmpty || !sub.s("gradedAt").isEmpty || !rawGrade(sub).isEmpty { return .completed }
        return .idle
    }

    static func isInProgress(_ sub: MRow) -> Bool {
        sub.s("status") == inProgressStatus || (!sub.b("liveStale") && state(sub) == .active)
    }
    static func isCheating(_ sub: MRow) -> Bool { state(sub) == .cheating }
    static func isWithdrawn(_ sub: MRow) -> Bool { let s = state(sub); return s == .withdrawn || s == .exited }
    static func isTimeExpired(_ sub: MRow) -> Bool {
        if isReturned(sub) || sub.s("status") == inProgressStatus { return false }
        let text = sub.s("answerText") + " " + sub.s("status")
        return text.range(of: "انتهى\\s*وقت\\s*الاختبار|انتهى\\s*الوقت", options: .regularExpression) != nil
            && text.range(of: "رصد\\s*الدرجة|الدرجة", options: .regularExpression) != nil
    }
    static func isOfficiallyRecorded(_ sub: MRow) -> Bool {
        let status = sub.s("status").trimmingCharacters(in: .whitespaces)
        if isReturned(sub) || status == inProgressStatus { return false }
        let text = sub.s("answerText") + " " + status
        return status == gradedStatus || status == timeExpiredStatus
            || text.range(of: "(?:رصد\\s*الدرجة|الدرجة(?:\\s*(?:المحسوبة|المعتمدة|النهائية))?)\\s*[:：]?\\s*[0-9٠-٩۰-۹]+", options: .regularExpression) != nil
    }
    /// An exam whose teacher chose to show or release the grade.
    static func examReleasesGrade(_ exam: MRow?) -> Bool {
        guard let exam else { return false }
        let review = exam.obj("review")
        return review["showGrade"] == .bool(true) || review["gradesReleased"] == .bool(true)
    }
    static func rawGrade(_ sub: MRow) -> String { sub.first("visibleGrade", "grade", "score") }

    /// The activity's full mark, for «8/10».
    static func total(_ sub: MRow, activity: MRow?) -> String {
        sub.first("totalPoints", "maxPoints", "points").isEmpty
            ? (activity?.first("totalPoints", "maxPoints", "points") ?? "")
            : sub.first("totalPoints", "maxPoints", "points")
    }
    static func fraction(_ grade: String, total: String) -> String {
        let g = MirasText.latinDigits(grade).trimmingCharacters(in: .whitespaces)
        let t = MirasText.latinDigits(total).trimmingCharacters(in: .whitespaces)
        if g.isEmpty { return "" }
        return t.isEmpty || t == "-" ? g : "\(g)/\(t)"
    }

    /// The grade the student may see; empty when the web would not show it.
    static func grade(_ sub: MRow, activity: MRow?) -> String {
        if isReturned(sub) || isInProgress(sub) { return "" }
        let raw = rawGrade(sub)
        let total = total(sub, activity: activity)
        if isCheating(sub) { return fraction(raw.isEmpty ? "0" : raw, total: total) }
        if isWithdrawn(sub) { return raw.isEmpty ? "" : fraction(raw, total: total) }
        if raw.isEmpty { return "" }
        let isExam = sub.s("kind").lowercased() == "exam"
        let mayShow = !sub.s("visibleGrade").trimmingCharacters(in: .whitespaces).isEmpty
            || sub.s("status") == gradedStatus || (isExam && examReleasesGrade(activity))
        return mayShow ? fraction(raw, total: total) : ""
    }

    static func statusText(_ sub: MRow, activity: MRow?) -> String {
        if isReturned(sub) { return "معاد للطالب" }
        if isInProgress(sub) { return "قيد الحل الآن" }
        if sub.b("teacherGradeOverride") { return gradedStatus }
        if isCheating(sub) { return "محاولة غش" }
        if isWithdrawn(sub) { return "انسحاب" }
        if isTimeExpired(sub) { return "انتهى الوقت" }
        if !grade(sub, activity: activity).isEmpty || isOfficiallyRecorded(sub) { return gradedStatus }
        let s = sub.s("status")
        if ["submitted", "graded"].contains(s.lowercased()) || s.isEmpty { return "تم التسليم" }
        return s
    }

    static func actionText(_ sub: MRow, activity: MRow?) -> String {
        if isReturned(sub) { return "مطلوب منك إعادة المحاولة" }
        if isInProgress(sub) { return "أكمل الحل قبل الإغلاق" }
        if isCheating(sub) { return "محاولة موقوفة للمراجعة" }
        if isWithdrawn(sub) { return "تم تسجيل الانسحاب" }
        if isTimeExpired(sub) { return "أغلق الوقت وتم حفظ الحالة" }
        if !grade(sub, activity: activity).isEmpty || isOfficiallyRecorded(sub) { return "تم اعتماد النتيجة" }
        return sub.s("kind").lowercased() == "exam" ? "تم استلام الاختبار" : "تم استلام المشروع"
    }

    /// «متأخر» or «تمديد» when the web shows the late mark.
    static func lateText(_ sub: MRow) -> String? {
        guard sub.b("submittedLate") else { return nil }
        return sub.b("lateByExtension") ? "تمديد" : "متأخر"
    }

    /// The teacher's re-open window after a return, while it is still running.
    static func exceptionUntil(_ sub: MRow?, now: Date = Date()) -> Date? {
        guard let sub, MirasActivity.isReturnedStatus(sub.s("status")),
              let d = MirasTime.parse(sub.s("returnExceptionUntil")), d > now else { return nil }
        return d
    }

    // MARK: The stepper: قيد الحل → سُلِّم → رُصدت → أُعلنت

    enum StepState: Equatable { case done, current, pending, returned, blocked }
    struct Step: Equatable, Identifiable {
        let id: String
        let label: String
        let state: StepState
        var badge: Int? = nil
    }

    static func steps(_ sub: MRow, activity: MRow?, returns: Int = 0) -> [Step] {
        let inProgress = isInProgress(sub)
        let returned = isReturned(sub)
        let blocked = !returned && !inProgress && (isCheating(sub) || isWithdrawn(sub) || isTimeExpired(sub))
        let announced = !returned && !inProgress && !grade(sub, activity: activity).isEmpty
        let recorded = !returned && !inProgress
            && (announced || sub.b("teacherGradeOverride") || isOfficiallyRecorded(sub) || statusText(sub, activity: activity) == gradedStatus)
        let second: Step = returned
            ? Step(id: "submitted", label: "معاد", state: .returned, badge: returns > 1 ? returns : nil)
            : blocked ? Step(id: "submitted", label: statusText(sub, activity: activity), state: .blocked)
            : Step(id: "submitted", label: "سُلِّم", state: inProgress ? .pending : .done)
        return [
            Step(id: "solving", label: "قيد الحل", state: inProgress ? .current : .done),
            second,
            Step(id: "recorded", label: "رُصدت", state: recorded ? .done : .pending),
            Step(id: "announced", label: "أُعلنت", state: announced ? .done : recorded ? .current : .pending)
        ]
    }

    // MARK: The student's own history

    static func time(_ sub: MRow) -> Date {
        ["returnedAt", "updatedAt", "gradedAt", "submittedAt"].compactMap { MirasTime.parse(sub.s($0)) }.max() ?? .distantPast
    }

    /// The web's «السجل الزمني»: one line per submission (by id), newest hand-in first.
    static func timeline(_ submissions: [MRow]) -> [MRow] {
        func submitted(_ s: MRow) -> Date { MirasTime.parse(s.s("submittedAt")) ?? Date(timeIntervalSince1970: 0) }
        var byKey: [String: MRow] = [:]
        var order: [String] = []
        for s in submissions {
            let fallback = "\(s.s("kind").isEmpty ? "submission" : s.s("kind"))-\(s.first("activityId", "activityTitle").isEmpty ? "activity" : s.first("activityId", "activityTitle"))-\(s.s("submittedAt").isEmpty ? "time" : s.s("submittedAt"))"
            let key = s.first("id", "submissionId").isEmpty ? fallback : s.first("id", "submissionId")
            if let have = byKey[key] {
                if submitted(s) >= submitted(have) { byKey[key] = s }
            } else { byKey[key] = s; order.append(key) }
        }
        return order.compactMap { byKey[$0] }.enumerated()
            .sorted { a, b in submitted(a.element) == submitted(b.element) ? a.offset < b.offset : submitted(a.element) > submitted(b.element) }
            .map(\.element)
    }

    /// How often the teacher gave this activity back to the student.
    static func returnCount(_ sub: MRow, in submissions: [MRow]) -> Int {
        submissions.filter {
            $0.s("kind") == sub.s("kind") && $0.s("activityId") == sub.s("activityId") && (isReturned($0) || !$0.s("returnedAt").isEmpty)
        }.count
    }
}

/// What the student's lists include, as the web filters them (App.tsx studentCourseExams / studentCourseProjects).
enum MirasStudentView {
    static let cancelledStatuses: Set<String> = ["cancelled", "canceled", "disabled", "stopped", "inactive", "locked",
                                                  "ملغي", "ملغى", "موقوف", "معطل", "مغلق"]
    /// Not deleted, archived, inactive or stopped by the teacher.
    static func isLive(_ a: MRow) -> Bool {
        if a["deleted"] == .bool(true) || a["archived"] == .bool(true) || a["isDeleted"] == .bool(true) || a["isArchived"] == .bool(true) { return false }
        if a["active"] == .bool(false) || a["isActive"] == .bool(false) { return false }
        if a.s("status").lowercased() == "deleted" { return false }
        return !cancelledStatuses.contains(a.first("status", "state").trimmingCharacters(in: .whitespaces).lowercased())
    }
    /// False when the student's own enrolment in that course is closed, suspended or removed.
    /// True only when the student has an active enrolment in that course (the web's activeEnrollmentCodes +
    /// isCourseOpenForStudent): no match, pending activation, inactive, closed, suspended or removed all deny.
    static func courseOpen(_ code: String, enrollments: [MRow]) -> Bool {
        let c = code.trimmingCharacters(in: .whitespaces).lowercased()
        guard !c.isEmpty, let e = enrollments.first(where: {
            [$0.s("courseCode"), $0.s("sectionCode")].map { $0.trimmingCharacters(in: .whitespaces).lowercased() }.contains(c)
        }) else { return false }
        if e["isActive"] == .bool(false) { return false }
        return MirasEnrollment.status(e).tone == .good
    }
    /// The web's «الاختبارات» list (studentVisibleExamCards): an exam open now with nothing handed in, or one the
    /// teacher returned. Anything already handed in (graded or not), upcoming or closed stays off the list.
    static func quizList(_ state: MRow, now: Date = Date()) -> [MRow] {
        let subs = state.rows("submissions")
        return exams(state).filter { e in
            let p = MirasActivity.phase(opens: e.s("open"), closes: e.s("close"), submission: MirasActivity.submission(kind: "exam", activityId: e.s("id"), in: subs), activity: e, now: now)
            switch p { case .open, .returned: return true; default: return false }
        }
    }
    static func exams(_ state: MRow) -> [MRow] {
        let enrollments = state.rows("enrollments")
        return state.rows("exams").filter { isLive($0) && courseOpen($0.s("courseCode"), enrollments: enrollments) }
    }
    /// Projects stay listed while open, after a return, inside a return window, or under the student's own extension.
    static func projects(_ state: MRow, now: Date = Date()) -> [MRow] {
        let enrollments = state.rows("enrollments"), subs = state.rows("submissions")
        return state.rows("projects").filter { p in
            guard isLive(p), courseOpen(p.s("courseCode"), enrollments: enrollments) else { return false }
            let prior = MirasActivity.submission(kind: "project", activityId: p.s("id"), in: subs)
            let closed = MirasTime.deadline(p.first("closeDate", "dueDate")).map { $0 < now } ?? false
            let ext = MirasTime.parse(p.s("myExtensionUntil")).map { $0 > now } ?? false
            return !closed || (prior.map(MirasSubmission.isReturned) ?? false) || MirasSubmission.exceptionUntil(prior, now: now) != nil || ext
        }
    }
    /// The overview's three counters: مطلوب، مرصود، تسليم.
    static func counts(_ state: MRow, now: Date = Date()) -> (needs: Int, graded: Int, total: Int) {
        let timeline = MirasSubmission.timeline(state.rows("submissions"))
        let activities = exams(state) + projects(state, now: now)
        func activity(_ s: MRow) -> MRow? { activities.first { $0.s("id") == s.s("activityId") } }
        let graded = timeline.filter {
            !MirasSubmission.grade($0, activity: activity($0)).isEmpty || MirasSubmission.isOfficiallyRecorded($0) || $0.b("teacherGradeOverride")
        }.count
        let submitted = Set(timeline.map { $0.s("kind").lowercased() + ":" + $0.s("activityId") })
        var open = 0
        for e in exams(state) {
            let p = MirasActivity.phase(opens: e.s("open"), closes: e.s("close"), submission: MirasActivity.submission(kind: "exam", activityId: e.s("id"), in: state.rows("submissions")), activity: e, now: now)
            if p.isActionable, !submitted.contains("exam:" + e.s("id")) { open += 1 }
        }
        for p in projects(state, now: now) where !submitted.contains("project:" + p.s("id")) { open += 1 }
        let needs = open + timeline.filter { MirasSubmission.isReturned($0) || MirasSubmission.isInProgress($0) }.count
        return (needs, graded, timeline.count)
    }
}

/// The encyclopedia course entry: ten core stations, each with its colour on the web's entry card.
enum MirasEncyclopedia {
    static let title = "موسوعة تكنولوجيا التعليم"
    static let unitColors = ["#f4a259", "#e9c46a", "#ff5d73", "#c77dff", "#4cc9f0", "#ffb000", "#2ec4b6", "#5b8cff", "#f15bb5", "#06d6a0"]
    static func enabled(_ doc: MRow) -> Bool { doc["enabled"] == .bool(true) }
    static func done(_ doc: MRow) -> [Bool] { (1...unitColors.count).map { doc.obj("progress")["u\($0)"].bool } }
    static func subtitle(_ doc: MRow) -> String {
        let n = done(doc).filter { $0 }.count
        return n > 0 ? "راجعت \(n) من \(unitColors.count) محطات" : "عشر محطات: شاهد، تصفّح، جرّب، راجع"
    }
}

/// Alerts that tell the student an activity is open to them again (the web's «إعادة متاحة لك» chip).
enum MirasNotice {
    static func isReturnNotice(_ text: String) -> Bool {
        text.range(of: "إعادة|إرجاع|معاد|أعيد|تمت إتاحة|من جديد", options: .regularExpression) != nil
    }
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
        for e in MirasStudentView.exams(state) {
            let sub = MirasActivity.submission(kind: "exam", activityId: e.s("id"), in: submissions)
            let phase = MirasActivity.phase(opens: e.s("open"), closes: e.s("close"), submission: sub, activity: e, now: now)
            switch phase {
            case .upcoming, .open, .returned:
                items.append(Item(id: "exam:" + e.s("id"), kind: "exam", title: e.s("title"), course: e.s("courseCode"),
                                  start: MirasTime.start(e.s("open")), end: MirasTime.deadline(e.s("close")), detail: MirasActivity.phaseLabel(phase, now: now)))
            default: break
            }
        }
        for p in MirasStudentView.projects(state, now: now) {
            let sub = MirasActivity.submission(kind: "project", activityId: p.s("id"), in: submissions)
            let phase = MirasActivity.phase(opens: "", closes: p.first("closeDate", "dueDate"), submission: sub, extensionUntil: p.s("myExtensionUntil"), activity: p, now: now)
            switch phase {
            case .open, .returned:
                // A private extension moves the end the widget counts down to.
                let end: Date? = { if case .open(let u) = phase { return u }; return MirasTime.deadline(p.first("dueDate", "closeDate")) }()
                items.append(Item(id: "project:" + p.s("id"), kind: "project", title: p.s("title"), course: p.s("courseCode"),
                                  start: nil, end: end, detail: MirasActivity.phaseLabel(phase, now: now)))
            default: break
            }
        }
        items.sort { ($0.end ?? .distantFuture) < ($1.end ?? .distantFuture) }
        let waiting = MirasSubmission.timeline(submissions).filter { MirasActivity.visibleGrade($0).isEmpty && !MirasSubmission.isReturned($0) }.count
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

/// What to do with a screen asked for from outside the app (quick action, link, Spotlight, Siri, widget).
/// On a cold start the role and the page's destinations arrive in pieces: a student's «المشاريع» is announced
/// only once the cards have loaded, after «نظرة عامة» and «التنبيهات». The request waits for both.
enum MirasOpenStep: Equatable {
    case wait
    case open(String)
    case drop

    /// How long a request may wait once the page is signed in.
    static let timeout: TimeInterval = 10

    /// `id` is what the signed-in role asks for; it opens only when that role may see it and the page announces it.
    static func next(role: MirasRole?, announced: [String], waited: TimeInterval, id: (MirasRole) -> String) -> MirasOpenStep {
        if let role, let allowed = MirasLink.allowed(id(role), role: role), announced.contains(allowed) { return .open(allowed) }
        return waited < timeout ? .wait : .drop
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
    /// «open – close» of the activity, as the web's date badge shows it.
    var range: String? = nil
    var isFromServer: Bool { serverRead != nil }
    /// The activity is open to the student again (the web's «إعادة متاحة لك» chip).
    var isReturnNotice: Bool { MirasNotice.isReturnNotice(title + " " + body) }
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
        func range(_ open: String, _ close: String) -> String? {
            let parts = [MirasTime.start(open), MirasTime.deadline(close)].compactMap { $0.map(MirasText.dateTime) }
            return parts.isEmpty ? nil : parts.joined(separator: " – ")
        }
        let exams = MirasStudentView.exams(state), projects = MirasStudentView.projects(state, now: now)
        for e in exams {
            let sub = MirasActivity.submission(kind: "exam", activityId: e.s("id"), in: submissions)
            let phase = MirasActivity.phase(opens: e.s("open"), closes: e.s("close"), submission: sub, activity: e, now: now)
            switch phase {
            case .open(let until?) where until.timeIntervalSince(now) < 86_400:
                out.append(MirasAlert(id: "closing:exam:" + e.s("id"), title: "اختبار يُغلق قريباً", body: "\(e.s("title")) — يُغلق بعد \(MirasText.duration(until.timeIntervalSince(now)))",
                                      date: now, symbol: "hourglass", tone: .warning, link: "quizzes", serverRead: nil, range: range(e.s("open"), e.s("close"))))
            case .returned:
                out.append(MirasAlert(id: "returned:exam:" + e.s("id"), title: "أُعيد إليك اختبار", body: e.s("title"), date: MirasTime.parse(sub?.s("returnedAt") ?? ""),
                                      symbol: "arrow.uturn.backward.circle", tone: .warning, link: "quizzes", serverRead: nil))
            default: break
            }
        }
        for p in projects {
            let sub = MirasActivity.submission(kind: "project", activityId: p.s("id"), in: submissions)
            let phase = MirasActivity.phase(opens: "", closes: p.first("closeDate", "dueDate"), submission: sub, extensionUntil: p.s("myExtensionUntil"), activity: p, now: now)
            if case .open(let due?) = phase, due > now, due.timeIntervalSince(now) < 3 * 86_400 {
                out.append(MirasAlert(id: "due:project:" + p.s("id"), title: "موعد تسليم قريب", body: "\(p.s("title")) — بعد \(MirasText.duration(due.timeIntervalSince(now)))",
                                      date: now, symbol: "calendar.badge.clock", tone: .warning, link: "projects", serverRead: nil, range: MirasText.dateTime(due)))
            } else if case .returned = phase {
                out.append(MirasAlert(id: "returned:project:" + p.s("id"), title: "أُعيد إليك مشروع", body: p.s("title"), date: nil,
                                      symbol: "arrow.uturn.backward.circle", tone: .warning, link: "projects", serverRead: nil))
            }
        }
        // The full mark comes from the activity even when it is no longer listed (a graded, closed project).
        let activities = state.rows("exams") + state.rows("projects")
        for s in MirasSubmission.timeline(submissions) {
            let grade = MirasSubmission.grade(s, activity: activities.first { $0.s("id") == s.s("activityId") })
            if grade.isEmpty { continue }
            out.append(MirasAlert(id: "grade:" + s.first("id", "activityId"), title: "درجتك متاحة", body: "\(s.first("activityTitle", "examTitle", "projectTitle")) — \(grade)",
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

// MARK: - App links
/// The app links the site hands to the app (public/.well-known/apple-app-site-association) and nothing else.
enum MirasAppLink {
    /// Query keys the page itself reads from an app link (App.tsx: activation, join code, password reset).
    static let keys: Set<String> = ["miras_code", "joinCode", "miras_activation", "resetToken"]
    /// A Safe Exam Browser link must never be taken over by the app.
    static let refused: Set<String> = ["seb", "miras_seb", "seb_token", "seb_pass", "exam_id"]

    /// nil: not this app's link (Safari or the next handler keeps it).
    /// .some(nil): the site's front page; the app opens as it is.
    /// .some(url): the address to load in the app's page — same host, https, the front page, only the keys above,
    /// and a fragment only when it is the shared-device sign-in approval.
    static func target(_ url: URL, base: URL) -> URL?? {
        guard var c = URLComponents(url: url, resolvingAgainstBaseURL: false), c.scheme == "https",
              let host = c.host?.lowercased(), host == base.host?.lowercased(), c.port == nil, c.user == nil, c.password == nil,
              c.path.isEmpty || c.path == "/" else { return nil }
        let items = c.queryItems ?? []
        if items.contains(where: { refused.contains($0.name) }) { return nil }
        let kept = items.filter { keys.contains($0.name) && !($0.value ?? "").isEmpty }
        var fragment: String?
        if let f = c.fragment, !f.isEmpty {
            guard f.range(of: #"^miras-public-login=[A-Za-z0-9_.%\-]{20,400}$"#, options: .regularExpression) != nil else { return nil }
            fragment = f
        }
        if kept.isEmpty && fragment == nil { return .some(nil) }
        c.path = "/"
        c.queryItems = kept.isEmpty ? nil : kept
        c.fragment = fragment
        guard let out = c.url else { return nil }
        return .some(out)
    }
}

// MARK: - The web tab's rail capsule (iPhone Duo closed)

/// When a web tab shows its navigation bar, only so the system can lift the rail's top capsule
/// (search, alerts) above tabs set down the side. Pure, so it is tested without UIKit.
enum ShellTabRail {
    /// The tabs sit down the side only on positive evidence: a bar that is visible, in a window,
    /// and taller than it is wide. Anything unknown (no bar, hidden, not laid out) is «not on the side».
    static func tabsOnSide(barVisible: Bool, inWindow: Bool, width: Double, height: Double) -> Bool {
        barVisible && inWindow && width > 0 && height > width
    }
    /// The tabs run along the bottom only on the same kind of evidence: visible, in a window, wider than
    /// tall, and in the lower half of the screen. Never derived as «not on the side».
    static func tabsAtBottom(barVisible: Bool, inWindow: Bool, width: Double, height: Double,
                             minY: Double, midY: Double) -> Bool {
        barVisible && inWindow && height > 0 && width > height && minY > midY
    }
    /// How many buttons the capsule draws.
    static func drawn(search: Bool, alerts: Bool, extra: Int = 0) -> Int {
        (search ? 1 : 0) + (alerts ? 1 : 0) + max(0, extra)
    }
    /// What the capsule draws, as the page reads it on html[data-native-rail] to hide its own copies
    /// (header search, bell). Empty while the tabs are not on the side: the page keeps its own.
    static func mark(tabsOnSide: Bool, search: Bool, bell: Bool) -> String {
        guard tabsOnSide else { return "" }
        return [search ? "search" : nil, bell ? "bell" : nil].compactMap { $0 }.joined(separator: " ")
    }
    /// The script that sets (or clears) that mark on the page. A mark means the rail bar is up: the page
    /// sits below it (the web view is inset) and drops its own top safe gap under html[data-duo-rail="1"].
    static func markScript(_ mark: String) -> String {
        let safe = mark.filter { $0.isLetter || $0 == " " }
        return safe.isEmpty
            ? "(function(r){r.removeAttribute('data-native-rail');r.removeAttribute('data-duo-rail')})(document.documentElement)"
            : "(function(r){r.setAttribute('data-native-rail','\(safe)');r.setAttribute('data-duo-rail','1')})(document.documentElement)"
    }
    /// The bar shows only with the tabs on the side AND at least one button to lift: never an empty band.
    static func showsBar(tabsOnSide: Bool, drawn: Int) -> Bool { tabsOnSide && drawn > 0 }
}

/// Who set the page's rail mark (html[data-native-rail], data-duo-rail). Only a top-level web tab that is on
/// screen sets it, and it leaves with that tab: the same web view shown in «المزيد» or under a native screen's
/// titled bar never carries it (it would zero the page's top inset and slide its header under that bar).
struct ShellRailMarkOwner {
    private(set) var owner: String?
    private(set) var mark = ""
    /// A top-level web tab is on screen, or its mark changed. Returns the mark the page should have now.
    mutating func show(_ who: String, mark next: String) -> String { owner = who; mark = next; return mark }
    /// That tab left the screen. Only its own mark is cleared: another tab may already have taken over.
    mutating func hide(_ who: String) -> String {
        if owner == who { owner = nil; mark = "" }
        return mark
    }
}
