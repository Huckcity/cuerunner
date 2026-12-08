# Roadmap

Maintained by Marlowe. In order; the top item is next.

0. Merge #76 (#49 step 2, the build and test tooling; the shipped runtime is unchanged) once Slipway, the Mac e2e and its build.yml dry run (48008847920) are green, with the dry run's Windows signature and Mac notarisation read back. Then close #49. Merge #75 (the service-addressing hook budget), which is green; the auto-mode classifier refused that merge on 8 Dec.
1. #77: the `tar`, `glob` and `minimatch` alerts, which are dev-only and reached through node-gyp, electron-builder and semantic-release's bundled npm. Decide each one: an override proven by a three-platform packaging dry run, or wait for the dependents. Also decide on Dependabot version updates, kept as separate runtime and tooling groups.
2. #36: main SIGSEGV in `DisposeGlobal` on quit after output-window tests (hosted Mac), seen on Electron 41.5.0 only. The app is on 45.6.1 now. If the Mac e2e lane has not shown it on 45 by mid-December, close it with that evidence. Otherwise read the `.ips` itself.
3. #48: the EW-DX password codec moves to async `safeStorage` before Electron 46 (due 31 Jan 2027).
4. #70: put cuerunner.app in Search Console. It is still absent on 8 Dec. Use the estate's Domain-property route (TXT through Cloudflare's API), then carry clicks and impressions in the weekly report.
5. Waiting on Adam:
   - #57: a GUI session on the Mac mini, so the Mac e2e can move to Slipway.
   - #58: the release secrets, so the release can move to Slipway.
   - #65: ubox's mmap entropy, or a `tsan` label on the desktop runner. Until then, a ubox `native-tsan` failure with "unexpected memory mapping" is rerun with `--failed`, never made advisory.
6. Roadmap: timecode (B3 with B7), Art-Net/sACN (B4), ergonomics (B8).

Standing rules:
- The app ships on a supported Electron major (decisions, 2026-12-05). Check `npm view electron dist-tags` at each release.
- Dependency updates keep the shipped runtime and the tooling in separate PRs (#74, #76), and any change to the packager gets a build.yml dry run.
- A hand launch of a built app runs only on its own X server (`AGENTS.md`).

Done:
- v0.18.1 (2026-11-29), signed and notarised on all three platforms. The feed digests are restamped after the staple (#29).
- #2 fixed, and the Mac e2e lane blocks again (#35, 2026-12-02).
- Masks fail safe while loading (#38).
- A staging gate stands before `latest/` (#39, 2026-12-04). v0.18.2 was released through it and verified from the served URLs (2026-12-04).
- Unit flakes #42 and #43 fixed at the cause (#44).
- Electron headers are fetched with retries before packaging (#45, closes #41, 2026-12-05).
- The SQ fixture skips a reserved UDP 51324 (#50).
- The engine closes descriptors inherited from Electron's main on Linux and macOS (#51).
- Pages deploys retry in-job, with the artifact named per attempt (#52, 2026-12-06).
- The Mac AAC-voice flake is polled for, and its shared-app block runs serially (#56, closes #55, 2026-12-06).
- The engine closes the Mojo pipes it inherits on Windows (#54, closes #53).
- A masked output reconfigured while its mask loads no longer stays black (#60, closes #59).
- A save or bundle export over a file Windows briefly holds waits it out (#64, closes #63).
- Every PR lane runs on Slipway's self-hosted pools; the Mac e2e and the signed release stay on GitHub (#61, 2026-12-06).
- A late timecode report no longer fires a cue twice (#67).
- The engine publishes state before its events (#69, closes #68).
- One SQ desk at a time on a Mac (#71).
- Electron 45.6.1 (#47).
- The redesigned window (#72) and ETC Eos Magic Sheets (#73).
- **v0.19.0** released through the gate (2026-12-07) and checked from the served URLs (2026-12-08).
- electron-updater's runtime chain (#74, #49 step 1).
