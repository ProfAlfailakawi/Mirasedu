import SwiftUI

// MARK: - Shared by the teacher screens

/// Reads the workspace now and again every thirty seconds while the screen is on and the app is active.
private struct TeacherLoop: ViewModifier {
    @ObservedObject var native = MirasNative.shared
    @Environment(\.scenePhase) private var phase
    var extra: () async -> Void = {}
    func body(content: Content) -> some View {
        content.task(id: native.info?.identity) {
            await TeacherData.shared.loadAll()
            await extra()
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 30_000_000_000)
                if Task.isCancelled { break }
                if phase == .active { await TeacherData.shared.loadAll(force: true); await extra() }
            }
        }
    }
}
extension View {
    func teacherLoop(extra: @escaping () async -> Void = {}) -> some View { modifier(TeacherLoop(extra: extra)) }
}

/// A destructive step the person has to confirm, naming what is lost.
struct MirasConfirm: Identifiable {
    let id = UUID()
    let title: String
    let message: String
    let button: String
    let action: () -> Void
}

// MARK: - الرئيسية

struct TeacherHomeScreen: View {
    @ObservedObject var model: ShellModel
    var openWeb: () -> Void
    var embedded = false
    @ObservedObject private var data = TeacherData.shared
    @ObservedObject private var workspace = TeacherData.shared.workspace
    @ObservedObject private var submissions = TeacherData.shared.submissions
    @State private var failure: String?
    @State private var shared: String?
    @State private var busy: String?

