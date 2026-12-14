import SwiftUI

// MARK: - Miras on Apple Watch
//
// A companion of the iPhone app: the one number that matters for the person's own role (their nearest deadline, what waits to be marked,
// what waits for the administrator), with faces and a Smart Stack card. It has no sign-in of its own and makes no network call: the iPhone
// hands it a ready reading (WatchLink.swift there, `MirasWatchInbox` here on the kit's `WatchVault`). See apple/watch/README.md.

@main
struct MirasWatchApp: App {
    init() {
        WatchKitConfig.relevanceKinds = [MirasWatchKinds.stack]
        MirasWatchInbox.shared.activate()
    }

    var body: some Scene {
        WindowGroup {
            MirasRootView()
        }
        // The system wakes the app in the background when the iPhone sends something (a complication transfer).
        .backgroundTask(.watchConnectivity) {
            await MirasWatchInbox.shared.drain()
        }
    }
}
