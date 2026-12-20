import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

// MARK: - Which web destination each native screen replaces

enum MirasScreen: String, CaseIterable, Identifiable {
    // student
    case studentOverview, studentQuizzes, studentProjects, studentAlerts, studentTimeline
    // teacher. الرئيسية (live exam pulse), الأسئلة (projects, exams, bank import), التسليمات (grading desk) and
    // الأكواد (generate, print, health, attempts) do far more on the web than natively, so they show the web page
    // inside the shell (same tab, same icon) until a native screen matches them in full.
    case teacherCourses, teacherStudents

    var id: String { rawValue }

    /// The destination id the page announces (the teacher's dock, the student's published list).
    var destination: String {
        switch self {
        case .studentOverview: return "overview"
        case .studentQuizzes: return "quizzes"
        case .studentProjects: return "projects"
        case .studentAlerts: return "alerts"
        case .studentTimeline: return "timeline"
        case .teacherCourses: return "sections"
        case .teacherStudents: return "students"
        }
    }

    var forStudent: Bool {
        switch self {
        case .studentOverview, .studentQuizzes, .studentProjects, .studentAlerts, .studentTimeline: return true
        default: return false
        }
    }

    var title: String {
        switch self {
        case .studentOverview: return "نظرة عامة"
        case .studentQuizzes: return "الاختبارات"
        case .studentProjects: return "المشاريع"
        case .studentAlerts: return "التنبيهات"
        case .studentTimeline: return "السجل الزمني"
        case .teacherCourses: return "المقررات"
        case .teacherStudents: return "الطلبة"
        }
    }

    /// Web-first (owner, Dec 9 2026: «كل الويب جميل … التطبيقات تلوث بصري»). Every content screen shows
    /// Miras's own web page inside the native chrome (tab bar, Duo rail, widgets, Siri, Live Activities),
    /// because each web page has more features and a calmer design than its native twin. A screen returns
    /// here only when it is proven, side by side, more beautiful than its web page and equal in features.
    static let nativeScreens: Set<MirasScreen> = []

    /// The native screen for a destination, only for the role that owns it. Anything else stays web.
    static func screen(for id: String?, role: MirasRole?) -> MirasScreen? {
        guard let id, let role else { return nil }
        guard !nativeScreens.isEmpty else { return nil }
        return nativeScreens.first { $0.destination == id && $0.forStudent == (role == .student) }
    }
}

// MARK: - A native screen laid over the web view that stays underneath it

/// The web view is never taken out of the window (sign-in, passkeys, the proctored exam, print and the
/// shell's own navigation all live in it). The native screen is drawn above the very slot the page
/// would have filled; «افتح في الويب» lifts the native layer and the same destination is there.
struct MirasHost<Content: View>: View {
    let placement: ShellPlacement
    var stopsAtBottomBar = false
    var ignoredEdges: Edge.Set = [.top, .bottom]
    @ViewBuilder var native: (_ openWeb: @escaping () -> Void) -> Content
    @State private var showWeb = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// Room kept under the page for «الشاشة الأصلية» while the page is in front: the pill sits in it
    /// and never over the page, so it cannot hide a primary button (iPhone Duo closed hid «ابدأ الاختبار»).
    static var pillRoom: CGFloat { 62 }

    var body: some View {
        ZStack {
            WebSlot(placement: placement, stopsAtBottomBar: stopsAtBottomBar)
                .ignoresSafeArea(edges: showWeb ? ignoredEdges.subtracting(.bottom) : ignoredEdges)
                .padding(.bottom, showWeb ? Self.pillRoom : 0)
                .accessibilityHidden(!showWeb)
                .allowsHitTesting(showWeb)
            if !showWeb {
                native { toggle(true) }
                    .background(KitTheme.background.ignoresSafeArea())
                    .transition(KitMotion.page(reduce: reduceMotion))
            }
        }
        .background(KitTheme.background.ignoresSafeArea())
        .preference(key: MirasWebInFrontKey.self, value: showWeb)
        .overlay(alignment: .bottomLeading) {
            if showWeb {
                Button { toggle(false) } label: {
                    Label("الشاشة الأصلية", systemImage: "rectangle.on.rectangle.angled")
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 16).padding(.vertical, 10)
                        .background(.regularMaterial, in: Capsule())
                        .overlay(Capsule().strokeBorder(KitTheme.separator, lineWidth: 0.5))
                }
                .buttonStyle(KitPress())
                .foregroundStyle(KitTheme.accent)
                .dynamicTypeSize(...DynamicTypeSize.xxLarge)   // stays inside pillRoom at any text size
                .padding(.horizontal, 14).padding(.bottom, 10)
                .transition(.scale.combined(with: .opacity))
            }
        }
    }

    private func toggle(_ web: Bool) {
        KitHaptics.select()
        withAnimation(KitMotion.animation(KitMotion.quick, reduce: reduceMotion)) { showWeb = web }
        // Back from the page: the person or what they did there (sign-in, activation, a submission) may have changed.
        if !web { Task { await MirasNative.shared.resync(); await MirasData.refreshAll() } }
    }
}

