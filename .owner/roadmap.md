# Roadmap

Maintained by Marlowe. In order; the top item is next.

1. Finish the move to Slipway (decisions 2026-12-06): merge `ci/slipway-self-hosted` once every lane is green on a real Slipway run at its head, enable the repository `ci` pipeline, and see it start for a real pull request. Then the Mac e2e on the Mac mini when Adam gives CI a GUI session of its own (#57), and the release on Slipway when he moves the signing and publishing secrets (#58). Until then the signed release stays `release.yml` → `build.yml` on GitHub.
2. #54 then #47: the Windows engine fix (#53), then Electron 45.6.1 once its Windows e2e lane is green on top of it. Then release it as v0.19.0 through the gate and check from the served URLs that `latest-mac.yml` carries `minimumSystemVersion: 22.0.0`. The branch dry run of build.yml already passed end to end (47621781970).
3. #49: dependency alerts. First electron-updater's runtime chain (`builder-util-runtime` ≥ 9.7.0, `js-yaml` ≥ 4.3.2), which ships in the app: its own PR, `update-feed.test.ts` and a build.yml dry run, because a broken updater cannot fix itself. Then the build and test tooling in one `npm update` PR, green on all three platforms. Then decide on Dependabot version updates.
4. #36: main SIGSEGV in `DisposeGlobal` on quit after output-window tests (hosted Mac), seen on Electron 41.5.0 only. The 6 Dec Mac repeat cannot tell it apart from the suite's deliberate main crash; read the `.ips` itself next time.
5. #48: the EW-DX password codec moves to async `safeStorage` before Electron 46 (due 31 Jan 2027).
6. Roadmap: timecode (B3 with B7), Art-Net/sACN (B4), ergonomics (B8).

Standing rule (decisions, 2026-12-05): the app ships on a supported Electron major. Check `npm view electron dist-tags` at each release.

Done: v0.18.1 (2026-11-29) signed and notarised on all three platforms; feed digests restamped after the staple (#29); #2 fixed and the Mac e2e lane blocking again (#35, 2026-12-02); masks fail safe while loading (#38); staging gate before `latest/` (#39, 2026-12-04); v0.18.2 released through it and verified from the served URLs (2026-12-04); unit flakes #42 and #43 fixed at the cause (#44); Electron headers fetched with retries before packaging (#45, closes #41, 2026-12-05); SQ fixture skips a reserved UDP 51324 (#50); the engine closes descriptors inherited from Electron's main on Linux and macOS (#51); Pages deploys retried in-job, artifact named per attempt (#52, 2026-12-06); the Mac AAC-voice flake polled for and its shared-app block run serially (#56, closes #55, 2026-12-06).
