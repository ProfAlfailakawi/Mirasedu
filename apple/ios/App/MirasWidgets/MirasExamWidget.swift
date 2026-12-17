import WidgetKit
import SwiftUI
import AppIntents

// MARK: - «متى امتحاني القادم؟», with exams you flip on the Home Screen
//
// The same reading as the other widgets. On iOS 17+ two buttons flip through the exams ahead without opening the app; the
// page is a number in this extension's own defaults and touches nothing else. Tapping opens the exams.

enum MirasExamPage {
    private static let key = "miras.examWidget.page"
    static var current: Int { UserDefaults.standard.integer(forKey: key) }
    static func set(_ page: Int) { UserDefaults.standard.set(page, forKey: key) }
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
        let count = MirasTimeline.current()?.reading.exams(at: Date()).count ?? 0
        MirasExamPage.set(MirasNext.page(MirasExamPage.current, step: step, count: count))
        return .result()
    }
}

struct MirasExamWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MirasExam", provider: MirasProvider()) { entry in
            MirasExamView(entry: entry).widgetURL(MirasLink.url(entry.teacher ? "home" : "quizzes"))
        }
        .configurationDisplayName("امتحاني القادم")
        .description("متى امتحانك القادم، وتصفّح ما بعده من الشاشة الرئيسية.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular])
        .accountCarPlayPolicy()
        .noContentMargins()
        .mirasPush()
    }
}

struct MirasExamView: View {
    let entry: MirasEntry

    var body: some View {
        MirasInked { ink, family in
            switch family {
            case .accessoryRectangular: rectangular.privacySensitive()
            case .accessoryCircular: circular.privacySensitive()
            default:
                MirasExamFace(state: entry.state, now: entry.date, wide: family == .systemMedium, ink: ink, page: entry.page) { page, count in
                    pager(page, count, ink)
                }
            }
        }
    }

    @ViewBuilder private func pager(_ page: Int, _ count: Int, _ ink: MirasInk) -> some View {
        if count > 1 {
            if #available(iOS 17.0, *) {
                HStack(spacing: 6) {
                    Button(intent: MirasExamPageIntent(step: -1)) { Image(systemName: "chevron.backward").frame(width: 22, height: 22) }
                        .accessibilityLabel("السابق")
                    Text("\(page + 1)/\(count)").font(.caption2.weight(.semibold).monospacedDigit()).foregroundStyle(ink.soft)
                    Button(intent: MirasExamPageIntent(step: 1)) { Image(systemName: "chevron.forward").frame(width: 22, height: 22) }
                        .accessibilityLabel("التالي")
                }
                .buttonStyle(.plain)
                .font(.caption.weight(.bold))
                .foregroundStyle(ink.brand)
            } else {
                Text("+\(count - 1)").font(.caption2.weight(.semibold)).foregroundStyle(ink.soft)
            }
        }
    }

    private var exam: MirasGlance.Item? { entry.state.old ? nil : entry.state.shown?.exams(at: entry.date).first }
    private var quiet: String {
        switch entry.state {
        case .signedOut: return "افتح مِراس"
        case .reading(_, .fresh, _): return "لا اختبار قادم"
        default: return "قراءة قديمة"
        }
    }

    private var rectangular: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let exam {
                Text(MirasGlanceWords.heading(exam, at: entry.date)).font(.headline).lineLimit(1)
                MirasCountdown(item: exam, now: entry.date, ink: MirasInk(dark: true, plain: true), size: 12)
            } else { Text(quiet).font(.headline).lineLimit(2) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var circular: some View {
        ZStack {
            AccessoryWidgetBackground()
            if let exam, let target = exam.target(at: entry.date) {
                VStack(spacing: 0) {
                    let days = MirasGlance.days(from: entry.date, to: target)
                    if target.timeIntervalSince(entry.date) < 24 * 3600 {
                        Image(systemName: "hourglass").font(.caption)
                        Text(target, style: .time).font(.caption2.weight(.bold)).minimumScaleFactor(0.6).lineLimit(1)
                    } else {
                        Text(MirasGlanceWords.days(days).number).font(.title3.weight(.bold).monospacedDigit())
                        Text(MirasGlanceWords.days(days).unit).font(.system(size: 9, weight: .semibold))
                    }
                }
                .accessibilityElement(children: .combine)
                .accessibilityLabel("\(MirasGlanceWords.heading(exam, at: entry.date)) \(MirasGlanceWords.when(target))")
            } else {
                Image(systemName: "book.closed").font(.title3).accessibilityLabel(quiet)
            }
        }
    }
}