/// True while the page itself, not a native screen, is what the person sees in a destination.
/// The Mac window reads it to aim Refresh, Find, Print and Back at the right layer; nothing reads it on iOS.
struct MirasWebInFrontKey: PreferenceKey {
    static var defaultValue = false
    static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}

/// What a destination shows: the native screen when the signed-in role has one, else the page as before.
struct MirasContent: View {
    @ObservedObject var model: ShellModel
    @ObservedObject private var native = MirasNative.shared
    let id: String
    /// This tab page's identity as the owner of the page's rail mark (ShellRailMarkOwner).
    @State private var railOwner = UUID().uuidString
    let placement: ShellPlacement
    var stopsAtBottomBar = false
    var ignoredEdges: Edge.Set = [.top, .bottom]
    var embedded = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        // A calm change between native and web (and between screens): a soft fade, none when Reduce Motion is on.
        Group {
            if let screen = MirasScreen.screen(for: id, role: native.info?.role) {
                MirasHost(placement: placement, stopsAtBottomBar: stopsAtBottomBar, ignoredEdges: ignoredEdges) { openWeb in
                    MirasScreens.view(screen, model: model, openWeb: openWeb, embedded: embedded)
                }
                .id(screen)
                .transition(KitMotion.page(reduce: reduceMotion))
            } else {
                webPage
                    .transition(KitMotion.page(reduce: reduceMotion))
                    .preference(key: MirasWebInFrontKey.self, value: true)
            }
        }
        .animation(KitMotion.animation(KitMotion.pageAnimation, reduce: reduceMotion), value: native.info?.role)
    }

    /// The page. On an iPhone tab it also carries the side bar's top capsule (search, alerts): on iPhone
    /// Duo closed the system lifts that toolbar group above the side tabs, exactly as it did for the native
    /// screens, so going web-first keeps the rail. Elsewhere the navigation bar stays hidden: one header only.
    @ViewBuilder private var webPage: some View {
        #if canImport(UIKit)
        if placement == .tabs && model.customRail {
            // iPhone Duo open: the app's own rail owns search/alerts; the page runs under the top edge.
            WebSlot(placement: placement, stopsAtBottomBar: stopsAtBottomBar)
                .ignoresSafeArea(edges: ignoredEdges)
                .task(id: ShellRailButtons.railMark()) { model.showRail(railOwner, mark: ShellRailButtons.railMark()) }
                .onDisappear { model.hideRail(railOwner) }
                .duoTabLoading()
        } else if placement == .tabs {
            let railUp = ShellTabRail.showsBar(tabsOnSide: model.tabsOnSide, drawn: ShellRailButtons.drawnCount())
            NavigationStack {
                // While the rail bar is up the page starts below it (a clear bar still takes taps across its frame).
                WebSlot(placement: placement, stopsAtBottomBar: stopsAtBottomBar)
                    .ignoresSafeArea(edges: railUp ? ignoredEdges.subtracting(.top) : ignoredEdges)
                    .toolbar { ToolbarItemGroup(placement: .primaryAction) { ShellRailButtons() } }
                    .toolbar(railUp ? .visible : .hidden, for: .navigationBar)
                    .toolbarBackground(.hidden, for: .navigationBar)
                    .task(id: ShellRailButtons.railMark()) { model.showRail(railOwner, mark: ShellRailButtons.railMark()) }
                    .onDisappear { model.hideRail(railOwner) }
            }
            .duoTabLoading()
        } else {
            WebSlot(placement: placement, stopsAtBottomBar: stopsAtBottomBar)
                .ignoresSafeArea(edges: ignoredEdges)
                .duoTabLoading()
        }
        #else
        WebSlot(placement: placement, stopsAtBottomBar: stopsAtBottomBar)
            .ignoresSafeArea(edges: ignoredEdges)
        #endif
    }
}

