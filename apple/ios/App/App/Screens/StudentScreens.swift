import SwiftUI
import AVFoundation

// MARK: - Shared by the student screens

/// Reads the student's state now, and again every twenty seconds while the screen is on and the app is active.
private struct StudentLoop: ViewModifier {
    @ObservedObject var native = MirasNative.shared
    @Environment(\.scenePhase) private var phase
    func body(content: Content) -> some View {
        content.task(id: native.info?.identity) {
            await StudentData.shared.load()
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 20_000_000_000)
                if Task.isCancelled { break }
                if phase == .active { await StudentData.shared.load(force: true) }
            }
        }
    }
}
extension View { fileprivate func studentLoop() -> some View { modifier(StudentLoop()) } }

private func courseName(_ code: String, in enrollments: [MRow]) -> String {
    enrollments.first { $0.s("courseCode") == code || $0.s("sectionCode") == code }?.s("courseName") ?? code
}

/// A card for one exam or project, with where it stands for this student.
private struct ActivityCard: View {
    let title: String
    let course: String
    let symbol: String
    let phase: ActivityPhase
    var points: String?
    var extra: [String] = []
    var seb = false
    @Environment(\.dynamicTypeSize) private var typeSize
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: symbol).foregroundStyle(KitTheme.accent).frame(width: 28)
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).font(.body.weight(.semibold)).foregroundStyle(KitTheme.textPrimary).fixedSize(horizontal: false, vertical: true)
                    Text(course).font(.footnote).foregroundStyle(KitTheme.textSecondary)
                }
                Spacer(minLength: 6)
                if let points, !typeSize.isAccessibilitySize { KitChip(text: "\(points) درجة", tint: KitTheme.textSecondary) }
            }
            // At accessibility sizes the chips stack under the title instead of squeezing it into a sliver.
            let chips = Group {
                if let points, typeSize.isAccessibilitySize { KitChip(text: "\(points) درجة", tint: KitTheme.textSecondary) }
                KitChip(text: MirasActivity.phaseLabel(phase), tint: phase.color, filled: phase.isActionable)
                if seb { KitChip(text: "يتطلب SEB", tint: KitTheme.warning) }
                ForEach(extra, id: \.self) { KitChip(text: $0, tint: KitTheme.textSecondary) }
            }
            if typeSize.isAccessibilitySize { VStack(alignment: .leading, spacing: 6) { chips } }
            else { HStack(spacing: 6) { chips } }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .kitCard()
        .accessibilityElement(children: .combine)
    }
}

// MARK: - نظرة عامة

struct StudentOverviewScreen: View {
    @ObservedObject var model: ShellModel
    var openWeb: () -> Void
    var embedded = false
    @ObservedObject private var data = StudentData.shared
    @ObservedObject private var state = StudentData.shared.state
    @State private var code = ""
    @State private var typing = MirasTyping()
    @State private var busy = false
    @State private var failure: String?
    @State private var success: String?
    @State private var scanning = false
    @FocusState private var codeFocused: Bool

