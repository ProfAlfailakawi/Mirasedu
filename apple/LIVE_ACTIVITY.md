# Exam / project Live Activity (Miras)

The card on the Lock Screen and in the Dynamic Island that counts down to an exam (from an hour before it opens) or to a
project's deadline (its last six hours). It shows the KIND (اختبار / مشروع), a countdown, a progress bar and, once the person
has handed in, «تم التسليم». It never shows an exam or project title, a course, a name, a grade, a score or an answer, and it
never changes any academic record: exams, projects and submissions are only read. No sound, no speech.

## How it runs

| Piece | Where |
|---|---|
| Shared kit (start/update/end, tokens, retry, views) | `apple/LiveActivityKit/` (copied from Order-New-2026, `node verify.mjs`) |
| This app's side (key, bodies, hide, requests) | `apple/ios/App/App/MirasLiveController.swift` |
| Moments, state, words' inputs, decisions | `apple/ios/App/App/Screens/Logic/MirasLiveBuild.swift` (app + widget + tests) |
| Attributes (state is `MirasLiveCardState`) | `apple/ios/App/Shared/MirasShared.swift` |
| Views (Lock Screen, island, small family, Always-On) | `apple/ios/App/MirasWidgets/MirasWidgets.swift` |
| Hide button | `HideMirasLiveActivityIntent` in `Shared/MirasControl.swift` |
| Rules on the server (same moments, windows, wording) | `src/server/live/miras-live.ts`, `src/shared/miras-live-rules.ts` |
| Registrations and dispatcher | `src/server/live/miras-live-service.ts` |
| Routes | `src/server/live/miras-live-routes.ts` (mounted in `server.ts` before the session and durability gates) |
| Wake-up auth, queue, start ledger | `src/server/live/live-trigger.ts` |
| Cloud Tasks booking / APNs | `src/server/live/live-tasks.ts`, `src/server/live/live-apns.ts` |
| Android card | `google/android/.../MirasLive*.java`, page side `src/native-live.ts` |

The state the card carries is five fields: `kind`, `opens`, `end`, `arabic`, `done`. Dates are seconds since 2001, the same
bytes the server pushes. `apple/NativeTests/Tests/NativeCoreTests/miras-live-contract.json` is compared by the server test
(`tests/miras-live.test.ts`) with the server's own states (a difference fails it; `UPDATE_LIVE_CONTRACT=1` rewrites it on purpose) and decoded by `MirasLiveBuildTests`.

### What starts a card
* The app open: the screens' own reading (only one the network answered, never the offline copy) (student state or teacher workspace) hands `MirasLive.sync` the moments; it starts,
  updates and ends the card.
* The app closed: the server starts it through the push-to-start token (iOS 17.2+) once per device and moment (a ledger
  document `mirasLiveStarts/<hash(device|moment)>`, written with a transaction that fails when it exists). Registering a card
  or hiding one writes the same entry, so a card is never started twice and never started again after «إخفاء» or a swipe.
* A card the server started registers its update token with the device key (`/register-device`), which the server gave the
  install when it registered the start token. No page is needed. The key lives as long as the phone is used: using it renews it
  (at most once a day) and it expires after 90 days of no use.

### What ends or changes a card
* A project returned to the student follows the teacher's resubmission window (`returnExceptionUntil`) while it runs.
* The person hands in: «تم التسليم» for 15 minutes, then it goes (server push and the phone's own sync). A returned submission
  does not count as handed in.
* The time passes: «انتهى الوقت» for 15 minutes, then it goes.
* The exam or project is deleted, moved out of the window or the person loses the course: the card ends at once (the next wake).
* One alert, ten minutes before an exam of 20 minutes or more ends, student only, generic words, no sound requested.
* «إخفاء»: ends it on this device and unregisters its token. It marks nothing handed in.
* Sign-out or another account: `MirasLive.forget()` ends every card, removes the start token (queued, retried) and clears the
  hidden mark and the device key.
* The switch (المزيد, and the sidebar on iPad/Duo-open): off ends the card and tells the server to stop starting cards here.
  The system switch (Settings, Live Activities) is observed too.

### Wake-ups (free tier)
Cloud Run gives CPU only while a request is open and the service scales to zero, so nothing polls and there is no Scheduler
job or always-on CPU. The server books Cloud Tasks (the first million operations a month are free), each one name-deduped:
a check when an exam, project or submission is saved (one task per ten-second slot, for the people it concerns who have a card
or a start token), the moment a window opens, the moment an exam opens (one push, so «starts in» becomes «ends in»), the alert, the end, and a check about every 30 minutes while a card is up.
Registering a card books its end and heartbeat. Each task is signed with a Google OIDC token by one dedicated service account;
the route accepts nothing else, checks the audience host and fails closed. A wake request returns 204 at once when a run is in
progress (only one caller owns the run and waits for it, with a catch attached); runs are spaced 20 seconds per person and at
most 20 seconds long; anything left over is booked as tasks.

Reads per wake (Firestore Standard): the moments come from the server's in-memory database, so none are read. A wake reads at
most two small queries of at most eight documents (the person's cards and start tokens). An exam or project edit finds the
people of one course with at most two queries of 200 documents, at most once a minute per course. People with nothing
registered cost no task. Edits made outside this server are caught by the 30-minute check.

User-facing paths never wait on a card: the save hooks are fire-and-forget with a catch, and a card failure never fails a save
or a registration.

## Deploy steps (owner)
1. Merge, then deploy the server the usual way. The service keeps its traffic pinned to a tagged revision, so the new revision
   needs the usual tag, smoke test and traffic move.
2. `bash scripts/setup-live-activity-events.sh` once (idempotent; read-only look first; enables Cloud Tasks, creates the queue
   and the trigger service account, grants the minimum roles, sets `LIVE_WAKE_QUEUE`, `LIVE_WAKE_URL`, `LIVE_TRIGGER_SA`,
   `LIVE_EVENTS_HOSTS` on the container that serves). It does not change the active gcloud account. Because traffic is pinned
   the environment change makes a revision with no traffic: it stops there; smoke-test it, then run it again with `--promote`.
   Without the variables nothing is booked and the card only follows the open app.
3. APNs: `APNS_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID` (and `APNS_ENV=sandbox` for developer builds) are already
   on the service for the older alert push; the Live Activity push uses the same key on the topic `<bundle>.push-type.liveactivity`.
4. Next Apple build number must exceed 2026121103 (release tooling overrides `CURRENT_PROJECT_VERSION`; the project says 10).
5. Android: versionCode 13.

## Tests
* `node node_modules/.bin/tsx --test tests/miras-live.test.ts tests/miras-live-android.test.ts` (server rules, auth, queue, ledger,
  dispatcher on an in-memory store with a fake APNs, routes, contract file; Android's logic through the page's builder).
* `cd apple/NativeTests && swift test` (moments, windows, decisions, the server contract decoded by the app).
* `cd apple/LiveActivityKit && swift test && node verify.mjs`.
* `cd google/android && ./gradlew :app:testDebugUnitTest`.

## Limits that are real
* Android has no push-to-start: its card follows the page and is not started from the server while the app is closed. A teacher
  has the iPhone/server card for the exams they own, and no Android card (deferred).
* An exam being sat (the proctored page wrote «قيد الحل») shows no card and is not «handed in»: the card steps aside while the
  page owns the screen, the same as the phone's own briefing.
* The card cannot be tested end to end without a device and a real APNs key; pushes were verified against a fake sender, and the
  views were compiled but not looked at on a device.
* Extensions made to a project by editing outside this server wait for the 30-minute check.
