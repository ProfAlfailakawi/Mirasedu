import SwiftUI

// MARK: - The wrist's screens
//
// One scrolling screen per role: the hero first (a counter, a number or a word), the little that belongs under it, then how old the
// reading is when it is not brand new, and «افتح على الآيفون». The crown scrolls and nothing else. Always On: nothing moves each
// second; the live counters are swapped for a still word. Nothing here changes anything: every action opens the iPhone.

struct MirasRootView: View {
    @ObservedObject private var inbox = MirasWatchInbox.shared
    @ObservedObject private var router = MirasWatchRouter.shared
    @Environment(\.scenePhase) private var scenePhase
    private let text = MirasWatchText.current

    var body: some View {
        NavigationStack {
            TimelineView(.everyMinute) { context in
                MirasWristScreen(snapshot: inbox.snapshot, now: context.date, text: text, offerNow: router.offerNow)
            }
            .navigationTitle(text.appName)
            .containerBackground(Color.black, for: .navigation)
        }
        .tint(MirasWatchStyle.violet)
        .watchKitTheme(MirasWatchStyle.theme)
        .watchLanguage(text)
        .onAppear { inbox.becameActive() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { inbox.becameActive() }
        }
    }
}

struct MirasWristScreen: View {
    let snapshot: WatchSnapshot?
    let now: Date
    let text: MirasWatchText
    var offerNow = false

    var body: some View {
        let model = MirasWristModel.make(snapshot, now: now)
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                switch model.kind {
                case .waiting:
                    WatchKitStateCard(symbol: "iphone", lines: text.lines(title: text.waiting, detail: text.waitingDetail))
                case .signedOut:
                    WatchKitStateCard(symbol: "person.crop.circle.badge.exclamationmark", lines: text.lines(title: text.signedOut))
                case .stale:
                    WatchKitStateCard(symbol: "clock.arrow.circlepath", lines: text.lines(title: text.stale, detail: text.staleDetail, footnote: model.updatedLine(now: now, text: text)))
                    MirasHandoffButton(route: "alerts", label: text.handoff, activityType: handoffType)
                case .openOnPhone:
                    WatchKitStateCard(symbol: "iphone", lines: text.lines(title: text.openOnPhone, detail: text.openOnPhoneDetail))
                    MirasHandoffButton(route: "alerts", label: text.handoff, activityType: handoffType)
                case .content:
                    if let r = model.reading {
                        content(r, model)
                        if model.dimmed { Text(text.openToRefresh).font(.caption2).foregroundStyle(.secondary) }
                        if let line = model.updatedLine(now: now, text: text) {
                            Text(line).font(.caption2).foregroundStyle(MirasWatchStyle.amber).frame(maxWidth: .infinity, alignment: .leading)
                        }
                        MirasHandoffButton(route: MirasWristWire.route(for: r.role, reading: r, now: now), label: text.handoff, activityType: handoffType, offerNow: offerNow)
                    }
                }
                WatchKitQuietHoursLink(arabic: text.kit.arabic)
            }
            .padding(.horizontal, 2)
        }
    }

    private var handoffType: String { MirasWristWire.handoffType(bundleID: "com.dralfailakawi.miras") }

    @ViewBuilder
    private func content(_ r: MirasWristReading, _ m: MirasWristModel) -> some View {
        switch r.role {
        case .student: StudentScreen(student: (r.student ?? MirasWristReading.Student()).effective(at: now), model: m, readAt: m.readAt ?? now, now: now, text: text)
        case .teacher: TeacherScreen(teacher: r.teacher ?? MirasWristReading.Teacher(), model: m, now: now, text: text)
        case .supervisor: SupervisorScreen(supervisor: r.supervisor ?? MirasWristReading.Supervisor(), model: m, text: text)
        case .phone: EmptyView()
        }
    }
}

// MARK: - Student: the nearest deadline, my deadlines, what was returned, the exam being sat

private struct StudentScreen: View {
    let student: MirasWristReading.Student
    let model: MirasWristModel
    let readAt: Date
    let now: Date
    let text: MirasWatchText
    @Environment(\.watchKitTheme) private var theme

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let close = student.sitting {
                // An exam is being sat: the counter and nothing else.
                Text(text.sitting).font(.caption.weight(.semibold)).foregroundStyle(MirasWatchStyle.violet)
                WatchDeadlineFace(deadline: close, readAt: readAt, now: now, words: text.kit, zone: model.zone, reachedText: text.timeIsOver, near: .infinity)
                Text(text.timeLeft).font(.caption2).foregroundStyle(.secondary)
            } else {
                if let back = student.returnedUntil {
                    Text(text.returned).font(.caption.weight(.semibold)).foregroundStyle(theme.highlight)
                    WatchDeadlineFace(deadline: back, readAt: readAt, now: now, words: text.kit, zone: model.zone, reachedText: text.timeIsOver)
                    Text(text.returnedLine(remaining: max(back.timeIntervalSince(now), 0))).font(.footnote)
                }
                if let first = student.due.first {
                    DueRow(due: first, readAt: readAt, now: now, text: text, zone: model.zone, hero: student.returnedUntil == nil)
                    if student.due.count > 1 {
                        Text(text.myDeadlines).font(.caption2.weight(.semibold)).foregroundStyle(.secondary).padding(.top, 2)
                        ForEach(Array(student.due.dropFirst().enumerated()), id: \.offset) { _, d in
                            DueRow(due: d, readAt: readAt, now: now, text: text, zone: model.zone, hero: false)
                        }
                    }
                } else if student.returnedUntil == nil {
                    if let k = student.doneKind {
                        Image(systemName: "checkmark.circle.fill").font(.largeTitle).foregroundStyle(theme.accent)
                        Text(text.handedIn).font(.headline)
                        Text(text.kindName(k)).font(.footnote).foregroundStyle(.secondary)
                    } else {
                        WatchKitStateCard(symbol: "graduationcap", lines: text.lines(title: text.nothingSoon))
                    }
                }
            }
        }
        .opacity(model.dimmed ? 0.45 : 1)
    }
}

