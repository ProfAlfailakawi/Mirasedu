import Foundation

// Phase 10 (charter 4.4 and 4.6) for Mirasedu's one Live Activity: WHEN the card may celebrate and WHEN it may carry a season's
// touch. Pure Foundation plus the kit's pure rules, so the tests run the file that ships. The drawing is the kit's
// (LiveKitCelebrationViews.swift) and the face's (MirasLiveFaceView.swift); this file only decides.
//
// Mirasedu is exam software. Two lines this file draws and the tests hold:
//   1. Only «تم التسليم» celebrates: a student's own project or exam that reached its final handed-in state, once, from a fresh
//      push. Never a card of a running exam, never a count, never a flagged (integrity) card, never a teacher's card, never a
//      score or a grade (the card carries none).
//   2. No season's touch on a running exam session or an integrity card.
// Both are visual only: no sound, no speech.

/// The person's two switches («الاحتفال» and «المواسم»). On unless turned off. The widget extension cannot read the app's
/// defaults (no App Groups), so the app mirrors them into the shared keychain item the extension already reads (MirasShared).
struct MirasLiveLook: Codable, Equatable {
    var celebrationEnabled = true
    var seasonsEnabled = true

    init(celebrationEnabled: Bool = true, seasonsEnabled: Bool = true) {
        self.celebrationEnabled = celebrationEnabled
        self.seasonsEnabled = seasonsEnabled
    }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        celebrationEnabled = try c.decodeIfPresent(Bool.self, forKey: .celebrationEnabled) ?? true
        seasonsEnabled = try c.decodeIfPresent(Bool.self, forKey: .seasonsEnabled) ?? true
    }
    private enum Keys: String, CodingKey { case celebrationEnabled, seasonsEnabled }
}

enum MirasLiveLookPolicy {
    /// The hard switches. Rolling a feature back is changing one of these to `false` (a one-line revert).
    static let celebrationAvailable = true
    static let seasonsAvailable = true

    /// Where a card remembers which hand-ins already celebrated. The widget extension keeps its own (no App Groups), so the memory lives
    /// where the card is drawn.
    static var celebrationStore: LiveCalmStore { LiveCalmStore(prefix: "miras.live.ext") }

    /// The kinds that can reach a handed-in ending: a student's own project or exam. A teacher's cards never hand anything in.
    static let handInKinds: Set<String> = ["project", "exam"]

    /// The kinds that may carry a season's touch: a student's own cards. A teacher's cards (handins, grading, grades), a returned
    /// submission and a private extension never do, whether or not they carry counts.
    static let seasonKinds: Set<String> = ["project", "exam"]

    /// A card that is a running exam session or an integrity card: it stays exactly as it is, without any celebration or season.
    static func isExamSessionOrIntegrity(_ state: MirasLiveCardState) -> Bool {
        if state.kind == "exam" && !state.done { return true }
        if state.n != nil || state.m != nil { return true }   // a teacher's counts and the flagged count
        return false
    }

    /// The celebration request for `state`, or nil when this card never celebrates. `slot` is "lock" for the Lock Screen card and
    /// "expanded" for the expanded island. The kit's gate then still refuses old news and a key that already played.
    static func celebration(state: MirasLiveCardState, look: MirasLiveLook, slot: String, stale: Bool) -> LiveCelebrationRequest? {
        guard celebrationAvailable, look.celebrationEnabled else { return nil }
        guard state.done, handInKinds.contains(state.kind), !isExamSessionOrIntegrity(state) else { return nil }
        guard let doneAt = state.doneAt else { return nil }   // no time from the push, no moment
        return LiveCelebrationRequest(ending: .handedIn, eventKey: eventKey(state), finalAt: doneAt, isOld: stale, slot: slot)
    }

    /// One value per hand-in: the kind, the moment's end and the hand-in time, the same on every render and every device.
    static func eventKey(_ state: MirasLiveCardState) -> String {
        "miras.\(state.kind).\(Int(state.end.timeIntervalSince1970)).\(Int((state.doneAt ?? .distantPast).timeIntervalSince1970))"
    }

    /// The season at `now` for this card. Ramadan only (computed on the device by the kit): the app injects no exam or
    /// competition windows because the card carries only its own moment, not the person's calendar. `.none` on a running exam
    /// session and on an integrity card.
    static func season(state: MirasLiveCardState, look: MirasLiveLook, now: Date, timeZone: TimeZone = .current) -> LiveSeason {
        guard seasonsAvailable, look.seasonsEnabled, seasonKinds.contains(state.kind), !isExamSessionOrIntegrity(state) else { return .none }
        return LiveSeasonCalendar.current(now: now, windows: LiveSeasonWindows(), timeZone: timeZone)
    }
}
