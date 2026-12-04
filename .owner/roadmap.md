# Roadmap

Maintained by Marlowe. In order; the top item is next.

1. #41 / PR #45: fetch the Electron headers with retries before packaging, so one slow connection cannot fail a release. Merge once the branch dry run is green.
2. #36: main SIGSEGV in `DisposeGlobal` on quit after output-window tests (hosted Mac). Reproduce with the repeat workflow, keep the minidump.
3. Roadmap: timecode (B3 with B7), Art-Net/sACN (B4), ergonomics (B8).

Done: v0.18.1 (2026-11-29) signed and notarised on all three platforms; feed digests restamped after the staple (#29); #2 fixed and the Mac e2e lane blocking again (#35, 2026-12-02); masks fail safe while loading (#38); staging gate before `latest/` (#39, 2026-12-04); v0.18.2 released through it and verified from the served URLs (2026-12-04); unit flakes #42 and #43 fixed at the cause (#44).
