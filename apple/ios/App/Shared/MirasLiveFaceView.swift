#if canImport(SwiftUI)
import SwiftUI

// Draws a `MirasLiveFace` (MirasLiveFace.swift) on every surface. SwiftUI only: no ActivityKit, no WidgetKit, so the gallery
// renders the very same views on the Mac. The widget puts them inside its ActivityConfiguration regions and adds its own
// background, buttons and links. Colours are the app's own (`MirasPalette`, the web's tokens) through the kit's `LiveTheme`;
// the symbols are SF Symbols. No image, so no logo can enter the card.

/// Always-On display: quieter colours.
func dim(_ color: Color, _ reduced: Bool) -> Color { reduced ? color.opacity(0.65) : color }

enum MirasLiveTheme {
    /// violet is the accent, amber the warm band, system red the hot one (the web has no red token of its own), green «done».
    static let theme = LiveTheme(accent: MirasPalette.violet, symbol: "graduationcap", progress: .timelineNow,
                                 warm: MirasPalette.amber, hot: .red, done: .green)
    static func color(_ tone: MirasLiveFace.Tone) -> Color {
        switch tone {
        case .calm: return theme.color(.calm)
        case .attention: return theme.color(.attention)
        case .urgent: return theme.color(.urgent)
        case .done: return theme.color(.done)
        case .muted: return theme.color(.muted)
        }
    }
    /// The tone's colour in the way the system draws the card: itself in full colour, plain white when tinted or clear
    /// (the kit's `LiveRenderStyle`), so nothing leans on a saturated fill. White, not the kit's `.primary`: this card's background is always dark.
    static func color(_ tone: MirasLiveFace.Tone, _ style: LiveRenderStyle) -> Color { style.isFullColor ? color(tone) : .white }
}

/// The leading glyph of every face: the one element that celebrates. At rest it is the plain symbol; for the kit's one moment
/// (`liveCelebrationPhase == .peak`, set only for a fresh hand-in that has not played, never under Reduce Motion) it bounces to 1.18
/// with a soft halo, then rests. A season's small symbol sits on its corner, never beside the words.
struct MirasLiveGlyph: View {
    let symbol: String
    let tint: Color
    var font: Font = .title2
    var season: LiveSeasonVisual? = nil
    var reduced = false
    @Environment(\.liveCelebrationPhase) private var phase
    @Environment(\.liveRenderStyle) private var style
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let peak = phase == .peak
        Image(systemName: symbol).font(font).foregroundStyle(tint)
            .background(Circle().fill(tint.opacity(peak ? 0.30 : 0)).scaleEffect(peak ? 1.5 : 1))
            .scaleEffect(peak ? 1.18 : 1)
            .animation(reduceMotion ? nil : .spring(response: 0.35, dampingFraction: 0.55), value: phase)
            .overlay(alignment: .topTrailing) {
                if let season, style.isFullColor {
                    Image(systemName: season.symbol).font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(dim(season.dark.color, reduced)).offset(x: 7, y: -5).accessibilityHidden(true)
                }
            }
    }
}

/// A countdown the system keeps ticking by itself. In the gallery (`now` given) it is a fixed text, so the picture is stable.
struct MirasLiveClockText: View {
    let to: Date
    let now: Date?
    var body: some View {
        if let now {
            Text(verbatim: LiveCountdown.clock(to.timeIntervalSince(now)) ?? "—").monospacedDigit()
        } else {
            let from = Date()
            if to > from { Text(timerInterval: from...to, countsDown: true).monospacedDigit() } else { Image(systemName: "hourglass.bottomhalf.filled") }
        }
    }
}

/// The hero: a countdown, a number or a status word. One per card.
struct MirasLiveHero: View {
    let face: MirasLiveFace
    let now: Date?
    var size: CGFloat = 30
    var reduced = false
    @Environment(\.liveRenderStyle) private var style
    var body: some View {
        let color = dim(MirasLiveTheme.color(face.tone, style), reduced)
        Group {
            switch face.hero {
            case let .countdown(to): MirasLiveClockText(to: to, now: now)
            case let .number(text): Text(verbatim: text).monospacedDigit()
            case let .word(text): Text(verbatim: text)
            }
        }
        .font(.system(size: size, weight: .bold, design: .rounded))
        .foregroundStyle(face.old ? color.opacity(0.55) : color)
        .lineLimit(1).minimumScaleFactor(0.55)
    }
}

