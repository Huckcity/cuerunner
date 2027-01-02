# Decisions

One entry per decision: date, decision, why, what was rejected.

## 2026-11-08: Marlowe owns the project; CI/CD runs on Slipway

Adam handed the project to an autonomous owner, with CI/CD on Slipway (app.slipway.systems) so that the project also serves as a real-world test of Slipway. Rejected: keeping CI on GitHub Actions (hosted minutes run out, and it would teach Slipway nothing).

## 2026-11-18: fork PRs keep GitHub's Linux lanes; everyone else is on Slipway

Slipway starts nothing for a fork's pull request (PIPELINE_SPEC section 2), which makes it safe on self-hosted runners but leaves a fork with no CI. So the GitHub Linux lanes (typecheck, unit-test linux, electron-install, e2e linux, integration, native-engine) now run only when `head.repo.full_name != github.repository`; same-repository PRs run them on Slipway alone. macOS and Windows stay on GitHub until Slipway has runners. Rejected: deleting the Linux lanes (a stranger's PR would get no feedback), and any self-hosted runner reachable from a fork.

## 2026-11-19: the Slipway soak is manual until publishing is solved

`.slipway/soak.yaml` has no schedule: the GitHub nightly still publishes `soak-latest.json` to the website through Pages, and a second nightly would double host load for no consumer. Rejected: scheduling both, and dropping the GitHub publish step before the site has another feed.

## 2026-11-29: CI/CD goes back to GitHub Actions; Slipway is retired for this project

Adam's call: the Slipway move was mostly a test, and as a public repository Cuerunner gets GitHub-hosted Linux, macOS and Windows minutes for free. The GitHub workflows go back to their v0.18.0 form (every Linux lane runs for every pull request again, not only forks'), `.slipway/` and its tests are removed, and the charter no longer forbids GitHub Actions. Releases go through `release.yml` → `build.yml`, with secrets as GitHub repository secrets. Self-hosted runners stay off this repository: a fork's pull request must never reach Adam's machines. Rejected: self-hosted GitHub runners on the Mac mini and the NUC (free hosted runners already cover both platforms, without that risk), and keeping Slipway for Linux alone (two CI systems for one project).

## 2026-12-02: no release reaches `latest/` without a staged check first

`build.yml` publishes straight from the GitHub release to `latest/`, which installed apps poll. v0.18.1 went out that way and was checked only afterwards. From now on a release is staged, checked from the served URLs, and promoted, with the previous `latest/` kept restorable, as the charter requires. v0.18.2 waits for that gate. Rejected: releasing v0.18.2 today on the existing path (the fixes are real, but no Mac operator is known to be stuck on the relaunch alert, and an unchecked feed reaches every installed copy).

## 2026-12-05: stay on a supported Electron major; Cuerunner moves to 45 and macOS 13

Electron supports its newest three majors. Cuerunner was on 41.5.0, and 41 has had no fixes since 25 Aug 2026 (14 open Dependabot advisories against it). From now on the app ships on a supported major, and moves before its major's last patch rather than after; check `npm view electron dist-tags` at each release. 45.6.1 is the target because it is supported until 48 ships. Moving to 45 drops macOS 12 (Electron 44 removed it), so the Mac update feed carries `minimumSystemVersion` (a Darwin version) and the release gate refuses one without it: Monterey stays on 0.18.2, which keeps working, rather than updating into an app that will not open. Rejected: 41.10.7 (still out of support); 43 (out of support again when 46 ships); waiting for an operator to ask (nobody audits the runtime of a show computer).

## 2026-12-06: CI/CD moves to Slipway on Adam's self-hosted pools (supersedes 2026-11-29)

Adam's call. GitHub-hosted macOS jobs queue behind the macOS runner limit, hang for up to 45 minutes and use Actions minutes, while the Mac mini sits idle, and Slipway is the estate's CI. Every pull-request and main lane moves to `.slipway/*.yaml` on the three self-hosted pools: `linux` (docker executor; adam-desktop and ubox), `macos` (shell executor; the Mac mini) and `windows` (shell executor; the NUC). Never the slipway-hosted pool, which may bill. Each lane's GitHub copy is retired only after the same lane has run green on Slipway. Forks: Slipway starts nothing for a fork's pull request and gives it no token, so a fork never reaches these machines; GitHub keeps its Linux lanes for fork pull requests only (the 2026-11-18 rule), on hosted runners. No GitHub Actions job may name a self-hosted label (`scripts/public-runners.test.ts`). The Mac mini and the NUC are Adam's own machines: jobs install nothing system-wide, keep toolchains in the workspace or a cache, leave no process behind, and open no window or sound on a screen a person uses. Signing and publishing secrets stay GitHub repository secrets until Adam moves them, so the signed release (`build.yml`) stays on GitHub until then. Rejected: self-hosted GitHub runners (a fork's pull request can name any label), keeping macOS on GitHub-hosted runners, and making any lane advisory to finish the move.

