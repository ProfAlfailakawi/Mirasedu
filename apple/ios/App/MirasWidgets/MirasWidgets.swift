import WidgetKit
import SwiftUI
import AppIntents
#if canImport(ActivityKit)
import ActivityKit
#endif

@main
struct MirasWidgetsBundle: WidgetBundle {
    var body: some Widget {
        if #available(iOS 17.0, *) { MirasQuickAccessWidget() }
        MirasNextWidget()
        MirasExamWidget()
        if #available(iOS 17.0, *) { MirasCourseWidget() }
        if #available(iOS 16.2, *) { MirasLiveActivity(); MirasUploadActivity() }
        if #available(iOS 18.0, *) { MirasExamControlWidget() }
    }
}

// MARK: - Timeline

struct MirasEntry: TimelineEntry {
    let date: Date
    let state: MirasGlanceState
    var chosen: String? = nil
    var page = 0
    var relevance: TimelineEntryRelevance? {
        guard case .reading(let g, let age, _) = state, age == .fresh else { return nil }
        if let exam = g.exams(at: date).first, (exam.target(at: date) ?? .distantFuture).timeIntervalSince(date) < 3600 || exam.running(at: date) {
            return TimelineEntryRelevance(score: 80)
        }
        if !g.teacher, let work = g.works(at: date).first, (work.target(at: date) ?? .distantFuture).timeIntervalSince(date) < 6 * 3600 {
            return TimelineEntryRelevance(score: 50)
        }
        return nil
    }
    var teacher: Bool { state.teacher }
}

/// One source for every widget: the server's reading (renewed here), or what the app last stored.
enum MirasTimeline {
    static func current() -> (reading: MirasGlance, checkedAt: Date)? {
        MirasGlance.current(saved: GlanceSource<MirasGlance>.miras.saved, briefing: MirasShared.readBriefing())
    }

    static func entry(now: Date = Date(), preview: Bool = false, chosen: String? = nil) -> MirasEntry {
        var found = current()
        if found == nil, preview { found = (sample, now) }
        return MirasEntry(date: now, state: .of(found, now: now), chosen: chosen, page: MirasExamPage.current)
    }

    static func timeline(chosen: String? = nil) async -> Timeline<MirasEntry> {
        let answer = await GlanceSource<MirasGlance>.miras.renew()
        let now = Date(), found = current()
        let dates = GlanceSchedule.dates(now: now, updatedAt: found?.checkedAt, limits: MirasGlance.limits,
                                         moments: found?.reading.moments(after: now) ?? [])
        let entries = dates.map { MirasEntry(date: $0, state: .of(found, now: $0), chosen: chosen, page: MirasExamPage.current) }
        return Timeline(entries: entries, policy: .after(GlanceSchedule.reload(now: now, active: found?.reading.busy(at: now) ?? false, failed: answer == .failed)))
    }

    static var sample: MirasGlance {
        let hour = (Date().timeIntervalSince1970 / 3600).rounded(.down) * 3600
        func at(_ h: Double) -> Date { Date(timeIntervalSince1970: hour + h * 3600) }
        return MirasGlance(role: "student", items: [
            .init(id: "exam:x", kind: "exam", course: "ET101", end: at(51), start: at(50)),
            .init(id: "project:y", kind: "project", course: "ET205", end: at(98)),
        ], courses: [.init(code: "ET101", name: "مقرر تجريبي"), .init(code: "ET205", name: "مشروع تجريبي")])
    }
}

struct MirasProvider: TimelineProvider {
    func placeholder(in context: Context) -> MirasEntry { MirasTimeline.entry(preview: true) }
    func getSnapshot(in context: Context, completion: @escaping (MirasEntry) -> Void) {
        completion(MirasTimeline.entry(preview: context.isPreview))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<MirasEntry>) -> Void) {
        Task { completion(await MirasTimeline.timeline()) }
    }
}

// iOS 26 and later: the system hands the widgets their own push token; the next reading carries it to the server.
#if compiler(>=6.2)
@available(iOS 26.0, *)
struct MirasWidgetPush: WidgetPushHandler {
    func pushTokenDidChange(_ pushInfo: WidgetPushInfo, widgets: [WidgetInfo]) {
        // Like GlancePush.changed, through `renew` so a refused key takes the old reading with it.
        let source = GlanceSource<MirasGlance>.miras
        source.vault.set(.push, text: pushInfo.token.map { String(format: "%02x", $0) }.joined())
        Task { _ = await source.renew() }
    }
}
#endif

