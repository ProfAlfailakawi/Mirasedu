import WidgetKit
import SwiftUI
#if canImport(ActivityKit)
import ActivityKit
#endif

@main
struct MirasWidgetsBundle: WidgetBundle {
    var body: some Widget {
        MirasNextWidget()
        MirasExamWidget()
        if #available(iOS 16.1, *) { MirasLiveActivity() }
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
/// The words of the card, in the language the server and the app wrote them in (`arabic` rides in the state). The card names
/// the KIND only: never an exam or project title, a course, a name or a grade.
enum MirasLiveWords {
    static func kind(_ s: MirasLiveCardState) -> String {
        s.kind == "exam" ? (s.arabic ? "اختبار" : "Exam") : (s.arabic ? "مشروع" : "Project")
    }
    static func caption(_ s: MirasLiveCardState, now: Date) -> String {
        if s.done { return s.arabic ? "تم التسليم" : "Handed in" }
        if s.end <= now { return s.arabic ? "انتهى الوقت" : "Time is over" }
        if let o = s.opens, o > now { return s.arabic ? "يبدأ بعد" : "Starts in" }
        return s.arabic ? "ينتهي بعد" : "Ends in"
    }
    /// One sentence for VoiceOver; the countdown's own spoken value follows it.
    static func spoken(_ s: MirasLiveCardState, now: Date) -> String {
        LiveSentence.join([kind(s), caption(s, now: now)], english: !s.arabic)
    }
    static func symbol(_ s: MirasLiveCardState) -> String {
        s.done ? "checkmark.circle.fill" : (s.kind == "exam" ? "checklist" : "paperplane")
    }
}

@available(iOS 16.1, *)
struct MirasLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: MirasLiveAttributes.self) { context in
            MirasLiveBody(state: context.state, role: context.attributes.role, stale: context.isStale)
                .widgetURL(MirasLink.url(context.attributes.role == "teacher" ? "home" : "quizzes"))
        } dynamicIsland: { context in
            let s = context.state
            let home = MirasLink.url(context.attributes.role == "teacher" ? "home" : "quizzes")
            return DynamicIsland {
                // Every region opens the role's exam screen.
                DynamicIslandExpandedRegion(.leading) {
                    Link(destination: home) {
                        Image(systemName: MirasLiveWords.symbol(s)).foregroundStyle(MirasPalette.violet)
                            .liveDirection(english: !s.arabic)
                    }
                    .accessibilityLabel(MirasLiveWords.kind(s))
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Link(destination: home) {
                        MirasLiveClock(state: s, stale: context.isStale).font(.title3.weight(.bold)).liveNumeric().liveTypeCap()
                            .liveDirection(english: !s.arabic)
                    }
                    .accessibilityLabel(MirasLiveWords.spoken(s, now: Date()))
                }
                DynamicIslandExpandedRegion(.center) {
                    Link(destination: home) {
                        Text(MirasLiveWords.kind(s)).font(.headline).lineLimit(1).liveTypeCap().liveDirection(english: !s.arabic)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    MirasLiveButtons(role: context.attributes.role, arabic: s.arabic, showHide: !s.done)
                        .liveTypeCap().liveDirection(english: !s.arabic)
                }
            } compactLeading: {
                Image(systemName: MirasLiveWords.symbol(s)).foregroundStyle(MirasPalette.violet).accessibilityHidden(true)
            } compactTrailing: {
                MirasLiveClock(state: s, stale: context.isStale).font(.caption).liveNumeric().frame(maxWidth: 52)
            } minimal: {
                Image(systemName: MirasLiveWords.symbol(s)).foregroundStyle(MirasPalette.violet).accessibilityHidden(true)
            }
            .keylineTint(MirasPalette.violet)
            .widgetURL(MirasLink.url(context.attributes.role == "teacher" ? "home" : "quizzes"))
        }
        .liveSmallFamily()
    }
}

