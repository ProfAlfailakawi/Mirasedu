import SwiftUI

// MARK: - الأسئلة

struct TeacherQuestionsScreen: View {
    @ObservedObject var model: ShellModel
    var openWeb: () -> Void
    var embedded = false
    @ObservedObject private var data = TeacherData.shared
    @ObservedObject private var questions = TeacherData.shared.questions
    @State private var query = ""
    @State private var filter: Filter = .all
    @State private var editing: QuestionDraft?
    @State private var failure: String?
    @State private var confirm: MirasConfirm?

    enum Filter: String, CaseIterable, Identifiable {
        case all = "الكل", approved = "معتمد", pending = "بانتظار الاعتماد"
        var id: String { rawValue }
    }
    struct QuestionDraft: Identifiable { let id = UUID(); var original: MRow? }

    var body: some View {
        MirasNav(embedded: embedded) {
            MirasList(resource: questions, reload: { force in await data.questionsLoad(force: force) }) { list in
                let rows = list.rows.filter { q in
                    (filter == .all || (filter == .approved) == q.b("isApproved"))
                        && MirasText.matches([q.s("questionText"), q.s("correctAnswer")], query: query)
                }
                VStack(spacing: 0) {
                    Picker("الحالة", selection: $filter) { ForEach(Filter.allCases) { Text($0.rawValue).tag($0) } }
                        .pickerStyle(.segmented).padding(.horizontal, KitTheme.Space.l).padding(.vertical, 8)
                    if let failure { MirasBanner(message: failure).padding(.horizontal, KitTheme.Space.l) }
                    if rows.isEmpty {
                        KitEmptyView(symbol: "questionmark.circle", title: list.rows.isEmpty ? "بنك الأسئلة فارغ" : "لا أسئلة مطابقة",
                                     message: list.rows.isEmpty ? "أضف سؤالاً بنفسك، أو ولّد أسئلة من محتوى الفصول في الويب." : "جرّب بحثاً أو تصنيفاً آخر.",
                                     actionTitle: list.rows.isEmpty ? "سؤال جديد" : nil, action: list.rows.isEmpty ? { editing = QuestionDraft() } : nil)
                    } else {
                        List(rows, id: \.id) { q in
                            Button { editing = QuestionDraft(original: q) } label: {
                                MirasRowView(title: q.s("questionText"), subtitle: "\(MirasQuestion.typeLabel(q.s("type"))) · \(q.i("points") ?? 1) درجة", symbol: "questionmark") {
                                    KitChip(text: q.b("isApproved") ? "معتمد" : "مقترح", tint: q.b("isApproved") ? KitTheme.success : KitTheme.warning)
                                }
                            }
                            .buttonStyle(.plain)
                            .swipeActions(edge: .trailing) {
                                Button(role: .destructive) { ask(delete: q) } label: { Label("حذف", systemImage: "trash") }
                            }
                            .swipeActions(edge: .leading) {
                                if !q.b("isApproved") {
                                    Button { Task { await approve(q) } } label: { Label("اعتماد", systemImage: "checkmark.seal") }.tint(KitTheme.success)
                                }
                            }
                        }
                        .listStyle(.plain).scrollContentBackground(.hidden)
                    }
                }
                .searchable(text: $query, prompt: "ابحث في نص السؤال")
            }
            .kitBackdrop()
            .navigationTitle("الأسئلة")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button { editing = QuestionDraft() } label: { Label("سؤال جديد", systemImage: "plus") } }
                MirasToolbar(openWeb: openWeb, refresh: { Task { await data.questionsLoad(force: true) } })
            }
        }
        .task { await data.questionsLoad() }
        .sheet(item: $editing) { d in
            QuestionForm(original: d.original) { saved in
                editing = nil
                if saved { Task { await data.questionsLoad(force: true) } }
            }
        }
        .alert(item: $confirm) { c in Alert(title: Text(c.title), message: Text(c.message), primaryButton: .destructive(Text(c.button), action: c.action), secondaryButton: .cancel(Text("إلغاء"))) }
    }

    private func approve(_ q: MRow) async {
        if await mirasPerform($failure, guardKey: "question:\(q.s("id"))", { try await MirasNative.shared.api.sendIgnoringBody("POST", "/api/teacher/question-bank/approve", json: ["questions": [q.body(["isApproved": true])]]) }) != nil {
            await data.questionsLoad(force: true)
        }
    }

    private func ask(delete q: MRow) {
        confirm = MirasConfirm(title: "حذف السؤال؟", message: "سيُحذف السؤال من بنك الأسئلة نهائياً. الاختبارات التي استُخدم فيها تحتفظ بنسختها.", button: "احذف السؤال") {
            Task {
                let id = q.s("id").addingPercentEncoding(withAllowedCharacters: .urlPathAllowed.subtracting(CharacterSet(charactersIn: "/"))) ?? q.s("id")
                if await mirasPerform($failure, guardKey: "question:\(q.s("id"))", { try await MirasNative.shared.api.sendIgnoringBody("DELETE", "/api/teacher/question-bank/\(id)") }) != nil {
                    await data.questionsLoad(force: true)
                }
            }
        }
    }
}

