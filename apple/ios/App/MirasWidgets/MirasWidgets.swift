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
@available(iOS 16.1, *)
struct MirasLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: MirasLiveAttributes.self) { context in
            LiveCard(state: context.state, role: context.attributes.role)
                .padding(16)
                .background(MirasPalette.field)
                .activityBackgroundTint(MirasPalette.deep)
                .widgetURL(MirasLink.url(context.attributes.role == "teacher" ? "home" : "quizzes"))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Image(systemName: context.state.kind == "exam" ? "checklist" : "paperplane").foregroundStyle(MirasPalette.violet) }
                DynamicIslandExpandedRegion(.trailing) { LiveClock(state: context.state).font(.title3.weight(.bold).monospacedDigit()) }
                DynamicIslandExpandedRegion(.center) { Text(context.state.title).font(.headline).lineLimit(1).privacySensitive() }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 8) {
                        Text([context.state.course, context.state.detail].filter { !$0.isEmpty }.joined(separator: " · ")).font(.caption).foregroundStyle(.secondary).privacySensitive()
                        LiveButtons(role: context.attributes.role)
                    }
                }
            } compactLeading: {
                Image(systemName: "graduationcap").foregroundStyle(MirasPalette.violet)
            } compactTrailing: {
                LiveClock(state: context.state).font(.caption.monospacedDigit()).frame(maxWidth: 52)
            } minimal: {
                Image(systemName: "graduationcap").foregroundStyle(MirasPalette.violet)
            }
        }
    }
}

@available(iOS 16.1, *)
private struct LiveClock: View {
    let state: MirasLiveAttributes.ContentState
    var body: some View {
        if let start = state.start, start > Date() { Text(timerInterval: Date()...start, countsDown: true) }
        else { Text(timerInterval: Date()...max(state.end, Date().addingTimeInterval(1)), countsDown: true) }
    }
}

@available(iOS 16.1, *)
private struct LiveCard: View {
    let state: MirasLiveAttributes.ContentState
    let role: String
    var body: some View {
        VStack(spacing: 10) {
            row
            LiveButtons(role: role)
        }
    }

    private var row: some View {
        HStack(spacing: 14) {
            Image(systemName: state.kind == "exam" ? "checklist" : "paperplane").font(.title2).foregroundStyle(MirasPalette.violet)
            VStack(alignment: .leading, spacing: 3) {
                // The Lock Screen can be read without unlocking: the exam's title and course code are
                // redacted until the device is unlocked; the kind icon and the countdown stay.
                Text(state.title).font(.headline).foregroundStyle(.white).lineLimit(1).privacySensitive()
                HStack(spacing: 4) {
                    if !state.course.isEmpty { Text(state.course).privacySensitive(); Text("·") }
                    Text((state.start ?? .distantPast) > Date() ? "يبدأ بعد" : "ينتهي بعد")
                }
                .font(.caption).foregroundStyle(.white.opacity(0.75))
            }
            Spacer()
            LiveClock(state: state).font(.title2.weight(.bold).monospacedDigit()).foregroundStyle(.white)
        }
        .environment(\.layoutDirection, .rightToLeft)
    }
}

/// iOS 17+: «افتح» (the role's exam screen) and «إخفاء» (until the next activity). Nothing else.
@available(iOS 16.1, *)
private struct LiveButtons: View {
    let role: String
    var body: some View {
        if #available(iOS 17.0, *) {
            HStack(spacing: 8) {
                Link(destination: MirasLink.url(role == "teacher" ? "home" : "quizzes")) {
                    Label("افتح", systemImage: "arrow.up.forward.app").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent).tint(MirasPalette.violet)
                Button(intent: HideMirasLiveActivityIntent()) {
                    Label("إخفاء", systemImage: "eye.slash").frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered).tint(.white)
            }
            .font(.caption.weight(.semibold))
            .labelStyle(.titleAndIcon)
            .environment(\.layoutDirection, .rightToLeft)
        }
    }
}
#endif