    var body: some View {
        MirasNav(embedded: embedded) {
            MirasList(resource: state, reload: { force in await data.load(force: force) }) { _ in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: KitTheme.Space.l) {
                        greeting.kitReveal()
                        nowSection.kitReveal(delay: 0.04)
                        activation.kitReveal(delay: 0.08)
                        courses.kitReveal(delay: 0.12)
                        pathway.kitReveal(delay: 0.16)
                        Button { openWeb() } label: { Label("الأجهزة الموثقة وإعدادات الحساب في الويب", systemImage: "safari") }
                            .font(.footnote).buttonStyle(.bordered).tint(KitTheme.accent)
                    }
                    .padding(KitTheme.Space.l).mirasReadableWidth()
                }
                .scrollDismissesKeyboard(.interactively)
            }
            .kitBackdrop()
            .navigationTitle("نظرة عامة")
            .mirasInlineTitle()
            .toolbar { MirasToolbar(openWeb: openWeb, refresh: { Task { await data.load(force: true) } }) }
        }
        .studentLoop()
        .sheet(isPresented: $scanning) {
            QRScannerSheet { text in
                scanning = false
                if let found = MirasJoinCode.extract(fromScan: text) {
                    typing.scanned(); code = found
                    Task { await activate() }
                } else { failure = "الرمز الممسوح لا يحتوي كود مقرر صالحاً." }
            }
        }
    }

    private var greeting: some View {
        HStack(spacing: 16) {
            VStack(alignment: .leading, spacing: 6) {
                Text(data.studentName.isEmpty ? "أهلاً بك" : "أهلاً، \(data.studentName)").font(KitTheme.title()).foregroundStyle(KitTheme.textPrimary)
                if let id = MirasNative.shared.info?.userId { Text("الرقم الجامعي \(id)").font(.footnote).foregroundStyle(KitTheme.textSecondary) }
                if let score = data.student.i("score") { KitChip(text: "التقييم العام \(score)", tint: KitTheme.accent) }
            }
            Spacer(minLength: 8)
            if let p = data.student.i("progress") {
                VStack(spacing: 4) { MirasRing(percent: p); Text("التقدم").font(.caption).foregroundStyle(KitTheme.textSecondary) }
            }
        }
        .kitCard()
    }

    private var openItems: [(id: String, title: String, course: String, symbol: String, phase: ActivityPhase, link: String)] {
        let subs = data.submissions
        var out: [(String, String, String, String, ActivityPhase, String)] = []
        for e in data.exams {
            let p = MirasActivity.phase(opens: e.s("open"), closes: e.s("close"), submission: MirasActivity.submission(kind: "exam", activityId: e.s("id"), in: subs))
            if p.isActionable { out.append(("exam:" + e.s("id"), e.s("title"), courseName(e.s("courseCode"), in: data.enrollments), "checklist", p, "quizzes")) }
        }
        for pr in data.projects {
            let p = MirasActivity.phase(opens: "", closes: pr.first("closeDate", "dueDate"), submission: MirasActivity.submission(kind: "project", activityId: pr.s("id"), in: subs))
            if p.isActionable { out.append(("project:" + pr.s("id"), pr.s("title"), courseName(pr.s("courseCode"), in: data.enrollments), "paperplane", p, "projects")) }
        }
        return out
    }

    @ViewBuilder private var nowSection: some View {
        let items = openItems
        VStack(alignment: .leading, spacing: KitTheme.Space.s) {
            MirasHeader(title: "المتاح الآن", detail: items.isEmpty ? nil : "\(items.count)")
            if items.isEmpty {
                Text("لا يوجد اختبار أو مشروع مفتوح الآن.").font(.subheadline).foregroundStyle(KitTheme.textSecondary).kitCard()
            } else {
                ForEach(items, id: \.id) { item in
                    Button { KitHaptics.select(); model.open(item.link) } label: {
                        ActivityCard(title: item.title, course: item.course, symbol: item.symbol, phase: item.phase)
                    }.buttonStyle(KitPress())
                }
            }
        }
    }

    private var activation: some View {
        VStack(alignment: .leading, spacing: KitTheme.Space.s) {
            MirasHeader(title: "تفعيل مقرر بكود")
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 8) {
                    TextField("LAB-XXXX-XXXX-XXXX", text: $code)
                        .mirasCodeInput()
                        .environment(\.layoutDirection, .leftToRight).multilineTextAlignment(.leading)
                        .font(.system(.body, design: .monospaced))
                        .padding(10).background(KitTheme.surfaceRaised, in: RoundedRectangle(cornerRadius: KitTheme.Radius.s, style: .continuous))
                        .focused($codeFocused)
                        .onChange(of: code) { [code] new in typing.changed(from: code, to: new) }
                        .submitLabel(.go).onSubmit { Task { await activate() } }
                    if QRScannerSheet.available {
                        Button { codeFocused = false; scanning = true } label: { Image(systemName: "qrcode.viewfinder").font(.title3) }
                            .buttonStyle(.bordered).tint(KitTheme.accent).accessibilityLabel("مسح رمز QR")
                    }
                }
                Button { Task { await activate() } } label: {
                    HStack { if busy { ProgressView().tint(.white) }; Text(busy ? "جارٍ التفعيل…" : "فعّل المقرر") }.frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent).tint(KitTheme.brand)
                .disabled(busy || code.trimmingCharacters(in: .whitespaces).isEmpty)
                if let failure { MirasBanner(message: failure) }
                if let success { MirasBanner(message: success, tone: KitTheme.success, symbol: "checkmark.circle.fill") }
            }
            .kitCard()
        }
    }

    private func activate() async {
        let formatted = MirasJoinCode.format(code)
        failure = nil; success = nil
        guard MirasJoinCode.isValid(formatted) else {
            failure = "صيغة كود التفعيل غير صحيحة. اكتب الكود كما هو ظاهر أو امسحه من QR."; KitHaptics.warning(); return
        }
        busy = true; defer { busy = false }
        let telemetry = typing.telemetry(field: "join-lab")
        do {
            let answer = try await data.activate(code: formatted, telemetry: telemetry)
            if answer.b("pendingDeviceApproval") {
                failure = "هذا الجهاز مسجّل لطالب آخر. استخدم جهازك الشخصي أو اطلب من أستاذ المقرر اعتماد الجهاز."
                KitHaptics.warning()
            } else {
                success = "تم تفعيل المقرر."; code = ""; typing = MirasTyping(); KitHaptics.success()
            }
        } catch let e as KitError {
            failure = e.message; KitHaptics.error()
        } catch { failure = "تعذّر إكمال التفعيل."; KitHaptics.error() }
    }

    private var courses: some View {
        VStack(alignment: .leading, spacing: KitTheme.Space.s) {
            MirasHeader(title: "مقرراتك", detail: data.enrollments.isEmpty ? nil : "\(data.enrollments.count)")
            if data.enrollments.isEmpty {
                KitEmptyView(symbol: "book.closed", title: "حسابك مفعّل", message: "أدخل كود المقرر الذي سلّمه لك أستاذك لتظهر مقرراتك هنا.")
                    .frame(height: 190).kitCard()
            } else {
                ForEach(Array(data.enrollments.enumerated()), id: \.offset) { _, e in courseCard(e) }
            }
        }
    }

    private func courseCard(_ e: MRow) -> some View {
        let code = e.first("courseCode", "sectionCode")
        let status = MirasEnrollment.status(e)
        let activities = data.exams.filter { $0.s("courseCode") == code }.map { ("exam", $0.s("id")) }
            + data.projects.filter { $0.s("courseCode") == code }.map { ("project", $0.s("id")) }
        let done = activities.filter { MirasActivity.submission(kind: $0.0, activityId: $0.1, in: data.submissions) != nil }.count
        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(e.s("courseName").isEmpty ? code : e.s("courseName")).font(.body.weight(.semibold)).foregroundStyle(KitTheme.textPrimary)
                    if !e.s("teacherName").isEmpty { Text(e.s("teacherName")).font(.footnote).foregroundStyle(KitTheme.textSecondary) }
                }
                Spacer(minLength: 6)
                KitChip(text: status.text, tint: status.tone.color)
            }
            if !activities.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    ProgressView(value: Double(done), total: Double(activities.count)).tint(KitTheme.accent)
                    Text("\(done) من \(activities.count) تسليمات").font(.caption).foregroundStyle(KitTheme.textSecondary)
                }
            }
            if !e.s("suspensionReason").isEmpty { Text(e.s("suspensionReason")).font(.footnote).foregroundStyle(KitTheme.danger) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .kitCard()
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var pathway: some View {
        let s = data.student
        let recs = s.strings("recommendations"), strengths = s.strings("strengths"), weaknesses = s.strings("weaknesses")
        if !(recs.isEmpty && strengths.isEmpty && weaknesses.isEmpty) {
            VStack(alignment: .leading, spacing: KitTheme.Space.s) {
                MirasHeader(title: "مسارك الدراسي")
                VStack(alignment: .leading, spacing: 12) {
                    if !recs.isEmpty {
                        Text("توصيات").font(.subheadline.weight(.semibold))
                        ForEach(recs, id: \.self) { r in Label(r, systemImage: "lightbulb").font(.subheadline).foregroundStyle(KitTheme.textPrimary) }
                    }
                    if !strengths.isEmpty { chips("نقاط القوة", strengths, KitTheme.success) }
                    if !weaknesses.isEmpty { chips("تحتاج تقوية", weaknesses, KitTheme.warning) }
                }
                .frame(maxWidth: .infinity, alignment: .leading).kitCard()
            }
        }
    }

    private func chips(_ title: String, _ items: [String], _ tint: Color) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.subheadline.weight(.semibold))
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 120), alignment: .leading)], alignment: .leading, spacing: 6) {
                ForEach(items, id: \.self) { KitChip(text: $0, tint: tint) }
            }
        }
    }
}