/// The countdown: to the opening before the exam opens, to the end while it runs; nothing once it is over or handed in (the
/// words say so). The system keeps the digits counting by itself, no push is needed.
@available(iOS 16.1, *)
private struct MirasLiveClock: View {
    let state: MirasLiveCardState
    let stale: Bool
    var body: some View {
        let now = Date()
        if state.done || stale || state.end <= now {
            Image(systemName: state.done ? "checkmark" : "hourglass.bottomhalf.filled")
        } else if let o = state.opens, o > now {
            Text(timerInterval: now...o, countsDown: true)
        } else {
            Text(timerInterval: now...state.end, countsDown: true)
        }
    }
}

/// How far an exam that is running has got; a project's last six hours.
@available(iOS 16.1, *)
private struct MirasLiveProgress: View {
    let state: MirasLiveCardState
    let reduced: Bool
    var body: some View {
        let now = Date()
        let from = state.opens ?? state.end.addingTimeInterval(-MirasLiveRules.projectWindow)
        if !state.done, state.end > now, from <= now {
            ProgressView(timerInterval: from...state.end, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                .tint(LiveDim.color(MirasPalette.violet, reduced))
                .accessibilityHidden(true)
        }
    }
}

/// The Lock Screen card and, on iOS 18, its designed small version (Apple Watch Smart Stack, CarPlay).
@available(iOS 16.1, *)
private struct MirasLiveBody: View {
    let state: MirasLiveCardState
    let role: String
    let stale: Bool
    @Environment(\.isLuminanceReduced) private var reduced

    var body: some View {
        let now = Date()
        LiveFamily(small: { small(now) }, full: { full(now) })
            .liveTypeCap()
            .liveDirection(english: !state.arabic)
            .liveSpoken(MirasLiveWords.spoken(state, now: now))
    }

    private func full(_ now: Date) -> some View {
        VStack(spacing: 10) {
            HStack(spacing: 14) {
                Image(systemName: MirasLiveWords.symbol(state)).font(.title2)
                    .foregroundStyle(LiveDim.color(MirasPalette.violet, reduced))
                VStack(alignment: .leading, spacing: 3) {
                    Text(MirasLiveWords.kind(state)).font(.headline).foregroundStyle(.white).lineLimit(1)
                    Text(MirasLiveWords.caption(state, now: now)).font(.caption).foregroundStyle(.white.opacity(reduced ? 0.6 : 0.75))
                }
                Spacer()
                MirasLiveClock(state: state, stale: stale).font(.title2.weight(.bold)).liveNumeric().foregroundStyle(.white)
            }
            MirasLiveProgress(state: state, reduced: reduced)
            MirasLiveButtons(role: role, arabic: state.arabic, showHide: !state.done)
        }
        .padding(16)
        .background(LiveDim.background(MirasPalette.deep, reduced))
        .activityBackgroundTint(LiveDim.background(MirasPalette.deep, reduced))
    }

    private func small(_ now: Date) -> some View {
        HStack(spacing: 8) {
            Image(systemName: MirasLiveWords.symbol(state)).foregroundStyle(MirasPalette.violet)
            VStack(alignment: .leading, spacing: 0) {
                Text(MirasLiveWords.kind(state)).font(.caption.weight(.semibold)).lineLimit(1)
                MirasLiveClock(state: state, stale: stale).font(.headline).liveNumeric()
            }
        }
        .padding(8)
    }
}

/// iOS 17+: «افتح» (the role's exam screen) and «إخفاء» (until the next activity). Nothing else.
@available(iOS 16.1, *)
private struct MirasLiveButtons: View {
    let role: String
    let arabic: Bool
    let showHide: Bool
    var body: some View {
        if #available(iOS 17.0, *) {
            HStack(spacing: 8) {
                Link(destination: MirasLink.url(role == "teacher" ? "home" : "quizzes")) {
                    Label(arabic ? "افتح" : "Open", systemImage: "arrow.up.forward.app").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent).tint(MirasPalette.violet)
                if showHide {
                    Button(intent: HideMirasLiveActivityIntent()) {
                        Label(arabic ? "إخفاء" : "Hide", systemImage: "eye.slash").frame(maxWidth: .infinity)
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