extension WidgetConfiguration {
    func mirasPush() -> some WidgetConfiguration {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) { return pushHandler(MirasWidgetPush.self) }
        #endif
        return self
    }
    /// The faces pad themselves (the bookmark hangs from the very top).
    func noContentMargins() -> some WidgetConfiguration {
        if #available(iOS 17.0, *) { return self.contentMarginsDisabled() } else { return self }
    }
}

/// The Home Screen's light or dark, and whether the system has taken the colours away (tinted, clear, StandBy at night).
struct MirasInked<Content: View>: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.widgetFamily) private var family
    @ViewBuilder let content: (MirasInk, WidgetFamily) -> Content
    var body: some View {
        MirasModeReader(dark: scheme == .dark) { ink in
            content(ink, family)
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, Locale(identifier: "ar-u-nu-latn"))
                .fieldBackground(family, ink)
        }
    }
}

private struct MirasModeReader<Content: View>: View {
    @Environment(\.widgetRenderingMode) private var mode
    let dark: Bool
    let content: (MirasInk) -> Content
    var body: some View { content(MirasInk(dark: dark, plain: mode != .fullColor)) }
}

private extension View {
    /// iOS 17+: containerBackground for every family (clear on the Lock Screen). iOS 16: the page behind Home Screen sizes only.
    @ViewBuilder func fieldBackground(_ family: WidgetFamily, _ ink: MirasInk) -> some View {
        let isAccessory = family == .accessoryRectangular || family == .accessoryInline || family == .accessoryCircular
        if #available(iOS 17.0, *) {
            if isAccessory { self.containerBackground(for: .widget) { Color.clear } }
            else { self.containerBackground(for: .widget) { MirasPaper(ink: ink) } }
        } else {
            if isAccessory { self } else { self.background(MirasPaper(ink: ink)) }
        }
    }
}

// MARK: - «ما التالي عليّ؟»

struct MirasNextWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MirasNext", provider: MirasProvider()) { entry in
            MirasNextView(entry: entry)
                .widgetURL(MirasLink.url(entry.teacher ? "submissions" : "projects"))
        }
        .configurationDisplayName("ما التالي عليّ؟")
        .description("أقرب تسليم، أو كم ينتظر التصحيح.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline, .accessoryCircular])
        .accountCarPlayPolicy()
        .noContentMargins()
        .mirasPush()
    }
}

struct MirasNextView: View {
    let entry: MirasEntry

    var body: some View {
        MirasInked { ink, family in
            switch family {
            // Lock Screen sizes name no course and are redacted while the phone is locked.
            case .accessoryInline: inline.privacySensitive()
            case .accessoryCircular: circular.privacySensitive()
            case .accessoryRectangular: rectangular.privacySensitive()
            default:
                MirasNextFace(state: entry.state, now: entry.date, wide: family == .systemMedium, ink: ink)
            }
        }
    }

    private var current: MirasGlance? { entry.state.old ? nil : entry.state.shown }
    private var quiet: String {
        switch entry.state {
        case .signedOut: return "افتح مِراس"
        case .reading(_, .fresh, _): return "مِراس"
        default: return "قراءة قديمة"
        }
    }

    @ViewBuilder private var inline: some View {
        if let g = current, g.teacher { Label("\(g.waiting) بانتظار التصحيح", systemImage: "tray.full") }
        else if let g = current, let w = g.works(at: entry.date).first { Label("\(MirasGlanceWords.heading(w, at: entry.date)) \(MirasGlanceWords.when(w.mark))", systemImage: "paperplane") }
        else if current != nil { Label("لا تسليم عليك", systemImage: "checkmark") }
        else { Text(quiet) }
    }

    private var circular: some View {
        ZStack {
            AccessoryWidgetBackground()
            if let g = current, g.teacher {
                VStack(spacing: 0) { Text("\(g.waiting)").font(.title3.weight(.bold).monospacedDigit()); Image(systemName: "tray.full").font(.caption2) }
                    .accessibilityElement(children: .ignore).accessibilityLabel("\(g.waiting) بانتظار التصحيح")
            } else if let g = current {
                let n = g.week(from: entry.date).reduce(0) { $0 + $1.works }
                VStack(spacing: 0) { Text("\(n)").font(.title3.weight(.bold).monospacedDigit()); Image(systemName: "paperplane").font(.caption2) }
                    .accessibilityElement(children: .ignore).accessibilityLabel("\(MirasGlanceWords.works(n)) هذا الأسبوع")
            } else {
                Image(systemName: "book.closed").font(.title3).accessibilityLabel(quiet)
            }
        }
    }