// MARK: - الاختبارات

struct StudentQuizzesScreen: View {
    @ObservedObject var model: ShellModel
    var openWeb: () -> Void
    var embedded = false
    @ObservedObject private var data = StudentData.shared
    @ObservedObject private var state = StudentData.shared.state
    @State private var selected: MRow?

    var body: some View {
        MirasNav(embedded: embedded) {
            MirasList(resource: state, reload: { force in await data.load(force: force) }) { _ in
                if data.exams.isEmpty {
                    KitEmptyView(symbol: "checklist", title: "لا توجد اختبارات الآن", message: "تظهر اختبارات مقرراتك هنا حين يعتمدها أستاذك.", actionTitle: "افتح في الويب", action: openWeb)
                } else {
                    ScrollView {
                        LazyVStack(spacing: KitTheme.Space.m) {
                            noticeCard
                            ForEach(sorted, id: \.id) { exam in
                                Button { KitHaptics.select(); selected = exam } label: { card(exam) }.buttonStyle(KitPress())
                            }
                        }
                        .padding(KitTheme.Space.l).mirasReadableWidth()
                    }
                }
            }
            .kitBackdrop()
            .navigationTitle("الاختبارات")
            .mirasInlineTitle()
            .toolbar { MirasToolbar(openWeb: openWeb, refresh: { Task { await data.load(force: true) } }) }
        }
        .studentLoop()
        .sheet(item: $selected) { exam in
            ExamDetailSheet(exam: exam, phase: phase(exam), course: courseName(exam.s("courseCode"), in: data.enrollments)) {
                selected = nil; openWeb()
            }
        }
    }