@MainActor
enum MirasScreens {
    @ViewBuilder
    static func view(_ screen: MirasScreen, model: ShellModel, openWeb: @escaping () -> Void, embedded: Bool) -> some View {
        switch screen {
        case .studentOverview: StudentOverviewScreen(model: model, openWeb: openWeb, embedded: embedded)
        case .studentQuizzes: StudentQuizzesScreen(model: model, openWeb: openWeb, embedded: embedded)
        case .studentProjects: StudentProjectsScreen(model: model, openWeb: openWeb, embedded: embedded)
        case .studentAlerts: StudentAlertsScreen(model: model, openWeb: openWeb, embedded: embedded)
        case .studentTimeline: StudentTimelineScreen(model: model, openWeb: openWeb, embedded: embedded)
        case .teacherCourses: TeacherCoursesScreen(model: model, openWeb: openWeb, embedded: embedded)
        case .teacherStudents: TeacherStudentsScreen(model: model, openWeb: openWeb, embedded: embedded)
        }
    }
}

/// A navigation stack of its own on a tab or in the split view's detail; none when pushed inside «المزيد».
struct MirasNav<Content: View>: View {
    var embedded: Bool
    @ViewBuilder var content: Content
    var body: some View {
        if embedded { content } else { NavigationStack { content } }
    }
}

/// Refresh, then the shell's own buttons, in every native screen's navigation bar.
struct MirasToolbar: ToolbarContent {
    var openWeb: () -> Void
    var refresh: (() -> Void)?
    var body: some ToolbarContent {
        ToolbarItemGroup(placement: .primaryAction) {
            if let refresh {
                Button { refresh() } label: { Image(systemName: "arrow.clockwise") }
                    .accessibilityLabel("تحديث")
            }
            // One capsule, in الجدول's order: options, search, alerts (iPhone Duo closed: at the top of the side bar).
            #if canImport(UIKit) // the shell that defines these buttons is iPhone/iPad only
            ShellRailButtons()
            #endif
        }
    }
}

#if os(iOS)
/// «شاشة القفل»: the one place for the Lock Screen card (one row in «المزيد» and in the sidebar opens it). The page is the
/// shared `LiveScreenPage`; what it shows and saves is MirasLive's, so off here is off everywhere.
struct MirasLockScreen: View {
    static let id = "__lockscreen"
    static let title = "شاشة القفل"
    static let row = "lock.iphone"

    private let teacher: Bool
    private let english: Bool
    @StateObject private var model: LiveControlCenterModel
    @State private var cardUp = false
    @Environment(\.scenePhase) private var phase

    @MainActor
    init() {
        let teacher = MirasNative.shared.info?.role.isTeacher == true
        let english = MirasLive.english
        self.teacher = teacher
        self.english = english
        _model = StateObject(wrappedValue: LiveControlCenterModel(
            kinds: Self.kinds(teacher: teacher, english: english), settings: MirasLive.screenSettings, english: english,
            onChange: { new in MainActor.assumeIsolated { MirasLive.applyScreen(new) } }))
    }

    private static func kinds(teacher: Bool, english: Bool) -> [LiveControlKind] {
        func kind(_ id: String, _ ar: String, _ en: String, _ arDetail: String, _ enDetail: String, sound: Bool = false) -> LiveControlKind {
            LiveControlKind(kind: id, title: english ? en : ar, detail: english ? enDetail : arDetail,
                            symbol: MirasLiveFace.Words.symbol(id), hasAlert: sound)
        }
        // Only a student's exam and returned project ever make a sound (the server sends none to a teacher).
        return MirasLiveCalm.kinds(teacher: teacher).map { id in
            switch id {
            case "exam": return teacher
                ? kind(id, "اختباراتك", "Your exams", "كم طالباً يختبر الآن", "How many are sitting now")
                : kind(id, "الاختبارات", "Exams", "قبل الاختبار وأثناءه", "Before and during the exam", sound: true)
            case "project": return kind(id, "المشاريع", "Projects", "موعد التسليم وتقدّم رفع الملف", "The deadline and a file upload")
            case "returned": return kind(id, "ما أُرجع لك", "Returned to you", "مهلة إعادة التسليم", "Time left to resubmit", sound: true)
            case "extension": return kind(id, "التمديد", "Extensions", "تمديد خاص بك", "Your own extension")
            case "handins": return kind(id, "تسليمات المشاريع", "Project hand-ins", "كم سلّم قبل الموعد", "How many handed in")
            case "grading": return kind(id, "بانتظار التقدير", "Waiting for marking", "تسليمات لم تُقيَّم", "Hand-ins not marked yet")
            default: return kind(id, "درجات غير منشورة", "Grades not released", "بعد انتهاء الاختبار", "After an exam closes")
            }
        }
    }

