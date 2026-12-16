import WidgetKit
import SwiftUI
import AppIntents

// MARK: - «امتحاني القادم»: a countdown to the next exam, with pages you flip on the Home Screen
//
// Reads only the stored reading the app already shares with its widgets (keychain access group, no App
// Group): the exam's title, course code and times. Never a question, a grade or anyone else's data. On
// iOS 17+ two buttons flip through what is ahead without opening the app; the page lives in this
// extension's own defaults and touches nothing else. Tapping the card opens that item's screen.

enum MirasExamPage {
    private static let key = "miras.examWidget.page"
    private static let ownerKey = "miras.examWidget.owner"

    /// The page for this reading's owner (a different account starts again at the first page).
    static func current(owner: String?) -> Int {
        let d = UserDefaults.standard
        guard let owner, d.string(forKey: ownerKey) == owner else { return 0 }
        return d.integer(forKey: key)
    }

    static func set(_ page: Int, owner: String?) {
        let d = UserDefaults.standard
        d.set(page, forKey: key)
        d.set(owner, forKey: ownerKey)
    }
}

@available(iOS 17.0, *)
struct MirasExamPageIntent: AppIntent {
    static let title: LocalizedStringResource = "تصفّح امتحاني القادم"
    static let isDiscoverable = false

    @Parameter(title: "الخطوة", default: 1)
    var step: Int

    init() {}
    init(step: Int) { self.step = step }

    func perform() async throws -> some IntentResult {
        let b = MirasShared.readBriefing()
        let count = MirasNext.widgetItems(b, at: Date()).count
        let next = MirasNext.page(MirasExamPage.current(owner: b?.account), step: step, count: count)
        MirasExamPage.set(next, owner: b?.account)
        return .result()
    }
}

struct MirasExamEntry: TimelineEntry {
    let date: Date
    let briefing: MirasBriefing?
    let items: [MirasBriefing.Item]
    let page: Int

    var item: MirasBriefing.Item? { items.isEmpty ? nil : items[min(max(page, 0), items.count - 1)] }
    var running: Bool { item.map { MirasNext.isRunning($0, at: date) } ?? false }
    var role: MirasRole { briefing?.role == "teacher" ? .teacher : .student }
}

struct MirasExamProvider: TimelineProvider {
    func placeholder(in context: Context) -> MirasExamEntry { Self.entry(MirasProvider.sample, at: Date(), page: 0) }

    func getSnapshot(in context: Context, completion: @escaping (MirasExamEntry) -> Void) {
        let b = MirasShared.readBriefing() ?? (context.isPreview ? MirasProvider.sample : nil)
        completion(Self.entry(b, at: Date(), page: MirasExamPage.current(owner: b?.account)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<MirasExamEntry>) -> Void) {
        let now = Date()
        let b = MirasShared.readBriefing()
        let page = MirasExamPage.current(owner: b?.account)
        // The ring moves every quarter hour; a new entry also lands at every start and end.
        var dates = Set((0..<16).map { now.addingTimeInterval(Double($0) * 900) })
        for i in b?.items ?? [] { for d in [i.start, i.end].compactMap({ $0 }) where d > now && d < now.addingTimeInterval(4 * 3600) { dates.insert(d) } }
        let entries = dates.sorted().map { Self.entry(b, at: $0, page: page) }
        completion(Timeline(entries: entries, policy: .after(now.addingTimeInterval(4 * 3600))))
    }

    static func entry(_ b: MirasBriefing?, at date: Date, page: Int) -> MirasExamEntry {
        let items = MirasNext.widgetItems(b, at: date)
        return MirasExamEntry(date: date, briefing: b, items: items, page: items.isEmpty ? 0 : min(page, items.count - 1))
    }
}

struct MirasExamWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MirasExam", provider: MirasExamProvider()) { entry in
            MirasExamView(entry: entry)
                .widgetURL(MirasLink.url(entry.item.map { MirasNext.destination(for: $0, role: entry.role) }
                                         ?? (entry.role == .teacher ? "home" : "quizzes")))
        }
        .configurationDisplayName("امتحاني القادم")
        .description("عدّ تنازلي لامتحانك القادم، وتصفّح ما بعده من الشاشة الرئيسية.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular])
        .accountCarPlayPolicy()
        .examContentMargins()
    }
}

private extension WidgetConfiguration {
    func examContentMargins() -> some WidgetConfiguration {
        if #available(iOS 17.0, *) { return self.contentMarginsDisabled() } else { return self }
    }
}

