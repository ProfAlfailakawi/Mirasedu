import AppIntents
import SwiftUI

// MARK: - App Intents: Siri, the Shortcuts app, Spotlight and the Action button
//
// Every intent here either OPENS the app on one of the person's own screens (through the same
// MirasCompanion.open path as quick actions, links and Spotlight) or SHOWS a silent snippet built from the
// reading the person's own screens already stored. No intent returns dialog, so nothing is ever spoken.
// No intent submits, grades, unlocks or changes anything: those stay in the app, behind its own buttons.

enum MirasIntentsSupport {
    /// Shortcuts and Siri re-read the entity values (courses, upcoming items) after each new reading or sign-out.
    static func refreshShortcutParameters() {
        MirasAppShortcuts.updateAppShortcutParameters()
    }

    /// The stored reading, only while it still belongs to someone (it is wiped at sign-out).
    static func briefing() -> MirasBriefing? { MirasShared.readBriefing() }

    static func role(of b: MirasBriefing?) -> MirasRole? {
        guard let b else { return nil }
        return b.role == "teacher" ? .teacher : .student
    }
}

// MARK: Screens

enum MirasScreenOption: String, AppEnum {
    case home, courses, exams, projects, alerts, timeline, students, questions, submissions, codes

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "شاشة في مِراس"
    static let caseDisplayRepresentations: [MirasScreenOption: DisplayRepresentation] = [
        .home: DisplayRepresentation(title: "الرئيسية", image: .init(systemName: "house")),
        .courses: DisplayRepresentation(title: "المقررات", image: .init(systemName: "book.closed")),
        .exams: DisplayRepresentation(title: "الاختبارات", image: .init(systemName: "checklist")),
        .projects: DisplayRepresentation(title: "المشاريع", image: .init(systemName: "paperplane")),
        .alerts: DisplayRepresentation(title: "التنبيهات", image: .init(systemName: "bell")),
        .timeline: DisplayRepresentation(title: "السجل", image: .init(systemName: "clock.arrow.circlepath")),
        .students: DisplayRepresentation(title: "الطلبة", image: .init(systemName: "person.2")),
        .questions: DisplayRepresentation(title: "بنك الأسئلة", image: .init(systemName: "questionmark.bubble")),
        .submissions: DisplayRepresentation(title: "التسليمات", image: .init(systemName: "tray.full")),
        .codes: DisplayRepresentation(title: "أكواد التفعيل", image: .init(systemName: "ticket")),
    ]

    var screen: MirasShortcutScreen { MirasShortcutScreen(rawValue: rawValue) ?? .home }
}

struct OpenMirasScreenIntent: AppIntent {
    static let title: LocalizedStringResource = "افتح شاشة في مِراس"
    static let description: IntentDescription? = IntentDescription("يفتح مِراس على الشاشة المطلوبة من شاشات حسابك (الطالب أو الأستاذ).")
    static let openAppWhenRun = true
    /// iOS 26+: the declaration the system reads (`openAppWhenRun` above serves iOS 16–25).
    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @Parameter(title: "الشاشة", default: .home)
    var screen: MirasScreenOption

    static var parameterSummary: some ParameterSummary { Summary("افتح \(\.$screen)") }

    init() {}
    init(screen: MirasScreenOption) { self.screen = screen }

    func perform() async throws -> some IntentResult {
        let target = screen.screen
        await MainActor.run { MirasCompanion.shared.open(screen: target) }
        return .result()
    }
}

// MARK: Courses (the person's own)

struct MirasCourseEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "مقرر"
    static let defaultQuery = MirasCourseQuery()

    /// The course code: the same on every launch and device.
    let id: String
    let name: String

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(name)", subtitle: name == id ? nil : "\(id)", image: .init(systemName: "book.closed"))
    }

    static func all() -> [MirasCourseEntity] {
        (MirasIntentsSupport.briefing()?.courses ?? []).map { MirasCourseEntity(id: $0.code, name: $0.name) }
    }
}