    var body: some View {
        MirasNav(embedded: embedded) {
            MirasList(resource: workspace, reload: { force in await data.loadAll(force: force) }) { ws in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: KitTheme.Space.l) {
                        if let failure { MirasBanner(message: failure) }
                        stats(ws).kitReveal()
                        waiting.kitReveal(delay: 0.04)
                        if !ws.requests.isEmpty { requests(ws).kitReveal(delay: 0.08) }
                        if !ws.struggling.isEmpty { struggling(ws).kitReveal(delay: 0.12) }
                        if !ws.chapterStats.isEmpty { chapters(ws).kitReveal(delay: 0.16) }
                        Button { openWeb() } label: { Label("نبض الاختبار الحي ولوحات المتابعة في الويب", systemImage: "safari") }
                            .font(.footnote).buttonStyle(.bordered).tint(KitTheme.accent)
                    }
                    .padding(KitTheme.Space.l).mirasReadableWidth()
                }
            }
            .kitBackdrop()
            .navigationTitle("الرئيسية")
            .mirasInlineTitle()
            .toolbar { MirasToolbar(openWeb: openWeb, refresh: { Task { await data.loadAll(force: true) } }) }
        }
        .teacherLoop()
        .sheet(item: Binding(get: { shared.map { SharedLink(text: $0) } }, set: { if $0 == nil { shared = nil } })) { link in
            ResetLinkSheet(link: link.text)
        }
    }

    private struct SharedLink: Identifiable { let text: String; var id: String { text } }

    private func stats(_ ws: MirasWorkspace) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: KitTheme.Space.m)], spacing: KitTheme.Space.m) {
            MirasStat(title: "المقررات", value: "\(ws.sections.count)", symbol: "book.closed")
            MirasStat(title: "الطلبة المفعّلون", value: "\(ws.activatedCount) / \(max(ws.totalAllowed, ws.totalRegistered))", symbol: "person.2")
            MirasStat(title: "متوسط التقدم", value: "\(ws.percentCompleted)٪", symbol: "chart.line.uptrend.xyaxis")
            MirasStat(title: "الاختبارات (المفتوح الآن \(ws.openExams.count))", value: "\(ws.exams.count)", symbol: "checklist")
            MirasStat(title: "المشاريع", value: "\(ws.projects.count)", symbol: "paperplane")
            MirasStat(title: "طلبات كلمة المرور", value: "\(ws.requests.count)", symbol: "key", tint: ws.requests.isEmpty ? KitTheme.accent : KitTheme.warning)
        }
    }

    @ViewBuilder private var waiting: some View {
        let n = data.waitingForGrade.count
        Button { KitHaptics.select(); model.open("submissions") } label: {
            HStack(spacing: 12) {
                Image(systemName: "tray.full").font(.title3).foregroundStyle(n > 0 ? KitTheme.warning : KitTheme.success)
                VStack(alignment: .leading, spacing: 2) {
                    Text(n > 0 ? "\(n) تسليمات بانتظار التقييم" : "لا تسليمات بانتظار التقييم").font(.body.weight(.semibold)).foregroundStyle(KitTheme.textPrimary)
                    Text("افتح التسليمات للمراجعة ورصد الدرجات").font(.footnote).foregroundStyle(KitTheme.textSecondary)
                }
                Spacer()
                Image(systemName: "chevron.left").font(.footnote).foregroundStyle(KitTheme.textSecondary)
            }
            .kitCard()
        }.buttonStyle(KitPress())
    }

    private func requests(_ ws: MirasWorkspace) -> some View {
        VStack(alignment: .leading, spacing: KitTheme.Space.s) {
            MirasHeader(title: "طلبات استعادة كلمة المرور", detail: "\(ws.requests.count)")
            ForEach(ws.requests, id: \.id) { r in
                VStack(alignment: .leading, spacing: 10) {
                    MirasRowView(title: r.first("studentName", "studentId"), subtitle: [r.s("studentId"), r.s("sectionCode"), MirasTime.parse(r.s("requestedAt")).map(MirasText.dateTime) ?? ""].filter { !$0.isEmpty }.joined(separator: " · "), symbol: "key")
                    HStack {
                        Button { Task { await resend(r) } } label: { Label(busy == r.id ? "جارٍ الإصدار…" : "إصدار رابط جديد", systemImage: "link") }
                            .buttonStyle(.bordered).tint(KitTheme.accent).disabled(busy != nil)
                        Button { Task { await complete(r) } } label: { Label("تم", systemImage: "checkmark") }
                            .buttonStyle(.bordered).tint(KitTheme.success).disabled(busy != nil)
                    }.font(.footnote)
                }
                .frame(maxWidth: .infinity, alignment: .leading).kitCard()
            }
            Text("ضبط كلمة مرور يدوياً يتم من صفحة الويب.").font(.caption).foregroundStyle(KitTheme.textSecondary)
        }
    }

    private func resend(_ r: MRow) async {
        busy = r.id; defer { busy = nil }
        let answer: MDoc? = await mirasPerform($failure) { try await MirasNative.shared.api.send("POST", "/api/teacher/password-reset-requests/\(r.id)/resend", json: [:]) }
        guard let answer else { return }
        let link = answer.root.obj("request").s("resetLink")
        if link.isEmpty { failure = "تعذر إصدار رابط جديد." } else { shared = link }
        await data.workspaceLoad(force: true)
    }
    private func complete(_ r: MRow) async {
        busy = r.id; defer { busy = nil }
        if await mirasPerform($failure, { try await MirasNative.shared.api.sendIgnoringBody("POST", "/api/teacher/password-reset-requests/\(r.id)/complete", json: [:]) }) != nil {
            await data.workspaceLoad(force: true)
        }
    }

    private func struggling(_ ws: MirasWorkspace) -> some View {
        VStack(alignment: .leading, spacing: KitTheme.Space.s) {
            MirasHeader(title: "طلبة يحتاجون متابعة", detail: "\(ws.struggling.count)")
            VStack(spacing: 0) {
                ForEach(Array(ws.struggling.prefix(6).enumerated()), id: \.offset) { i, s in
                    MirasRowView(title: s.s("name"), subtitle: [s.s("section"), s.i("progress").map { "التقدم \($0)٪" } ?? ""].filter { !$0.isEmpty }.joined(separator: " · "), symbol: "exclamationmark.triangle", tint: KitTheme.warning)
                    if i < min(6, ws.struggling.count) - 1 { Divider() }
                }
            }.kitCard()
        }
    }

    private func chapters(_ ws: MirasWorkspace) -> some View {
        VStack(alignment: .leading, spacing: KitTheme.Space.s) {
            MirasHeader(title: "متوسط الدرجات حسب الفصل")
            VStack(spacing: 10) {
                ForEach(Array(ws.chapterStats.prefix(8).enumerated()), id: \.offset) { _, c in
                    MirasBar(label: c.first("title", "chapterId"), value: c.i("averageScorePercent") ?? 0, maximum: 100)
                }
            }.kitCard()
        }
    }
}

