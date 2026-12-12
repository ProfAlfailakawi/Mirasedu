// The MIRASEDU Live Activity gallery: every state of every face (32 states) on every surface, light and dark, Arabic and English.
// Run: cd apple/MirasLiveGallery && LIVE_GALLERY_DIR=<scratch dir> ~/.appstoreconnect/rel/heavy.sh swift test
// It writes PNGs and an index.html into that folder and nowhere else (never commit the output); without the variable it skips.
// The sources are symlinks to the files that ship; Palette.swift stands in for MirasPalette (apple/ios/App/Shared/MirasShared.swift).
import SwiftUI
import XCTest
@testable import Gal

private let T = liveGalleryNow
private func at(_ s: TimeInterval) -> Date { T.addingTimeInterval(s) }

private struct GalButtons: View {
    let arabic: Bool
    let hide: Bool
    var body: some View {
        HStack(spacing: 8) {
            Label(MirasLiveFace.Words.open(arabic), systemImage: "arrow.up.forward.app").frame(maxWidth: .infinity).padding(.vertical, 6)
                .background(Capsule().fill(MirasPalette.violet)).foregroundStyle(.white)
            if hide {
                Label(MirasLiveFace.Words.hide(arabic), systemImage: "eye.slash").frame(maxWidth: .infinity).padding(.vertical, 6)
                    .background(Capsule().stroke(Color.white.opacity(0.6))).foregroundStyle(.white)
            }
        }
        .font(.caption.weight(.semibold)).labelStyle(.titleAndIcon)
    }
}

struct Spec {
    var name: String; var state: (Bool) -> MirasLiveCardState; var now: Date = T; var stale = false
    /// Phase 10: the one frame of the celebration at its peak (the kit's `.peak`), a season day (the policy decides, so a running exam stays plain), a tinted look.
    var peak = false
    var seasonDay: Date? = nil
    var style: LiveRenderStyle = .fullColor
}

/// A day inside Ramadan 1447 (the kit's table), at noon UTC.
let ramadanDay = Date(timeIntervalSince1970: 1_772_366_400)   // 2026-03-01T12:00:00Z

private func s(_ kind: String, end: TimeInterval, opens: TimeInterval? = nil, due: TimeInterval? = nil, n: Int? = nil, of: Int? = nil, m: Int? = nil, more: Int? = nil, done: Bool = false) -> (Bool) -> MirasLiveCardState {
    { ar in MirasLiveCardState(kind: kind, opens: opens.map(at), end: at(end), arabic: ar, done: done, due: due.map(at), n: n, of: of, m: m, more: more, doneAt: done ? at(-10) : nil) }
}

let specs: [Spec] = [
    Spec(name: "exam-before-open", state: s("exam", end: 5400, opens: 1800)),
    Spec(name: "exam-running", state: s("exam", end: 3000, opens: -1200)),
    Spec(name: "exam-last-10-min", state: s("exam", end: 420, opens: -3000)),
    Spec(name: "exam-time-over", state: s("exam", end: -30, opens: -3600)),
    Spec(name: "exam-handed-in", state: s("exam", end: 3000, opens: -1200, done: true)),
    Spec(name: "project-before-due", state: s("project", end: 6 * 3600 + 7200, due: 6 * 3600)),
    Spec(name: "project-due-within-hour", state: s("project", end: 3 * 3600, due: 2400)),
    Spec(name: "project-grace", state: s("project", end: 7200, due: -3600)),
    Spec(name: "project-grace-last-hour", state: s("project", end: 1800, due: -7200)),
    Spec(name: "project-no-grace", state: s("project", end: 5 * 3600)),
    Spec(name: "project-time-over", state: s("project", end: -60)),
    Spec(name: "project-handed-in", state: s("project", end: 5 * 3600, done: true)),
    Spec(name: "returned", state: s("returned", end: 6 * 3600)),
    Spec(name: "returned-plus-2", state: s("returned", end: 6 * 3600, more: 2)),
    Spec(name: "extension", state: s("extension", end: 4 * 3600)),
    Spec(name: "exam-with-chip", state: s("exam", end: 3000, opens: -1200, more: 1)),
    Spec(name: "teacher-exam-sitting", state: s("exam", end: 3000, opens: -1200, n: 22, m: 2)),
    Spec(name: "teacher-exam-sitting-clean", state: s("exam", end: 3000, opens: -1200, n: 22, m: 0)),
    Spec(name: "teacher-handins-30", state: s("handins", end: 5 * 3600, n: 18, of: 30)),
    Spec(name: "teacher-handins-no-roster", state: s("handins", end: 5 * 3600, n: 7)),
    Spec(name: "teacher-handins-count-old", state: s("handins", end: 5 * 3600, n: 18, of: 30), stale: true),
    Spec(name: "teacher-grading", state: s("grading", end: 86_400, n: 12, m: 3)),
    Spec(name: "teacher-grading-no-late", state: s("grading", end: 86_400, n: 12)),
    Spec(name: "teacher-grades-release", state: s("grades", end: 86_400, n: 40)),
    // Phase 10. The celebration is one frame (the peak of the check bounce); every other `.done` and every running exam stays plain.
    Spec(name: "project-handed-in-celebration-peak", state: s("project", end: 5 * 3600, done: true), peak: true),
    Spec(name: "exam-handed-in-celebration-peak", state: s("exam", end: 3000, opens: -1200, done: true), peak: true),
    Spec(name: "project-handed-in-tinted", state: s("project", end: 5 * 3600, done: true), style: .accented),
    Spec(name: "project-ramadan", state: s("project", end: 6 * 3600 + 7200, due: 6 * 3600), seasonDay: ramadanDay),
    Spec(name: "project-ramadan-tinted", state: s("project", end: 6 * 3600 + 7200, due: 6 * 3600), seasonDay: ramadanDay, style: .accented),
    Spec(name: "exam-handed-in-ramadan", state: s("exam", end: 3000, opens: -1200, done: true), seasonDay: ramadanDay),
    // The guards: on a Ramadan day a running exam and a teacher's flagged count carry no season and no celebration.
    Spec(name: "exam-running-ramadan-stays-plain", state: s("exam", end: 3000, opens: -1200), seasonDay: ramadanDay),
    Spec(name: "teacher-exam-flagged-ramadan-stays-plain", state: s("exam", end: 3000, opens: -1200, n: 22, m: 2), seasonDay: ramadanDay),
]