struct MirasCourseQuery: EntityStringQuery {
    func entities(for identifiers: [String]) async throws -> [MirasCourseEntity] {
        let all = MirasCourseEntity.all()
        return identifiers.compactMap { id in all.first { $0.id == id } }
    }
    func entities(matching string: String) async throws -> [MirasCourseEntity] {
        let q = string.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return MirasCourseEntity.all() }
        return MirasCourseEntity.all().filter { $0.name.localizedCaseInsensitiveContains(q) || $0.id.localizedCaseInsensitiveContains(q) }
    }
    func suggestedEntities() async throws -> [MirasCourseEntity] { MirasCourseEntity.all() }
}

struct OpenMirasCourseIntent: AppIntent {
    static let title: LocalizedStringResource = "افتح مقرراً في مِراس"
    static let description: IntentDescription? = IntentDescription("يفتح قائمة مقرراتك في مِراس.")
    static let openAppWhenRun = true
    /// iOS 26+: the declaration the system reads (`openAppWhenRun` above serves iOS 16–25).
    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    /// Optional: a Shortcuts tile with no course opens the course list itself.
    @Parameter(title: "المقرر")
    var course: MirasCourseEntity?

    static var parameterSummary: some ParameterSummary { Summary("افتح \(\.$course)") }

    init() {}
    init(course: MirasCourseEntity) { self.course = course }

    func perform() async throws -> some IntentResult {
        let code = course?.id
        await MainActor.run {
            guard let role = MirasNative.shared.info?.role ?? MirasIntentsSupport.role(of: MirasIntentsSupport.briefing()) else {
                _ = MirasCompanion.shared.open(destination: "overview"); return
            }
            guard let code else { MirasCompanion.shared.open(screen: .courses); return }
            _ = MirasCompanion.shared.open(destination: MirasShortcutScreen.courseDestination(code: code, role: role))
        }
        return .result()
    }
}

// MARK: Upcoming exams and projects (the person's own; title, course code and times only)

struct MirasActivityEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "نشاط قادم"
    static let defaultQuery = MirasActivityQuery()

    let id: String          // «exam:<id>» / «project:<id>», as the server names it
    let kind: String
    let title: String
    let course: String

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(title)", subtitle: course.isEmpty ? nil : "\(course)",
                              image: .init(systemName: kind == "project" ? "paperplane" : "checklist"))
    }

    static func all(now: Date = Date()) -> [MirasActivityEntity] {
        MirasNext.upcoming(MirasIntentsSupport.briefing(), at: now)
            .map { MirasActivityEntity(id: $0.id, kind: $0.kind, title: $0.title, course: $0.course) }
    }
}

struct MirasActivityQuery: EntityQuery {
    func entities(for identifiers: [String]) async throws -> [MirasActivityEntity] {
        let all = MirasActivityEntity.all()
        return identifiers.compactMap { id in all.first { $0.id == id } }
    }
    func suggestedEntities() async throws -> [MirasActivityEntity] { MirasActivityEntity.all() }
}

struct OpenMirasActivityIntent: AppIntent {
    static let title: LocalizedStringResource = "افتح اختباراً أو مشروعاً"
    static let description: IntentDescription? = IntentDescription("يفتح شاشة الاختبارات أو المشاريع في مِراس. لا يبدأ الاختبار بنفسه.")
    static let openAppWhenRun = true
    /// iOS 26+: the declaration the system reads (`openAppWhenRun` above serves iOS 16–25).
    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    /// Optional: a Shortcuts tile with no activity opens the nearest one ahead (or the exams screen).
    @Parameter(title: "النشاط")
    var activity: MirasActivityEntity?

    static var parameterSummary: some ParameterSummary { Summary("افتح \(\.$activity)") }

    init() {}

    func perform() async throws -> some IntentResult {
        guard let chosen = activity ?? MirasActivityEntity.all().first else {
            await MainActor.run { MirasCompanion.shared.open(screen: .exams) }
            return .result()
        }
        let item = MirasBriefing.Item(id: chosen.id, kind: chosen.kind, title: chosen.title, course: chosen.course, start: nil, end: nil, detail: "")
        await MainActor.run {
            let role = MirasNative.shared.info?.role ?? MirasIntentsSupport.role(of: MirasIntentsSupport.briefing()) ?? .student
            _ = MirasCompanion.shared.open(destination: MirasNext.destination(for: item, role: role) + "#" + item.id)
        }
        return .result()
    }
}

