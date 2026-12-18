import Foundation

// The calm charter for Mirasedu's one Live Activity (apple/LiveActivityKit/CALM.md): the kit's engine, hide memory, alert policy,
// permission question and counters, bound to this app's kinds. Pure Foundation + the kit's Calm files, so the tests run the code that
// ships. src/server/live/miras-live.ts ports `pick` and the alert verdict; miras-live-calm-contract.json is written from the
// server and read by this app's tests, so the two cannot drift apart.

enum MirasLiveCalm {
    /// The kinds this app registers for the counters (`LiveMetrics.record(allowed:)`): static labels, never an id or a name.
    static let metricKinds: Set<String> = Set(MirasLiveRules.kinds.map { "miras." + $0 })
    static func metricKind(_ kind: String) -> String { "miras." + kind }

    /// The kinds a role can receive, as the «شاشة القفل» page lists them.
    static func kinds(teacher: Bool) -> [String] {
        teacher ? ["exam", "handins", "grading", "grades"] : ["exam", "project", "returned", "extension"]
    }

    /// The first settings of a phone that never saved any. The administrator teaches too, but wants quiet: only their own exam
    /// running now («اختباراتك») is on; hand-ins, marking and unreleased grades start off and can be switched on from the page.
    static func defaultSettings(admin: Bool) -> LiveCalmSettings {
        var s = LiveCalmSettings()
        if admin { for kind in ["handins", "grading", "grades"] { s.setCard(kind, on: false) } }
        return s
    }

    /// The page's state: the app's own on/off flag is the main switch, and it reads off too when every kind of the role is off
    /// (no card can start then). The per-kind choices are kept under it.
    static func screenSettings(_ stored: LiveCalmSettings, switchOn: Bool, teacher: Bool) -> LiveCalmSettings {
        var s = stored
        s.allOff = !switchOn || kinds(teacher: teacher).allSatisfy { stored.disabledCards.contains($0) }
        return s
    }

    /// A change made on the page, as what is stored: the main switch going on with every kind of the role off brings them back.
    static func storing(_ edited: LiveCalmSettings, shown: LiveCalmSettings, teacher: Bool) -> LiveCalmSettings {
        var s = edited
        s.allOff = false
        let kinds = kinds(teacher: teacher)
        if shown.allOff, !edited.allOff, kinds.allSatisfy({ edited.disabledCards.contains($0) }) {
            for kind in kinds { s.setCard(kind, on: true) }
        }
        return s
    }

    /// A moment as a candidate of the engine. The eventKey is the moment's own key: a hidden moment stays hidden, a NEW one
    /// («returned» again, with a new window) has a new key and shows.
    static func candidate(_ m: MirasLiveMoment) -> LiveCandidate {
        LiveCandidate(key: m.key, kind: m.kind, priority: LivePriorityClass(rawValue: m.cls) ?? .endsSoonest,
                      endsAt: m.queue ? nil : m.end, rank: MirasLiveRules.rank[m.kind] ?? 9, tiebreak: "", eventKey: m.key)
    }

    /// Exactly one primary among the moments inside their window (not handed in, not over), minus what the person hid or switched
    /// off; the rest is the chip.
    static func pick(_ moments: [MirasLiveMoment], now: Date, hide: LiveHideMemory, settings: LiveCalmSettings) -> LivePick {
        let current = moments.filter { $0.doneAt == nil && $0.showFrom <= now && now < $0.end }
        return LivePriorityEngine.pick(current.map(candidate), hide: hide, settings: settings)
    }

    // MARK: Sound

    /// Rule 3: one sound, at a decisive moment only (an exam's last ten minutes; a project given back).
    static func verdict(kind: String, settings: LiveCalmSettings, now: Date, calendar: Calendar = .current) -> LiveAlertVerdict {
        LiveAlertPolicy.verdict(decisive: MirasLiveRules.decisive.contains(kind), kindAlertsOn: settings.alertsAllowed(kind: kind),
                                quiet: settings.quiet, now: now, calendar: calendar)
    }

    /// What the registration sends so the SERVER keeps the same choices: the kinds switched off, the muted decisive kinds,
    /// the quiet window as «startMinute-endMinute» (or nothing), and the phone's UTC offset in seconds.
    static func serverFields(settings: LiveCalmSettings, tz: TimeZone = .current, now: Date = Date()) -> [String: String] {
        var out = ["tz": String(tz.secondsFromGMT(for: now))]
        let muted = settings.mutedAlerts.filter { MirasLiveRules.decisive.contains($0) }.sorted()
        if !muted.isEmpty { out["mute"] = muted.joined(separator: ",") }
        let off = settings.disabledCards.filter { MirasLiveRules.kinds.contains($0) }.sorted()
        if !off.isEmpty { out["off"] = off.joined(separator: ",") }
        if settings.quiet.enabled { out["quiet"] = "\(settings.quiet.startMinute)-\(settings.quiet.endMinute)" }
        return out
    }

    // MARK: Permission (rule 8)

    /// The first moment that deserves the question: a decisive card is about to be shown (an exam in its window, a project
    /// given back). Never at launch, never twice.
    static func worthyEvent(_ pick: LivePick) -> Bool {
        guard let kind = pick.primary?.kind else { return false }
        return MirasLiveRules.decisive.contains(kind)
    }

    // MARK: Fallback (rules 10 and 11)

    /// What a person who switched cards off (or whose phone cannot show one) gets for a decisive moment: nothing, or one
    /// ordinary notification, silent in quiet hours. Wired to a real notification in a later phase (see LIVE_ACTIVITY.md).
    static func fallback(kind: String, cardVisible: Bool, alreadyNotified: Bool, settings: LiveCalmSettings, now: Date, calendar: Calendar = .current) -> LiveDelivery {
        settings.fallback.delivery(cardVisible: cardVisible, alreadyNotified: alreadyNotified,
                                   verdict: verdict(kind: kind, settings: settings, now: now, calendar: calendar))
    }

    /// The state of the question. An answer wins; then the switch's own value; then a phone that already ran the first
    /// release (device id or key) counts as allowed, so an update never takes its card away. Only a fresh install is asked.
    static func permissionStatus(answeredYes: Bool?, switchValue: Bool?, hadFirstRelease: Bool) -> LivePermissionStatus {
        if let yes = answeredYes { return yes ? .allowed : .denied }
        if let on = switchValue { return on ? .allowed : .denied }
        return hadFirstRelease ? .allowed : .notDetermined
    }

    /// «Asked» is written only when the question really reached the screen; otherwise the same state comes back and the
    /// question is still waiting for the next worthy look.
    static func recordingAsked(_ state: LivePermissionState, shown: Bool, now: Date) -> LivePermissionState {
        var next = state
        if shown { next.recordAsked(now: now) }
        return next
    }
}
