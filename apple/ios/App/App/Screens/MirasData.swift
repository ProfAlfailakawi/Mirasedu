import SwiftUI

// MARK: - What the native screens read (one copy each, shared by every tab)

@MainActor
enum MirasData {
    /// Everything on screen asks again (after the page did something, or the person pulled to refresh).
    static func refreshAll() async {
        guard let role = MirasNative.shared.info?.role else { return }
        if role == .student { await StudentData.shared.load(force: true) }
        else { await TeacherData.shared.loadAll(force: true) }
    }

    static var now: Date { Date() }
}

// MARK: - Student

@MainActor
final class StudentData: ObservableObject {
    static let shared = StudentData()

    let state = KitResource<MDoc>()
    let inbox = KitResource<MRows>()
    let exercises = KitResource<MRows>()
    let encyclopedia = KitResource<MDoc>()
    /// Alerts the student has opened (derived ones are only remembered here).
    @Published private(set) var seen: Set<String> = []
    @Published var lastActionError: String?

    private var seenIdentity: String?

    private var native: MirasNative { MirasNative.shared }
    private var me: MirasSessionInfo? { native.info?.role == .student ? native.info : nil }

    var stateRow: MRow { state.value?.root ?? MRow() }
    var student: MRow { stateRow.obj("student") }
    var enrollments: [MRow] { stateRow.rows("enrollments") }
    /// Exams and projects as the web lists them: live, not cancelled, in a course still open to this student.
    var exams: [MRow] { MirasStudentView.exams(stateRow) }
    var projects: [MRow] { MirasStudentView.projects(stateRow) }
    var submissions: [MRow] { stateRow.rows("submissions") }
    var studentName: String { student.first("name").isEmpty ? stateRow.s("studentName") : student.s("name") }

    func examPhase(_ e: MRow) -> ActivityPhase {
        MirasActivity.phase(opens: e.s("open"), closes: e.s("close"), submission: MirasActivity.submission(kind: "exam", activityId: e.s("id"), in: submissions), activity: e)
    }
    func projectPhase(_ p: MRow) -> ActivityPhase {
        MirasActivity.phase(opens: "", closes: p.first("closeDate", "dueDate"), submission: MirasActivity.submission(kind: "project", activityId: p.s("id"), in: submissions),
                            extensionUntil: p.s("myExtensionUntil"), activity: p)
    }
    /// The exam or project a submission belongs to (for its full mark and grade release).
    func activity(for sub: MRow) -> MRow? {
        let id = sub.s("activityId")
        return sub.s("kind").lowercased() == "exam" ? stateRow.rows("exams").first { $0.s("id") == id } : stateRow.rows("projects").first { $0.s("id") == id }
    }

    var alerts: [MirasAlert] { MirasAlerts.build(state: stateRow, inbox: inbox.value?.rows ?? []) }
    var unread: Int { alerts.filter { isUnread($0) }.count }

    func isUnread(_ a: MirasAlert) -> Bool {
        if let r = a.serverRead { return !r && !seen.contains(a.id) }
        return !seen.contains(a.id)
    }

    func load(force: Bool = false) async {
        guard let me else { return }
        loadSeen(for: me)
        let id = me.userId
        await state.load(key: "student-state", store: native.store, force: force) { [native] in
            try await native.api.get("/api/live/student-state", query: ["studentId": id, "t": String(Int(Date().timeIntervalSince1970))])
        }
        await loadInbox(force: force)
        publishBriefing()
    }

    func loadInbox(force: Bool = false) async {
        guard let me else { return }
        let section = student.s("sectionCode")
        await inbox.load(key: "student-inbox", store: native.store, force: force) { [native] in
            var q = ["userId": me.userId, "role": "student", "t": String(Int(Date().timeIntervalSince1970))]
            if !section.isEmpty { q["sectionCode"] = section; q["courseCode"] = section }
            return try await native.api.get("/api/notifications/inbox", query: q)
        }
    }

    /// «موسوعة تكنولوجيا التعليم»: shown only when a teacher of one of the student's courses turned it on.
    func loadEncyclopedia(force: Bool = false) async {
        guard let me else { return }
        await encyclopedia.load(key: "student-encyclopedia", store: native.store, force: force) { [native] in
            try await native.api.get("/api/students/\(me.userId)/encyclopedia")
        }
    }

    func loadExercises(force: Bool = false) async {
        guard let me else { return }
        await exercises.load(key: "student-exercises", store: native.store, force: force) { [native] in
            try await native.api.get("/api/exercises", query: ["studentId": me.userId])
        }
    }

    func publishBriefing() {
        guard let me, state.value != nil else { return }
        let briefing = MirasBriefing.student(account: me.identity, name: studentName, state: stateRow, unread: unread)
        MirasCompanion.shared.update(briefing)
        // The widgets age from when the network answered: an offline copy keeps its own age.
        #if os(iOS)
        if case .loaded(_, _, let at?) = state.state {
            MirasCompanion.shared.updateWidgets(MirasGlance.student(state: stateRow, courses: briefing.courses ?? [], now: Date()), account: me.identity, at: at)
        }
        #endif
        // The Apple Watch gets its own reading of the same state (WatchLink.swift): only a reading the network just answered.
        #if os(iOS)
        if case .loaded(_, false, let at?) = state.state { MirasCompanion.shared.updateWatch(student: stateRow, account: me.identity, readAt: at) }
        #endif
        // The card follows a reading the network just answered, never the offline copy: a copy can be older than what the server
        // already pushed to the card (handed in, moved, deleted).
        #if os(iOS)
        if case .loaded(_, false, _) = state.state { MirasCompanion.shared.updateLive(MirasLiveBuild.studentMoments(state: stateRow, now: Date()), account: me.identity) }
        #endif
    }

