# Exam / project Live Activity (Miras)

The ONE card of the app on the Lock Screen and in the Dynamic Island, chosen by the calm engine (`LiveActivityKit/CALM.md`)
among the person's moments. It shows the KIND, a countdown or a count of people, a progress bar and, once the person has handed
in, «تم التسليم». It never shows an exam or project title, a course, a name, a grade, a score or an answer, and it never changes
any academic record: exams, projects and submissions are only read. Nothing payment-adjacent exists in the app's cards. No
sound except the one decisive alert, no speech.

## The cards (phase 4)

| Kind | Whose | Says | Window | Sound |
|---|---|---|---|---|
| `exam` | student, teacher | «starts in» / «ends in» (teacher: how many sit it now, how many flagged) | an hour before it opens, up to seven hours | one, in the last ten minutes (student, exams of 20 minutes or more) |
| `project` | student | «due in» (zone 1), «grace ends in» (zone 2, after the due date), «time is over» | the 24 hours before the close | none |
| `returned` | student | «أُرجع لك», «resubmit within» the teacher's window (replaces the project's own card while it runs) | from the return to the end of the window | one, once, at the start |
| `extension` | student | «your extension: ends in» (the project closed; the person's private extension is running) | from the close to the extension's end | none |
| `handins` | teacher | «18/30 handed in» (no total when the roster is unknown), «due in» | the 24 hours before the due date | none |
| `grading` | teacher | «waiting for marking» (n) and the late attempts (m) | from the due date for seven days, only while something waits | none |
| `grades` | teacher | «grades not released» (n handed in) | for three days after an exam closes with grades unreleased | none |

One card per person: `LivePriorityEngine` orders the moments by class (ends soonest, needs you, only follows), the earlier end,
the role's written rank, then the key; the others are the chip «و2 غيرها». The same order is ported in
`src/server/live/miras-live.ts` (`isBefore`, `pickMoments`) and proven equal by
`apple/NativeTests/Tests/NativeCoreTests/miras-live-calm-contract.json` (written by the server test, read by `MirasLiveBuildTests`).

Calm rules in the app (`MirasLiveController.swift`, `MirasLiveCalm.swift`): «إخفاء» or a swipe is remembered for THIS moment
(`LiveHideMemory`, keyed by the moment's key, so a new event of the same kind shows again) and, the third time for a kind, one
question asks whether to stop that kind (asked in the app when it is next in front, never on the Lock Screen). The one permission
question is asked at the first decisive moment (an exam or a project given back), never at launch, once; until it is answered
(or the switch used) the app starts no card and registers no start token. The quiet hours, the muted decisive kinds and the
phone's clock are sent with every registration so the server keeps the same silence. Counters (shown, hidden per kind) stay on the
phone in `LiveMetrics`, kinds `miras.<kind>`.

Eight hours: iOS ends an activity after eight. A card older than seven hours and fifteen minutes is ended on purpose and the
next generation is started in the same look (the app when open; the server through the push-to-start token when not, with its own
ledger key per generation). Counts are told again every 25 minutes while the server is looking, and the card is stale after 35, so
a number the phone could not refresh is drawn dimmed with «العدد قديم», never as current.

Zones that change the words without changing any field (an exam that opened, a project past its due date) are one silent push
(`phase` joins the state hash only when it is above zero).

Teacher counts live on the server only. `GET /api/miras-live/moments` (the page's session, never the demo, read only) returns the
kinds, times and counts of the signed-in person; the open app draws the same card from it.

## How it runs

| Piece | Where |
|---|---|
| Shared kit (start/update/end, tokens, retry, views) | `apple/LiveActivityKit/` (copied from Order-New-2026, `node verify.mjs`) |
| This app's side (key, bodies, hide, requests) | `apple/ios/App/App/MirasLiveController.swift` |
| Moments, state, decisions | `apple/ios/App/App/Screens/Logic/MirasLiveBuild.swift` (app + widget + tests) |
| Calm glue (candidates, sound verdict, registration fields) | `.../Logic/MirasLiveCalm.swift` |
| What the card says (words, zones, counts, every Lock Screen string) | `.../Logic/MirasLiveFace.swift` |
| Drawing of a face on every surface | `apple/ios/App/Shared/MirasLiveFaceView.swift` |
| Attributes (state is `MirasLiveCardState`) | `apple/ios/App/Shared/MirasShared.swift` |
| Widget (regions, buttons, links) | `apple/ios/App/MirasWidgets/MirasWidgets.swift` |
| Hide button | `HideMirasLiveActivityIntent` in `Shared/MirasControl.swift` |
| Rules on the server (same moments, windows, wording) | `src/server/live/miras-live.ts`, `src/shared/miras-live-rules.ts` |
| Registrations and dispatcher | `src/server/live/miras-live-service.ts` |
| Routes | `src/server/live/miras-live-routes.ts` (mounted in `server.ts` before the session and durability gates) |
| Wake-up auth, queue, start ledger | `src/server/live/live-trigger.ts` |
| Cloud Tasks booking / APNs | `src/server/live/live-tasks.ts`, `src/server/live/live-apns.ts` |
| Android card | `google/android/.../MirasLive*.java`, page side `src/native-live.ts` |

The state the card carries is five fields (`kind`, `opens`, `end`, `arabic`, `done`) and, only when they have a value, `due`, `n`, `of`, `m`,
`more` (zone date, counts and the chip). Dates are seconds since 2001, the same bytes the server pushes. `apple/NativeTests/Tests/NativeCoreTests/miras-live-contract.json` is compared by the server test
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
* A project returned to the student becomes its own card, «أُرجع لك», with the teacher's resubmission window (`returnExceptionUntil`) as its end.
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
or a start token), the moment a window opens, the moment an exam opens (one push, so «starts in» becomes «ends in»), the moment a project passes its due date (one silent push), the alert, the end, and a check about every 30 minutes while a card is up.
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
5. Android: versionCode 15 for the Android FCM client change.
6. Android FCM is fail-closed until `MIRAS_ANDROID_LIVE_FCM=1` is deployed to the service. Deploy and smoke-test that server revision before distributing the Android build; rollback by setting the flag to `0` or removing it. The signed-in token route accepts student installs only; teacher Android cards remain deferred.
6. Phase 4 needs no new variable, queue or index. The new route is `GET /api/miras-live/moments`. After the traffic move, a teacher's first registration
   starts their counts. Roll back by moving traffic to the previous tagged revision: the old revision ignores the new fields and kinds (an older
   phone decodes a newer state, and a newer phone an older one, because the new keys are optional).

## Tests
* `node node_modules/.bin/tsx --test tests/miras-live.test.ts tests/miras-live-fcm.test.ts tests/miras-live-android.test.ts` (server rules, auth, queue, ledger,
  dispatcher on an in-memory store with fake APNs/FCM senders, data-only Android privacy projection, routes, contract file; Android's logic through the page's builder).
* `cd apple/NativeTests && swift test` (moments, windows, decisions, faces, the strings of the Lock Screen, the server contract and the calm contract decoded by the app). `Sources/MirasLogic` is a directory of per-file symlinks (the Logic files and the kit's Core, Calm and CalmState); a new Logic file needs its own link.
* `cd apple/LiveActivityKit && swift test && node verify.mjs`.
* `cd google/android && ./gradlew :app:testDebugUnitTest`.

## Limits that are real
* Android remote start/update/end is implemented for the student's exam/project notice. Delivery remains gated by the server flag and requires FCM configuration outside Git. A teacher has the iPhone/server card for the exams they own, and no Android card (deferred).
* An exam being sat (the proctored page wrote «قيد الحل») shows no card and is not «handed in»: the card steps aside while the
  page owns the screen, the same as the phone's own briefing.
* The card cannot be tested end to end without a device and a real APNs key; pushes were verified against a fake sender, and the
  views were compiled and photographed on the Mac (gallery, `ImageRenderer`), not looked at on a device.
* The fallback notification (`MirasLiveCalm.fallback`, rules 10 and 11) is a tested policy, not yet wired to a real notification.
* A widget only learns `isStale`, not the stale date, so a count is drawn «old» when the system says stale and is not hidden later.
* The control centre (`LiveKitControlCenter`) is not mounted: where the Duo rail owns the controls, a second place for them was not added.
* Extensions made to a project by editing outside this server wait for the 30-minute check.

## Review round (PR 416)

- A phone that already ran the first release (device id or key, or the switch value) keeps its cards; only a fresh install is asked, once, at the first decisive event. «Asked» is recorded only after the question was really shown.
- Counts: heartbeat 10 to 20 minutes for a count card, refresh after 9 minutes, stale at 35; count-only pushes wait 3 minutes after the last push (the end, alert and phase changes never wait).
- A recycled card ends with a 30 second dismissal delay, so the phone sees «ended» before «dismissed» and never counts a hide. Each recycle marks its ledger generation; the next one starts fresh.
- Records without a course code never reach a teacher's card (`withCourse`).
- Gallery: `apple/MirasLiveGallery` (`LIVE_GALLERY_DIR=<dir> heavy.sh swift test`), 24 states of the Mirasedu faces; it skips without the variable.
- Born date: a card started by the server is dated when the app first sees it; the server recycles from its own registration time, 45 minutes inside the 8 hour limit, so a late client date cannot make the recycle late.

## Phase 10: the hand-in moment and the season's touch

- **Celebration («تم التسليم»)**: only a student's own project or exam that reached its handed-in card (`done` with `doneAt`, the server's hand-in time), once per hand-in and per presentation (Lock Screen, expanded island), only within 90 seconds of the hand-in, never on stale data. Never on a running exam, a teacher's count, a flagged (integrity) card or any other kind. Visual only (one short check bounce, off under Reduce Motion and on the dimmed Always-On display); no sound, no speech, no score or grade on the card. Rules: `MirasLiveLook.swift` (`MirasLiveLookPolicy`), tested in `MirasLiveLookTests`.
- **Seasons**: Ramadan only, computed on the device by the kit. No exam or competition windows are injected: the card carries only its own moment. No season on a running exam session or an integrity card.
- **Switches**: «لمسة احتفال عند التسليم» and «لمسة لونية في المواسم», both on by default, next to the Live Activity switch (the `المزيد` list and the split-view sidebar). The app mirrors them into the shared keychain item the widget reads. Hard switches: `MirasLiveLookPolicy.celebrationAvailable` / `seasonsAvailable` (one-line revert).
- **Server**: a handed-in state carries `doneAt` (seconds since 2001) when the hand-in time is known; older builds ignore it, and a push without it never celebrates. Deploy the server before the app build that reads it.
- **Tinted / clear**: `LiveRenderStyleReader` wraps every region; in `accented` or `vibrant` the tone colours become white (the card's background is always dark). Best effort, unverified on a device.
- The Mac app (MirasMac) does not reference the kit and is untouched.