    private var rectangular: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let g = current, g.teacher {
                Text("بانتظار التصحيح").font(.caption2.weight(.semibold))
                Text("\(g.waiting)").font(.title2.weight(.bold).monospacedDigit())
            } else if let g = current, let w = g.works(at: entry.date).first {
                Text(MirasGlanceWords.heading(w, at: entry.date)).font(.headline).lineLimit(1)
                MirasCountdown(item: w, now: entry.date, ink: MirasInk(dark: true, plain: true), size: 12)
            } else {
                Text(current != nil ? "لا تسليم عليك" : quiet).font(.headline).lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Live Activity

#if canImport(ActivityKit)
/// The card, from a face (MirasLiveFace.swift): the words, the zones and the counts are decided there and tested there; the
/// views are MirasLiveFaceView.swift. The card names the KIND and numbers only: never an exam or project title, a course, a
/// name or a grade.
@available(iOS 16.2, *)
struct MirasLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: MirasLiveAttributes.self) { context in
            MirasLiveBody(state: context.state, role: context.attributes.role, stale: context.isStale)
                .widgetURL(MirasLink.url(context.attributes.role == "teacher" ? "home" : "quizzes"))
        } dynamicIsland: { context in
            let s = context.state
            let face = MirasLiveFace.make(state: s, now: Date(), stale: context.isStale)
            let home = MirasLink.url(context.attributes.role == "teacher" ? "home" : "quizzes")
            // Phase 10: the hand-in moment and a season's touch, decided in MirasLiveLook.swift. The expanded island plays its own
            // moment (slot "expanded"); the compact and minimal islands never celebrate and never carry a season.
            let look = MirasShared.readLook()
            let celebration = MirasLiveLookPolicy.celebration(state: s, look: look, slot: "expanded", stale: context.isStale)
            let season = LiveSeasonVisual.of(MirasLiveLookPolicy.season(state: s, look: look, now: Date()))
            return DynamicIsland {
                // Every region opens the role's screen.
                DynamicIslandExpandedRegion(.leading) {
                    LiveRenderStyleReader {
                        Link(destination: home) { MirasLiveCompactLeading(face: face, season: season).font(.title3).liveDirection(english: !s.arabic) }
                            .liveCelebration(celebration, store: MirasLiveLookPolicy.celebrationStore)
                    }
                    .accessibilityLabel(face.title)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    LiveRenderStyleReader {
                        Link(destination: home) {
                            MirasLiveHero(face: face, now: nil, size: 22).liveNumeric().liveTypeCap().liveDirection(english: !s.arabic)
                        }
                    }
                    .accessibilityLabel(face.spoken())
                }
                DynamicIslandExpandedRegion(.center) {
                    LiveRenderStyleReader {
                        Link(destination: home) {
                            VStack(spacing: 2) {
                                Text(face.title).font(.headline).lineLimit(1)
                                if let chip = face.chip { MirasLiveChipView(text: chip, arabic: s.arabic) }
                            }
                            .liveTypeCap().liveDirection(english: !s.arabic)
                        }
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    LiveRenderStyleReader {
                        VStack(spacing: 6) {
                            MirasLiveBar(face: face, now: nil)
                            MirasLiveButtons(role: context.attributes.role, arabic: s.arabic, showHide: face.showHide)
                        }
                        .liveTypeCap().liveDirection(english: !s.arabic)
                    }
                }
            } compactLeading: {
                LiveRenderStyleReader { MirasLiveCompactLeading(face: face) }
            } compactTrailing: {
                LiveRenderStyleReader { MirasLiveCompactTrailing(face: face).liveNumeric() }
            } minimal: {
                LiveRenderStyleReader { MirasLiveMinimalView(face: face) }
            }
            .keylineTint(MirasPalette.violet)
            .widgetURL(home)
        }
        .liveSmallFamily()
    }
}

/// The Lock Screen card and, on iOS 18, its designed small version (Apple Watch Smart Stack, CarPlay).
@available(iOS 16.2, *)
private struct MirasLiveBody: View {
    let state: MirasLiveCardState
    let role: String
    let stale: Bool
    @Environment(\.isLuminanceReduced) private var reduced