// MARK: «امتحاني القادم» (signature): a silent card, no speech, no app launch

struct MirasNextExamIntent: AppIntent {
    static let title: LocalizedStringResource = "امتحاني القادم"
    static let description: IntentDescription? = IntentDescription("يعرض موعد امتحانك القادم في مِراس والعدّ التنازلي له، دون أن يفتح التطبيق.")
    /// The card names the exam: only after the device is unlocked.
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    init() {}

    func perform() async throws -> some IntentResult & ShowsSnippetView {
        let now = Date()
        let b = MirasIntentsSupport.briefing()
        let next = MirasNext.exam(b, at: now)
        return .result(view: MirasNextExamCard(item: next?.item, running: next?.running ?? false, signedIn: b != nil, now: now))
    }
}

/// The snippet: the Miras field, the exam's title and course, and a live countdown ring.
struct MirasNextExamCard: View {
    let item: MirasBriefing.Item?
    let running: Bool
    let signedIn: Bool
    let now: Date

    var body: some View {
        HStack(spacing: 16) {
            ring
            VStack(alignment: .leading, spacing: 4) {
                Text(item == nil ? "امتحاني القادم" : (running ? "يجري الآن" : "امتحانك القادم"))
                    .font(.caption.weight(.semibold)).foregroundStyle(MirasPalette.violet)
                if let item {
                    Text(item.title).font(.headline).foregroundStyle(.white).lineLimit(2)
                    if !item.course.isEmpty { Text(item.course).font(.subheadline).foregroundStyle(.white.opacity(0.8)) }
                    if let t = MirasNext.target(item, at: now) {
                        Text("\(running ? "ينتهي" : "يبدأ") \(t, style: .relative)")
                            .font(.caption.monospacedDigit()).foregroundStyle(MirasPalette.amber)
                    }
                } else {
                    Text(signedIn ? "لا امتحان قادم الآن" : "افتح مِراس وسجّل دخولك أولاً")
                        .font(.headline).foregroundStyle(.white)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(16)
        .background(MirasPalette.field, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .environment(\.layoutDirection, .rightToLeft)
        .environment(\.locale, Locale(identifier: "ar-u-nu-latn"))
    }

    private var ring: some View {
        ZStack {
            Circle().stroke(.white.opacity(0.15), lineWidth: 6)
            Circle().trim(from: 0, to: item.map { MirasNext.progress($0, at: now) } ?? 0)
                .stroke(MirasPalette.amber, style: StrokeStyle(lineWidth: 6, lineCap: .round))
                .rotationEffect(.degrees(-90))
            Image(systemName: item == nil ? "checkmark" : "hourglass").font(.title3.weight(.semibold)).foregroundStyle(.white)
        }
        .frame(width: 58, height: 58)
        .accessibilityHidden(true)
    }
}

// MARK: Shortcuts
//
// The phrases here are the development-language (English) keys; their Arabic forms live in
// ar.lproj/AppShortcuts.strings (keys must match these exactly, `${param}` included).

struct MirasAppShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: MirasNextExamIntent(), phrases: [
            "My next exam in \(.applicationName)",
            "When is my next exam in \(.applicationName)",
        ], shortTitle: "امتحاني القادم", systemImageName: "hourglass")
        AppShortcut(intent: OpenMirasScreenIntent(), phrases: [
            "Open \(\.$screen) in \(.applicationName)",
            "Show \(\.$screen) in \(.applicationName)",
            "Open \(.applicationName)",
        ], shortTitle: "افتح شاشة", systemImageName: "square.grid.2x2")
        AppShortcut(intent: OpenMirasCourseIntent(), phrases: [
            "Open course \(\.$course) in \(.applicationName)",
            "My courses in \(.applicationName)",
        ], shortTitle: "مقرراتي", systemImageName: "book.closed")
        AppShortcut(intent: OpenMirasActivityIntent(), phrases: [
            "Open activity \(\.$activity) in \(.applicationName)",
            "My exams and projects in \(.applicationName)",
        ], shortTitle: "اختباراتي ومشاريعي", systemImageName: "checklist")
    }
    static let shortcutTileColor: ShortcutTileColor = .purple
}
