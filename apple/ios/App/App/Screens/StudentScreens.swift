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
    /// The submission journey (the web's DnaStepper) once something was handed in.
    var steps: [MirasSubmission.Step]? = nil
    /// The submission whose late / resubmitted / exception tags show under the card.
    var submission: MRow? = nil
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
            if let steps { MirasStepper(steps: steps).padding(.top, 2) }
            if let submission { MirasSubmissionTags(submission: submission) }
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
    @State private var courseFilter = ""
    @ObservedObject private var encyclopedia = StudentData.shared.encyclopedia
    @FocusState private var codeFocused: Bool

    var body: some View {
        MirasNav(embedded: embedded) {
            MirasList(resource: state, reload: { force in await data.load(force: force) }) { _ in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: KitTheme.Space.l) {
                        greeting.kitReveal()
                        if courseOptions.count > 1 { coursePicker.kitReveal(delay: 0.02) }
                        nowSection.kitReveal(delay: 0.04)
                        submissionsSummary.kitReveal(delay: 0.06)
                        encyclopediaEntry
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
        .task(id: MirasNative.shared.info?.identity) { await data.loadEncyclopedia() }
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

    private func inFilter(_ code: String) -> Bool { courseFilter.isEmpty || code == courseFilter }

    /// The student's courses for the picker: code and the name the student knows it by.
    private var courseOptions: [(code: String, name: String)] {
        var seen = Set<String>()
        return data.enrollments.compactMap { e in
            let code = e.first("courseCode", "sectionCode")
            guard !code.isEmpty, seen.insert(code).inserted else { return nil }
            return (code, e.s("courseName").isEmpty ? code : e.s("courseName"))
        }
    }

    private var coursePicker: some View {
        Menu {
            Picker("المقرر", selection: $courseFilter) {
                Text("جميع المقررات").tag("")
                ForEach(courseOptions, id: \.code) { Text($0.name).tag($0.code) }
            }
        } label: {
            HStack(spacing: 8) {
                Image(systemName: "line.3.horizontal.decrease.circle").foregroundStyle(KitTheme.accent)
                Text(courseOptions.first { $0.code == courseFilter }?.name ?? "جميع المقررات")
                    .font(.subheadline.weight(.semibold)).foregroundStyle(KitTheme.textPrimary).lineLimit(1)
                Spacer(minLength: 4)
                Image(systemName: "chevron.down").font(.caption.weight(.bold)).foregroundStyle(KitTheme.textSecondary)
            }
            .kitCard(padding: KitTheme.Space.m)
        }
        .accessibilityLabel("تصفية حسب المقرر")
    }

    private var openItems: [(id: String, title: String, course: String, symbol: String, phase: ActivityPhase, link: String)] {
        var out: [(String, String, String, String, ActivityPhase, String)] = []
        for e in data.exams where inFilter(e.s("courseCode")) {
            let p = data.examPhase(e)
            if p.isActionable { out.append(("exam:" + e.s("id"), e.s("title"), courseName(e.s("courseCode"), in: data.enrollments), "checklist", p, "quizzes")) }
        }
        for pr in data.projects where inFilter(pr.s("courseCode")) {
            let p = data.projectPhase(pr)
            if p.isActionable { out.append(("project:" + pr.s("id"), pr.s("title"), courseName(pr.s("courseCode"), in: data.enrollments), "paperplane", p, "projects")) }
        }
        return out
    }

    /// The web's counters (مطلوب · مرصود · تسليم) over a three-part bar, then the latest submission with its journey.
    @ViewBuilder private var submissionsSummary: some View {
        let c = MirasStudentView.counts(data.stateRow)
        let timeline = MirasSubmission.timeline(data.submissions).filter { inFilter($0.first("courseCode", "sectionCode")) }
        VStack(alignment: .leading, spacing: KitTheme.Space.s) {
            MirasHeader(title: "تسليماتك")
            VStack(alignment: .leading, spacing: 12) {
                if c.total + c.needs > 0 {
                    GeometryReader { g in
                        let sum = CGFloat(max(1, c.needs + c.graded + max(0, c.total - c.graded - c.needs)))
                        let rest = CGFloat(max(0, c.total - c.graded - c.needs))
                        HStack(spacing: 3) {
                            if c.needs > 0 { Capsule().fill(KitTheme.warning).frame(width: max(6, (g.size.width - 6) * CGFloat(c.needs) / sum)) }
                            if c.graded > 0 { Capsule().fill(KitTheme.success).frame(width: max(6, (g.size.width - 6) * CGFloat(c.graded) / sum)) }
                            if rest > 0 { Capsule().fill(KitTheme.accent.opacity(0.55)) }
                        }
                    }
                    .frame(height: 8)
                    .accessibilityHidden(true)
                }
                HStack(spacing: 0) {
                    counter("مطلوب", c.needs, KitTheme.warning)
                    counter("مرصود", c.graded, KitTheme.success)
                    counter("تسليم", c.total, KitTheme.accent)
                }
                if let last = timeline.first { lastSubmission(last) }
                else {
                    Label("لا يوجد تسليمات مسجلة حتى اللحظة", systemImage: "doc.text")
                        .font(.subheadline).foregroundStyle(KitTheme.textSecondary)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .kitCard()
        }
    }

    private func counter(_ title: String, _ value: Int, _ tint: Color) -> some View {
        VStack(spacing: 2) {
            Text("\(value)").font(KitTheme.number(.title3)).foregroundStyle(tint).contentTransition(.numericText())
            HStack(spacing: 4) { Circle().fill(tint).frame(width: 6, height: 6); Text(title).font(.caption).foregroundStyle(KitTheme.textSecondary) }
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }

    private func lastSubmission(_ sub: MRow) -> some View {
        let activity = data.activity(for: sub)
        let grade = MirasSubmission.grade(sub, activity: activity)
        let status = MirasSubmission.statusText(sub, activity: activity)
        let action = MirasSubmission.actionText(sub, activity: activity)
        let smart = grade.isEmpty && action == "تم اعتماد النتيجة" ? "تم اعتماد النتيجة ورصد الدرجة"
            : grade.isEmpty && status == MirasSubmission.gradedStatus ? "تم رصد الدرجة" : ""
        let kind = sub.s("kind").lowercased() == "exam" ? "اختبار" : "مشروع"
        let when = MirasTime.parse(sub.s("submittedAt")).map(MirasText.dateTime) ?? ""
        return Button { KitHaptics.select(); model.open("timeline") } label: {
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .firstTextBaseline) {
                    Text(["آخر تسليم", kind, when].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.caption.weight(.semibold)).foregroundStyle(KitTheme.textSecondary)
                    Spacer(minLength: 6)
                    Image(systemName: "list.clipboard").foregroundStyle(KitTheme.accent).accessibilityLabel("عرض السجل الكامل")
                }
                Text(sub.first("activityTitle", "exerciseTitle", "examTitle", "projectTitle").isEmpty ? "تسليم" : sub.first("activityTitle", "exerciseTitle", "examTitle", "projectTitle"))
                    .font(.body.weight(.bold)).foregroundStyle(KitTheme.textPrimary).lineLimit(2)
                if courseFilter.isEmpty, courseOptions.count > 1 {
                    Text(courseName(sub.first("courseCode", "sectionCode"), in: data.enrollments)).font(.caption).foregroundStyle(KitTheme.textSecondary)
                }
                MirasStepper(steps: MirasSubmission.steps(sub, activity: activity, returns: MirasSubmission.returnCount(sub, in: data.submissions)))
                HStack(spacing: 8) {
                    if !grade.isEmpty { Text(grade).font(KitTheme.number(.headline)).foregroundStyle(KitTheme.accent) }
                    else if !smart.isEmpty { Text(smart).font(.footnote.weight(.semibold)).foregroundStyle(KitTheme.textPrimary) }
                    else { Text("لم تُرصد الدرجة").font(.footnote.weight(.semibold)).foregroundStyle(KitTheme.textSecondary) }
                    if smart.isEmpty { Text(status).font(.footnote).foregroundStyle(KitTheme.textSecondary) }
                }
                MirasSubmissionTags(submission: sub)
            }
            .padding(KitTheme.Space.m)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(KitTheme.surfaceRaised, in: RoundedRectangle(cornerRadius: KitTheme.Radius.m, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(KitPress())
        .accessibilityHint("يفتح السجل الزمني الكامل")
    }

    /// «موسوعة تكنولوجيا التعليم»: the same entry the web shows when a teacher enabled it; the course itself opens in the page.
    @ViewBuilder private var encyclopediaEntry: some View {
        if let doc = encyclopedia.value?.root, MirasEncyclopedia.enabled(doc) {
            Button { KitHaptics.select(); openWeb() } label: {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(MirasEncyclopedia.title).font(.body.weight(.bold)).foregroundStyle(KitTheme.textPrimary)
                        Text(MirasEncyclopedia.subtitle(doc)).font(.footnote).foregroundStyle(KitTheme.textSecondary)
                        HStack(spacing: 4) {
                            ForEach(Array(zip(MirasEncyclopedia.unitColors, MirasEncyclopedia.done(doc)).enumerated()), id: \.offset) { _, unit in
                                Capsule().fill(Color(kitHex: unit.0).opacity(unit.1 ? 1 : 0.28)).frame(height: 5)
                            }
                        }
                        .accessibilityHidden(true)
                    }
                    Image(systemName: "chevron.left").font(.footnote.weight(.bold)).foregroundStyle(KitTheme.accent)
                }
                .kitCard()
            }
            .buttonStyle(KitPress())
            .accessibilityLabel("افتح \(MirasEncyclopedia.title). \(MirasEncyclopedia.subtitle(doc))")
            .kitReveal(delay: 0.07)
        }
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
                ForEach(Array(data.enrollments.filter { inFilter($0.first("courseCode", "sectionCode")) }.enumerated()), id: \.offset) { _, e in courseCard(e) }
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
                if listed.isEmpty {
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

    private func phase(_ e: MRow) -> ActivityPhase { data.examPhase(e) }

    /// The exams the web's «الاختبارات» page lists: open, returned, or with a grade the student may see.
    /// Upcoming, closed and not-yet-graded ones stay off the list there, so they stay off here.
    private var listed: [MRow] {
        data.exams.filter { e in
            switch phase(e) { case .open, .returned, .graded: return true; default: return false }
        }
    }

    private var sorted: [MRow] {
        func rank(_ p: ActivityPhase) -> Int {
            switch p { case .open, .returned: return 0; case .upcoming: return 1; case .submitted: return 2; case .graded: return 3; case .closed: return 4 }
        }
        return listed.sorted { rank(phase($0)) < rank(phase($1)) }
    }

    private var noticeCard: some View {
        Label("يُجرى الاختبار المراقب (الكاميرا وقفل الشاشة وSEB) في صفحة الويب حتى تبقى حراسته كما هي.", systemImage: "lock.shield")
            .font(.footnote).foregroundStyle(KitTheme.textSecondary)
            .frame(maxWidth: .infinity, alignment: .leading).kitCard(padding: KitTheme.Space.m)
    }

    private func card(_ e: MRow) -> some View {
        let p = phase(e)
        let sub = MirasActivity.submission(kind: "exam", activityId: e.s("id"), in: data.submissions)
        var extra: [String] = []
        if let close = MirasTime.deadline(e.s("close")) { extra.append("آخر موعد " + MirasText.day(close)) }
        return ActivityCard(title: e.s("title"), course: courseName(e.s("courseCode"), in: data.enrollments), symbol: "checklist", phase: p,
                            points: e.first("points", "totalPoints").isEmpty ? nil : e.first("points", "totalPoints"), extra: extra, seb: MirasActivity.requiresSEB(e),
                            steps: sub.map { MirasSubmission.steps($0, activity: e, returns: MirasSubmission.returnCount($0, in: data.submissions)) },
                            submission: sub)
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
                    if let t = exam.obj("antiCheat").i("timerMinutes"), t > 0 { MirasLabeled(label: "المدة", value: "\(t) دقيقة") }
                    MirasLabeled(label: "يبدأ", value: MirasTime.start(exam.s("open")).map(MirasText.dateTime) ?? "")
                    MirasLabeled(label: "يُغلق", value: MirasTime.deadline(exam.s("close")).map(MirasText.dateTime) ?? "")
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
                                    let sub = MirasActivity.submission(kind: "project", activityId: p.s("id"), in: data.submissions)
                                    ActivityCard(title: p.s("title"), course: courseName(p.s("courseCode"), in: data.enrollments), symbol: "paperplane", phase: phase(p),
                                                 points: p.i("points").map(String.init), extra: [dueText(p), extensionText(p)].compactMap { $0 },
                                                 steps: sub.map { MirasSubmission.steps($0, activity: p, returns: MirasSubmission.returnCount($0, in: data.submissions)) },
                                                 submission: sub)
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

    private func phase(_ p: MRow) -> ActivityPhase { data.projectPhase(p) }
    /// The teacher's private extension for this student.
    private func extensionText(_ p: MRow) -> String? {
        MirasTime.parse(p.s("myExtensionUntil")).flatMap { $0 > Date() ? "تمديد حتى " + MirasText.dateTime($0) : nil }
    }
    private func exercisePhase(_ ex: MRow) -> ActivityPhase {
        let sub = (exercises.value?.rows ?? []).isEmpty ? nil : data.submissions.first { $0.s("exerciseId") == ex.s("id") || ($0.s("kind") == "exercise" && $0.s("activityId") == ex.s("id")) }
        return MirasActivity.phase(opens: "", closes: ex.first("closeDate", "dueDate"), submission: sub, activity: ex)
    }
    private func dueText(_ p: MRow) -> String? {
        MirasTime.deadline(p.first("dueDate", "closeDate")).map { "الموعد " + MirasText.day($0) }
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
                    MirasLabeled(label: "موعد التسليم", value: MirasTime.deadline(project.s("dueDate")).map(MirasText.dateTime) ?? "")
                    MirasLabeled(label: "الإغلاق", value: MirasTime.deadline(project.s("closeDate")).map(MirasText.dateTime) ?? "")
                    if let ext = MirasTime.parse(project.s("myExtensionUntil")), ext > Date() {
                        MirasLabeled(label: "تمديد خاص بك", value: MirasText.dateTime(ext))
                    }
                }
                if !project.s("description").isEmpty { Section("الوصف") { Text(project.s("description")).font(.subheadline) } }
                if let submission {
                    Section("تسليمك") {
                        MirasStepper(steps: MirasSubmission.steps(submission, activity: project)).padding(.vertical, 4)
                        MirasLabeled(label: "الحالة", value: MirasSubmission.statusText(submission, activity: project))
                        let grade = MirasSubmission.grade(submission, activity: project)
                        if !grade.isEmpty { MirasLabeled(label: "درجتك", value: grade) }
                        MirasLabeled(label: "وقت التسليم", value: MirasTime.parse(submission.s("submittedAt")).map(MirasText.dateTime) ?? "")
                        MirasSubmissionTags(submission: submission)
                        if !submission.s("returnNote").isEmpty { MirasLabeled(label: "ملاحظة الأستاذ", value: submission.s("returnNote")) }
                    }
                    let answer = submission.first("studentAnswer", "answerText")
                    let files = submission.list("attachments").map { MRow($0.object) }
                    if !answer.isEmpty || !files.isEmpty {
                        Section("تسليمك السابق والملفات المرفقة") {
                            if !answer.isEmpty { Text(answer).font(.subheadline).foregroundStyle(KitTheme.textPrimary).textSelection(.enabled) }
                            ForEach(Array(files.enumerated()), id: \.offset) { _, f in
                                Button { openWeb() } label: {
                                    Label(f.first("originalName", "name").isEmpty ? "ملف مرفق" : f.first("originalName", "name"), systemImage: "paperclip")
                                        .font(.subheadline).lineLimit(1)
                                }
                                .accessibilityHint("يفتح الملف من صفحة الويب")
                            }
                        }
                    }
                }
                if phase.isActionable {
                    Section {
                        Button { openWeb() } label: { Label("سلّم من الويب", systemImage: "arrow.up.doc.fill").frame(maxWidth: .infinity) }
                            .buttonStyle(.borderedProminent).tint(KitTheme.brand)
                    } footer: { Text("الإجابة النصية ورفع الملفات والتوقيع على التسليم تتم في صفحة الويب.") }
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
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 0) {
                            ForEach(Array(alerts.enumerated()), id: \.element.id) { i, a in
                                Button { open(a) } label: { noticeRow(a, first: i == 0, last: i == alerts.count - 1) }
                                    .buttonStyle(KitPress())
                                    .accessibilityLabel((data.isUnread(a) ? "جديد. " : "") + (a.isReturnNotice ? "إعادة متاحة لك. " : "") + a.title + ". " + a.body + (a.range.map { ". " + $0 } ?? ""))
                            }
                        }
                        .padding(KitTheme.Space.l).mirasReadableWidth()
                    }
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

    /// One notice on the web's timeline: a tone-coloured node on a thread, the card beside it.
    private func noticeRow(_ a: MirasAlert, first: Bool, last: Bool) -> some View {
        let tint = color(a.tone)
        return HStack(alignment: .top, spacing: 12) {
            ZStack(alignment: .top) {
                VStack(spacing: 0) {
                    Rectangle().fill(first ? Color.clear : KitTheme.separator).frame(width: 2, height: 14)
                    Rectangle().fill(last ? Color.clear : KitTheme.separator).frame(width: 2).frame(maxHeight: .infinity)
                }
                Image(systemName: a.symbol).font(.system(size: 13, weight: .semibold)).foregroundStyle(tint)
                    .frame(width: 30, height: 30)
                    .background(Circle().fill(KitTheme.surface))
                    .overlay(Circle().fill(tint.opacity(0.14)))
                    .overlay(Circle().strokeBorder(tint.opacity(0.45), lineWidth: 1))
                    .padding(.top, 6)
            }
            .frame(width: 30)
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .top, spacing: 6) {
                    if a.isReturnNotice {
                        Label("إعادة متاحة لك", systemImage: "arrow.clockwise").font(.caption.weight(.bold))
                            .padding(.horizontal, 8).padding(.vertical, 3)
                            .foregroundStyle(KitTheme.warning).background(KitTheme.warning.opacity(0.14), in: Capsule())
                    }
                    Spacer(minLength: 0)
                    if data.isUnread(a) { Circle().fill(KitTheme.accent).frame(width: 8, height: 8).padding(.top, 4) }
                }
                Text(a.title).font(.subheadline.weight(.bold)).foregroundStyle(KitTheme.textPrimary).fixedSize(horizontal: false, vertical: true)
                if !a.body.isEmpty { Text(a.body).font(.footnote).foregroundStyle(KitTheme.textSecondary).fixedSize(horizontal: false, vertical: true) }
                HStack(spacing: 6) {
                    if let range = a.range {
                        Text(range).font(.caption.monospacedDigit().weight(.semibold)).foregroundStyle(KitTheme.textSecondary)
                            .padding(.horizontal, 8).padding(.vertical, 3)
                            .background(KitTheme.surfaceRaised, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
                            .environment(\.layoutDirection, .leftToRight)
                    }
                    Spacer(minLength: 0)
                    if let d = a.date { Text(relative(d)).font(.caption).foregroundStyle(KitTheme.textSecondary) }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .kitCard(padding: KitTheme.Space.m)
            .overlay(alignment: .leading) {
                if data.isUnread(a) { RoundedRectangle(cornerRadius: 2).fill(tint).frame(width: 3).padding(.vertical, 10) }
            }
            .padding(.bottom, KitTheme.Space.s)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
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
                let rows = MirasSubmission.timeline(data.submissions)
                if rows.isEmpty {
                    KitEmptyView(symbol: "clock.arrow.circlepath", title: "لا يوجد سجل بعد", message: "تظهر هنا اختباراتك ومشاريعك ودرجاتها بعد التسليم.")
                } else {
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: KitTheme.Space.m) {
                            ForEach(Array(rows.enumerated()), id: \.offset) { i, r in entry(r, latest: i == 0) }
                        }
                        .padding(KitTheme.Space.l).mirasReadableWidth()
                    }
                }
            }
            .kitBackdrop()
            .navigationTitle("السجل الزمني")
            .mirasInlineTitle()
            .toolbar { MirasToolbar(openWeb: openWeb, refresh: { Task { await data.load(force: true) } }) }
        }
        .studentLoop()
    }

    /// One submission as the web's history card: kind and time, title, course, the journey, the result and its tags.
    private func entry(_ r: MRow, latest: Bool) -> some View {
        let activity = data.activity(for: r)
        let grade = MirasSubmission.grade(r, activity: activity)
        let status = MirasSubmission.statusText(r, activity: activity)
        let action = MirasSubmission.actionText(r, activity: activity)
        let isExam = r.s("kind").lowercased() == "exam"
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                KitChip(text: isExam ? "اختبار" : "مشروع", tint: isExam ? KitTheme.accent : KitTheme.success)
                if latest { KitChip(text: "آخر تسليم", tint: KitTheme.info, filled: true) }
                Spacer(minLength: 4)
                if let d = MirasTime.parse(r.s("submittedAt")) { Text(MirasText.dateTime(d)).font(.caption.monospacedDigit()).foregroundStyle(KitTheme.textSecondary) }
            }
            Text(r.first("activityTitle", "examTitle", "projectTitle", "exerciseTitle").isEmpty ? "تسليم" : r.first("activityTitle", "examTitle", "projectTitle", "exerciseTitle"))
                .font(.body.weight(.bold)).foregroundStyle(KitTheme.textPrimary).fixedSize(horizontal: false, vertical: true)
            Text(courseName(r.first("courseCode", "sectionCode"), in: data.enrollments)).font(.caption).foregroundStyle(KitTheme.textSecondary)
            MirasStepper(steps: MirasSubmission.steps(r, activity: activity, returns: MirasSubmission.returnCount(r, in: data.submissions)))
            HStack(spacing: 8) {
                if !grade.isEmpty { Text(grade).font(KitTheme.number(.headline)).foregroundStyle(KitTheme.accent) }
                Text(grade.isEmpty && status != MirasSubmission.gradedStatus ? "لم تُرصد الدرجة · " + status : action)
                    .font(.footnote.weight(.semibold)).foregroundStyle(MirasSubmission.isReturned(r) ? KitTheme.warning : KitTheme.textSecondary)
            }
            MirasSubmissionTags(submission: r)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .kitCard()
        .accessibilityElement(children: .combine)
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