struct MirasExamView: View {
    let entry: MirasExamEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        Group {
            switch family {
            case .accessoryRectangular: rectangular.privacySensitive()
            case .accessoryCircular: circular
            case .systemMedium: medium
            default: small
            }
        }
        .environment(\.layoutDirection, .rightToLeft)
        .environment(\.locale, Locale(identifier: "ar-u-nu-latn"))
        .examBackground(family)
    }

    // MARK: Pieces

    private var heading: String {
        guard let item = entry.item else { return "امتحاني القادم" }
        if item.kind != "exam" { return "التسليم القادم" }
        return entry.running ? "يجري الآن" : "امتحانك القادم"
    }

    private var progress: Double { entry.item.map { MirasNext.progress($0, at: entry.date) } ?? 0 }

    @ViewBuilder private func countdown(_ font: Font) -> some View {
        if let item = entry.item, let t = MirasNext.target(item, at: entry.date) {
            if t.timeIntervalSince(entry.date) < 86_400 {
                Text(timerInterval: entry.date...max(t, entry.date.addingTimeInterval(1)), countsDown: true)
                    .font(font.monospacedDigit())
            } else {
                Text(t, style: .relative).font(font)
            }
        }
    }

    private func ring(side: CGFloat, line: CGFloat) -> some View {
        ZStack {
            Circle().stroke(.white.opacity(0.14), lineWidth: line)
            Circle().trim(from: 0, to: progress)
                .stroke(AngularGradient(colors: [MirasPalette.violet, MirasPalette.amber], center: .center),
                        style: StrokeStyle(lineWidth: line, lineCap: .round))
                .rotationEffect(.degrees(-90))
            Image(systemName: entry.item == nil ? "checkmark" : (entry.item?.kind == "project" ? "paperplane" : "hourglass"))
                .font(.system(size: side * 0.32, weight: .semibold)).foregroundStyle(.white)
        }
        .frame(width: side, height: side)
        .accessibilityHidden(true)
    }

    @ViewBuilder private var pager: some View {
        if entry.items.count > 1 {
            if #available(iOS 17.0, *) {
                HStack(spacing: 6) {
                    Button(intent: MirasExamPageIntent(step: -1)) { Image(systemName: "chevron.right") }
                        .accessibilityLabel("السابق")
                    Text("\(entry.page + 1)/\(entry.items.count)").font(.caption2.weight(.semibold).monospacedDigit())
                        .foregroundStyle(.white.opacity(0.8))
                    Button(intent: MirasExamPageIntent(step: 1)) { Image(systemName: "chevron.left") }
                        .accessibilityLabel("التالي")
                }
                .buttonStyle(.plain)
                .font(.caption.weight(.bold))
                .foregroundStyle(MirasPalette.amber)
            } else {
                Text("+\(entry.items.count - 1)").font(.caption2.weight(.semibold)).foregroundStyle(.white.opacity(0.7))
            }
        }
    }

    private var empty: some View {
        Text(entry.briefing == nil ? "افتح مِراس" : "لا امتحان قادم")
            .font(.headline).foregroundStyle(.white)
    }

    // MARK: Families

    private var small: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top) {
                ring(side: 44, line: 5)
                Spacer(minLength: 0)
                pager
            }
            Spacer(minLength: 0)
            if let item = entry.item {
                Text(heading).font(.caption2.weight(.semibold)).foregroundStyle(MirasPalette.violet)
                Text(item.title).font(.subheadline.weight(.bold)).foregroundStyle(.white).lineLimit(2).privacySensitive()
                countdown(.caption).foregroundStyle(MirasPalette.amber)
            } else { empty }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .padding(14)
    }

    private var medium: some View {
        HStack(spacing: 16) {
            ZStack {
                ring(side: 92, line: 8)
            }
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(heading).font(.caption.weight(.semibold)).foregroundStyle(MirasPalette.violet)
                    Spacer(minLength: 0)
                    pager
                }
                if let item = entry.item {
                    Text(item.title).font(.title3.weight(.bold)).foregroundStyle(.white).lineLimit(2).privacySensitive()
                    if !item.course.isEmpty { Text(item.course).font(.caption).foregroundStyle(.white.opacity(0.75)).lineLimit(1).privacySensitive() }
                    Spacer(minLength: 0)
                    HStack(spacing: 4) {
                        Text(entry.running ? "ينتهي بعد" : "يبدأ بعد").font(.caption2).foregroundStyle(.white.opacity(0.7))
                        countdown(.headline).foregroundStyle(MirasPalette.amber)
                    }
                } else { Spacer(minLength: 0); empty; Spacer(minLength: 0) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(14)
    }

    private var rectangular: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(heading).font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
            if let item = entry.item {
                Text(item.title).font(.headline).lineLimit(1)
                countdown(.caption)
            } else { Text(entry.briefing == nil ? "مِراس" : "لا امتحان قادم").font(.headline) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var circular: some View {
        Gauge(value: progress) {
            Image(systemName: "hourglass")
        }
        .gaugeStyle(.accessoryCircularCapacity)
    }
}

private extension View {
    @ViewBuilder func examBackground(_ family: WidgetFamily) -> some View {
        let isAccessory = family == .accessoryRectangular || family == .accessoryCircular || family == .accessoryInline
        if #available(iOS 17.0, *) {
            if isAccessory { self.containerBackground(for: .widget) { Color.clear } }
            else { self.containerBackground(for: .widget) { MirasPalette.field } }
        } else {
            if isAccessory { self } else { self.background(MirasPalette.field) }
        }
    }
}