    private func phase(_ e: MRow) -> ActivityPhase {
        MirasActivity.phase(opens: e.s("open"), closes: e.s("close"), submission: MirasActivity.submission(kind: "exam", activityId: e.s("id"), in: data.submissions))
    }

    private var sorted: [MRow] {
        func rank(_ p: ActivityPhase) -> Int {
            switch p { case .open, .returned: return 0; case .upcoming: return 1; case .submitted: return 2; case .graded: return 3; case .closed: return 4 }
        }
        return data.exams.sorted { rank(phase($0)) < rank(phase($1)) }
    }

    private var noticeCard: some View {
        Label("يُجرى الاختبار المراقب (الكاميرا وقفل الشاشة وSEB) في صفحة الويب حتى تبقى حراسته كما هي.", systemImage: "lock.shield")
            .font(.footnote).foregroundStyle(KitTheme.textSecondary)
            .frame(maxWidth: .infinity, alignment: .leading).kitCard(padding: KitTheme.Space.m)
    }

    private func card(_ e: MRow) -> some View {
        let p = phase(e)
        var extra: [String] = []
        if let n = e.i("questionsCount") { extra.append("\(n) سؤالاً") }
        if let t = e.obj("antiCheat").i("timerMinutes"), t > 0 { extra.append("\(t) دقيقة") }
        return ActivityCard(title: e.s("title"), course: courseName(e.s("courseCode"), in: data.enrollments), symbol: "checklist", phase: p,
                            points: e.i("points").map(String.init), extra: extra, seb: MirasActivity.requiresSEB(e))
    }
}

