import WidgetKit
import SwiftUI
#if canImport(ActivityKit)
import ActivityKit
#endif

@main
struct MirasWidgetsBundle: WidgetBundle {
    var body: some Widget {
        if #available(iOS 17.0, *) { MirasQuickAccessWidget() }
        MirasNextWidget()
        MirasExamWidget()
        if #available(iOS 16.2, *) { MirasLiveActivity(); MirasUploadActivity() }
        if #available(iOS 18.0, *) { MirasExamControlWidget() }
    }
}

// MARK: - Timeline

struct MirasEntry: TimelineEntry {
    let date: Date
    let briefing: MirasBriefing?
}

struct MirasProvider: TimelineProvider {
    func placeholder(in context: Context) -> MirasEntry { MirasEntry(date: Date(), briefing: Self.sample) }
    func getSnapshot(in context: Context, completion: @escaping (MirasEntry) -> Void) {
        completion(MirasEntry(date: Date(), briefing: MirasShared.readBriefing() ?? (context.isPreview ? Self.sample : nil)))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<MirasEntry>) -> Void) {
        let now = Date()
        let stored = MirasShared.readBriefing()
        // A new entry at every start and end, so «التالي» moves on by itself.
        var dates = [now]
        if let stored { dates += Set(stored.items.flatMap { [$0.start, $0.end].compactMap { $0 } }).filter { $0 > now }.sorted().prefix(30) }
        completion(Timeline(entries: dates.map { MirasEntry(date: $0, briefing: stored) }, policy: .after(now.addingTimeInterval(3 * 3600))))
    }

    static let sample = MirasBriefing(
        account: "", role: "student", name: "", updatedAt: Date(),
        items: [.init(id: "x", kind: "exam", title: "اختبار قصير", course: "ET101", start: Date().addingTimeInterval(1800), end: Date().addingTimeInterval(5400), detail: "يبدأ قريباً")],
        primaryCount: 2, primaryLabel: "تنبيهات جديدة", secondaryCount: 1, secondaryLabel: "بانتظار الدرجة")
}

// MARK: - Widget

struct MirasNextWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MirasNext", provider: MirasProvider()) { entry in
            MirasNextView(entry: entry)
                .widgetURL(MirasLink.url(entry.briefing?.role == "teacher" ? "home" : "quizzes"))
        }
        .configurationDisplayName("مِراس")
        .description("النشاط التالي وما ينتظرك.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline, .accessoryCircular])
        .accountCarPlayPolicy()
        .noContentMargins()
    }
}

private extension WidgetConfiguration {
    /// الواجهات تضع حشوتها بنفسها (14)، فنلغي هوامش iOS 17 كي لا تتضاعف.
    func noContentMargins() -> some WidgetConfiguration {
        if #available(iOS 17.0, *) { return self.contentMarginsDisabled() } else { return self }
    }
}

private extension View {
    /// iOS 17+: خلفية الودجت عبر containerBackground (المطلوبة وإلا تظهر «Please adopt containerBackground API»).
    /// أحجام شاشة القفل تأخذ خلفية شفافة (النظام يرسم الخلفية). iOS 16: خلفية عادية للأحجام الرئيسية فقط.
    @ViewBuilder func fieldBackground(_ family: WidgetFamily) -> some View {
        let isAccessory = family == .accessoryRectangular || family == .accessoryInline || family == .accessoryCircular
        if #available(iOS 17.0, *) {
            if isAccessory { self.containerBackground(for: .widget) { Color.clear } }
            else { self.containerBackground(for: .widget) { MirasPalette.field } }
        } else {
            if isAccessory { self } else { self.background(MirasPalette.field) }
        }
    }
}

struct MirasNextView: View {
    let entry: MirasEntry
    @Environment(\.widgetFamily) private var family

    private var focus: (item: MirasBriefing.Item, running: Bool)? { entry.briefing?.focus(at: entry.date) }

    var body: some View {
        Group {
            switch family {
            // Lock-screen sizes can be read without unlocking: names and counts are redacted until the device is unlocked.
            case .accessoryInline: inline.privacySensitive()
            case .accessoryCircular: circular.privacySensitive()
            case .accessoryRectangular: rectangular.privacySensitive()
            case .systemMedium: medium
            default: small
            }
        }
        .environment(\.layoutDirection, .rightToLeft)
        .fieldBackground(family)
    }