private struct QuestionForm: View {
    let original: MRow?
    var done: (Bool) -> Void
    @State private var type: String
    @State private var text: String
    @State private var options: [String]
    @State private var correct: Int
    @State private var trueIsCorrect: Bool
    @State private var shortAnswer: String
    @State private var points: String
    @State private var failure: String?
    @State private var busy = false

    init(original: MRow?, done: @escaping (Bool) -> Void) {
        self.original = original; self.done = done
        let t = original?.s("type").isEmpty == false ? original!.s("type") : "multiple-choice"
        let opts = original?.strings("options") ?? []
        let answer = original?.s("correctAnswer") ?? ""
        _type = State(initialValue: MirasQuestion.types.contains { $0.id == t } ? t : "multiple-choice")
        _text = State(initialValue: original?.s("questionText") ?? "")
        _options = State(initialValue: t == "multiple-choice" && opts.count >= 2 ? opts : ["", "", "", ""])
        _correct = State(initialValue: opts.firstIndex(of: answer) ?? 0)
        _trueIsCorrect = State(initialValue: answer == "صح")
        _shortAnswer = State(initialValue: t == "short-answer" ? answer : "")
        _points = State(initialValue: original.flatMap { $0.d("points") }.map(MirasGrade.format) ?? "1")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("النوع") {
                    Picker("نوع السؤال", selection: $type) { ForEach(MirasQuestion.types, id: \.id) { Text($0.label).tag($0.id) } }
                        .pickerStyle(.segmented).disabled(original != nil)
                }
                Section("نص السؤال") { TextField("اكتب السؤال", text: $text, axis: .vertical).lineLimit(2...8) }
                if type == "multiple-choice" {
                    Section {
                        ForEach(options.indices, id: \.self) { i in
                            HStack {
                                Button { correct = i; KitHaptics.select() } label: {
                                    Image(systemName: correct == i ? "checkmark.circle.fill" : "circle").foregroundStyle(correct == i ? KitTheme.success : KitTheme.textSecondary)
                                }.buttonStyle(.plain).accessibilityLabel(correct == i ? "الإجابة الصحيحة" : "اجعلها الإجابة الصحيحة")
                                TextField("الخيار \(i + 1)", text: $options[i])
                            }
                        }
                        if options.count < 6 { Button { options.append("") } label: { Label("إضافة خيار", systemImage: "plus.circle") } }
                        if options.count > 2 { Button(role: .destructive) { removeLast() } label: { Label("حذف آخر خيار", systemImage: "minus.circle") } }
                    } header: { Text("الخيارات") } footer: { Text("اضغط الدائرة لتحديد الإجابة الصحيحة.") }
                } else if type == "true-false" {
                    Section("الإجابة الصحيحة") { Picker("الإجابة", selection: $trueIsCorrect) { Text("صح").tag(true); Text("خطأ").tag(false) }.pickerStyle(.segmented) }
                } else {
                    Section("الإجابة النموذجية") { TextField("الإجابة", text: $shortAnswer, axis: .vertical).lineLimit(1...5) }
                }
                Section("الدرجة") {
                    TextField("الدرجة", text: $points).keyboardType(.decimalPad).environment(\.layoutDirection, .leftToRight).multilineTextAlignment(.leading)
                }
                if let failure { Section { MirasBanner(message: failure) } }
            }
            .navigationTitle(original == nil ? "سؤال جديد" : "تعديل السؤال").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { done(false) } }
                ToolbarItem(placement: .confirmationAction) { Button(busy ? "جارٍ الحفظ…" : "حفظ") { Task { await save() } }.disabled(busy) }
            }
        }
        .environment(\.layoutDirection, .rightToLeft)
    }

    private func removeLast() {
        options.removeLast()
        if correct >= options.count { correct = options.count - 1 }
    }

    private func save() async {
        let p = MirasGrade.parse(points, max: nil)
        if let problem = MirasQuestion.problem(type: type, text: text, options: options, correctIndex: correct, trueIsCorrect: trueIsCorrect, points: p) {
            failure = problem; KitHaptics.warning(); return
        }
        busy = true; defer { busy = false }
        let body = MirasQuestion.body(type: type, text: text, options: options, correctIndex: correct, trueIsCorrect: trueIsCorrect,
                                      shortAnswer: shortAnswer, points: p ?? 1, chapterId: "", existing: original)
        let api = MirasNative.shared.api
        let ok: Bool
        if let original {
            let id = original.s("id").addingPercentEncoding(withAllowedCharacters: .urlPathAllowed.subtracting(CharacterSet(charactersIn: "/"))) ?? original.s("id")
            ok = await mirasPerform($failure, { try await api.sendIgnoringBody("PUT", "/api/teacher/question-bank/\(id)", json: body) }) != nil
        } else {
            ok = await mirasPerform($failure, { try await api.sendIgnoringBody("POST", "/api/teacher/question-bank", json: body) }) != nil
        }
        if ok { done(true) }
    }
}

