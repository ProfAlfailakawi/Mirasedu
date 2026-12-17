import SwiftUI

// MARK: - The widgets' drawing: a squared notebook page, a folded corner, and dates that hang like page bookmarks
//
// Pure SwiftUI (no WidgetKit), so the gallery can photograph every state. The words come from MirasGlance.swift.

/// The page in daylight, at night, or with the colours taken away (tinted, clear, StandBy at night).
struct MirasInk: Equatable {
    var dark: Bool
    var plain: Bool = false

    private func pick(_ light: UInt32, _ night: UInt32, _ flat: Color) -> Color {
        if plain { return flat }
        let v = dark ? night : light
        return Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }
    var paper: Color { pick(0xFAF5EA, 0x17151F, .clear) }
    var fold: Color { pick(0xEDE4CF, 0x262333, .primary.opacity(0.14)) }
    var grid: Color { pick(0xE9E0CB, 0x231F30, .clear) }
    var text: Color { pick(0x1B1A45, 0xF2F4FA, .primary) }
    var soft: Color { pick(0x545272, 0xAFB6C9, .secondary) }
    /// The app's one indigo (`--miras-brand`).
    var brand: Color { pick(0x4338CA, 0x9C93FF, .primary) }
    var onBrand: Color { pick(0xFFFFFF, 0x0B0A1F, .primary) }
    var ribbon: Color { plain ? .primary.opacity(0.18) : brand }
    var warn: Color { pick(0x8A5705, 0xE0A640, .primary) }
}

extension Font {
    /// The notebook's naskh hand, for headings and numbers.
    static func mirasNaskh(_ size: CGFloat) -> Font { .custom("GeezaPro-Bold", size: size) }
}

/// Squared paper with its top corner folded, like an exam sheet.
struct MirasPaper: View {
    let ink: MirasInk
    var body: some View {
        ZStack {
            ink.paper
            Canvas { context, size in
                var lines = Path()
                for x in stride(from: CGFloat(14), to: size.width, by: 14) { lines.move(to: CGPoint(x: x, y: 0)); lines.addLine(to: CGPoint(x: x, y: size.height)) }
                for y in stride(from: CGFloat(14), to: size.height, by: 14) { lines.move(to: CGPoint(x: 0, y: y)); lines.addLine(to: CGPoint(x: size.width, y: y)) }
                context.stroke(lines, with: .color(ink.grid), lineWidth: 0.6)
                var corner = Path()
                corner.move(to: CGPoint(x: 0, y: size.height - 26))
                corner.addLine(to: CGPoint(x: 26, y: size.height - 26))
                corner.addLine(to: CGPoint(x: 26, y: size.height))
                corner.closeSubpath()
                context.fill(corner, with: .color(ink.fold))
            }
            .environment(\.layoutDirection, .leftToRight)
        }
    }
}

/// A page bookmark: straight sides and a swallow-tail.
struct MirasBookmarkShape: Shape {
    var notch: CGFloat = 9
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.maxY))
        p.addLine(to: CGPoint(x: r.midX, y: r.maxY - notch))
        p.addLine(to: CGPoint(x: r.minX, y: r.maxY))
        p.closeSubpath()
        return p
    }
}