    private var summary: String {
        if teacher {
            return english ? "When your exam runs or a project deadline is near, a card shows the counts, then leaves."
                : "وقت اختبارك أو قرب موعد التسليم تظهر بطاقة بالأعداد، ثم تختفي."
        }
        return english ? "An hour before your exam and a day before a project is due, a countdown appears, then leaves."
            : "قبل اختبارك بساعة، وقبل موعد تسليم مشروعك بيوم، يظهر العدّاد ثم يختفي."
    }

    var body: some View {
        LiveScreenPage(tint: MirasPalette.indigo, summary: summary,
                       privacy: english ? "The card shows no title, name or grade." : "لا تعرض البطاقة عنواناً ولا اسماً ولا درجة.",
                       model: model,
                       hideToday: cardUp ? { Task { @MainActor in await MirasCompanion.shared.hideLiveForNow() } } : nil) { preview }
            .onAppear {
                model.settings = MirasLive.screenSettings
                cardUp = MirasLive.running
            }
            // The last kind switched off is the main switch off: the page says so.
            .onChange(of: model.settings) { settings in
                let stored = MirasLive.screenSettings
                if settings != stored { model.settings = stored }
                // A card that was just switched off takes a moment to leave.
                Task { @MainActor in
                    try? await Task.sleep(nanoseconds: 300_000_000)
                    cardUp = MirasLive.running
                }
            }
            .onChange(of: phase) { _ in cardUp = MirasLive.running }
    }

    /// The card itself (the widget draws this same view), with made-up times and counts.
    private var preview: some View {
        let now = Date()
        let state = teacher
            ? MirasLiveCardState(kind: "handins", opens: nil, end: now.addingTimeInterval(5 * 3600), arabic: !english, done: false, n: 18, of: 30)
            : MirasLiveCardState(kind: "exam", opens: now.addingTimeInterval(-20 * 60), end: now.addingTimeInterval(40 * 60), arabic: !english, done: false)
        return MirasLiveFaceView(face: MirasLiveFace.make(state: state, now: now), surface: .lockScreen, now: now)
            .background(MirasPalette.deep, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
    }
}
#endif

// MARK: - Small building blocks

struct MirasHeader: View {
    let title: String
    var detail: String?
    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title).font(KitTheme.headline()).foregroundStyle(KitTheme.textPrimary)
            Spacer()
            if let detail { Text(detail).font(.footnote).foregroundStyle(KitTheme.textSecondary) }
        }
        .accessibilityAddTraits(.isHeader)
    }
}

struct MirasStat: View {
    let title: String
    let value: String
    var symbol: String
    var tint: Color = KitTheme.accent
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: symbol).foregroundStyle(tint)
            Text(value).font(KitTheme.number(.title)).foregroundStyle(KitTheme.textPrimary).contentTransition(.numericText())
            Text(title).font(.footnote).foregroundStyle(KitTheme.textSecondary).lineLimit(2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .kitCard(padding: KitTheme.Space.m)
        .accessibilityElement(children: .combine)
    }
}

struct MirasRing: View {
    let percent: Int
    var tint: Color = KitTheme.accent
    var body: some View {
        ZStack {
            Circle().stroke(KitTheme.separator.opacity(0.7), lineWidth: 8)
            Circle().trim(from: 0, to: CGFloat(min(100, max(0, percent))) / 100)
                .stroke(tint, style: StrokeStyle(lineWidth: 8, lineCap: .round)).rotationEffect(.degrees(-90))
            Text("\(percent)٪").font(.system(.subheadline, design: .rounded).weight(.bold)).monospacedDigit()
                .lineLimit(1).minimumScaleFactor(0.5).padding(.horizontal, 10)
        }
        .frame(width: 64, height: 64)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(percent) بالمئة")
    }
}