private struct ExamDetailSheet: View {
    let exam: MRow
    let phase: ActivityPhase
    let course: String
    var openWeb: () -> Void
    @Environment(\.dismiss) private var dismiss

    private func when(_ key: String) -> String { MirasTime.parse(exam.s(key)).map(MirasText.dateTime) ?? "" }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    MirasLabeled(label: "المقرر", value: course)
                    MirasLabeled(label: "الحالة", value: MirasActivity.phaseLabel(phase))
                    MirasLabeled(label: "الدرجة", value: exam.i("points").map(String.init) ?? "")
                    MirasLabeled(label: "عدد الأسئلة", value: exam.i("questionsCount").map(String.init) ?? "")
                    if let t = exam.obj("antiCheat").i("timerMinutes"), t > 0 { MirasLabeled(label: "المدة", value: "\(t) دقيقة") }
                    MirasLabeled(label: "يبدأ", value: when("open"))
                    MirasLabeled(label: "يُغلق", value: when("close"))
                    if MirasActivity.requiresSEB(exam) { MirasLabeled(label: "المتصفح", value: "يتطلب Safe Exam Browser") }
                }
                if case .graded(let g) = phase { Section("الدرجة") { Text(g).font(KitTheme.number(.title)) } }
                if phase.isActionable {
                    Section {
                        Button { openWeb() } label: {
                            Label(MirasActivity.requiresSEB(exam) ? "ابدأ من الويب (SEB)" : "ابدأ الاختبار في الويب", systemImage: "play.circle.fill").frame(maxWidth: .infinity)
                        }.buttonStyle(.borderedProminent).tint(KitTheme.brand)
                    } footer: { Text("الاختبار مراقب بالكاميرا، ويجري داخل صفحة الويب.") }
                }
            }
            .navigationTitle(exam.s("title")).mirasInlineTitle()
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("إغلاق") { dismiss() } } }
        }
        .mirasSheet()
    }
}

// MARK: - المشاريع

struct StudentProjectsScreen: View {
    @ObservedObject var model: ShellModel
    var openWeb: () -> Void
    var embedded = false
    @ObservedObject private var data = StudentData.shared
    @ObservedObject private var state = StudentData.shared.state
    @ObservedObject private var exercises = StudentData.shared.exercises
    @State private var selected: MRow?

