import SwiftUI
import WatchConnectivity
import WatchKit
import WidgetKit

// MARK: - What arrives from the iPhone, and the one tap it may cause
//
// The kit's `WatchReceiver` taps lightly whenever a changed reading arrives while the app is on screen. Miras decides its taps itself
// (`MirasWristHaptics`), through the kit's single function `WatchKitHaptic.fire`, and takes the same three paths (application context,
// complication transfer, an answer to its own request) with the kit's own `WatchKitInbox` (the newest wins) and `WatchVault`.
// A tap that arrives while the app is not on screen waits a few minutes for the person's wrist, then is dropped: when the app is
// suspended a tap is best-effort (the system decides when it wakes the app), and reliable only on screen.

@MainActor
final class MirasWatchInbox: NSObject, ObservableObject {
    static let shared = MirasWatchInbox()

    @Published private(set) var snapshot: WatchSnapshot?
    private var lastAsked: Date = .distantPast
    private var waiting: (tap: MirasWristTap, until: Date)?
    private var timer: Task<Void, Never>?

    private override init() {
        snapshot = WatchVault.read()
        super.init()
        #if DEBUG
        // `-MirasWatchRole student|teacher|supervisor|...`: a demo reading for reviewing the screens on a simulator.
        if let key = UserDefaults.standard.string(forKey: "MirasWatchRole") {
            let ago = UserDefaults.standard.integer(forKey: "MirasWatchAgeMinutes")
            let now = Date()
            snapshot = MirasWristReading.demoSnapshot(key, now: now, readAt: ago > 0 ? now.addingTimeInterval(-Double(ago) * 60) : now)
        }
        #endif
    }

    private var session: WCSession? { WCSession.isSupported() ? WCSession.default : nil }

    func activate() {
        guard let s = session, s.delegate == nil else { return }
        s.delegate = self
        s.activate()
    }

    /// The app is on screen: ask the iPhone for its reading (at most once a minute). The answer is the iPhone's stored reading.
    func ask() {
        guard let s = session, s.activationState == .activated, s.isReachable, Date().timeIntervalSince(lastAsked) > 60 else { return }
        lastAsked = Date()
        s.sendMessage([WatchSnapshot.requestKey: 1], replyHandler: { reply in
            MirasWatchInbox.receive(reply)
        }, errorHandler: { error in
            NSLog("[Watch] no answer from the iPhone: %@", String(describing: error))
        })
    }

    /// The system woke the app for data from the iPhone: stay until all of it has arrived (ten seconds at most).
    func drain() async {
        activate()
        guard let s = session else { return }
        var tries = 0
        while tries < 50, s.activationState != .activated || s.hasContentPending {
            try? await Task.sleep(nanoseconds: 200_000_000)
            tries += 1
        }
    }

    // MARK: Arrival

    nonisolated static func absorb(_ new: WatchSnapshot) -> (kept: Bool, before: WatchSnapshot?) {
        let r = WatchKitInbox.absorb(new, into: WatchVault.shared)
        if r.kept, r.changed {
            WidgetCenter.shared.reloadAllTimelines()
            for kind in WatchKitConfig.relevanceKinds { WidgetCenter.shared.invalidateRelevance(ofKind: kind) }
        }
        return (r.kept, r.before)
    }

    nonisolated static func receive(_ payload: [String: Any]) {
        guard let new = WatchSnapshot.from(payload: payload) else { return }
        let result = absorb(new)
        guard result.kept else { return }
        Task { @MainActor in MirasWatchInbox.shared.show(new, before: result.before) }
    }

    private func show(_ new: WatchSnapshot, before: WatchSnapshot?) {
        snapshot = new
        if let tap = MirasWristHaptics.onArrival(before: before, after: new, now: Date()) { deliver(tap) }
        evaluate()
    }

    // MARK: The taps

    private func deliver(_ tap: MirasWristTap) {
        if WKApplication.shared().applicationState == .active {
            play(tap)
        } else {
            // Not on the person's wrist right now: held for a few minutes only; a moment that passed is not tapped later.
            let keep = tap.kind == .call ? MirasWristRules.callFreshness : MirasWristRules.reminderFreshness
            waiting = (tap, Date().addingTimeInterval(keep))
        }
    }

    private func play(_ tap: MirasWristTap) {
        WatchKitHaptic.fire(tap.kind, eventID: tap.eventID, zone: snapshot?.timeZone ?? MirasWristReading.kuwait)
    }

    /// The app came to the front: a held tap (if still fresh) and the timed cues.
    func becameActive() {
        if let held = waiting {
            waiting = nil
            if Date() <= held.until { play(held.tap) }
        }
        ask()
        evaluate()
    }

    /// The timed cues: now if one is due, and a wake-up for the next while the app stays on screen.
    func evaluate() {
        timer?.cancel()
        timer = nil
        guard let s = snapshot else { return }
        let now = Date()
        if WKApplication.shared().applicationState == .active, let tap = MirasWristHaptics.due(s, now: now) { play(tap) }
        guard let next = MirasWristHaptics.nextDue(s, after: now) else { return }
        timer = Task { [weak self] in
            let wait = next.timeIntervalSinceNow
            if wait > 0 { try? await Task.sleep(nanoseconds: UInt64(wait * 1_000_000_000)) }
            guard !Task.isCancelled else { return }
            self?.evaluate()
        }
    }
}

extension MirasWatchInbox: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        guard activationState == .activated else { return }
        MirasWatchInbox.receive(session.receivedApplicationContext)
        Task { @MainActor in
            if WKApplication.shared().applicationState == .active { MirasWatchInbox.shared.ask() }
        }
    }

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        MirasWatchInbox.receive(applicationContext)
    }

    /// Complication transfers arrive here.
    nonisolated func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any]) {
        MirasWatchInbox.receive(userInfo)
    }
}
