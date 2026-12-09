import AppKit
import SwiftUI

// MARK: - «مِراس الآن» in the menu bar
//
// A live glance at the reading the native screens already made for the signed-in person (MirasCompanion):
// the exam or activity running now or next, with its countdown, and the two counters. Nothing is fetched
// here and nothing is invented: with no reading yet, it says so. Another account never sees the previous one's
// (the companion clears itself on sign-out). The buttons only bring a screen forward; during a proctored
// exam the page announces no sections, so they stay disabled and the exam's own flow is untouched.

struct MacMenuBarLabel: View {
    @ObservedObject private var companion = MirasCompanion.shared

    var body: some View {
        let running = companion.briefing?.focus(at: Date())?.running == true
        Image(systemName: running ? "graduationcap.fill" : "graduationcap")
            .accessibilityLabel(running ? "مِراس: نشاط يجري الآن" : "مِراس الآن")
    }
}

struct MacMenuBarStatus: View {
    @ObservedObject var model: ShellModel
    @ObservedObject private var companion = MirasCompanion.shared
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let briefing = companion.briefing {
                TimelineView(.periodic(from: .now, by: 30)) { context in
                    glance(briefing, now: context.date)
                }
            } else {
                VStack(spacing: 8) {
                    Image(systemName: "graduationcap").font(.title2).foregroundStyle(KitTheme.accent)
                    Text(model.signedIn ? "افتح أحد أقسامك في مِراس لتظهر حالتك هنا." : "سجّل الدخول في مِراس لتظهر حالتك هنا.")
                        .font(.callout).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 18)
            }
            Divider()
            footer
        }
        .padding(14)
        .frame(width: 330)
        .tint(KitTheme.accent)
        .environment(\.layoutDirection, .rightToLeft)
        .environment(\.locale, Locale(identifier: "ar-u-nu-latn"))
    }

    @ViewBuilder
    private func glance(_ b: MirasBriefing, now: Date) -> some View {
        let focus = b.focus(at: now)
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                Circle().fill(focus?.running == true ? KitTheme.success : KitTheme.accent).frame(width: 7, height: 7)
                Text(focus?.running == true ? "يجري الآن" : "التالي").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                Spacer()
            }
            if let focus {
                VStack(alignment: .leading, spacing: 3) {
                    Text(focus.item.title).font(.system(.headline, design: .rounded)).lineLimit(2)
                    if !focus.item.course.isEmpty {
                        Text(focus.item.course).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                    }
                    if let target = Self.target(focus.item, running: focus.running) {
                        Text("\(focus.running ? "ينتهي" : "يبدأ") \(target, style: .relative)")
                            .font(.caption.monospacedDigit()).foregroundStyle(KitTheme.accent)
                    }
                }
            } else {
                Text("لا نشاط موقوت قادم").font(.callout).foregroundStyle(.secondary)
            }
            HStack(alignment: .top, spacing: 10) {
                counter(b.primaryCount, b.primaryLabel, strong: b.primaryCount > 0)
                counter(b.secondaryCount, b.secondaryLabel, strong: false)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private static func target(_ item: MirasBriefing.Item, running: Bool) -> Date? {
        running ? item.end : item.start
    }

    private func counter(_ value: Int, _ label: String, strong: Bool) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(verbatim: "\(value)").font(KitTheme.number(.title3)).foregroundStyle(strong ? KitTheme.accent : KitTheme.textPrimary)
            Text(label).font(.caption2).foregroundStyle(.secondary).lineLimit(2).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// Teacher: the exam monitor (the teacher home). Student: the exams screen. Only if the page offers it.
    private var examDestination: (id: String, title: String)? {
        let teacher = companion.briefing?.role == "teacher" || MirasNative.shared.info?.role.isTeacher == true
        let id = teacher ? "home" : "quizzes"
        guard model.destinations.contains(where: { $0.id == id }) else { return nil }
        return (id, teacher ? "مراقبة الاختبار" : "اختباري القادم")
    }

    private var footer: some View {
        HStack {
            Button { showApp() } label: { Label("افتح مِراس", systemImage: "macwindow") }
            Spacer()
            if let exam = examDestination {
                Button {
                    showApp()
                    model.open(exam.id)
                } label: { Label(exam.title, systemImage: "checklist") }
            }
        }
        .buttonStyle(.bordered)
        .controlSize(.small)
    }

    private func showApp() {
        openWindow(id: "main")
        NSApplication.shared.activate(ignoringOtherApps: true)
    }
}