/// The bar under the hero: time elapsed with the due date marked, or the share handed in.
struct MirasLiveBar: View {
    let face: MirasLiveFace
    let now: Date?
    var reduced = false
    @Environment(\.liveRenderStyle) private var style
    var body: some View {
        if let progress = face.progress {
            let color = dim(MirasLiveTheme.color(face.tone, style), reduced)
            switch progress {
            case let .time(since, until, mark):
                bar(color: color, mark: mark) {
                    if let now {
                        staticBar(fraction: until > since ? min(1, max(0, now.timeIntervalSince(since) / until.timeIntervalSince(since))) : 0, color: color)
                    } else if since < Date(), Date() < until {
                        ProgressView(timerInterval: since...until, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }.tint(color)
                    } else {
                        staticBar(fraction: 0, color: color)
                    }
                }
            case let .count(fraction):
                bar(color: color, mark: nil) { staticBar(fraction: fraction, color: color) }
            }
        }
    }

    private func staticBar(fraction: Double, color: Color) -> some View {
        GeometryReader { g in
            HStack(spacing: 0) {
                Capsule().fill(color).frame(width: max(4, g.size.width * fraction))
                Spacer(minLength: 0)
            }
            .background(Capsule().fill(Color.white.opacity(0.18)))
        }
        .frame(height: 5).clipShape(Capsule())
    }

    /// The tick for the due date: what is after it is the grace.
    private func bar<Content: View>(color: Color, mark: Double?, @ViewBuilder content: () -> Content) -> some View {
        content()
            .frame(height: 6)
            .overlay {
                if let mark {
                    GeometryReader { g in
                        HStack(spacing: 0) {
                            Spacer().frame(width: g.size.width * mark)
                            Rectangle().fill(Color.white).frame(width: 2, height: 12)
                            Spacer(minLength: 0)
                        }
                        .frame(maxHeight: .infinity)
                    }
                }
            }
            .accessibilityHidden(true)
    }
}

struct MirasLiveChipView: View {
    let text: String
    let arabic: Bool
    var color: Color = MirasPalette.violet
    var body: some View {
        Text(verbatim: text).font(.system(size: 11, weight: .semibold)).foregroundStyle(color)
            .padding(.horizontal, 8).padding(.vertical, 3).background(Capsule().fill(color.opacity(0.18)))
    }
}

/// One card on the Lock Screen, the expanded island, the Always-On display, the Smart Stack and the stand.
struct MirasLiveFaceView<Accessory: View>: View {
    let face: MirasLiveFace
    let surface: LiveSurface
    var now: Date? = nil
    /// A season's touch (the kit's `LiveSeasonVisual`), or nil. Chosen by `MirasLiveLookPolicy.season`; never on a running exam or an integrity card.
    var season: LiveSeasonVisual? = nil
    @ViewBuilder var accessory: () -> Accessory
    @Environment(\.liveRenderStyle) private var style