    var body: some View {
        MirasNav(embedded: embedded) {
            MirasList(resource: state, reload: { force in await data.load(force: force); await data.loadExercises(force: force) }) { _ in
                let weekly = exercises.value?.rows ?? []
                if data.projects.isEmpty && weekly.isEmpty {
                    KitEmptyView(symbol: "paperplane", title: "لا توجد مشاريع الآن", message: "لم يُعتمد مشروع لمقرراتك بعد.", actionTitle: "افتح في الويب", action: openWeb)
                } else {
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: KitTheme.Space.m) {
                            Label("رفع الملفات (PDF وصور وOffice حتى 25 ميغابايت) يتم من صفحة الويب.", systemImage: "arrow.up.doc")
                                .font(.footnote).foregroundStyle(KitTheme.textSecondary)
                                .frame(maxWidth: .infinity, alignment: .leading).kitCard(padding: KitTheme.Space.m)
                            if !data.projects.isEmpty { MirasHeader(title: "مشاريع المقررات") }
                            ForEach(data.projects, id: \.id) { p in
                                Button { KitHaptics.select(); selected = p } label: {
                                    ActivityCard(title: p.s("title"), course: courseName(p.s("courseCode"), in: data.enrollments), symbol: "paperplane", phase: phase(p),
                                                 points: p.i("points").map(String.init), extra: dueText(p).map { [$0] } ?? [])
                                }.buttonStyle(KitPress())
                            }
                            if !weekly.isEmpty {
                                MirasHeader(title: "التمارين الأسبوعية")
                                ForEach(weekly, id: \.id) { ex in
                                    ActivityCard(title: ex.first("title", "name"), course: courseName(ex.first("courseCode", "sectionCode"), in: data.enrollments), symbol: "pencil.and.list.clipboard",
                                                 phase: exercisePhase(ex), points: ex.i("points").map(String.init))
                                }
                            }
                        }
                        .padding(KitTheme.Space.l).mirasReadableWidth()
                    }
                }
            }
            .kitBackdrop()
            .navigationTitle("المشاريع")
            .mirasInlineTitle()
            .toolbar { MirasToolbar(openWeb: openWeb, refresh: { Task { await data.load(force: true); await data.loadExercises(force: true) } }) }
        }
        .studentLoop()
        .task { await data.loadExercises() }
        .sheet(item: $selected) { p in
            ProjectDetailSheet(project: p, course: courseName(p.s("courseCode"), in: data.enrollments), phase: phase(p),
                               submission: MirasActivity.submission(kind: "project", activityId: p.s("id"), in: data.submissions)) { selected = nil; openWeb() }
        }
    }

    private func phase(_ p: MRow) -> ActivityPhase {
        MirasActivity.phase(opens: "", closes: p.first("closeDate", "dueDate"), submission: MirasActivity.submission(kind: "project", activityId: p.s("id"), in: data.submissions))
    }
    private func exercisePhase(_ ex: MRow) -> ActivityPhase {
        let sub = (exercises.value?.rows ?? []).isEmpty ? nil : data.submissions.first { $0.s("exerciseId") == ex.s("id") || ($0.s("kind") == "exercise" && $0.s("activityId") == ex.s("id")) }
        return MirasActivity.phase(opens: "", closes: ex.first("closeDate", "dueDate"), submission: sub)
    }
    private func dueText(_ p: MRow) -> String? {
        MirasTime.parse(p.first("dueDate", "closeDate")).map { "الموعد " + MirasText.day($0) }
    }
}

private struct ProjectDetailSheet: View {
    let project: MRow
    let course: String
    let phase: ActivityPhase
    let submission: MRow?
    var openWeb: () -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section {
                    MirasLabeled(label: "المقرر", value: course)
                    MirasLabeled(label: "الحالة", value: MirasActivity.phaseLabel(phase))
                    MirasLabeled(label: "الدرجة", value: project.i("points").map(String.init) ?? "")
                    MirasLabeled(label: "موعد التسليم", value: MirasTime.parse(project.s("dueDate")).map(MirasText.dateTime) ?? "")
                    MirasLabeled(label: "الإغلاق", value: MirasTime.parse(project.s("closeDate")).map(MirasText.dateTime) ?? "")
                }
                if !project.s("description").isEmpty { Section("الوصف") { Text(project.s("description")).font(.subheadline) } }
                if let submission {
                    Section("تسليمك") {
                        MirasLabeled(label: "الحالة", value: submission.s("status"))
                        MirasLabeled(label: "وقت التسليم", value: MirasTime.parse(submission.s("submittedAt")).map(MirasText.dateTime) ?? "")
                        if submission.b("submittedLate") { MirasLabeled(label: "ملاحظة", value: "سُلّم بعد الموعد") }
                        if !submission.list("attachments").isEmpty { MirasLabeled(label: "المرفقات", value: "\(submission.list("attachments").count)") }
                        if !submission.s("returnNote").isEmpty { MirasLabeled(label: "ملاحظة الأستاذ", value: submission.s("returnNote")) }
                    }
                }
                if phase.isActionable {
                    Section {
                        Button { openWeb() } label: { Label("سلّم من الويب", systemImage: "arrow.up.doc.fill").frame(maxWidth: .infinity) }
                            .buttonStyle(.borderedProminent).tint(KitTheme.brand)
                    } footer: { Text("رفع الملفات يتم من صفحة الويب.") }
                }
            }
            .navigationTitle(project.s("title")).mirasInlineTitle()
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("إغلاق") { dismiss() } } }
        }
        .mirasSheet()
    }
}