private struct ResetLinkSheet: View {
    let link: String
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text(link).font(.footnote.monospaced()).textSelection(.enabled).environment(\.layoutDirection, .leftToRight)
                } footer: { Text("الرابط صالح لساعة ولمرة واحدة، ويعمل من أي جهاز.") }
                Section {
                    ShareLink(item: link) { Label("مشاركة الرابط", systemImage: "square.and.arrow.up") }
                    Button { MirasClipboard.copy(link); KitHaptics.success() } label: { Label("نسخ", systemImage: "doc.on.doc") }
                }
            }
            .navigationTitle("رابط جديد").mirasInlineTitle()
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("إغلاق") { dismiss() } } }
        }
        .mirasSheet()
    }
}

// MARK: - المقررات

struct TeacherCoursesScreen: View {
    @ObservedObject var model: ShellModel
    var openWeb: () -> Void
    var embedded = false
    @ObservedObject private var data = TeacherData.shared
    @ObservedObject private var sections = TeacherData.shared.sections
    @ObservedObject private var workspace = TeacherData.shared.workspace
    @State private var editing: CourseDraft?
    @State private var failure: String?
    @State private var confirm: MirasConfirm?

    struct CourseDraft: Identifiable { let id = UUID(); var original: MRow?; var code = ""; var name = ""; var semester = ""; var isOpen = true }