    private var signedOut: some View {
        Text("افتح مِراس").font(.footnote.weight(.semibold)).foregroundStyle(.white)
    }

    private var inline: some View {
        if let f = focus { Text("\(f.running ? "الآن" : "التالي"): \(f.item.title)") }
        else if let b = entry.briefing { Text("\(b.primaryCount) \(b.primaryLabel)") }
        else { Text("مِراس") }
    }

    private var circular: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 0) {
                Text("\(entry.briefing?.primaryCount ?? 0)").font(.title3.weight(.bold).monospacedDigit())
                Image(systemName: entry.briefing?.role == "teacher" ? "tray.full" : "bell").font(.caption2)
            }
        }
    }

    private var rectangular: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let f = focus {
                Text(f.running ? "الآن" : "التالي").font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                Text(f.item.title).font(.headline).lineLimit(1)
                if let end = f.item.end, f.running { Text(timerInterval: entry.date...max(end, entry.date.addingTimeInterval(1)), countsDown: true).font(.caption.monospacedDigit()) }
                else if let start = f.item.start { Text(start, style: .relative).font(.caption) }
            } else if let b = entry.briefing {
                Text(b.primaryLabel).font(.caption2).foregroundStyle(.secondary)
                Text("\(b.primaryCount)").font(.title2.weight(.bold).monospacedDigit())
            } else { Text("مِراس").font(.headline) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var small: some View {
        VStack(alignment: .leading, spacing: 6) {
            Label("مِراس", systemImage: "graduationcap").font(.caption.weight(.semibold)).foregroundStyle(MirasPalette.violet)
            Spacer(minLength: 0)
            if let f = focus {
                Text(f.running ? "الآن" : "التالي").font(.caption).foregroundStyle(.white.opacity(0.7))
                Text(f.item.title).font(.headline).foregroundStyle(.white).lineLimit(2).privacySensitive()
                if let start = f.item.start, !f.running { Text(start, style: .relative).font(.caption).foregroundStyle(.white.opacity(0.8)) }
                else if let end = f.item.end { Text("حتى \(end, style: .time)").font(.caption).foregroundStyle(.white.opacity(0.8)) }
            } else if entry.briefing != nil {
                Text("لا نشاط قريب").font(.headline).foregroundStyle(.white)
            } else { signedOut }
            if let b = entry.briefing, b.primaryCount > 0 {
                Text("\(b.primaryCount) \(b.primaryLabel)").font(.caption2.weight(.semibold)).foregroundStyle(MirasPalette.amber).lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).padding(14)
    }

    private var medium: some View {
        HStack(alignment: .top, spacing: 14) {
            VStack(alignment: .leading, spacing: 6) {
                Label("مِراس", systemImage: "graduationcap").font(.caption.weight(.semibold)).foregroundStyle(MirasPalette.violet)
                Spacer(minLength: 0)
                if let f = focus {
                    Text(f.running ? "الآن" : "التالي").font(.caption).foregroundStyle(.white.opacity(0.7))
                    Text(f.item.title).font(.title3.weight(.bold)).foregroundStyle(.white).lineLimit(2).privacySensitive()
                    Text([f.item.course, f.item.detail].filter { !$0.isEmpty }.joined(separator: " · ")).font(.caption).foregroundStyle(.white.opacity(0.8)).lineLimit(1).privacySensitive()
                } else if entry.briefing != nil { Text("لا نشاط قريب").font(.title3.weight(.bold)).foregroundStyle(.white) }
                else { signedOut }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let b = entry.briefing {
                VStack(alignment: .leading, spacing: 10) {
                    stat(b.primaryCount, b.primaryLabel)
                    stat(b.secondaryCount, b.secondaryLabel)
                }
                .frame(width: 112, alignment: .leading)
            }
        }
        .padding(14)
    }

    private func stat(_ n: Int, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text("\(n)").font(.title2.weight(.bold).monospacedDigit()).foregroundStyle(n > 0 ? MirasPalette.amber : .white)
            Text(label).font(.caption2).foregroundStyle(.white.opacity(0.75)).lineLimit(2)
        }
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


// Home Screen reading of the app's existing, role-scoped briefing.
@available(iOS 17.0, *)
struct MirasQuickAccessWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MirasQuickAccess", provider: MirasProvider()) { entry in
            QuickPanel(title: "مِراس", tint: Color(red: 0.1255, green: 0.3373, blue: 0.4627),
                first: ("الاختبارات", "calendar", MirasLink.url("quizzes")),
                second: ("المشروعات", "folder", MirasLink.url("projects")), reading: reading(entry), symbol: "book.closed")
        }
        .configurationDisplayName("مِراس · نظرة موجزة")
        .description("نظرة على المعلومات المتاحة في التطبيق.")
        .supportedFamilies([.systemMedium, .systemLarge])
        .accountCarPlayPolicy()
    }

    private func reading(_ entry: MirasEntry) -> QuickReading? {
        guard let b = entry.briefing, !b.account.isEmpty else { return nil }
        return QuickReading(headline: b.items.first?.title ?? (b.role == "student" ? "جدولي" : "لوحة المعلم"),
            detail: b.items.first?.course ?? "", metrics: [(b.primaryLabel, b.primaryCount), (b.secondaryLabel, b.secondaryCount)],
            url: MirasLink.url(b.role == "student" ? (b.items.first?.kind == "project" ? "projects" : "quizzes") : "submissions"), date: b.updatedAt)
    }
}

