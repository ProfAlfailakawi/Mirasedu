# Android live deadline notice

The local notice follows the nearest student exam or project. After the user has allowed Android notifications and the signed-in page registers this install, the server can start, update, and end the same notice while the app is closed using data-only FCM. The token is registered through the signed-in session route; demo sessions and teacher roles cannot register it. Server delivery is gated by `MIRAS_ANDROID_LIVE_FCM=1` and is off until the server revision is deployed deliberately. No new queue or always-on worker is added; existing Cloud Tasks wake-ups are reused.

FCM carries only action, kind, the student's opaque own-item key, and real event times/counts. It has no title, course, name, grade, question, or free text. The public lock-screen text is fixed: “مِراس · لديك تحديث” or “Miras · You have an update”. The detailed notification is private. Android 16+ requests Live Update promotion and uses the system progress style when promotion is allowed; the system can still show an ordinary ongoing notification. Android 13+ notification permission is requested only when an eligible local notice is due.

The server sender is disabled by default. Rollback by setting `MIRAS_ANDROID_LIVE_FCM=0` (or removing it), then use the prior app build if needed. `google-services.json` remains outside Git.

Android Live Updates documentation was checked 2026-12-13: https://developer.android.com/develop/ui/views/notifications/live-update. FCM delivery, Doze, lock-screen/AOD rendering, RTL, and Android 16 promotion have not been verified on a physical device or emulator for this implementation.