struct MirasBar: View {
    @ScaledMetric(relativeTo: .footnote) private var labelWidth: CGFloat = 78
    let label: String
    let value: Int
    let maximum: Int
    var tint: Color = KitTheme.accent
    var body: some View {
        HStack(spacing: 10) {
            Text(label).font(.footnote).foregroundStyle(KitTheme.textSecondary).frame(width: labelWidth, alignment: .leading).lineLimit(2).minimumScaleFactor(0.8)
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(KitTheme.separator.opacity(0.6))
                    Capsule().fill(tint).frame(width: max(4, g.size.width * CGFloat(value) / CGFloat(max(1, maximum))))
                }
            }
            .frame(height: 8)
            Text("\(value)").font(.footnote.weight(.semibold).monospacedDigit()).frame(minWidth: 30, alignment: .trailing)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(label): \(value)")
    }
}

/// An inline banner for a failed or finished action (the screen stays as it was).
struct MirasBanner: View {
    let message: String
    var tone: Color = KitTheme.danger
    var symbol = "exclamationmark.circle.fill"
    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: symbol)
            Text(message).font(.footnote).fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(tone)
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(tone.opacity(0.1), in: RoundedRectangle(cornerRadius: KitTheme.Radius.s, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// A line of a list: title, quiet second line, a chip or two on the trailing side.
struct MirasRowView<Trailing: View>: View {
    let title: String
    var subtitle: String?
    var symbol: String?
    var tint: Color = KitTheme.accent
    @ViewBuilder var trailing: Trailing
    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            if let symbol {
                Image(systemName: symbol).font(.system(size: 15, weight: .semibold)).foregroundStyle(tint)
                    .frame(width: 32, height: 32).background(tint.opacity(0.12), in: RoundedRectangle(cornerRadius: 9, style: .continuous))
                    .accessibilityHidden(true)
            }
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.body.weight(.medium)).foregroundStyle(KitTheme.textPrimary).lineLimit(2)
                if let subtitle, !subtitle.isEmpty { Text(subtitle).font(.footnote).foregroundStyle(KitTheme.textSecondary).lineLimit(2) }
            }
            Spacer(minLength: 6)
            trailing
        }
        .padding(.vertical, 4)
        .contentShape(Rectangle())
    }
}
extension MirasRowView where Trailing == EmptyView {
    init(title: String, subtitle: String? = nil, symbol: String? = nil, tint: Color = KitTheme.accent) {
        self.init(title: title, subtitle: subtitle, symbol: symbol, tint: tint) { EmptyView() }
    }
}

struct MirasLabeled: View {
    let label: String
    let value: String
    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(label).font(.subheadline).foregroundStyle(KitTheme.textSecondary)
            Spacer(minLength: 12)
            Text(value.isEmpty ? "—" : value).font(.subheadline.weight(.medium)).foregroundStyle(KitTheme.textPrimary).multilineTextAlignment(.trailing)
        }
        .accessibilityElement(children: .combine)
    }
}

extension MirasEnrollment.Tone {
    var color: Color {
        switch self {
        case .good: return KitTheme.success
        case .warning: return KitTheme.warning
        case .danger: return KitTheme.danger
        case .neutral: return KitTheme.textSecondary
        }
    }
}

extension ActivityPhase {
    var color: Color {
        switch self {
        case .open: return KitTheme.success
        case .upcoming: return KitTheme.info
        case .closed: return KitTheme.textSecondary
        case .submitted: return KitTheme.accent
        case .graded: return KitTheme.success
        case .returned: return KitTheme.warning
        }
    }
}

/// Writes that are running right now, by key.
@MainActor
enum MirasInFlight {
    private static var keys = Set<String>()
    static func begin(_ key: String) -> Bool { keys.insert(key).inserted }
    static func end(_ key: String) { keys.remove(key) }
}