    var body: some View {
        let face = MirasLiveFace.make(state: state, now: Date(), stale: stale)
        // Phase 10: the hand-in moment (Lock Screen slot) and a season's touch. Both are visual only and decided in MirasLiveLook.swift:
        // never on a running exam, a count or an integrity card, never for old news, once per hand-in.
        let look = MirasShared.readLook()
        let celebration = MirasLiveLookPolicy.celebration(state: state, look: look, slot: "lock", stale: stale)
        let season = LiveSeasonVisual.of(MirasLiveLookPolicy.season(state: state, look: look, now: Date()))
        LiveRenderStyleReader {
            LiveFamily(
                small: { MirasLiveFaceView(face: face, surface: .small, season: season) },
                full: {
                    MirasLiveFaceView(face: face, surface: reduced ? .alwaysOn : .lockScreen, season: season) {
                        MirasLiveButtons(role: role, arabic: state.arabic, showHide: face.showHide)
                    }
                    .background(LiveDim.background(MirasPalette.deep, reduced))
                    .activityBackgroundTint(LiveDim.background(MirasPalette.deep, reduced))
                    .liveCelebration(celebration, store: MirasLiveLookPolicy.celebrationStore)
                })
                .liveTypeCap()
                .liveDirection(english: !state.arabic)
        }
    }
}

/// iOS 17+: «افتح» (the role's screen) and «إخفاء» (this moment only; the next one shows). Nothing else: no button reaches a
/// payment, and none changes an exam, a project, a submission or a grade.
@available(iOS 16.2, *)
private struct MirasLiveButtons: View {
    let role: String
    let arabic: Bool
    let showHide: Bool
    var body: some View {
        if #available(iOS 17.0, *) {
            HStack(spacing: 8) {
                Link(destination: MirasLink.url(role == "teacher" ? "home" : "quizzes")) {
                    Label(MirasLiveFace.Words.open(arabic), systemImage: "arrow.up.forward.app").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent).tint(MirasPalette.violet)
                if showHide {
                    Button(intent: HideMirasLiveActivityIntent()) {
                        Label(MirasLiveFace.Words.hide(arabic), systemImage: "eye.slash").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered).tint(.white)
                }
            }
            .font(.caption.weight(.semibold))
            .labelStyle(.titleAndIcon)
        }
    }
}
#endif

#if canImport(ActivityKit)
@available(iOS 16.2, *)
private struct MirasUploadActivity: Widget {
    private var arabic: Bool { Locale.preferredLanguages.first?.hasPrefix("en") != true }
    private func label(_ phase: String, stale: Bool) -> String {
        if stale { return arabic ? "افتح التطبيق للتحديث" : "Open to refresh" }
        if phase == "securing" { return arabic ? "جارٍ تأكيد الملف" : "Confirming file" }
        return arabic ? "جارٍ رفع الملف" : "Uploading file"
    }
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: MirasUploadAttributes.self) { context in
            let s = context.state
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Image(systemName: "arrow.up.doc")
                    Text(label(s.phase, stale: context.isStale)).font(.headline)
                    Spacer()
                    if !context.isStale && s.phase == "uploading" {
                        Text("\(s.percent)%").font(.title3.monospacedDigit())
                    }
                }
                if !context.isStale && s.phase == "uploading" {
                    ProgressView(value: Double(s.percent), total: 100).tint(MirasPalette.violet)
                }
            }
            .foregroundStyle(.white).padding()
            .environment(\.layoutDirection, arabic ? .rightToLeft : .leftToRight)
            .activityBackgroundTint(MirasPalette.deep)
            .widgetURL(MirasLink.url("projects"))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Image(systemName: "arrow.up.doc") }
                DynamicIslandExpandedRegion(.trailing) {
                    if !context.isStale && context.state.phase == "uploading" {
                        Text("\(context.state.percent)%").monospacedDigit()
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack {
                        Text(label(context.state.phase, stale: context.isStale)).font(.headline)
                        if !context.isStale && context.state.phase == "uploading" {
                            ProgressView(value: Double(context.state.percent), total: 100).tint(MirasPalette.violet)
                        }
                    }
                }
            } compactLeading: {
                Image(systemName: "arrow.up.doc")
            } compactTrailing: {
                if !context.isStale && context.state.phase == "uploading" {
                    Text("\(context.state.percent)%").monospacedDigit()
                } else { Image(systemName: "ellipsis") }
            } minimal: {
                Image(systemName: "arrow.up.doc")
            }
            .widgetURL(MirasLink.url("projects"))
        }
    }
}
#endif


// MARK: - «كيف أسبوعي؟» (the kind stays, so a widget already on a Home Screen stays too)

@available(iOS 17.0, *)
struct MirasQuickAccessWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MirasQuickAccess", provider: MirasProvider()) { entry in
            MirasWeekView(entry: entry).widgetURL(MirasLink.url(entry.teacher ? "home" : "quizzes"))
        }
        .configurationDisplayName("أسبوعي")
        .description("سبعة أيام وعليها الاختبارات والتسليمات.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
        .accountCarPlayPolicy()
        .noContentMargins()
        .mirasPush()
    }
}