    var body: some View {
        MirasNav(embedded: embedded) {
            MirasList(resource: sections, reload: { force in await data.sectionsLoad(force: force); await data.workspaceLoad(force: force) }) { list in
                Group {
                    if list.rows.isEmpty {
                        KitEmptyView(symbol: "book.closed", title: "لا توجد مقررات بعد", message: "أضف مقرراً ثم ولّد أكواد التفعيل لطلبتك.", actionTitle: "مقرر جديد") { editing = CourseDraft() }
                    } else {
                        List {
                            if let failure { MirasBanner(message: failure).listRowSeparator(.hidden) }
                            ForEach(list.rows, id: \.id) { s in row(s) }
                        }
                        .mirasGroupedList().scrollContentBackground(.hidden)
                    }
                }
            }
            .kitBackdrop()
            .navigationTitle("المقررات")
            .mirasInlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button { editing = CourseDraft() } label: { Label("مقرر جديد", systemImage: "plus") } }
                MirasToolbar(openWeb: openWeb, refresh: { Task { await data.sectionsLoad(force: true) } })
            }
        }
        .teacherLoop(extra: { await data.sectionsLoad() })
        .sheet(item: $editing) { draft in
            CourseForm(draft: draft) { saved in
                editing = nil
                if saved { Task { await data.sectionsLoad(force: true); await data.workspaceLoad(force: true) } }
            }
        }
        .alert(item: $confirm) { c in
            Alert(title: Text(c.title), message: Text(c.message), primaryButton: .destructive(Text(c.button), action: c.action), secondaryButton: .cancel(Text("إلغاء")))
        }
    }

    private func counts(_ code: String) -> (roster: Int, active: Int) {
        guard let ws = workspace.value else { return (0, 0) }
        let roster = ws.allowedStudents.filter { $0.s("sectionCode") == code }.count
        let active = ws.students.filter { $0.b("isActivated") && ($0.s("sectionCode") == code || $0.strings("activatedCourseCodes").contains(code)) }.count
        return (roster, active)
    }

    private func row(_ s: MRow) -> some View {
        let open = s.b("isOpen")
        let c = counts(s.s("code"))
        return Button { editing = CourseDraft(original: s, code: s.s("code"), name: s.s("courseName"), semester: s.s("semester"), isOpen: open) } label: {
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .top, spacing: 12) {
                    // The web's course ring: how many students activated the course, against its roster.
                    MirasMiniRing(percent: c.roster > 0 ? min(100, c.active * 100 / c.roster) : (c.active > 0 ? 100 : 0),
                                  tint: open ? KitTheme.success : KitTheme.danger, label: "\(c.active)",
                                  accessibility: "\(c.active) طالب فعّلوا المقرر")
                    VStack(alignment: .leading, spacing: 3) {
                        Text(s.s("courseName")).font(.body.weight(.semibold)).foregroundStyle(KitTheme.textPrimary)
                        Text([s.s("code"), s.s("semester")].filter { !$0.isEmpty }.joined(separator: " · ")).font(.footnote).foregroundStyle(KitTheme.textSecondary)
                    }
                    Spacer(minLength: 6)
                    KitChip(text: open ? "مفتوح" : "مقفل", tint: open ? KitTheme.success : KitTheme.warning)
                }
                HStack(spacing: 6) {
                    KitChip(text: "\(c.roster) في الكشف", tint: KitTheme.textSecondary)
                    KitChip(text: "\(c.active) مفعّل", tint: KitTheme.accent)
                    if s.b("encyclopediaEnabled") { KitChip(text: "الموسوعة مفعّلة", tint: KitTheme.info) }
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .swipeActions(edge: .trailing) {
            Button(role: .destructive) { ask(delete: s) } label: { Label("حذف", systemImage: "trash") }
            Button { if open { ask(close: s) } else { Task { await toggle(s) } } } label: { Label(open ? "قفل" : "فتح", systemImage: open ? "lock" : "lock.open") }.tint(KitTheme.warning)
        }
        // «أضف الموسوعة» / «الموسوعة مفعّلة»: the course offer and its settings live in the web sheet.
        .swipeActions(edge: .leading) {
            Button { openWeb() } label: { Label(s.b("encyclopediaEnabled") ? "الموسوعة" : "أضف الموسوعة", systemImage: "book") }.tint(KitTheme.info)
        }
        .contextMenu {
            Button { editing = CourseDraft(original: s, code: s.s("code"), name: s.s("courseName"), semester: s.s("semester"), isOpen: open) } label: { Label("تعديل", systemImage: "pencil") }
            Button { if open { ask(close: s) } else { Task { await toggle(s) } } } label: { Label(open ? "قفل المقرر" : "فتح المقرر", systemImage: open ? "lock" : "lock.open") }
            Button { openWeb() } label: { Label(s.b("encyclopediaEnabled") ? "إدارة الموسوعة في الويب" : "أضف الموسوعة (في الويب)", systemImage: "book") }
            Button(role: .destructive) { ask(delete: s) } label: { Label("حذف", systemImage: "trash") }
        }
        .accessibilityElement(children: .combine)
    }

    private func toggle(_ s: MRow) async {
        let next = !s.b("isOpen")
        if await mirasPerform($failure, guardKey: "section:\(s.s("code"))", { try await MirasNative.shared.api.sendIgnoringBody("PUT", "/api/teacher/sections/\(MirasCourse.pathCode(s.s("code")))", json: ["isOpen": next]) }) != nil {
            await data.sectionsLoad(force: true)
        }
    }

    /// Closing a course stops its students at once, so it asks first (opening it again does not).
    private func ask(close s: MRow) {
        confirm = MirasConfirm(title: "قفل المقرر؟", message: "سيُقفل «\(s.s("courseName"))» فلا يستطيع طلبته الدخول إليه حتى تفتحه مرة أخرى. لا يُحذف شيء.", button: "اقفل المقرر") {
            Task { await toggle(s) }
        }
    }

    private func ask(delete s: MRow) {
        confirm = MirasConfirm(title: "حذف المقرر؟", message: "سيُحذف «\(s.s("courseName"))» مع كشفه وأكوده، ويُزال من حسابات طلبته. لا يمكن التراجع.", button: "احذف المقرر") {
            Task {
                if await mirasPerform($failure, guardKey: "section:\(s.s("code"))", { try await MirasNative.shared.api.sendIgnoringBody("DELETE", "/api/teacher/sections/\(MirasCourse.pathCode(s.s("code")))") }) != nil {
                    await data.sectionsLoad(force: true); await data.workspaceLoad(force: true)
                }
            }
        }
    }
}