/// Run a write; show the server's own words on failure and hand the answer back on success.
@MainActor
func mirasPerform<T>(_ message: Binding<String?>, success: Binding<String?>? = nil, guardKey: String? = nil, _ work: () async throws -> T) async -> T? {
    // A second tap on the same write while it is still running is ignored (a double tap must not send it twice).
    if let guardKey {
        guard MirasInFlight.begin(guardKey) else { return nil }
    }
    defer { if let guardKey { MirasInFlight.end(guardKey) } }
    message.wrappedValue = nil
    do {
        let value = try await work()
        KitHaptics.success()
        return value
    } catch let error as KitError {
        if error != .cancelled { message.wrappedValue = error.message; KitHaptics.error() }
        return nil
    } catch {
        message.wrappedValue = "تعذّر إكمال الطلب."
        KitHaptics.error()
        return nil
    }
}

/// The screen's own list container: search, pull-to-refresh and the kit's states in one place.
struct MirasList<T: Codable, Content: View>: View {
    @ObservedObject var resource: KitResource<T>
    var reload: (Bool) async -> Void
    @ViewBuilder var content: (T) -> Content
    var body: some View {
        KitResourceView(resource: resource, retry: { Task { await reload(true) } }) { value in
            content(value)
                .refreshable { await reload(true) }
        }
    }
}

// MARK: - One source for iPhone, iPad and the Mac app
//
// The screens are compiled into the Mac target as they are (apple/macos). The few modifiers that
// exist on one platform only are named once here, so a screen never needs an `#if` of its own.

extension View {
    /// A compact title in the navigation bar (iOS). A Mac window shows its title in the toolbar already.
    @ViewBuilder func mirasInlineTitle() -> some View {
        #if os(iOS)
        navigationBarTitleDisplayMode(.inline)
        #else
        self
        #endif
    }

    /// A join or course code: capitals, no autocorrection, a Latin keyboard.
    @ViewBuilder func mirasCodeInput(asciiKeyboard: Bool = true) -> some View {
        #if os(iOS)
        if asciiKeyboard { textInputAutocapitalization(.characters).autocorrectionDisabled().keyboardType(.asciiCapable) }
        else { textInputAutocapitalization(.characters).autocorrectionDisabled() }
        #else
        autocorrectionDisabled()
        #endif
    }

    /// A grade or a point value.
    @ViewBuilder func mirasDecimalInput() -> some View {
        #if os(iOS)
        keyboardType(.decimalPad)
        #else
        self
        #endif
    }

    /// A column of cards. In a wide Mac window it keeps a readable measure, centred, instead of
    /// stretching every card across the whole window. Unchanged on iPhone and iPad.
    @ViewBuilder func mirasReadableWidth() -> some View {
        #if os(iOS)
        self
        #else
        frame(maxWidth: 980).frame(maxWidth: .infinity)
        #endif
    }

    @ViewBuilder func mirasGroupedList() -> some View {
        #if os(iOS)
        listStyle(.insetGrouped)
        #else
        listStyle(.inset)
        #endif
    }

    /// The root of every sheet: Arabic reading direction, and on the Mac a real size (a Mac sheet
    /// has none of its own, so a list inside it would collapse).
    @ViewBuilder func mirasSheet() -> some View {
        #if os(iOS)
        environment(\.layoutDirection, .rightToLeft)
        #else
        environment(\.layoutDirection, .rightToLeft)
            .frame(minWidth: 460, idealWidth: 520, maxWidth: 640, minHeight: 420, idealHeight: 560, maxHeight: 760)
        #endif
    }
}

// MARK: - The web's DnaStepper: قيد الحل → سُلِّم → رُصدت → أُعلنت

/// The submission journey the web shows on every exam, project and history card. Steps come from
/// `MirasSubmission.steps` (the same rules as the page); this only draws them.
struct MirasStepper: View {
    let steps: [MirasSubmission.Step]
    var compact = true
    @ScaledMetric(relativeTo: .caption) private var node: CGFloat = 18
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(Array(steps.enumerated()), id: \.element.id) { i, step in
                VStack(spacing: 4) {
                    HStack(spacing: 0) {
                        connector(i == 0 ? nil : steps[i - 1].state, to: step.state, hidden: i == 0)
                        dot(step)
                        connector(step.state, to: i + 1 < steps.count ? steps[i + 1].state : nil, hidden: i == steps.count - 1)
                    }
                    Text(step.label)
                        .font(.caption2.weight(step.state == .current ? .bold : .semibold))
                        .foregroundStyle(step.state == .pending ? KitTheme.textSecondary : color(step.state))
                        .lineLimit(2).multilineTextAlignment(.center).minimumScaleFactor(0.8)
                }
                .frame(maxWidth: .infinity)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("مراحل التسليم: " + steps.map { "\($0.label) \(word($0.state))" }.joined(separator: "، "))
    }

