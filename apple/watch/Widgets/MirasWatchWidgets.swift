import RelevanceKit
import SwiftUI
import WidgetKit

// MARK: - Complications and the Smart Stack
//
// Both widgets read the reading the watch app keeps in the shared keychain item (WatchVault): no network, no App Group. The timeline has an
// entry at every moment what they say changes (the reading getting old, a slot approaching, a limit passing, midnight), and each entry says
// how relevant it is, so the Smart Stack raises the card when a deadline nears, an exam is on, or something waits for the person.

@main
struct MirasWatchWidgets: WidgetBundle {
    var body: some Widget {
        MirasFaceComplication()
        MirasStackWidget()
    }
}

struct MirasEntry: TimelineEntry {
    let date: Date
    let snapshot: WatchSnapshot?
    let relevance: TimelineEntryRelevance?
}

struct MirasProvider: TimelineProvider {
    func placeholder(in context: Context) -> MirasEntry {
        MirasEntry(date: Date(), snapshot: MirasWristReading.sampleSnapshot(.student, now: Date()), relevance: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (MirasEntry) -> Void) {
        let now = Date()
        let kept = WatchVault.read()
        // The gallery shows a sample while the watch has nothing to show yet.
        let shown = context.isPreview && kept == nil ? MirasWristReading.sampleSnapshot(.student, now: now) : kept
        completion(MirasEntry(date: now, snapshot: shown, relevance: nil))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<MirasEntry>) -> Void) {
        let now = Date()
        guard let s = WatchVault.read() else {
            completion(Timeline(entries: [MirasEntry(date: now, snapshot: nil, relevance: nil)], policy: .never))
            return
        }
        let entries = MirasWristRelevance.timelineDates(s, from: now).map {
            MirasEntry(date: $0, snapshot: s, relevance: TimelineEntryRelevance(score: MirasWristRelevance.weight(s, at: $0)))
        }
        completion(Timeline(entries: entries, policy: .atEnd))
    }

    func relevance() async -> WidgetRelevance<Void> {
        guard let s = WatchVault.read() else { return WidgetRelevance([]) }
        return WidgetRelevance(MirasWristRelevance.spans(s, from: Date()).map(Self.attribute))
    }

    private static func attribute(_ span: DateInterval) -> WidgetRelevanceAttribute<Void> {
        if #available(watchOS 26.0, *) {
            return WidgetRelevanceAttribute(context: .date(interval: span, kind: .scheduled))
        }
        return WidgetRelevanceAttribute(context: .date(from: span.start, to: span.end))
    }
}

struct MirasFaceComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: MirasWatchKinds.face, provider: MirasProvider()) { entry in
            MirasFaceView(entry: entry)
        }
        .configurationDisplayName(MirasWatchText.current.faceName)
        .description(MirasWatchText.current.faceDescription)
        .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline, .accessoryCorner])
    }
}

struct MirasStackWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: MirasWatchKinds.stack, provider: MirasProvider()) { entry in
            MirasCardView(entry: entry)
        }
        .configurationDisplayName(MirasWatchText.current.stackName)
        .description(MirasWatchText.current.stackDescription)
        .supportedFamilies([.accessoryRectangular])
    }
}

// MARK: - What an entry says

private struct Glance {
    let face: MirasWristFace
    let model: MirasWristModel
    let text = MirasWatchText.current

    init(_ e: MirasEntry) {
        let t = MirasWatchText.current
        model = MirasWristModel.make(e.snapshot, now: e.date)
        face = MirasWristFace.make(model, now: e.date, text: t)
    }

    var tint: Color { MirasWatchStyle.color(face.tone) }
}

struct MirasFaceView: View {
    let entry: MirasEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        let g = Glance(entry)
        content(g)
            .watchLanguage(g.text)
            .containerBackground(for: .widget) { Color.black }
    }

    @ViewBuilder
    private func content(_ g: Glance) -> some View {
        switch family {
        case .accessoryCircular: Circular(g: g)
        case .accessoryCorner: Corner(g: g)
        case .accessoryInline: Inline(g: g)
        default: Rect(g: g)
        }
    }
}

struct MirasCardView: View {
    let entry: MirasEntry
    var body: some View {
        let g = Glance(entry)
        Rect(g: g)
            .watchLanguage(g.text)
            .containerBackground(for: .widget) { Color.black }
    }
}

private struct Circular: View {
    let g: Glance
    var body: some View {
        if g.face.isState {
            ZStack {
                AccessoryWidgetBackground()
                Image(systemName: g.face.symbol).font(.title3).widgetAccentable()
            }
        } else {
            ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: 0) {
                    Image(systemName: g.face.symbol).font(.system(size: 10)).widgetAccentable()
                    Text(g.face.big).font(.system(.body, design: .rounded).weight(.bold).monospacedDigit()).minimumScaleFactor(0.5).lineLimit(1)
                }
            }
        }
    }
}

private struct Corner: View {
    let g: Glance
    var body: some View {
        if g.face.isState {
            Image(systemName: g.face.symbol).font(.title3).widgetAccentable().widgetLabel { Text(g.face.line) }
        } else {
            Text(g.face.big)
                .font(.system(.title3, design: .rounded).weight(.semibold).monospacedDigit())
                .widgetCurvesContent()
                .widgetLabel { Text(g.face.line) }
        }
    }
}

private struct Inline: View {
    let g: Glance
    var body: some View {
        ViewThatFits {
            Text(g.face.detail.isEmpty ? g.face.line : "\(g.face.line) · \(g.face.detail)")
            Text(g.face.line)
        }
    }
}

private struct Rect: View {
    let g: Glance
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Label(g.text.appName, systemImage: g.face.symbol)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(g.tint)
                .widgetAccentable()
            Text(g.face.line)
                .font(.headline)
                .lineLimit(2)
                .opacity(g.face.dimmed ? 0.6 : 1)
            if !g.face.detail.isEmpty {
                Text(g.face.detail).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