private struct CourseForm: View {
    @State var draft: TeacherCoursesScreen.CourseDraft
    var done: (Bool) -> Void
    @State private var failure: String?
    @State private var busy = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("رمز المقرر", text: $draft.code).mirasCodeInput(asciiKeyboard: false)
                        .environment(\.layoutDirection, .leftToRight).multilineTextAlignment(.leading)
                    TextField("اسم المقرر", text: $draft.name)
                    TextField("الفصل الدراسي", text: $draft.semester)
                    Toggle("المقرر مفتوح للطلبة", isOn: $draft.isOpen)
                } footer: {
                    if draft.original != nil { Text("لا يمكن تغيير رمز المقرر بعد انضمام طلبة إليه، ويمكن تعديل اسمه.") }
                }
                if let failure { Section { MirasBanner(message: failure) } }
            }
            .navigationTitle(draft.original == nil ? "مقرر جديد" : "تعديل المقرر").mirasInlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { done(false) } }
                ToolbarItem(placement: .confirmationAction) { Button(busy ? "جارٍ الحفظ…" : "حفظ") { Task { await save() } }.disabled(busy) }
            }
        }
        .mirasSheet()
    }

    private func save() async {
        if let p = MirasCourse.problem(code: draft.code, name: draft.name) { failure = p; KitHaptics.warning(); return }
        busy = true; defer { busy = false }
        var body = MirasCourse.body(code: draft.code, name: draft.name, semester: draft.semester, isOpen: draft.isOpen)
        let api = MirasNative.shared.api
        let ok: Bool
        if let original = draft.original {
            // The code is sent only when it changed: the server refuses a changed code once students joined.
            if original.s("code") == draft.code.trimmingCharacters(in: .whitespaces) { body.removeValue(forKey: "code") }
            ok = await mirasPerform($failure, { try await api.sendIgnoringBody("PUT", "/api/teacher/sections/\(MirasCourse.pathCode(original.s("code")))", json: body) }) != nil
        } else {
            ok = await mirasPerform($failure, { try await api.sendIgnoringBody("POST", "/api/teacher/sections", json: body) }) != nil
        }
        if ok { done(true) }
    }
}

// MARK: - الطلبة

struct TeacherStudentsScreen: View {
    @ObservedObject var model: ShellModel
    var openWeb: () -> Void
    var embedded = false
    @ObservedObject private var data = TeacherData.shared
    @ObservedObject private var workspace = TeacherData.shared.workspace
    @State private var query = ""
    @State private var course = ""
    @State private var filter: Filter = .all
    @State private var selected: Row?

    enum Filter: String, CaseIterable, Identifiable {
        case all = "الكل", active = "مفعّل", inactive = "غير مفعّل"
        var id: String { rawValue }
    }

    struct Row: Identifiable, Hashable {
        let id: String       // idNumber|section
        let idNumber: String
        let name: String
        let section: String
        let account: MRow?
        var activated: Bool { account?.b("isActivated") ?? false }
        var registered: Bool { account != nil }
    }

    private func rows(_ ws: MirasWorkspace) -> [Row] {
        var accounts: [String: MRow] = [:]
        for a in ws.students { accounts[MirasText.latinDigits(a.s("id"))] = a }
        var out: [Row] = []
        var seen = Set<String>()
        for r in ws.allowedStudents {
            let id = MirasText.latinDigits(r.s("idNumber"))
            let key = id + "|" + r.s("sectionCode")
            guard seen.insert(key).inserted else { continue }
            out.append(Row(id: key, idNumber: id, name: r.s("name"), section: r.s("sectionCode"), account: accounts[id]))
        }
        for (id, a) in accounts where !out.contains(where: { $0.idNumber == id }) {
            out.append(Row(id: id + "|" + a.s("sectionCode"), idNumber: id, name: a.s("name"), section: a.s("sectionCode"), account: a))
        }
        return out.sorted { $0.name.localizedCompare($1.name) == .orderedAscending }
    }

    private func visible(_ ws: MirasWorkspace) -> [Row] {
        rows(ws).filter { r in
            (course.isEmpty || r.section == course)
                && (filter == .all || (filter == .active ? r.activated : !r.activated))
                && MirasText.matches([r.name, r.idNumber, r.section], query: query)
        }
    }