    // MARK: Seen

    private func seenKey(_ me: MirasSessionInfo) -> String { "miras.seen." + me.identity }

    private func loadSeen(for me: MirasSessionInfo) {
        guard seenIdentity != me.identity else { return }
        seenIdentity = me.identity
        seen = Set(UserDefaults.standard.stringArray(forKey: seenKey(me)) ?? [])
    }

    func markSeen(_ list: [MirasAlert]) async {
        guard let me, !list.isEmpty else { return }
        var next = seen
        for a in list { next.insert(a.id) }
        seen = next
        UserDefaults.standard.set(Array(next.suffix(2000)), forKey: seenKey(me))
        let keys = list.flatMap(\.seenKeys)
        try? await native.api.sendIgnoringBody("POST", "/api/notifications/mark-seen", json: ["userId": me.userId, "role": "student", "keys": keys])
        publishBriefing()
    }

    /// Redeem a join code for this student. The server decides everything (course, device binding, rate limits).
    func activate(code: String, telemetry: [String: Any]) async throws -> MRow {
        guard let me else { throw KitError.unauthorized }
        let body: [String: Any] = [
            "studentId": me.userId, "joinCode": code, "code": code, "courseCode": "", "sectionCode": "",
            "deviceToken": MirasWebTransport.deviceMarker, "activationTelemetry": telemetry
        ]
        let answer: MDoc = try await native.api.send("POST", "/api/students/join-lab", json: body)
        await load(force: true)
        return answer.root
    }
}

// MARK: - Teacher

@MainActor
final class TeacherData: ObservableObject {
    static let shared = TeacherData()

    let workspace = KitResource<MirasWorkspace>()
    let sections = KitResource<MRows>()
    let submissions = KitResource<MRows>()

    private var native: MirasNative { MirasNative.shared }
    var me: MirasSessionInfo? { native.info?.role.isTeacher == true ? native.info : nil }
    var email: String { me?.email ?? "" }

    func loadAll(force: Bool = false) async {
        await workspaceLoad(force: force)
        await submissionsLoad(force: force)
        publishBriefing()
    }

    func workspaceLoad(force: Bool = false) async {
        guard me != nil else { return }
        await workspace.load(key: "teacher-workspace", store: native.store, force: force) { [native] in
            try await native.api.get("/api/teacher/workspace")
        }
    }
    func sectionsLoad(force: Bool = false) async {
        guard me != nil else { return }
        await sections.load(key: "teacher-sections", store: native.store, force: force) { [native] in
            try await native.api.get("/api/teacher/sections")
        }
    }
    func submissionsLoad(force: Bool = false) async {
        guard me != nil else { return }
        await submissions.load(key: "teacher-submissions", store: native.store, force: force) { [native] in
            try await native.api.get("/api/teacher/submissions")
        }
    }

    /// Submissions that have been handed in and carry no grade yet.
    var waitingForGrade: [MRow] {
        (submissions.value?.rows ?? []).filter { s in
            let status = s.s("status")
            return MirasActivity.storedVisibleGrade(s).isEmpty && s.first("grade", "score").isEmpty
                && !MirasActivity.isReturnedStatus(status) && !status.contains("قيد الحل")
        }
    }

    /// The widgets' count, as the server makes it: one per student per exam or project, their latest row.
    private var widgetWaiting: Int {
        let latest = Dictionary((submissions.value?.rows ?? []).filter { !$0.s("studentId").isEmpty && !$0.s("kind").isEmpty }
            .map { (["kind", "activityId", "studentId"].map($0.s).joined(separator: ":").lowercased(), $0) },
            uniquingKeysWith: { $1.s("updatedAt") >= $0.s("updatedAt") ? $1 : $0 })
        let waiting = Set(waitingForGrade.map { $0.s("id") })
        return latest.values.filter { waiting.contains($0.s("id")) }.count
    }

    func publishBriefing() {
        guard let me, let ws = workspace.value else { return }
        let name = native.info?.email ?? ""
        let briefing = MirasBriefing.teacher(account: me.identity, name: name, workspace: ws, waiting: waitingForGrade.count)
        MirasCompanion.shared.update(briefing)
        // Both halves of a teacher's reading must be loaded, and it is as old as the older one.
        #if os(iOS)
        if case .loaded(_, _, let at?) = workspace.state, case .loaded(_, _, let marked?) = submissions.state {
            MirasCompanion.shared.updateWidgets(MirasGlance.teacher(workspace: ws, courses: briefing.courses ?? [], waiting: widgetWaiting, now: Date()),
                                                account: me.identity, at: min(at, marked))
        }
        #endif
        // The Apple Watch: counts and times of the same workspace (WatchLink.swift), only from a network answer.
        #if os(iOS)
        if case .loaded(_, false, let at?) = workspace.state { MirasCompanion.shared.updateWatch(teacher: ws, role: me.role, account: me.identity, waiting: waitingForGrade.count, readAt: at) }
        #endif
        // Only a reading the network just answered: an offline copy can be older than what the server already pushed to the card.
        #if os(iOS)
        if case .loaded(_, false, _) = workspace.state { MirasCompanion.shared.updateLive(MirasLiveBuild.teacherMoments(exams: ws.exams, now: Date()), account: me.identity) }
        #endif
    }
}
