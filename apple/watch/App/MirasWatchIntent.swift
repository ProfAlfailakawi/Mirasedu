import AppIntents
import SwiftUI

// MARK: - The Action button (Apple Watch Ultra)
//
// One clear action: «open the deadline». The watch app opens and offers the matching screen to the iPhone (Handoff). Nothing is started,
// handed in, marked or approved from the wrist.

@MainActor
final class MirasWatchRouter: ObservableObject {
    static let shared = MirasWatchRouter()
    /// Set by the Action button; the screen offers its route at once, then clears it.
    @Published var offerNow = false

    func request() {
        offerNow = true
        Task { try? await Task.sleep(nanoseconds: 35_000_000_000); offerNow = false }
    }
}

struct OpenMirasDeadlineIntent: AppIntent {
    static let title: LocalizedStringResource = "افتح الموعد"
    static let description = IntentDescription("Opens Miras on the watch and offers the matching screen on the paired device.")
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        MirasWatchRouter.shared.request()
        return .result()
    }
}

struct MirasWatchShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: OpenMirasDeadlineIntent(), phrases: ["افتح الموعد في \(.applicationName)", "Open the deadline in \(.applicationName)"],
                    shortTitle: "افتح الموعد", systemImageName: "graduationcap")
    }
}