    var body: some View {
        MirasNav(embedded: embedded) {
            MirasList(resource: workspace, reload: { force in await data.workspaceLoad(force: force) }) { ws in
                let list = visible(ws)
                VStack(spacing: 0) {
                    Picker("الحالة", selection: $filter) { ForEach(Filter.allCases) { Text($0.rawValue).tag($0) } }
                        .pickerStyle(.segmented).padding(.horizontal, KitTheme.Space.l).padding(.vertical, 8)
                    if list.isEmpty {
                        KitEmptyView(symbol: "person.2", title: "لا يوجد طلبة مطابقون", message: query.isEmpty ? "لا يوجد طلبة في القائمة بعد. ارفع كشف الطلبة من الويب." : "جرّب بحثاً آخر.",
                                     actionTitle: query.isEmpty ? "افتح في الويب" : nil, action: query.isEmpty ? openWeb : nil)
                    } else {
                        List(list) { r in
                            Button { KitHaptics.select(); selected = r } label: {
                                MirasRowView(title: r.name.isEmpty ? r.idNumber : r.name, subtitle: "\(r.idNumber) · \(r.section)", symbol: "person") {
                                    VStack(alignment: .trailing, spacing: 4) {
                                        KitChip(text: r.activated ? "مفعّل" : r.registered ? "مسجّل" : "في الكشف", tint: r.activated ? KitTheme.success : r.registered ? KitTheme.info : KitTheme.textSecondary)
                                        if let p = r.account?.i("progress"), r.registered { Text("\(p)٪").font(.caption.monospacedDigit()).foregroundStyle(KitTheme.textSecondary) }
                                    }
                                }
                            }.buttonStyle(.plain)
                        }
                        .listStyle(.plain).scrollContentBackground(.hidden)
                    }
                }
                .searchable(text: $query, prompt: "ابحث بالاسم أو الرقم الجامعي")
            }
            .kitBackdrop()
            .navigationTitle("الطلبة")
            .mirasInlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Menu {
                        // Adding a student (name filled from the ID, or an Excel roster) writes the course's whole
                        // roster, so it runs in the web page where that roster is edited.
                        Button { openWeb() } label: { Label("إضافة طالب أو رفع كشف (في الويب)", systemImage: "person.badge.plus") }
                        Picker("المقرر", selection: $course) {
                            Text("كل المقررات").tag("")
                            ForEach(courseCodes, id: \.self) { Text($0).tag($0) }
                        }
                    } label: { Label(course.isEmpty ? "كل المقررات" : course, systemImage: "line.3.horizontal.decrease.circle") }
                }
                MirasToolbar(openWeb: openWeb, refresh: { Task { await data.workspaceLoad(force: true) } })
            }
        }
        .teacherLoop()
        .sheet(item: $selected) { r in StudentSheet(row: r, openWeb: { selected = nil; openWeb() }) { selected = nil } }
    }

    private var courseCodes: [String] {
        guard let ws = workspace.value else { return [] }
        return Array(Set(ws.sections.map { $0.s("code") } + ws.allowedStudents.map { $0.s("sectionCode") }).filter { !$0.isEmpty }).sorted()
    }
}

private struct StudentSheet: View {
    let row: TeacherStudentsScreen.Row
    var openWeb: () -> Void
    var close: () -> Void
    @State private var failure: String?
    @State private var success: String?
    @State private var suspended: Bool
    @State private var confirm: MirasConfirm?
    @State private var busy = false