// MARK: - التسليمات

struct TeacherSubmissionsScreen: View {
    @ObservedObject var model: ShellModel
    var openWeb: () -> Void
    var embedded = false
    @ObservedObject private var data = TeacherData.shared
    @ObservedObject private var submissions = TeacherData.shared.submissions
    @State private var query = ""
    @State private var filter: Filter = .waiting
    @State private var selected: MRow?

    enum Filter: String, CaseIterable, Identifiable {
        case waiting = "بانتظار التقييم", graded = "مُقيَّمة", all = "الكل"
        var id: String { rawValue }
    }

    private func isWaiting(_ s: MRow) -> Bool { data.waitingForGrade.contains { $0.id == s.id } }

    var body: some View {
        MirasNav(embedded: embedded) {
            MirasList(resource: submissions, reload: { force in await data.submissionsLoad(force: force) }) { list in
                let rows = list.rows
                    .filter { s in
                        switch filter {
                        case .all: return true
                        case .waiting: return isWaiting(s)
                        case .graded: return !isWaiting(s)
                        }
                    }
                    .filter { MirasText.matches([$0.s("studentName"), $0.s("studentIdNumber"), $0.s("activityTitle"), $0.s("courseCode")], query: query) }
                    .sorted { (MirasTime.parse($0.s("submittedAt")) ?? .distantPast) > (MirasTime.parse($1.s("submittedAt")) ?? .distantPast) }
                VStack(spacing: 0) {
                    Picker("الحالة", selection: $filter) { ForEach(Filter.allCases) { Text($0.rawValue).tag($0) } }
                        .pickerStyle(.segmented).padding(.horizontal, KitTheme.Space.l).padding(.vertical, 8)
                    if rows.isEmpty {
                        KitEmptyView(symbol: "tray", title: filter == .waiting ? "لا تسليمات بانتظار التقييم" : "لا تسليمات", message: "تظهر هنا تسليمات الاختبارات والمشاريع فور وصولها.")
                    } else {
                        List(rows, id: \.id) { s in
                            Button { KitHaptics.select(); selected = s } label: {
                                let grade = MirasActivity.visibleGrade(s)
                                MirasRowView(title: s.first("studentName", "studentId"),
                                             subtitle: [s.s("activityTitle"), s.s("courseCode"), MirasTime.parse(s.s("submittedAt")).map(MirasText.dateTime) ?? ""].filter { !$0.isEmpty }.joined(separator: " · "),
                                             symbol: s.s("kind") == "exam" ? "checklist" : "paperplane") {
                                    VStack(alignment: .trailing, spacing: 4) {
                                        KitChip(text: grade.isEmpty ? (MirasActivity.isReturnedStatus(s.s("status")) ? "أُعيد" : "بلا درجة") : "\(grade)", tint: grade.isEmpty ? KitTheme.warning : KitTheme.success)
                                        if s.b("submittedLate") { Text("متأخر").font(.caption2).foregroundStyle(KitTheme.danger) }
                                    }
                                }
                            }.buttonStyle(.plain)
                        }
                        .listStyle(.plain).scrollContentBackground(.hidden)
                    }
                }
                .searchable(text: $query, prompt: "ابحث بالاسم أو النشاط")
            }
            .kitBackdrop()
            .navigationTitle("التسليمات")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { MirasToolbar(openWeb: openWeb, refresh: { Task { await data.submissionsLoad(force: true) } }) }
        }
        .task(id: MirasNative.shared.info?.identity) {
            await data.submissionsLoad()
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 30_000_000_000)
                if Task.isCancelled { break }
                await data.submissionsLoad(force: true)
            }
        }
        .sheet(item: $selected) { s in
            SubmissionSheet(submission: s, openWeb: { selected = nil; openWeb() }) { changed in
                selected = nil
                if changed { Task { await data.submissionsLoad(force: true); data.publishBriefing() } }
            }
        }
    }
}