@MainActor
func make(_ spec: Spec, _ surface: LiveSurface, _ english: Bool) -> AnyView {
    let state = spec.state(!english)
    let season = spec.seasonDay.flatMap { LiveSeasonVisual.of(MirasLiveLookPolicy.season(state: state, look: MirasLiveLook(), now: $0, timeZone: TimeZone(identifier: "UTC")!)) }
    return AnyView(makeCard(spec, surface, english, season: season)
        .environment(\.liveCelebrationPhase, spec.peak ? .peak : .rest)
        .environment(\.liveRenderStyle, spec.style))
}

@MainActor
private func makeCard(_ spec: Spec, _ surface: LiveSurface, _ english: Bool, season: LiveSeasonVisual?) -> AnyView {
    let face = MirasLiveFace.make(state: spec.state(!english), now: spec.now, stale: spec.stale)
    let deep = MirasPalette.deep
    switch surface {
    case .compact:
        return AnyView(HStack { MirasLiveCompactLeading(face: face); Spacer(); MirasLiveCompactTrailing(face: face, now: spec.now) }
            .padding(.horizontal, 12).frame(maxWidth: .infinity, maxHeight: .infinity)
            .environment(\.layoutDirection, english ? .leftToRight : .rightToLeft))
    case .minimal:
        return AnyView(MirasLiveMinimalView(face: face).frame(maxWidth: .infinity, maxHeight: .infinity))
    case .small:
        return AnyView(MirasLiveFaceView(face: face, surface: .small, now: spec.now, season: season).frame(maxWidth: .infinity, maxHeight: .infinity))
    case .alwaysOn:
        return AnyView(MirasLiveFaceView(face: face, surface: .alwaysOn, now: spec.now, season: season) { GalButtons(arabic: !english, hide: face.showHide) }
            .frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.black))
    case .stand:
        return AnyView(MirasLiveFaceView(face: face, surface: .stand, now: spec.now, season: season) { GalButtons(arabic: !english, hide: face.showHide).padding(.horizontal, 60) }
            .frame(maxWidth: .infinity, maxHeight: .infinity).background(deep))
    default:
        return AnyView(MirasLiveFaceView(face: face, surface: surface, now: spec.now, season: season) { GalButtons(arabic: !english, hide: face.showHide) }
            .frame(maxWidth: .infinity, maxHeight: .infinity).background(deep))
    }
}

final class GalleryTests: XCTestCase {
    @MainActor
    func testWrite() throws {
        guard let path = ProcessInfo.processInfo.environment["LIVE_GALLERY_DIR"], !path.isEmpty else { throw XCTSkip("LIVE_GALLERY_DIR") }
        let entries = specs.map { spec in LiveGalleryEntry(pattern: "miras", state: spec.name) { surface, english in make(spec, surface, english) } }
        let n = try LiveGalleryRenderer.writeAll(entries, to: URL(fileURLWithPath: path, isDirectory: true))
        print("GALLERY PNGs: \(n)")
        XCTAssertGreaterThan(n, 0)
    }
}