    init(row: TeacherStudentsScreen.Row, openWeb: @escaping () -> Void, close: @escaping () -> Void) {
        self.row = row; self.openWeb = openWeb; self.close = close
        let e = row.account?.rows("enrollments").first { $0.s("courseCode") == row.section }
        _suspended = State(initialValue: e?.b("isSuspended") ?? false)
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    MirasLabeled(label: "الرقم الجامعي", value: row.idNumber)
                    MirasLabeled(label: "المقرر", value: row.section)
                    MirasLabeled(label: "الحساب", value: row.activated ? "مفعّل" : row.registered ? "مسجّل ولم يُفعّل" : "لم يفتح حساباً بعد")
                    if let a = row.account {
                        MirasLabeled(label: "البريد", value: a.s("email"))
                        MirasLabeled(label: "التقدم", value: a.i("progress").map { "\($0)٪" } ?? "")
                        MirasLabeled(label: "الدرجة", value: a.i("score").map(String.init) ?? "")
                        MirasLabeled(label: "الأجهزة", value: a.i("deviceCount").map(String.init) ?? "")
                        MirasLabeled(label: "آخر دخول", value: MirasTime.parse(a.s("lastLoginDate")).map(MirasText.dateTime) ?? "")
                        if a.b("pendingDeviceTransfer") { MirasLabeled(label: "الجهاز", value: "بانتظار الانتقال لجهاز جديد") }
                    }
                }
                if let a = row.account {
                    let strengths = a.strings("strengths"), weaknesses = a.strings("weaknesses")
                    if !strengths.isEmpty || !weaknesses.isEmpty {
                        Section("مسار الطالب") {
                            if !strengths.isEmpty { MirasLabeled(label: "القوة", value: strengths.joined(separator: "، ")) }
                            if !weaknesses.isEmpty { MirasLabeled(label: "التقوية", value: weaknesses.joined(separator: "، ")) }
                        }
                    }
                    Section {
                        Button { ask(suspend: !suspended) } label: {
                            Label(suspended ? "إعادة دخول الطالب لهذا المقرر" : "إيقاف دخول الطالب لهذا المقرر", systemImage: suspended ? "play.circle" : "pause.circle")
                        }.disabled(busy)
                        Button(role: .destructive) { askDevice() } label: { Label("تبديل جهاز الطالب", systemImage: "iphone.gen3.radiowaves.left.and.right") }.disabled(busy)
                    } footer: { Text("الإيقاف يخص هذا المقرر وحده، ويبقى الطالب مسجّلاً. تبديل الجهاز يسمح للطالب بالدخول من جهاز جديد مرة واحدة.") }
                }
                if let failure { Section { MirasBanner(message: failure) } }
                if let success { Section { MirasBanner(message: success, tone: KitTheme.success, symbol: "checkmark.circle.fill") } }
                Section {
                    Button { openWeb() } label: { Label("تعديل الاسم أو الرقم الجامعي", systemImage: "pencil") }
                    Button { openWeb() } label: { Label("التفعيل اليدوي", systemImage: "checkmark.seal") }
                    Button(role: .destructive) { openWeb() } label: { Label("حذف من كشف هذا المقرر", systemImage: "person.badge.minus") }
                } footer: { Text("تُحفظ هذه التعديلات مع كشف المقرر كاملاً، فتتم في صفحة الطلبة على الويب.") }
            }
            .navigationTitle(row.name.isEmpty ? row.idNumber : row.name).mirasInlineTitle()
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("إغلاق") { close() } } }
            .alert(item: $confirm) { c in Alert(title: Text(c.title), message: Text(c.message), primaryButton: .destructive(Text(c.button), action: c.action), secondaryButton: .cancel(Text("إلغاء"))) }
        }
        .mirasSheet()
    }

    private func ask(suspend: Bool) {
        if !suspend { Task { await setSuspended(false) }; return }
        confirm = MirasConfirm(title: "إيقاف الدخول لهذا المقرر؟", message: "سيُعطَّل دخول الطالب إلى هذا المقرر فقط، ويبقى مسجلاً في بقية مقرراته.", button: "أوقف") { Task { await setSuspended(true) } }
    }
    private func setSuspended(_ value: Bool) async {
        busy = true; defer { busy = false }
        let email = TeacherData.shared.email
        let r: MDoc? = await mirasPerform($failure) {
            try await MirasNative.shared.api.send("POST", "/api/teacher/students/\(row.idNumber)/course-suspension", json: ["courseCode": row.section, "suspend": value, "teacherEmail": email])
        }
        if r != nil { suspended = value; success = value ? "أُوقف دخول الطالب لهذا المقرر." : "أُعيد دخول الطالب لهذا المقرر."; await TeacherData.shared.workspaceLoad(force: true) }
    }
    private func askDevice() {
        confirm = MirasConfirm(title: "تبديل جهاز الطالب؟", message: "سيُفكّ ارتباط جهاز \(row.name.isEmpty ? row.idNumber : row.name) الحالي، وأول جهاز يدخل منه الطالب سيُعتمد بدلاً منه.", button: "بدّل الجهاز") {
            Task {
                busy = true; defer { busy = false }
                let email = TeacherData.shared.email
                let r: MDoc? = await mirasPerform($failure) {
                    try await MirasNative.shared.api.send("POST", "/api/teacher/students/\(row.idNumber)/reset-access", json: ["teacherEmail": email, "mode": "reset_device"])
                }
                if r != nil { success = "فُكّ ارتباط الجهاز. سيعتمد الطالب جهازه الجديد عند أول دخول."; await TeacherData.shared.workspaceLoad(force: true) }
            }
        }
    }
}
