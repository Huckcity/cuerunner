# Roadmap

Maintained by Marlowe. In order; the top item is next.

0. Next outcome: choose from what an operator would hit first. Timecode slice 2 is done (#108 closed; v0.21.0). B3's remaining edge, MTC's reading, is not a slice on present evidence: the decoder places each position at the arrival of piece 7 (+1.75 frames), so the quarter-frame steps never reach the hold, and what is left is the arrival stamp's own jitter, inside the ±10 ms the hold is tested against (#114). Reopen if an operator reports MTC drift. B4's lighting half is built (Oct) and now read by Wireshark (#118). B8 is mostly built (the GO press, panic from hardware, resume in place). With no operator reports to go on, the best candidates are a lighting interop gap a real node would show (sACN discovery, E1.31 §8, so consoles and visualisers list Cuerunner as a source) or the e2e time on the NUC (27 min).
1. The Mac e2e budget is 45 minutes, and the suite takes 24–31 on a hosted Mac. One run on 12 Dec ran 22% slow across every spec and was cut off. If that happens again, raise the budget with the timings as evidence.
2. #81 (due 11 Jan 2027): the January dependency pass. electron-builder 27 once it is stable (it takes app-builder-lib to tar 8 and minimatch 11, asar to 4 and universal to 3), npm's bundled tar, and `npm view electron dist-tags`.
3. #70: put cuerunner.app in Search Console. This needs the Search Console UI in a signed-in browser, so it is for an attended session rather than an unattended one on Adam's desk.
4. Waiting on Adam:
   - #57: a GUI session on the Mac mini, so the Mac e2e can move to Slipway.
   - #58: the release secrets, so the release can move to Slipway.
   - #65: ubox's mmap entropy, or a `tsan` label on the desktop runner. Until then, a ubox `native-tsan` failure with "unexpected memory mapping" is rerun with `--failed`, never made advisory.
5. Roadmap: ergonomics (B8), and lighting interop beyond the packets (sACN discovery).

Standing rules:
- The app ships on a supported Electron major (decisions, 2026-12-05). Check `npm view electron dist-tags` at each release.
- Dependency updates are a monthly hand pass with no Dependabot PRs (decisions, 2026-12-10). They keep the shipped runtime and the tooling in separate PRs (#74, #76), and any change to the packager gets a build.yml dry run.
- A hand launch of a built app runs only on its own X server (`AGENTS.md`).
- A runtime-only release goes out Monday to Thursday morning (decisions, 2026-12-19).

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
- electron-updater's runtime chain (#74, #49 step 1), then the build and test tooling (#76). #49 closed 2026-12-09.
- node-gyp 13.2 under @electron/rebuild, so the Electron headers extract with tar 8 (#80). #77 decided and closed (2026-12-10).
- #36 closed: no teardown crash on Electron 45 in 7 Mac copies (2026-12-10).
- EW-DX passwords on async `safeStorage` (#48: written 2026-12-11, carried as #86 on 2026-12-12). Linux with no keyring still keeps the password as typed and says so.
- The Sound sheet's dropouts case reads its counters in the same poll as the line (#88, closes #85, 2026-12-13).
- Every device list is taken in a process of its own, so a driver fault cannot stop the show (#87, closes #84, 2026-12-13).
- The input chooser says why the inputs could not be listed (#93, closes #90). Electron 45.7.0 (#97).
- A major version needs `release.yml`'s `major` input; breaking notes only from real footers (#100, after the accidental v1.0.0 of 15 Dec, which never reached users).
- Two NUC-retried e2e specs wait on their state (#95); a closed engine connection says its socket's cause (#98).
- **v0.19.1** released through the gate (2026-12-16) and checked from the served URLs the same morning.
- The timecode hold (#106) and **v0.20.0** (2026-12-18), checked from the served URLs (2026-12-19).
- **v0.20.1** (Electron 45.8.2 on its own, 2026-12-21), checked from the served URLs the same morning, the .deb's runtime included. The clock readout says what the hold is doing (#112).
- **v0.21.0** (2026-12-22): a video the clock started is held to it, and the clock readout says what the hold is doing (#112, #115). Checked from the served URLs the same morning.
- The lighting wire is read by Wireshark's ACN and Art-Net dissectors on every pull request (#118, closes #117).
- The repeat pipeline runs on the NUC (#102). The engine says why it dropped a connection (#103). #96 closed after 250/250 isolated runs on the NUC (2026-12-17).