private struct SubmissionSheet: View {
    let submission: MRow
    var openWeb: () -> Void
    var done: (Bool) -> Void
    @State private var grade: String
    @State private var note = ""
    @State private var hours = 0
    @State private var failure: String?
    @State private var success: String?
    @State private var busy = false
    @State private var confirmReturn = false

    init(submission: MRow, openWeb: @escaping () -> Void, done: @escaping (Bool) -> Void) {
        self.submission = submission; self.openWeb = openWeb; self.done = done
        _grade = State(initialValue: MirasActivity.visibleGrade(submission))
    }

    private var maxPoints: Double? { submission.d("points") ?? submission.d("maxPoints") }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    MirasLabeled(label: "الطالب", value: submission.first("studentName", "studentId"))
                    MirasLabeled(label: "الرقم الجامعي", value: submission.first("studentIdNumber", "studentId"))
                    MirasLabeled(label: "النشاط", value: submission.s("activityTitle"))
                    MirasLabeled(label: "المقرر", value: submission.s("courseCode"))
                    MirasLabeled(label: "الحالة", value: submission.s("status"))
                    MirasLabeled(label: "وقت التسليم", value: MirasTime.parse(submission.s("submittedAt")).map(MirasText.dateTime) ?? "")
                    if submission.b("submittedLate") { MirasLabeled(label: "التسليم", value: "بعد الموعد") }
                }
                let answer = submission.s("answerText")
                if !answer.isEmpty { Section("إجابة الطالب") { Text(answer).font(.callout).textSelection(.enabled) } }
                let files = submission.rows("attachments")
                if !files.isEmpty {
                    Section("المرفقات") {
                        ForEach(Array(files.enumerated()), id: \.offset) { _, f in Label(f.first("name", "fileName", "title"), systemImage: "paperclip") }
                        Button { openWeb() } label: { Label("افتح المرفقات في الويب", systemImage: "safari") }
                    }
                }
                Section {
                    HStack {
                        TextField(maxPoints.map { "من \(MirasGrade.format($0))" } ?? "الدرجة", text: $grade).keyboardType(.decimalPad)
                            .environment(\.layoutDirection, .leftToRight).multilineTextAlignment(.leading)
                        if let m = maxPoints { Text("/ \(MirasGrade.format(m))").foregroundStyle(KitTheme.textSecondary) }
                    }
                    Button { Task { await saveGrade() } } label: { Label(busy ? "جارٍ الحفظ…" : "حفظ الدرجة", systemImage: "checkmark.circle") }.disabled(busy)
                } header: { Text("الدرجة") } footer: { Text("لا يصل الطالب أي إشعار عند رصد الدرجة من هنا.") }
                Section {
                    TextField("ملاحظة للطالب (اختياري)", text: $note, axis: .vertical).lineLimit(1...4)
                    Stepper(hours == 0 ? "بلا مهلة إضافية" : "مهلة إضافية \(hours) ساعة", value: $hours, in: 0...72, step: 6)
                    Button { confirmReturn = true } label: { Label("إرجاع للطالب", systemImage: "arrow.uturn.backward") }.disabled(busy)
                } header: { Text("إرجاع للتعديل") } footer: { Text("يُفتح التسليم للطالب ليعدّله، ويُشعَر بذلك.") }
                if let failure { Section { MirasBanner(message: failure) } }
                if let success { Section { MirasBanner(message: success, tone: KitTheme.success, symbol: "checkmark.circle.fill") } }
            }
            .navigationTitle(submission.first("studentName", "studentId")).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("إغلاق") { done(success != nil) } } }
            .alert("إرجاع التسليم للطالب؟", isPresented: $confirmReturn) {
                Button("أرجع", role: .destructive) { Task { await giveBack() } }
                Button("إلغاء", role: .cancel) {}
            } message: { Text("سيُفتح التسليم لطالب «\(submission.first("studentName", "studentId"))» ويصله إشعار بالإرجاع.") }
        }
        .environment(\.layoutDirection, .rightToLeft)
    }

    private func saveGrade() async {
        let value: Double?
        if grade.trimmingCharacters(in: .whitespaces).isEmpty { value = nil }
        else if let v = MirasGrade.parse(grade, max: maxPoints) { value = v }
        else { failure = maxPoints.map { "الدرجة يجب أن تكون رقماً بين 0 و\(MirasGrade.format($0))." } ?? "اكتب الدرجة أرقاماً."; KitHaptics.warning(); return }
        busy = true; defer { busy = false }
        let ctx = TeacherData.shared
        let body = MirasGrade.gradeBody(submission, grade: value, teacherName: "", teacherEmail: ctx.email)
        if await mirasPerform($failure, { try await MirasNative.shared.api.sendIgnoringBody("POST", "/api/teacher/submissions", json: body) }) != nil {
            success = value == nil ? "مُسحت الدرجة." : "رُصدت الدرجة \(MirasGrade.format(value!))."
        }
    }

    private func giveBack() async {
        busy = true; defer { busy = false }
        let body = MirasGrade.returnBody(submission, note: note, teacherEmail: TeacherData.shared.email, exceptionHours: hours > 0 ? hours : nil)
        if await mirasPerform($failure, { try await MirasNative.shared.api.sendIgnoringBody("POST", "/api/teacher/submissions/return", json: body) }) != nil {
            success = "أُرجع التسليم للطالب."
        }
    }
}