    private func dot(_ step: MirasSubmission.Step) -> some View {
        ZStack {
            Circle().fill(step.state == .pending ? KitTheme.surfaceRaised : color(step.state).opacity(step.state == .current ? 0.16 : 1))
            Circle().strokeBorder(step.state == .pending ? KitTheme.separator : color(step.state), lineWidth: step.state == .current ? 2 : 1)
            Image(systemName: symbol(step.state))
                .font(.system(size: node * 0.5, weight: .bold))
                .foregroundStyle(step.state == .current ? color(step.state) : step.state == .pending ? KitTheme.textSecondary : .white)
            if let badge = step.badge {
                Text("\(badge)").font(.system(size: node * 0.45, weight: .bold)).monospacedDigit()
                    .padding(2).background(Circle().fill(KitTheme.warning)).foregroundStyle(.white)
                    .offset(x: node * 0.45, y: -node * 0.45)
            }
        }
        .frame(width: node, height: node)
    }

    private func connector(_ from: MirasSubmission.StepState?, to: MirasSubmission.StepState?, hidden: Bool) -> some View {
        Rectangle()
            .fill(hidden ? Color.clear : (from == .done && to != .pending ? KitTheme.success.opacity(0.7) : KitTheme.separator))
            .frame(height: 2).frame(maxWidth: .infinity)
    }

    private func color(_ s: MirasSubmission.StepState) -> Color {
        switch s {
        case .done: return KitTheme.success
        case .current: return KitTheme.accent
        case .pending: return KitTheme.textSecondary
        case .returned: return KitTheme.warning
        case .blocked: return KitTheme.danger
        }
    }
    private func symbol(_ s: MirasSubmission.StepState) -> String {
        switch s {
        case .done: return "checkmark"
        case .current: return "circle.fill"
        case .pending: return "circle"
        case .returned: return "arrow.uturn.backward"
        case .blocked: return "xmark"
        }
    }
    private func word(_ s: MirasSubmission.StepState) -> String {
        switch s {
        case .done: return "مكتملة"
        case .current: return "الحالية"
        case .pending: return "لاحقة"
        case .returned: return "معاد"
        case .blocked: return "متوقفة"
        }
    }
}

/// The small tags the web puts under a submission: متأخر / تمديد، أُعيد تسليمه، استثناء حتى…
struct MirasSubmissionTags: View {
    let submission: MRow
    var body: some View {
        let late = MirasSubmission.lateText(submission)
        let exception = MirasSubmission.exceptionUntil(submission)
        if late != nil || submission.b("resubmittedAfterReturn") || exception != nil {
            HStack(spacing: 6) {
                if let late { KitChip(text: late, tint: KitTheme.warning) }
                if submission.b("resubmittedAfterReturn") { KitChip(text: "أُعيد تسليمه", tint: KitTheme.accent) }
                if let exception { KitChip(text: "استثناء حتى " + MirasText.dateTime(exception), tint: KitTheme.warning) }
            }
        }
    }
}

/// A ring with a percentage inside, small enough for a list row (the web's course activation ring).
struct MirasMiniRing: View {
    let percent: Int
    var tint: Color = KitTheme.accent
    /// What the centre shows instead of the percentage (the web's course ring shows its activated-student count).
    var label: String? = nil
    var accessibility: String? = nil
    @ScaledMetric(relativeTo: .caption) private var size: CGFloat = 38
    var body: some View {
        ZStack {
            Circle().stroke(KitTheme.separator.opacity(0.7), lineWidth: 4)
            Circle().trim(from: 0, to: CGFloat(min(100, max(0, percent))) / 100)
                .stroke(tint, style: StrokeStyle(lineWidth: 4, lineCap: .round)).rotationEffect(.degrees(-90))
            Text(label ?? "\(percent)٪").font(.system(size: size * 0.3, weight: .bold, design: .rounded)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
        }
        .frame(width: size, height: size)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(accessibility ?? "\(percent) بالمئة")
    }
}