// MARK: - التنبيهات

struct StudentAlertsScreen: View {
    @ObservedObject var model: ShellModel
    var openWeb: () -> Void
    var embedded = false
    @ObservedObject private var data = StudentData.shared
    @ObservedObject private var state = StudentData.shared.state
    @ObservedObject private var inbox = StudentData.shared.inbox

    var body: some View {
        MirasNav(embedded: embedded) {
            MirasList(resource: state, reload: { force in await data.load(force: force) }) { _ in
                let alerts = data.alerts
                if alerts.isEmpty {
                    KitEmptyView(symbol: "bell.slash", title: "لا توجد تنبيهات الآن", message: "ستظهر هنا المواعيد القريبة والدرجات وما يصلك من أساتذتك.")
                } else {
                    List {
                        ForEach(alerts) { a in
                            Button { open(a) } label: {
                                HStack(alignment: .top, spacing: 12) {
                                    Circle().fill(data.isUnread(a) ? KitTheme.accent : .clear).frame(width: 8, height: 8).padding(.top, 8).accessibilityHidden(true)
                                    MirasRowView(title: a.title, subtitle: a.body, symbol: a.symbol, tint: color(a.tone)) {
                                        if let d = a.date { Text(relative(d)).font(.caption).foregroundStyle(KitTheme.textSecondary) }
                                    }
                                }
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel((data.isUnread(a) ? "جديد. " : "") + a.title + ". " + a.body)
                        }
                    }
                    .listStyle(.plain).scrollContentBackground(.hidden)
                }
            }
            .kitBackdrop()
            .navigationTitle("التنبيهات")
            .mirasInlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("تحديد الكل كمقروء") { Task { await data.markSeen(data.alerts.filter { data.isUnread($0) }) } }
                        .font(.footnote).disabled(data.unread == 0)
                }
                MirasToolbar(openWeb: openWeb, refresh: { Task { await data.load(force: true) } })
            }
        }
        .studentLoop()
    }

    private func open(_ a: MirasAlert) {
        KitHaptics.select()
        Task { await data.markSeen([a]) }
        if let link = a.link { model.open(link) }
    }
    private func color(_ t: MirasAlert.Tone) -> Color {
        switch t { case .info: return KitTheme.accent; case .warning: return KitTheme.warning; case .good: return KitTheme.success; case .neutral: return KitTheme.textSecondary }
    }
    private func relative(_ d: Date) -> String {
        let f = RelativeDateTimeFormatter(); f.locale = Locale(identifier: "ar"); f.unitsStyle = .short
        return f.localizedString(for: d, relativeTo: Date())
    }
}

// MARK: - السجل الزمني

struct StudentTimelineScreen: View {
    @ObservedObject var model: ShellModel
    var openWeb: () -> Void
    var embedded = false
    @ObservedObject private var data = StudentData.shared
    @ObservedObject private var state = StudentData.shared.state