@available(iOS 17.0, *)
struct MirasWeekView: View {
    let entry: MirasEntry
    var body: some View {
        MirasInked { ink, family in
            MirasWeekFace(state: entry.state, now: entry.date,
                          size: family == .systemLarge ? .large : family == .systemMedium ? .medium : .small, ink: ink) {
                HStack(spacing: 8) {
                    pill("الاختبارات", "pencil.and.list.clipboard", entry.teacher ? "home" : "quizzes", ink)
                    pill(entry.teacher ? "التسليمات" : "المشروعات", "paperplane", entry.teacher ? "submissions" : "projects", ink)
                }
            }
        }
    }
    private func pill(_ words: String, _ symbol: String, _ to: String, _ ink: MirasInk) -> some View {
        Link(destination: MirasLink.url(to)) {
            Label(words, systemImage: symbol).font(.caption.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.8)
                .foregroundStyle(ink.brand).frame(maxWidth: .infinity).padding(.vertical, 8)
                .background(Capsule().strokeBorder(ink.brand.opacity(0.5), lineWidth: 1))
        }
    }
}

// MARK: - «مقرر محدد»

@available(iOS 17.0, *)
struct MirasCourseChoice: AppEntity {
    var id: String
    var name: String
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "مقرر"
    static let defaultQuery = MirasCourseChoiceQuery()
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
    static let automatic = MirasCourseChoice(id: MirasGlance.automatic, name: "تلقائي (الأقرب)")
}

@available(iOS 17.0, *)
struct MirasCourseChoiceQuery: EntityQuery {
    private func all() -> [MirasCourseChoice] {
        [.automatic] + (MirasTimeline.current()?.reading.courses ?? []).map { MirasCourseChoice(id: $0.code, name: $0.name) }
    }
    /// A saved choice stays chosen even when its course is gone: the widget then says so and shows the automatic one.
    func entities(for identifiers: [String]) async throws -> [MirasCourseChoice] {
        let known = all()
        return identifiers.map { id in known.first { $0.id == id } ?? MirasCourseChoice(id: id, name: id) }
    }
    func suggestedEntities() async throws -> [MirasCourseChoice] { all() }
    func defaultResult() async -> MirasCourseChoice? { .automatic }
}

@available(iOS 17.0, *)
struct MirasCourseIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "اختر المقرر"
    @Parameter(title: "المقرر") var course: MirasCourseChoice?
}

@available(iOS 17.0, *)
struct MirasCourseProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> MirasEntry { MirasTimeline.entry(preview: true) }
    func snapshot(for configuration: MirasCourseIntent, in context: Context) async -> MirasEntry {
        MirasTimeline.entry(preview: context.isPreview, chosen: configuration.course?.id)
    }
    func timeline(for configuration: MirasCourseIntent, in context: Context) async -> Timeline<MirasEntry> {
        await MirasTimeline.timeline(chosen: configuration.course?.id)
    }
}

@available(iOS 17.0, *)
struct MirasCourseWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "MirasCourse", intent: MirasCourseIntent.self, provider: MirasCourseProvider()) { entry in
            MirasCourseView(entry: entry).widgetURL(MirasLink.url(entry.teacher ? "home" : "quizzes"))
        }
        .configurationDisplayName("مقرر محدد")
        .description("الموعد القادم في مقرر تختاره.")
        // Medium only: a small widget also goes to CarPlay and StandBy, and this one carries a course name.
        .supportedFamilies([.systemMedium])
        .accountCarPlayPolicy()
        .noContentMargins()
        .mirasPush()
    }
}

@available(iOS 17.0, *)
struct MirasCourseView: View {
    let entry: MirasEntry
    var body: some View {
        MirasInked { ink, _ in MirasCourseFace(state: entry.state, now: entry.date, chosen: entry.chosen, ink: ink) }
    }
}

/// CarPlay displays small widgets in a shared vehicle. Keep account-specific screens disfavored there.
extension WidgetConfiguration {
    func accountCarPlayPolicy() -> some WidgetConfiguration {
        if #available(iOS 17.0, *) {
            return disfavoredLocations(carPlayAccountLocations, for: [.systemSmall])
        }
        return self
    }
}

@available(iOS 17.0, *)
private var carPlayAccountLocations: [WidgetLocation] {
    if #available(iOS 26.0, *) { return [.carPlay] }
    return []
}