// MARK: - الأكواد

struct TeacherCodesScreen: View {
    @ObservedObject var model: ShellModel
    var openWeb: () -> Void
    var embedded = false
    @ObservedObject private var data = TeacherData.shared
    @ObservedObject private var codes = TeacherData.shared.codes
    @State private var query = ""
    @State private var filter: Filter = .active
    @State private var failure: String?
    @State private var confirm: MirasConfirm?
    @State private var detail: MRow?

    enum Filter: String, CaseIterable, Identifiable {
        case active = "فعّال", used = "مستخدم", revoked = "ملغى", all = "الكل"
        var id: String { rawValue }
        var status: String? { switch self { case .active: return "active"; case .used: return "used"; case .revoked: return "revoked"; case .all: return nil } }
    }

    private func status(_ c: MRow) -> (label: String, tint: Color) {
        switch c.s("status").lowercased() {
        case "used": return ("مستخدم", KitTheme.info)
        case "revoked": return ("ملغى", KitTheme.danger)
        default: return ("فعّال", KitTheme.success)
        }
    }

    var body: some View {
        MirasNav(embedded: embedded) {
            MirasList(resource: codes, reload: { force in await data.codesLoad(force: force) }) { list in
                let rows = list.rows
                    .filter { filter.status == nil || $0.s("status").lowercased() == filter.status }
                    .filter { MirasText.matches([$0.s("code"), $0.s("assignedStudentName"), $0.s("studentName"), $0.s("sectionCode")], query: query) }
                VStack(spacing: 0) {
                    Picker("الحالة", selection: $filter) { ForEach(Filter.allCases) { Text($0.rawValue).tag($0) } }
                        .pickerStyle(.segmented).padding(.horizontal, KitTheme.Space.l).padding(.vertical, 8)
                    if let failure { MirasBanner(message: failure).padding(.horizontal, KitTheme.Space.l) }
                    if rows.isEmpty {
                        KitEmptyView(symbol: "ticket", title: "لا أكواد في هذا التصنيف", message: "إصدار أكواد جديدة وتصديرها للطباعة يتمان من الويب.", actionTitle: "افتح في الويب", action: openWeb)
                    } else {
                        List(rows, id: \.id) { c in
                            Button { detail = c } label: {
                                MirasRowView(title: c.s("code"), subtitle: [c.first("assignedStudentName", "studentName"), c.first("sectionCode", "courseCode")].filter { !$0.isEmpty }.joined(separator: " · "), symbol: "ticket") {
                                    KitChip(text: status(c).label, tint: status(c).tint)
                                }
                                .environment(\.layoutDirection, .rightToLeft)
                            }
                            .buttonStyle(.plain)
                            .swipeActions(edge: .trailing) {
                                Button(role: .destructive) { ask(delete: c) } label: { Label("حذف", systemImage: "trash") }
                                if c.s("status").lowercased() == "active" {
                                    Button { ask(revoke: c) } label: { Label("إلغاء", systemImage: "nosign") }.tint(KitTheme.warning)
                                }
                            }
                        }
                        .listStyle(.plain).scrollContentBackground(.hidden)
                    }
                }
                .searchable(text: $query, prompt: "ابحث بالكود أو اسم الطالب")
            }
            .kitBackdrop()
            .navigationTitle("الأكواد")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { MirasToolbar(openWeb: openWeb, refresh: { Task { await data.codesLoad(force: true) } }) }
        }
        .task { await data.codesLoad() }
        .sheet(item: $detail) { c in CodeSheet(code: c, status: status(c), openWeb: { detail = nil; openWeb() }, reissue: { ask(reissue: c) }) { detail = nil } }
        .alert(item: $confirm) { c in Alert(title: Text(c.title), message: Text(c.message), primaryButton: .destructive(Text(c.button), action: c.action), secondaryButton: .cancel(Text("إلغاء"))) }
    }