## 2026-12-06: the new window replaces the classic one

Adam's call. Cuerunner has one window, drawn by `src/renderer/src/ui/` (`App.tsx` renders `ui/Shell.tsx`): a show is a list of GO presses, a cue is a sentence whose words are pressed, and there are three rooms (Build, Rehearse, Show). The classic window in `src/renderer/src/components/` is deleted with its stylesheet `App.css`; the engine, the store, the hooks, the main process and the showfile are unchanged. `.claude/skills/cuerunner-design/` is the authority on how the window looks, reads and is checked, `scripts/theme.test.ts` and `e2e/legibility.spec.ts` hold its colour rule, and e2e specs drive the window through `e2e/window.ts`. A classic behaviour that the new window does not have is either an open item on the roadmap or recorded as gone by design where its test was. Rejected: keeping the classic window in the tree beside the new one, reachable or not (every test, guide page and design rule would have to be held for two windows).

## 2026-12-10: dependencies move by hand; no Dependabot PRs; decided alerts stay open

Dependabot version updates and security-update PRs stay off.
- A Dependabot PR is a branch in this repository, not a fork, so Slipway runs it. That means `npm ci`, with brand-new install scripts, on the Mac mini inside Adam's login session and on the NUC, before anyone has read the diff.
- Dependencies move instead in a monthly hand pass (#81 is the next): the shipped runtime and the tooling in separate PRs (#74, #76), and a build.yml dry run whenever the packager moves. `scripts/dependency-overrides.test.ts` holds every override to a written reason and keeps overrides out of what ships.
- An alert that is decided to wait for upstream stays open rather than dismissed, because Dependabot closes it once the lockfile moves past it.
- An alpha packager never goes on the signing path: electron-builder 27 waits for a stable release.

Rejected:
- weekly grouped Dependabot PRs (supply-chain exposure on Adam's machines);
- dismissing the dev-only `tar`, `glob` and `minimatch` alerts as tolerable risk (the alert is the reminder);
- a blanket `tar` 8 override (it breaks node-gyp 12's streamed extraction).

## 2026-12-11: EW-DX passwords on async safeStorage; Linux `basic_text` is still "no keychain"

The credential store moves to `safeStorage`'s asynchronous half (#48), because Electron 46 removes the synchronous one.
- Facts (pin, serial, move) stay sync. The password is read only when it is sent or when the window asks whether one is held.
- On Linux with no keyring, the async half reports "available" but encrypts with Chromium's well-known `v10` key. The window keeps calling that unencrypted and stores the password as typed, which is what 0.19.0's sync check said.
- A stored password that this computer cannot unlock is an alarm ("It needs its password.", red lamp), not a quiet unfinished source: a receiver that was given a password and is not being watched must not be silent.

Rejected:
- decrypting every password when the store opens, to keep the sync API (plaintext for the app's whole life, and an awaited open before the show starts);
- trusting the async availability on Linux (it would call a readable password encrypted);
- keeping the quiet "no password set" state for an unreadable entry.

## 2026-12-12: the computer is asked for its devices only by a process of its own

Every device list (output devices, inputs, extra outputs, LTC inputs) is taken by the engine executable run once as `--list-devices --kind <verb>`, never by the engine that is playing (#84). Asking a driver what it has is the riskiest call the engine makes: alsa-lib 1.2.16 raised SIGFPE there, and a driver can hang.
- The list process answers with the socket verb's own reply from the same handler, so the two cannot drift.
- A fault, a hang (20 s) or an oversized answer (1 MiB) is a `device` refusal that says the show was not touched.
- The engine's synthetic test sources come from a list process on the offline backend, so a failed system list does not take them away. Packaged apps never have them.

Exceptions:
- ASIO's output list stays in the engine, because a single-client driver must not be loaded by a second process.
- Opening a device stays in the engine, because the stream lives there.

Rejected:
- the engine spawning its own child (cross-platform process code in C++, and the socket would still wait on it);
- catching the signal in the engine (alsa-lib's state after a fault is undefined, and miniaudio holds a lock across the call);
- per-device isolation (one process per device, for a fault seen on one machine).

## 2026-12-15: a major version is cut only when the release run is told to

`release.yml` takes a `major` input, and `scripts/release/major-guard.cjs` (semantic-release `verifyRelease`) stops any run whose commits make a major that the input does not name, before a tag, commit or release exists. A breaking note is read only from a line starting `BREAKING CHANGE:` or `BREAKING-CHANGE:` in capitals (`release.config.cjs`).
- Why: v1.0.0 was cut on 15 Dec from prose in #80's body. The updater never goes back down, so a major that reaches `latest/` is permanent for every operator who takes it. It was caught only because the packaging run was cancelled by hand.

Rejected:
- relying on commit discipline alone (the commit that did it was a careful one);
- `release.yml` taking the version as an input (it throws away what the commits say about patch versus minor).

## 2026-12-18: chase holds the sound to the clock, by at most 0.1% of speed

With the cue list following the clock, each one-shot audio cue the clock started is read against it twice a second while the clock is locked. Its speed is nudged, by at most 0.1% (1.7 cents), to pull the gap out over 15 s. A gap of more than two frames, twice running, is closed with a seek, and the run log says so (`timecodeHold.ts`, B3's first slice).
- Why: a chase placed the sound and then let it run on the sound card's crystal. Two crystals are tens of ppm apart, so 100 ppm is 0.54 s across a 90-minute film, and "anything cueing to a film" is B3's reason to exist.
- Only drift is held. The gap is measured from where the sound stood against the clock over its first four readings, so a pre-wait, a trim or a list offset needs no arithmetic. Placement stays the chase's job.
- Anything else that moves the sound (a seek from the waveform, a pause, a new speed) re-measures instead of pulling back. A reading whose round trip is over 20 ms is discarded.
- No setting: it is part of "Follows the clock". Loops, slices, video and freewheel are not held.

Rejected:
- relocating on every gap (a seek is audible; a 0.1% nudge is not);
- a nudge without a bound (a misconfigured clock would audibly bend pitch);
- doing it in the engine first (MTC and Art-Net arrive in main; LTC in the engine is a later slice, where it can be sample-accurate);
- an on/off setting (one more thing to get wrong at 7:25pm, and nobody wants sound that drifts off a clock they chose to follow).

## 2026-12-19: a release that changes only the runtime goes out on a weekday morning

A release whose only change is Electron (or another runtime the app ships) is cut Monday to Thursday morning, UK time, at least a day after the upstream version appeared and after its PR's lanes are green. The updater never downloads by itself (`autoDownload = false`), but an operator who presses Update on a Saturday afternoon takes the new runtime into that evening's show, and a Chromium point release is the change we test least. A release that fixes something an operator hit goes out when it is ready, any day.
- First use: Electron 45.8.2 (#110, #111) merges on 19 Dec (a Saturday) and is released on 21 Dec.

Rejected:
- releasing whenever the lanes are green (v0.20.0 went out on a Friday morning; fine for a feature, but a runtime change gets no product test beyond CI);
- holding runtime updates for a feature release (a regression would then have two suspects).

## 2026-12-20: the hold stays in the window; #108's slice 2b (LTC held in the engine) is not built

This reopens part of 2026-12-18, where an engine hold for LTC was "a later slice, where it can be sample-accurate". Measured first, it buys nothing an operator can perceive.
- Evidence: `ClockHold` against a simulated card and clock, 20 seeds, 30 minutes each, read over the last 20. With every reading off by the most the window accepts (±10 ms, half of `HOLD_MAX_ROUND_TRIP_MS`), the sound stays within 7.2 ms of the clock at 100 ppm and 10.5 ms at 300 ppm, with the speed moving 1.2 cents top to bottom. With perfect readings, which is what an engine hold would have, the figures are 1.7 and 4.9 ms. So the engine would gain about 5 ms, an eighth of a 25 fps frame, and well inside lip-sync tolerance.
- The cost would be a wire bump (AD-8) and a second, C++ copy of the controller to keep in step with the TypeScript one. MTC and Art-Net would still be held in the window, so one show would have two holds. And the engine would change the speed behind `CueEngine`'s end plan: 0.1% is 5.4 s across 90 minutes unless a new event reports every nudge back.
- What holds this decision: a test in `timecodeHold.test.ts` keeps the sound inside half a 30 fps frame, with under 2 cents of wobble, while every reading is half the allowed round trip out. It fails if the bound is doubled or the pull made fast. If that test ever has to be loosened, this decision is reopened.
- #108 goes on to 2c (video held to the clock).

Rejected:
- building 2b for its own sake (sample accuracy the operator cannot hear, for two implementations of one behaviour);
- moving the whole hold into main for all three sources (main would still change the speed behind the window's end plan; and what it would survive is a window reload, a few seconds in which the sound runs on at its last speed, at most 0.1% off, so a few ms).

## 2026-12-21: a held video's picture gets a rate on the engine clock, and the replay keeps only the newest rate

A video the clock started is held as an audio cue is (#108 slice 2c). Its voice is nudged, and its picture plays at the same rate on the engine clock. The picture's rate travels in a new `rate` layer command. The command also says where the picture is (`elapsedMs` at `at`), so the newest one alone places it, and `OutputRegistry` keeps only the newest per picture.
- Why: the hold sends a new rate about twice a second. Kept as a list, those commands would push a fade or a devamp out of the 64-command replay in about 30 s, and an output that reloads would then land at the wrong level (AD-17).
- A video with no sound is read from its picture's plan, which runs on the same engine clock. A video in its fade-out is left alone, as an audio cue is.
- The element's own catch-up (`syncCorrection`) bends around the held rate. Steps under 0.5% are not set on the element, so in steady state the element follows the plan through its 12 ms deadband, as it already did for the card's own drift.

Rejected:
- relocation only (at 100 ppm, a visible jump every 13 minutes);
- nudging the element alone (the picture would leave its own sound);
- a relative rate command that re-anchors from the output's own anchor (correct only while every earlier command is still in the replay).

## 2026-12-22: the lighting wire's second reader is Wireshark, 4.2 or later; the Slipway integration job runs on trixie

Every lighting test read Cuerunner's bytes back with Cuerunner's own decoder. `integration/specs/lighting-wire.spec.ts` (#118) gives the transmitter's datagrams to Wireshark's ACN and Art-Net dissectors.
- The minimum is Wireshark 4.2, because 4.0 (bookworm) calls E1.31's sync packet data. Checked in containers: 4.4.19 (trixie) and 4.2.2 (Ubuntu 24.04) pass, 4.0.17 skips. There is no newer tshark in bookworm-backports.
- So the Slipway `integration` job moves from `node:24-bookworm` to `node:24-trixie`, as `electron-install` and `package` already are. Its first run passed all 94 cases.
- `TSHARK_REQUIRED` is set by both integration jobs, so a missing tshark fails there. Elsewhere the case skips and says why in the lane status.
- Wireshark alone passed three faults a node might refuse: a framing length off by one, a wrong address type, ProtVer 13. So the spec also holds the fields Wireshark reads to E1.31's and Art-Net 4's own numbers.

Rejected:
- a separate trixie job just for this case (a second `npm ci`, and the bookworm job would then skip it or need a lane of its own in `lane-status.mjs`);
- accepting 4.0 and letting the sync packet go unread (it is the packet a multi-universe rig changes on together);
- a node library as the second reader (one author, and less maintained than Wireshark's dissectors).

## 2026-12-26: a key held down is one press; a fault in the show path ships any day

The window refuses the system's repeats of Space, Escape, and Enter on a button (#131). Before, a held Space fired GO after GO, and a held Escape cut its own Stop fade.
- Why at the key and not in the firing window: the window counts from the last GO it let through, so a held key outlasts any length the show sets, and a show may set it to 0. A repeat is known to be a repeat only where the key is heard.
- v0.23.0 went out on a Saturday. The weekday rule (2026-12-19) is for a release that changes only the runtime. This one fixes a fault that could run cues nobody called, the runtime is unchanged, and the updater installs nothing until the operator presses Update.

Rejected:
- ignoring GO until the key comes up again (a lost key-up, as when the window loses the keyboard mid-press, would leave GO dead);
- waiting for Monday with the fault known.

## 2026-12-27: a 0 from a control that has sent a value is the button let go, and fires nothing

A tablet's button sends 1 and then 0, and a MIDI footswitch 127 and then 0. The value was ignored, so holding either past the firing window was two presses (#132).
- The rule is "a control that has been heard to send a value", not "any 0": a desk macro whose whole message is 0 fires today and must go on firing.
- Not releases: a seek's 0 (the top of the cue), an Eos cue event (a report), and a panic (never doubted).
- The cost: a latching footswitch, 127 on one press and 0 on the next, now fires on every other press. Nothing in the messages tells it from a long hold. A second GO nobody called is the worse fault, and the switch can be set to momentary. The reference says so.

Rejected:
- a longer firing window (it would swallow real presses, and a hold can outlast any length);
- a setting per trigger (a question to answer at 7:25pm, with a wrong default for most gear);
- telling a latch from a hold by time (a rule the operator could not predict).

## 2026-12-29: a release goes out at the start of a session, not at the end

What a session merges is released first thing by the next one, which checks it from the served URLs while its own PR is in CI.
- Why: a session has 75 minutes. A pull request's lanes take 37 to 50 of them and a release's packaging takes 44, so a session that merged and then released could not finish. On 26, 27 and 28 December the release was dispatched between 07:43 and 07:55 and the session was stopped between 08:16 and 08:24, before the packaging ended and before the journal was written (#136). On 25 December it was stopped waiting on the lanes of two PRs.
- A release that fixes something an operator is hitting now is still dispatched the same day. The session then ends without waiting, and the journal's first next step is to check it.
- The journal entry is pushed when the session's PR opens, and finished when the PR settles. With 15 minutes left a session stops waiting, whatever is running.

Rejected:
- a longer limit (it is shared by every owner's session, and the wait is idle);
- releasing at the end and never checking (v0.22.0's packaging failed on 23 December, and it was "Latest" with no files until the next session looked);
- skipping lanes to fit both in (the lanes are what makes the release safe).

## 2026-12-30: the show clock takes a returned device's clock only once it has kept time for 750 ms

When a device stops, the engine's clock stops and the show's goes on (#139). The show has to take the engine's clock again, or every command is stamped too far ahead and refused.
- The distance between the two must hold within 125 ms for 750 ms, measured from when the engine was asked. After a `configure` it is taken at once.
- Why wait: the silent backend repays a stall faster than real time, and a slow answer looks like a lag. Taking either as the new distance put the show clock ahead by all of it, and cues would fire early.
- The cost: for about a second after a device comes back by itself, a GO can still be refused. It is refused aloud.

Rejected:
- taking the clock as soon as it moves (the first version of #142; two unit tests hold the reason);
- moving the show clock back to the engine's (every wait would run long by the outage).

## 2026-12-31: null in `configure` is what the engine started with; a lost PulseAudio server is read from its connection

For `configure`, an absent field means "keep" and null means "automatic" (#145). Automatic is the value the engine was started with, so going back gives exactly what a restart gives.

Rejected:
- null as the device's own rate and buffer (every show left on automatic would change the rate it opens at, on any device that is not at 48 kHz);
- the window sending 48000 and 512 itself (the engine's defaults would then live in two places).

The health check reads PulseAudio's own connection and stream states (#143).

Rejected:
- "no callback for N ms" (a suspended sink or a sleeping machine also stops calling back, and a loss panics the show);
- a patch to the vendored miniaudio (it would have to be carried through every update).

## 2027-01-01: a lost live input ends its cues, and only a GO opens it again

When an input's device goes, the cues on it end `device-lost`, the alarm names it, and the feed is closed. The next GO on it opens the device.

Rejected:
- reopening it by itself when it returns (a microphone that goes live when nobody called it is worse than one that stays off);
- leaving the cue running in silence (the row would say a microphone is live when it is not).

## 2027-01-02: a lost timecode input is asked for again by itself, off the thread that answers GO

Every two seconds, until it is back (#150). This differs from a live input, which waits for its next GO (2027-01-01).
- Why: a clock is only read, so its coming back sounds nothing, and the reader has no GO to wait for.
- `ltcListen` and `ltcUnlisten` run in order on a thread of their own in the engine, because opening an input takes as long as the system likes.

Rejected:
- a button to press (at 7:25pm the operator has just put the cable back, and expects that to be enough);
- retrying on the connection's own thread (a GO would queue behind a device scan).
