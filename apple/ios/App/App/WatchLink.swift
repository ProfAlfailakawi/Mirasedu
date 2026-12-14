import Foundation

// MARK: - The Apple Watch: the same reading the screens, the widgets and the Live Activity already have
//
// What crosses: a `WatchSnapshot` built from what the screens already loaded (kinds, times and counts; no name, no email, no course, no
// title, no mark, no cookie, no token). The sending itself (the three paths, the sixty-item cap, the quarter-hour rule) is the shared
// kit's `WatchKitPhoneLink`; this file only decides what Miras says. See apple/watch/README.md.

@MainActor
final class MirasWatchLink: NSObject {
    static let shared = MirasWatchLink()

    private static let readingKey = "miras.watch.reading"
    /// Set only by `signedOut()`, cleared by the next reading.
    private static let forgottenKey = "miras.watch.forgotten"
    private static let countsKey = "miras.watch.counts"

    private struct Stored: Codable {
        var reading: MirasWristReading
        var readAt: Date
    }

    private var stored: Stored?

    private override init() {
        let dec = JSONDecoder()
        dec.dateDecodingStrategy = .secondsSince1970
        stored = UserDefaults.standard.data(forKey: Self.readingKey).flatMap { try? dec.decode(Stored.self, from: $0) }
        super.init()
        WatchKitPhoneLink.shared.source = { [unowned self] now in self.snapshot(at: now) }
    }

    /// At launch, before anything else: the app may have been started in the background only to answer the watch.
    func activate() {
        WatchKitPhoneLink.shared.activate()
    }

    /// A student's reading from a state a network answer just filled (`readAt` is when it arrived, so the wrist is never made to look fresher).
    func student(state: MRow, account: String, readAt: Date) {
        keep(MirasWristReading.student(state: state, account: account, now: readAt), readAt: readAt)
    }

    /// A teacher's or an administrator's reading from a workspace a network answer just filled.
    func teacher(role: String, account: String, workspace: MirasWorkspace, waiting: Int, readAt: Date) {
        let counts = serverCounts(for: account)
        keep(MirasWristReading.teacher(role: role, account: account, workspace: workspace, waiting: waiting, counts: counts, now: readAt), readAt: readAt)
    }

    /// The teacher's counts the server holds (sitting, flagged, late, handed in). Meant to be called with the moments
    /// `MirasLive.fetchTeacherMoments` receives; until it is, the wrist shows the counts it has and leaves the rest out.
    func serverMoments(_ moments: [MirasLiveMoment], account: String, readAt: Date = Date()) {
        let counts = MirasWristServerCounts.from(moments)
        UserDefaults.standard.set(["account": MirasWristWire.hash(account), "sitting": counts.sitting ?? -1, "flagged": counts.flagged ?? -1, "late": counts.late ?? -1,
                                   "handedIn": counts.handedIn ?? -1, "roster": counts.roster ?? -1] as [String: Any], forKey: Self.countsKey)
        guard var s = stored, s.reading.event == MirasWristWire.hash(account), var t = s.reading.teacher else { return }
        t.late = counts.late
        t.handedIn = counts.handedIn
        t.roster = counts.roster
        t.exam?.sitting = counts.sitting
        t.exam?.flagged = counts.flagged
        s.reading.teacher = t
        s.readAt = readAt
        keep(s.reading, readAt: readAt)
    }

    private func serverCounts(for account: String) -> MirasWristServerCounts? {
        guard let d = UserDefaults.standard.dictionary(forKey: Self.countsKey), d["account"] as? String == MirasWristWire.hash(account) else { return nil }
        func v(_ k: String) -> Int? { (d[k] as? Int).flatMap { $0 >= 0 ? $0 : nil } }
        return MirasWristServerCounts(sitting: v("sitting"), flagged: v("flagged"), late: v("late"), handedIn: v("handedIn"), roster: v("roster"))
    }

    private func keep(_ reading: MirasWristReading, readAt: Date) {
        UserDefaults.standard.removeObject(forKey: Self.forgottenKey)
        stored = Stored(reading: reading, readAt: readAt)
        save()
        WatchKitPhoneLink.shared.schedulePush()
    }

    /// Signed out, or another account: nothing of the last person stays on the watch either.
    func signedOut() {
        stored = nil
        UserDefaults.standard.removeObject(forKey: Self.readingKey)
        UserDefaults.standard.removeObject(forKey: Self.countsKey)
        UserDefaults.standard.set(true, forKey: Self.forgottenKey)
        WatchKitPhoneLink.shared.schedulePush()
    }

    private func save() {
        let enc = JSONEncoder()
        enc.dateEncodingStrategy = .secondsSince1970
        if let s = stored, let data = try? enc.encode(s) { UserDefaults.standard.set(data, forKey: Self.readingKey) }
    }

    /// The snapshot for `now`, or nil when there is nothing to say (no reading yet and the account was not forgotten).
    func snapshot(at now: Date) -> WatchSnapshot? {
        let zone = MirasWristReading.kuwait
        let reading = stored.map { MirasWristWire.snapshot($0.reading, readAt: $0.readAt, sentAt: now, zone: zone) }
        return WatchSnapshot.outgoing(reading: reading, forgotten: UserDefaults.standard.bool(forKey: Self.forgottenKey), at: now, zone: zone)
    }
}