@available(iOS 17.0, *)
private struct QuickReading {
    var headline: String
    var detail: String
    var metrics: [(String, Int)]
    var url: URL
    var date: Date?
    var english = false
    var progress: Double? = nil
}

@available(iOS 17.0, *)
private struct QuickPanel: View {
    let title: String
    let tint: Color
    let first: (String, String, URL)
    let second: (String, String, URL)
    let reading: QuickReading?
    let symbol: String
    @Environment(\.widgetFamily) private var family

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack(spacing: 7) {
                Image(systemName: symbol).font(.caption.weight(.semibold))
                    .padding(6).background(.white.opacity(0.17), in: Circle())
                Text(title).font(.subheadline.weight(.semibold))
                Spacer(minLength: 0)
                if let date = reading?.date {
                    Text(date, style: .relative).font(.caption2).foregroundStyle(.white.opacity(0.8))
                }
            }
            if let reading {
                Link(destination: reading.url) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(reading.headline).font(.headline.weight(.semibold)).lineLimit(family == .systemLarge ? 4 : 2)
                        if !reading.detail.isEmpty {
                            Text(reading.detail).font(.caption).foregroundStyle(.white.opacity(0.84)).lineLimit(2)
                        }
                        if let progress = reading.progress {
                            ProgressView(value: progress).tint(.white)
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading)
                }.privacySensitive()
                if !reading.metrics.isEmpty {
                    HStack(spacing: 6) {
                        ForEach(Array(reading.metrics.prefix(2).enumerated()), id: \.offset) { _, metric in
                            HStack(spacing: 5) {
                                Text("\(metric.1)").font(.subheadline.monospacedDigit().weight(.bold))
                                Text(metric.0).font(.caption2).lineLimit(1).minimumScaleFactor(0.7)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 5)
                            .background(.white.opacity(0.15), in: RoundedRectangle(cornerRadius: 9))
                        }
                    }.privacySensitive()
                }
            }
            if family == .systemLarge || reading == nil {
                Spacer(minLength: 0)
                HStack(spacing: 8) {
                    shortcut(first)
                    shortcut(second)
                }
            }
        }
        .foregroundStyle(.white)
        .environment(\.layoutDirection, reading?.english == true ? .leftToRight : .rightToLeft)
        .containerBackground(for: .widget) {
            ZStack(alignment: .topTrailing) {
                LinearGradient(colors: [tint, tint.opacity(0.85), Color(white: 0.09)], startPoint: .topLeading, endPoint: .bottomTrailing)
                Circle().stroke(.white.opacity(0.08), lineWidth: 20).frame(width: 120, height: 120).offset(x: 35, y: -65)
            }.clipped()
        }
    }

    private func shortcut(_ item: (String, String, URL)) -> some View {
        Link(destination: item.2) {
            HStack(spacing: 6) {
                Image(systemName: item.1).font(.caption.weight(.semibold))
                Text(item.0).font(.caption.weight(.semibold)).lineLimit(2)
                Spacer(minLength: 0)
            }.padding(9).frame(maxWidth: .infinity, alignment: .leading)
                .background(.white.opacity(0.16), in: RoundedRectangle(cornerRadius: 11))
        }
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