    var body: some View {
        MirasNav(embedded: embedded) {
            MirasList(resource: state, reload: { force in await data.load(force: force) }) { _ in
                let rows = data.submissions.sorted { (MirasTime.parse($0.s("submittedAt")) ?? .distantPast) > (MirasTime.parse($1.s("submittedAt")) ?? .distantPast) }
                if rows.isEmpty {
                    KitEmptyView(symbol: "clock.arrow.circlepath", title: "لا يوجد سجل بعد", message: "تظهر هنا اختباراتك ومشاريعك ودرجاتها بعد التسليم.")
                } else {
                    List {
                        ForEach(rows, id: \.id) { r in
                            let grade = MirasActivity.visibleGrade(r)
                            MirasRowView(title: r.first("activityTitle", "examTitle", "projectTitle"),
                                         subtitle: [courseName(r.s("courseCode"), in: data.enrollments), MirasTime.parse(r.s("submittedAt")).map(MirasText.dateTime) ?? ""].filter { !$0.isEmpty }.joined(separator: " · "),
                                         symbol: r.s("kind") == "exam" ? "checklist" : "paperplane") {
                                if grade.isEmpty { KitChip(text: MirasActivity.isReturnedStatus(r.s("status")) ? "أُعيد إليك" : "لم تُرصد الدرجة", tint: KitTheme.textSecondary) }
                                else { KitChip(text: grade, tint: KitTheme.success, filled: true) }
                            }
                        }
                    }
                    .listStyle(.plain).scrollContentBackground(.hidden)
                }
            }
            .kitBackdrop()
            .navigationTitle("السجل الزمني")
            .mirasInlineTitle()
            .toolbar { MirasToolbar(openWeb: openWeb, refresh: { Task { await data.load(force: true) } }) }
        }
        .studentLoop()
    }
}

// MARK: - QR scanner (camera; absent on the simulator)

#if canImport(UIKit)
struct QRScannerSheet: View {
    static var available: Bool { AVCaptureDevice.default(for: .video) != nil }
    var onCode: (String) -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ZStack {
                ScannerRepresentable(onCode: onCode).ignoresSafeArea()
                RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(.white.opacity(0.9), lineWidth: 3).frame(width: 240, height: 240)
            }
            .navigationTitle("امسح رمز المقرر").mirasInlineTitle()
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("إغلاق") { dismiss() } } }
        }
        .mirasSheet()
    }

    private struct ScannerRepresentable: UIViewControllerRepresentable {
        var onCode: (String) -> Void
        func makeUIViewController(context: Context) -> ScannerController { let c = ScannerController(); c.onCode = onCode; return c }
        func updateUIViewController(_ uiViewController: ScannerController, context: Context) {}
    }

    final class ScannerController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
        var onCode: ((String) -> Void)?
        private let session = AVCaptureSession()
        private var preview: AVCaptureVideoPreviewLayer?
        private var done = false

        override func viewDidLoad() {
            super.viewDidLoad()
            view.backgroundColor = .black
            guard let device = AVCaptureDevice.default(for: .video), let input = try? AVCaptureDeviceInput(device: device), session.canAddInput(input) else { return }
            session.addInput(input)
            let output = AVCaptureMetadataOutput()
            guard session.canAddOutput(output) else { return }
            session.addOutput(output)
            output.setMetadataObjectsDelegate(self, queue: .main)
            output.metadataObjectTypes = [.qr]
            let layer = AVCaptureVideoPreviewLayer(session: session)
            layer.videoGravity = .resizeAspectFill
            view.layer.addSublayer(layer)
            preview = layer
        }
        override func viewDidLayoutSubviews() { super.viewDidLayoutSubviews(); preview?.frame = view.bounds }
        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            DispatchQueue.global(qos: .userInitiated).async { [session] in if !session.isRunning { session.startRunning() } }
        }
        override func viewWillDisappear(_ animated: Bool) {
            super.viewWillDisappear(animated)
            DispatchQueue.global(qos: .userInitiated).async { [session] in if session.isRunning { session.stopRunning() } }
        }
        func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
            guard !done, let text = (objects.first as? AVMetadataMachineReadableCodeObject)?.stringValue else { return }
            done = true
            KitHaptics.success()
            onCode?(text)
        }
    }
}
#else
/// The Mac app has no native scanner: the code is typed or pasted (the page's own scanner stays in the web view).
struct QRScannerSheet: View {
    static var available: Bool { false }
    var onCode: (String) -> Void
    var body: some View { EmptyView() }
}
#endif