    var body: some View {
        let reduced = surface == .alwaysOn
        Group {
            switch surface {
            case .small: small(reduced)
            case .stand: stand
            default: full(reduced)
            }
        }
        .environment(\.layoutDirection, face.arabic ? .rightToLeft : .leftToRight)
        .environment(\.locale, Locale(identifier: face.arabic ? "ar_KW@numbers=latn" : "en_US_POSIX"))
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: face.spoken()))
    }

    private func full(_ reduced: Bool) -> some View {
        let tint = dim(MirasLiveTheme.color(face.tone, style), reduced)
        return VStack(spacing: 8) {
            HStack(spacing: 12) {
                MirasLiveGlyph(symbol: face.symbol, tint: tint, season: season, reduced: reduced)
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: face.title).font(.headline).foregroundStyle(.white).lineLimit(1)
                    if let caption = face.caption { Text(verbatim: caption).font(.caption).foregroundStyle(.white.opacity(reduced ? 0.55 : 0.75)).lineLimit(1) }
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 3) {
                    MirasLiveHero(face: face, now: now, reduced: reduced)
                    if let chip = face.chip { MirasLiveChipView(text: chip, arabic: face.arabic, color: tint) }
                }
            }
            MirasLiveBar(face: face, now: now, reduced: reduced)
            if face.foot != nil || face.flag != nil || face.old {
                HStack(spacing: 8) {
                    if let foot = face.foot {
                        HStack(spacing: 4) {
                            Text(verbatim: foot.label)
                            if let to = foot.countdownTo { MirasLiveClockText(to: to, now: now) }
                        }
                    }
                    if let flag = face.flag { Text(verbatim: flag).foregroundStyle(MirasPalette.amber) }
                    if face.old { Text(verbatim: MirasLiveFace.Words.pick(face.arabic, "العدد قديم", "Count is old")).foregroundStyle(.white.opacity(0.6)) }
                    Spacer(minLength: 0)
                }
                .font(.caption).foregroundStyle(.white.opacity(reduced ? 0.55 : 0.8)).lineLimit(1)
            }
            accessory()
        }
        .padding(14)
    }

    private func small(_ reduced: Bool) -> some View {
        let tint = dim(MirasLiveTheme.color(face.tone, style), reduced)
        return HStack(spacing: 8) {
            MirasLiveGlyph(symbol: face.symbol, tint: tint, font: .body, season: season, reduced: reduced)
            VStack(alignment: .leading, spacing: 0) {
                Text(verbatim: face.title).font(.caption.weight(.semibold)).foregroundStyle(.white).lineLimit(1)
                MirasLiveHero(face: face, now: now, size: 20, reduced: reduced)
            }
            if let chip = face.chip { MirasLiveChipView(text: chip, arabic: face.arabic, color: tint) }
        }
        .padding(8)
    }

    private var stand: some View {
        VStack(spacing: 14) {
            HStack(spacing: 14) {
                MirasLiveGlyph(symbol: face.symbol, tint: MirasLiveTheme.color(face.tone, style), font: .system(size: 44), season: season)
                Text(verbatim: face.title).font(.system(size: 40, weight: .semibold)).foregroundStyle(.white)
            }
            MirasLiveHero(face: face, now: now, size: 120)
            if let caption = face.caption { Text(verbatim: caption).font(.system(size: 28)).foregroundStyle(.white.opacity(0.8)) }
            if face.old { Text(verbatim: MirasLiveFace.Words.pick(face.arabic, "العدد قديم", "Count is old")).font(.system(size: 24, weight: .semibold)).foregroundStyle(.white.opacity(0.7)) }
            MirasLiveBar(face: face, now: now).padding(.horizontal, 40)
            accessory()
        }
        .padding(24)
    }
}

extension MirasLiveFaceView where Accessory == EmptyView {
    init(face: MirasLiveFace, surface: LiveSurface, now: Date? = nil, season: LiveSeasonVisual? = nil) {
        self.init(face: face, surface: surface, now: now, season: season) { EmptyView() }
    }
}

// MARK: - The island's own regions (ActivityKit supplies them separately)

struct MirasLiveCompactLeading: View {
    let face: MirasLiveFace
    /// Only the expanded island's leading region passes a season; the compact island never carries one.
    var season: LiveSeasonVisual? = nil
    @Environment(\.liveRenderStyle) private var style
    var body: some View {
        MirasLiveGlyph(symbol: face.symbol, tint: MirasLiveTheme.color(face.tone, style), font: .system(size: 15, weight: .semibold), season: season)
            .accessibilityHidden(true)
    }
}

/// One value or one glyph, no words.
struct MirasLiveCompactTrailing: View {
    let face: MirasLiveFace
    var now: Date? = nil
    @Environment(\.liveRenderStyle) private var style
    var body: some View {
        let color = MirasLiveTheme.color(face.tone, style)
        Group {
            switch face.compact {
            case let .countdown(to): MirasLiveClockText(to: to, now: now)
            case let .text(text): Text(verbatim: text).monospacedDigit()
            case let .glyph(name): Image(systemName: name)
            }
        }
        .font(.system(size: 16, weight: .semibold, design: .rounded)).foregroundStyle(color)
        .lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: 52)
        .environment(\.locale, Locale(identifier: face.arabic ? "ar_KW@numbers=latn" : "en_US_POSIX"))
    }
}

struct MirasLiveMinimalView: View {
    let face: MirasLiveFace
    @Environment(\.liveRenderStyle) private var style
    var body: some View {
        Image(systemName: face.symbol).font(.system(size: 16, weight: .semibold)).foregroundStyle(MirasLiveTheme.color(face.tone, style))
            .accessibilityHidden(true)
    }
}
#endif