    private func ask(revoke c: MRow) {
        confirm = MirasConfirm(title: "إلغاء الكود؟", message: "لن يعمل الكود \(c.s("code")) بعد الآن، ويمكنك إعادة إصدار كود بديل.", button: "ألغِ الكود") {
            Task { await post("update", ["code": c.s("code"), "status": "revoked"]) }
        }
    }
    private func ask(reissue c: MRow) {
        confirm = MirasConfirm(title: "إعادة إصدار الكود؟", message: "سيُلغى الكود \(c.s("code")) ويُنشأ كود جديد بديل له لنفس المقرر.", button: "أعد الإصدار") {
            Task { await post("reissue", ["oldCode": c.s("code")]) }
        }
    }
    private func ask(delete c: MRow) {
        let used = c.s("status").lowercased() == "used"
        confirm = MirasConfirm(title: "حذف الكود؟", message: used ? "الكود \(c.s("code")) مستخدم؛ حذفه قد يفكّ تفعيل الطالب. لا يمكن التراجع." : "سيُحذف الكود \(c.s("code")) نهائياً.", button: "احذف الكود") {
            Task { await post("delete", ["code": c.s("code")]) }
        }
    }
    private func post(_ action: String, _ body: [String: Any]) async {
        if await mirasPerform($failure, guardKey: "code:\(body["code"] as? String ?? body["oldCode"] as? String ?? action)", { try await MirasNative.shared.api.sendIgnoringBody("POST", "/api/teacher/join-codes/\(action)", json: body) }) != nil {
            await data.codesLoad(force: true)
            await data.workspaceLoad(force: true)
        }
    }
}

private struct CodeSheet: View {
    let code: MRow
    let status: (label: String, tint: Color)
    var openWeb: () -> Void
    var reissue: () -> Void
    var close: () -> Void
    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text(code.s("code")).font(.title3.monospaced().weight(.semibold)).textSelection(.enabled).environment(\.layoutDirection, .leftToRight)
                    MirasLabeled(label: "الحالة", value: status.label)
                    MirasLabeled(label: "المقرر", value: code.first("courseName", "resolvedCourseName", "sectionCode"))
                    MirasLabeled(label: "رمز المقرر", value: code.first("sectionCode", "courseCode"))
                    MirasLabeled(label: "الفصل", value: code.s("semester"))
                    MirasLabeled(label: "مخصص للطالب", value: code.first("assignedStudentName", "studentName"))
                    MirasLabeled(label: "أُنشئ", value: MirasTime.parse(code.s("createdAt")).map(MirasText.dateTime) ?? "")
                    MirasLabeled(label: "طُبع", value: MirasTime.parse(code.s("printedAt")).map(MirasText.dateTime) ?? "لم يُطبع")
                }
                Section {
                    Button { UIPasteboard.general.string = code.s("code"); KitHaptics.success() } label: { Label("نسخ الكود", systemImage: "doc.on.doc") }
                    ShareLink(item: code.s("code")) { Label("مشاركة", systemImage: "square.and.arrow.up") }
                    Button { close(); DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) { reissue() } } label: { Label("إعادة إصدار", systemImage: "arrow.triangle.2.circlepath") }
                    Button { openWeb() } label: { Label("إنشاء أكواد جديدة وتصديرها في الويب", systemImage: "safari") }
                }
            }
            .navigationTitle("الكود").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("إغلاق") { close() } } }
        }
        .environment(\.layoutDirection, .rightToLeft)
    }
}