/// The bookmark hanging from the top edge, with one big number on it.
struct MirasRibbon: View {
    let top: String
    let bottom: String
    let ink: MirasInk
    var width: CGFloat = 46
    var height: CGFloat = 70
    var body: some View {
        VStack(spacing: -3) {
            Text(top).font(.mirasNaskh(width * 0.5)).lineLimit(1).minimumScaleFactor(0.5)
            Text(bottom).font(.system(size: 10, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
        }
        .padding(.horizontal, 3)
        .padding(.bottom, 8)
        .foregroundStyle(ink.plain ? Color.primary : ink.onBrand)
        .frame(width: width, height: height)
        .background(MirasBookmarkShape().fill(ink.ribbon))
    }
}

private func ribbonWords(_ item: MirasGlance.Item, now: Date, old: Bool) -> (String, String) {
    let target = old ? item.mark : item.target(at: now) ?? item.end
    let days = MirasGlance.days(from: now, to: target)
    if old { return (MirasGlanceWords.dayNumber(target), MirasGlanceWords.weekday(target)) }
    if target.timeIntervalSince(now) < 24 * 3600 { return (days <= 0 ? "اليوم" : "غداً", "") }
    let w = MirasGlanceWords.days(days)
    return (w.number, w.unit)
}

/// The words and, inside the last day, a clock that stops at zero. An old reading states the date and counts nothing.
struct MirasCountdown: View {
    let item: MirasGlance.Item
    let now: Date
    let ink: MirasInk
    var old = false
    var size: CGFloat = 13
    var body: some View {
        if !old, let target = item.target(at: now), target.timeIntervalSince(now) < 24 * 3600 {
            HStack(spacing: 4) {
                Text(MirasGlanceWords.until(item, at: now)).foregroundStyle(ink.soft)
                Text(timerInterval: now...target, countsDown: true).monospacedDigit().foregroundStyle(ink.warn)
                    .multilineTextAlignment(.leading)
            }
            .font(.system(size: size, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
        } else {
            Text(MirasGlanceWords.when(old ? item.mark : item.target(at: now) ?? item.end))
                .font(.system(size: size - 1, weight: .medium)).foregroundStyle(ink.soft).lineLimit(1).minimumScaleFactor(0.7)
        }
    }
}

/// Signed out, or a reading too old to quote: one calm sentence, no numbers.
struct MirasQuiet: View {
    let title: String
    let line: String
    var symbol = "book.closed"
    let ink: MirasInk
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Image(systemName: symbol).font(.title3).foregroundStyle(ink.brand).accessibilityHidden(true)
            Spacer(minLength: 0)
            Text(title).font(.mirasNaskh(19)).foregroundStyle(ink.text).lineLimit(2).minimumScaleFactor(0.8)
            Text(line).font(.system(size: 12, weight: .medium)).foregroundStyle(ink.soft).lineLimit(2)
        }
        .padding(14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

/// The states every face shares.
struct MirasStateFace<Content: View>: View {
    let state: MirasGlanceState
    let ink: MirasInk
    @ViewBuilder let content: (MirasGlance, Bool) -> Content
    var body: some View {
        switch state {
        case .signedOut: MirasQuiet(title: "مِراس", line: "سجّل الدخول لتظهر مواعيدك", ink: ink)
        case .reading(_, .expired, _): MirasQuiet(title: "افتح مِراس", line: "مضى وقت على آخر تحديث", symbol: "arrow.clockwise", ink: ink)
        case .reading(let g, let age, _): content(g, age == .old)
        }
    }
}

private struct MirasStaleLine: View {
    let at: Date?
    let now: Date
    let ink: MirasInk
    var body: some View {
        if let at {
            Label(MirasGlanceWords.stale(at, now: now), systemImage: "clock.arrow.circlepath")
                .font(.system(size: 10, weight: .semibold)).foregroundStyle(ink.warn).lineLimit(1).minimumScaleFactor(0.8)
        }
    }
}

/// One thing ahead: the bookmark, what it is, and when. The course is named on the medium size only (the small one can
/// reach a car or a bedside).
struct MirasItemFace<Pager: View>: View {
    let item: MirasGlance.Item
    let course: String?
    let now: Date
    let wide: Bool
    let ink: MirasInk
    var oldSince: Date? = nil
    @ViewBuilder var pager: () -> Pager

    private var old: Bool { oldSince != nil }
    private var ribbon: MirasRibbon {
        let w = ribbonWords(item, now: now, old: old)
        return MirasRibbon(top: w.0, bottom: w.1, ink: ink, width: wide ? 62 : 46, height: wide ? 96 : 66)
    }
    private var symbol: String { item.isExam ? "pencil.and.list.clipboard" : item.state == "returned" ? "arrow.uturn.backward" : "paperplane" }

    private var words: some View {
        VStack(alignment: .leading, spacing: 3) {
            Label(MirasGlanceWords.heading(item, at: now), systemImage: symbol)
                .font(.system(size: 11, weight: .bold)).foregroundStyle(ink.brand).lineLimit(1).minimumScaleFactor(0.75)
            if wide {
                Text(course ?? "").font(.mirasNaskh(20)).foregroundStyle(ink.text).lineLimit(2).minimumScaleFactor(0.75).privacySensitive()
            } else {
                Text(item.isExam ? "اختبار" : "تسليم").font(.mirasNaskh(22)).foregroundStyle(ink.text).lineLimit(1)
            }
            MirasCountdown(item: item, now: now, ink: ink, old: old, size: wide ? 14 : 12)
            MirasStaleLine(at: oldSince, now: now, ink: ink)
        }
        .opacity(old ? 0.72 : 1)
    }

    var body: some View {
        Group {
            if wide {
                HStack(alignment: .top, spacing: 14) {
                    ribbon.opacity(old ? 0.55 : 1)
                    VStack(alignment: .leading, spacing: 4) {
                        Spacer(minLength: 0)
                        words
                        Spacer(minLength: 0)
                        pager()
                    }
                    .padding(.vertical, 12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.horizontal, 16)
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .top) {
                        ribbon.opacity(old ? 0.55 : 1)
                        Spacer(minLength: 0)
                        pager().padding(.top, 10)
                    }
                    Spacer(minLength: 4)
                    words.padding(.bottom, 12)
                }
                .padding(.horizontal, 14)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

/// «امتحاني القادم».
struct MirasExamFace<Pager: View>: View {
    let state: MirasGlanceState
    let now: Date
    let wide: Bool
    let ink: MirasInk
    var page = 0
    @ViewBuilder var pager: (Int, Int) -> Pager

    var body: some View {
        MirasStateFace(state: state, ink: ink) { g, _ in
            let exams = g.exams(at: now)
            if exams.isEmpty {
                MirasQuiet(title: "لا اختبار قادم", line: "صفحتك خالية الآن", symbol: "checkmark.seal", ink: ink)
            } else {
                let p = min(max(page, 0), exams.count - 1)
                MirasItemFace(item: exams[p], course: g.courseName(exams[p].course), now: now, wide: wide, ink: ink, oldSince: state.oldSince) { pager(p, exams.count) }
            }
        }
    }
}

/// «ما التالي عليّ؟»: a student's nearest submission; for a teacher, the pile of pages waiting for marking.
struct MirasNextFace: View {
    let state: MirasGlanceState
    let now: Date
    let wide: Bool
    let ink: MirasInk

    var body: some View {
        MirasStateFace(state: state, ink: ink) { g, old in
            if g.teacher {
                if g.waiting == 0 {
                    MirasQuiet(title: "لا شيء ينتظرك", line: "التصحيح مكتمل", symbol: "checkmark.seal", ink: ink)
                } else { marking(g.waiting, old: old) }
            } else if let work = g.works(at: now).first {
                MirasItemFace(item: work, course: g.courseName(work.course), now: now, wide: wide, ink: ink, oldSince: state.oldSince) { EmptyView() }
            } else {
                MirasQuiet(title: "لا تسليم عليك", line: "صفحتك خالية الآن", symbol: "checkmark.seal", ink: ink)
            }
        }
    }

    private func pile(_ n: Int) -> some View {
        ZStack {
            ForEach(Array([2, 1, 0].enumerated()), id: \.offset) { _, i in
                RoundedRectangle(cornerRadius: 6)
                    .fill(ink.plain ? Color.clear : ink.paper)
                    .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(ink.brand.opacity(i == 0 ? 1 : 0.45), lineWidth: 1.5))
                    .frame(width: wide ? 72 : 56, height: wide ? 84 : 64)
                    .rotationEffect(.degrees(Double(i) * 6))
            }
            Text("\(n)").font(.mirasNaskh(wide ? 34 : 28)).foregroundStyle(ink.text).lineLimit(1).minimumScaleFactor(0.5)
                .frame(width: wide ? 62 : 48).privacySensitive()
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(n)")
    }

    private func marking(_ n: Int, old: Bool) -> some View {
        let words = VStack(alignment: .leading, spacing: 3) {
            Text("بانتظار التصحيح").font(.mirasNaskh(wide ? 21 : 16)).foregroundStyle(ink.text).lineLimit(1).minimumScaleFactor(0.7)
            Text("أوراق سُلّمت ولم تُقيَّم").font(.system(size: 11, weight: .medium)).foregroundStyle(ink.soft).lineLimit(2)
            MirasStaleLine(at: state.oldSince, now: now, ink: ink)
        }
        return Group {
            if wide {
                HStack(spacing: 22) { pile(n); words; Spacer(minLength: 0) }.padding(.horizontal, 22)
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    pile(n).padding(.top, 4)
                    Spacer(minLength: 6)
                    words
                }
                .padding(14)
            }
        }
        .opacity(old ? 0.72 : 1)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

/// Seven page tabs. An exam is a filled ink dot, a submission a hollow diamond: the shape carries the meaning, not the colour.
struct MirasWeekTabs: View {
    let days: [MirasGlance.Day]
    let ink: MirasInk
    var height: CGFloat = 70
    var compact = false

    var body: some View {
        HStack(alignment: .top, spacing: compact ? 3 : 6) {
            ForEach(Array(days.enumerated()), id: \.offset) { index, day in
                let today = index == 0
                VStack(spacing: compact ? 1 : 3) {
                    Text(MirasGlanceWords.weekday(day.date)).font(.system(size: compact ? 9 : 11, weight: .bold))
                    if !compact { Text(MirasGlanceWords.dayNumber(day.date)).font(.mirasNaskh(15)) }
                    VStack(spacing: 2) {
                        if day.exams > 0 { mark("circle.fill", day.exams, today: today) }
                        if day.works > 0 { mark("diamond", day.works, today: today) }
                    }
                    Spacer(minLength: 0)
                }
                .padding(.top, 4)
                .foregroundStyle(today ? (ink.plain ? Color.primary : ink.onBrand) : ink.text)
                .frame(maxWidth: .infinity)
                .frame(height: today ? height + 8 : height)
                .background {
                    if today { MirasBookmarkShape(notch: 7).fill(ink.ribbon) }
                    else { MirasBookmarkShape(notch: 7).stroke(ink.brand.opacity(0.35), lineWidth: 1) }
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(MirasGlanceWords.weekday(day.date)) \(MirasGlanceWords.dayNumber(day.date)): \(MirasGlanceWords.exams(day.exams))، \(MirasGlanceWords.works(day.works))")
            }
        }
    }

    private func mark(_ symbol: String, _ n: Int, today: Bool) -> some View {
        HStack(spacing: 1) {
            Image(systemName: symbol).font(.system(size: compact ? 6 : 8, weight: .bold))
            if n > 1 { Text("\(n)").font(.system(size: compact ? 8 : 9, weight: .bold)) }
        }
        .foregroundStyle(today ? (ink.plain ? Color.primary : ink.onBrand) : ink.brand)
    }
}

/// The key to the two marks.
struct MirasWeekKey: View {
    let ink: MirasInk
    var body: some View {
        HStack(spacing: 8) {
            Label("اختبار", systemImage: "circle.fill")
            Label("تسليم", systemImage: "diamond")
        }
        .font(.system(size: 9, weight: .semibold)).foregroundStyle(ink.soft).labelStyle(.titleAndIcon)
    }
}

enum MirasWeekSize { case small, medium, large }

/// «كيف أسبوعي؟».
struct MirasWeekFace<Actions: View>: View {
    let state: MirasGlanceState
    let now: Date
    let size: MirasWeekSize
    let ink: MirasInk
    @ViewBuilder var actions: () -> Actions

    var body: some View {
        MirasStateFace(state: state, ink: ink) { g, old in
            let days = g.week(from: now)
            VStack(alignment: .leading, spacing: size == .small ? 6 : 8) {
                HStack(alignment: .firstTextBaseline) {
                    Text("أسبوعي").font(.mirasNaskh(size == .small ? 16 : 18)).foregroundStyle(ink.text)
                    Spacer(minLength: 4)
                    if size != .small {
                        if old { MirasStaleLine(at: state.oldSince, now: now, ink: ink) }
                        else { Text(MirasGlanceWords.week(days)).font(.system(size: 12, weight: .semibold)).foregroundStyle(ink.soft).lineLimit(1) }
                    }
                }
                MirasWeekTabs(days: days, ink: ink, height: size == .small ? 52 : size == .medium ? 70 : 74, compact: size == .small)
                    .opacity(old ? 0.6 : 1)
                    .privacySensitive()
                if size == .small {
                    Spacer(minLength: 0)
                    if old { MirasStaleLine(at: state.oldSince, now: now, ink: ink) }
                    else { Text(MirasGlanceWords.week(days)).font(.system(size: 12, weight: .semibold)).foregroundStyle(ink.text).lineLimit(2).minimumScaleFactor(0.8).privacySensitive() }
                } else if size == .large {
                    MirasWeekKey(ink: ink).padding(.top, 2)
                    list(g, old: old)
                    Spacer(minLength: 0)
                    actions()
                } else {
                    Spacer(minLength: 0)
                    MirasWeekKey(ink: ink)
                }
            }
            .padding(.horizontal, size == .small ? 12 : 16)
            .padding(.vertical, size == .small ? 12 : 14)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
    }

    @ViewBuilder private func list(_ g: MirasGlance, old: Bool) -> some View {
        let items = Array(g.ahead(at: now).sorted { $0.mark == $1.mark ? $0.id < $1.id : $0.mark < $1.mark }
            .filter { MirasGlance.days(from: now, to: $0.mark) < 7 }.prefix(3))
        if items.isEmpty {
            Text("لا موعد خلال سبعة أيام").font(.system(size: 13, weight: .semibold)).foregroundStyle(ink.soft)
        } else {
            VStack(spacing: 7) {
                ForEach(items, id: \.id) { item in
                    HStack(spacing: 8) {
                        Image(systemName: item.isExam ? "circle.fill" : "diamond").font(.system(size: 9, weight: .bold)).foregroundStyle(ink.brand)
                        Text(g.courseName(item.course)).font(.mirasNaskh(14)).foregroundStyle(ink.text).lineLimit(1).privacySensitive()
                        Spacer(minLength: 6)
                        Text(MirasGlanceWords.when(item.mark)).font(.system(size: 11, weight: .semibold)).foregroundStyle(ink.soft).lineLimit(1).privacySensitive()
                    }
                    .padding(.bottom, 5)
                    .overlay(alignment: .bottom) { Rectangle().fill(ink.brand.opacity(0.18)).frame(height: 1) }
                }
            }
            .opacity(old ? 0.7 : 1)
        }
    }
}

/// «مقرر محدد»: the next thing in one course the person picks.
struct MirasCourseFace: View {
    let state: MirasGlanceState
    let now: Date
    let chosen: String?
    let ink: MirasInk

    var body: some View {
        MirasStateFace(state: state, ink: ink) { g, _ in
            let pick = g.only(course: chosen)
            let next = pick.reading.ahead(at: now).min { $0.mark == $1.mark ? $0.id < $1.id : $0.mark < $1.mark }
            VStack(alignment: .leading, spacing: 0) {
                if let next {
                    MirasItemFace(item: next, course: pick.reading.courseName(next.course), now: now, wide: true, ink: ink, oldSince: state.oldSince) {
                        if pick.missing { Text("المقرر المختار لم يعد متاحاً").font(.system(size: 10, weight: .semibold)).foregroundStyle(ink.warn).lineLimit(1) }
                    }
                } else {
                    MirasQuiet(title: pick.name ?? "لا موعد قادم", line: pick.missing ? "المقرر المختار لم يعد متاحاً" : "لا موعد قادم في هذا المقرر", symbol: "checkmark.seal", ink: ink)
                        .privacySensitive()
                }
            }
        }
    }
}