private struct DueRow: View {
    let due: MirasWristReading.Due
    let readAt: Date
    let now: Date
    let text: MirasWatchText
    let zone: TimeZone
    let hero: Bool
    @Environment(\.watchKitTheme) private var theme

    var body: some View {
        let target = due.target(at: now)
        if hero {
            VStack(alignment: .leading, spacing: 4) {
                Label(due.isOpening(at: now) ? text.opensLine(due.kind, until: max(target.timeIntervalSince(now), 0)) : text.kindName(due.kind),
                      systemImage: due.kind == .exam ? "checklist" : "paperplane")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(theme.accent)
                    .lineLimit(2)
                WatchDeadlineFace(deadline: target, readAt: readAt, now: now, words: text.kit, zone: zone, reachedText: text.timeIsOver)
            }
        } else {
            HStack(spacing: 6) {
                Circle().fill(theme.color(for: WatchDeadline.tone(deadline: target, now: now))).frame(width: 8, height: 8)
                Text(due.isOpening(at: now) ? text.opensLine(due.kind, until: max(target.timeIntervalSince(now), 0)) : text.dueLine(due.kind, remaining: max(target.timeIntervalSince(now), 0)))
                    .font(.footnote)
                    .lineLimit(2)
                Spacer(minLength: 0)
            }
        }
    }
}

// MARK: - Teacher: what waits to be marked, the exam running now

private struct TeacherScreen: View {
    let teacher: MirasWristReading.Teacher
    let model: MirasWristModel
    let now: Date
    let text: MirasWatchText
    @Environment(\.watchKitTheme) private var theme

    private var runningExam: MirasWristReading.Exam? {
        guard let e = teacher.exam, e.end > now, (e.opens.map { $0 <= now } ?? true) else { return nil }
        return e
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if teacher.grading > 0 {
                WatchCountBadge(count: teacher.grading)
                Text(text.gradingLine(teacher.grading)).font(.footnote.weight(.semibold))
                if let late = teacher.late, late > 0 { Text(text.lateLine(late)).font(.caption).foregroundStyle(theme.near) }
            } else {
                Text(text.nothingWaiting).font(.headline)
            }
            if let e = runningExam {
                Text(text.examRunning).font(.caption.weight(.semibold)).foregroundStyle(MirasWatchStyle.violet).padding(.top, 2)
                if let n = e.sitting {
                    Text([text.sittingLine(n), (e.flagged ?? 0) > 0 ? text.alertsLine(e.flagged ?? 0) : ""].filter { !$0.isEmpty }.joined(separator: " · ")).font(.footnote)
                }
                Text(text.examClosesAt(WatchKitFreshness.clock(e.end, zone: model.zone))).font(.caption2).foregroundStyle(.secondary)
            } else if let e = teacher.exam, e.end > now, let o = e.opens {
                Text(text.examOpensAt(WatchKitFreshness.clock(o, zone: model.zone))).font(.caption).foregroundStyle(.secondary).padding(.top, 2)
            }
            if let h = teacher.handedIn {
                Text(text.handedInLine(h, of: teacher.roster ?? 0)).font(.footnote)
                if let r = teacher.roster, r > 0 { ProgressView(value: min(Double(h) / Double(r), 1)).tint(theme.accent) }
            }
        }
        .opacity(model.dimmed ? 0.45 : 1)
    }
}

// MARK: - Administrator: what waits for them

private struct SupervisorScreen: View {
    let supervisor: MirasWristReading.Supervisor
    let model: MirasWristModel
    let text: MirasWatchText

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if supervisor.requests > 0 {
                WatchCountBadge(count: supervisor.requests)
                Text(text.requestsLine(supervisor.requests)).font(.footnote.weight(.semibold))
            } else {
                Text(text.nothingWaiting).font(.headline)
            }
        }
        .opacity(model.dimmed ? 0.45 : 1)
    }
}

// MARK: - «افتح على الآيفون»

/// One tap marks the route as the watch's current activity, so the iPhone offers it (Handoff). The Action button can offer the route at once.
struct MirasHandoffButton: View {
    let route: String
    let label: String
    let activityType: String
    var offerNow = false
    @State private var active = false

    var body: some View {
        Button {
            offer()
        } label: {
            Label(label, systemImage: "iphone")
        }
        .userActivity(activityType, isActive: active) { activity in
            activity.isEligibleForHandoff = true
            activity.userInfo = [MirasWristWire.routeKey: WatchHandoff.route(route) ?? ""]
            activity.title = label
        }
        .onAppear { if offerNow { offer() } }
        .onChange(of: offerNow) { _, now in if now { offer() } }
    }

    private func offer() {
        active = true
        // Offered for a moment, then withdrawn, so the next tap offers it again.
        Task { try? await Task.sleep(nanoseconds: 30_000_000_000); active = false }
    }
}
