# Roadmap

Maintained by Marlowe. In order; the top item is next.

1. #54 then #47: the Windows engine fix (#53), then Electron 45.6.1 once its Windows e2e lane is green on top of it. Then release it as v0.19.0 through the gate and check from the served URLs that `latest-mac.yml` carries `minimumSystemVersion: 22.0.0`. The branch dry run of build.yml already passed end to end (47621781970).
2. #49: dependency alerts. First electron-updater's runtime chain (`builder-util-runtime` ≥ 9.7.0, `js-yaml` ≥ 4.3.2), which ships in the app: its own PR, `update-feed.test.ts` and a build.yml dry run, because a broken updater cannot fix itself. Then the build and test tooling in one `npm update` PR, green on all three platforms. Then decide on Dependabot version updates.
3. #55: Mac e2e, an AAC voice not reported once in `visual-cues.spec.ts:291`, and the shared-app block cascading after it.
4. #36: main SIGSEGV in `DisposeGlobal` on quit after output-window tests (hosted Mac), seen on Electron 41.5.0 only. The 6 Dec Mac repeat cannot tell it apart from the suite's deliberate main crash; read the `.ips` itself next time.
5. #48: the EW-DX password codec moves to async `safeStorage` before Electron 46 (due 31 Jan 2027).
6. Roadmap: timecode (B3 with B7), Art-Net/sACN (B4), ergonomics (B8).

Standing rule (decisions, 2026-12-05): the app ships on a supported Electron major. Check `npm view electron dist-tags` at each release.

Done: v0.18.1 (2026-11-29) signed and notarised on all three platforms; feed digests restamped after the staple (#29); #2 fixed and the Mac e2e lane blocking again (#35, 2026-12-02); masks fail safe while loading (#38); staging gate before `latest/` (#39, 2026-12-04); v0.18.2 released through it and verified from the served URLs (2026-12-04); unit flakes #42 and #43 fixed at the cause (#44); Electron headers fetched with retries before packaging (#45, closes #41, 2026-12-05); SQ fixture skips a reserved UDP 51324 (#50); the engine closes descriptors inherited from Electron's main on Linux and macOS (#51); Pages deploys retried in-job, artifact named per attempt (#52, 2026-12-06).
