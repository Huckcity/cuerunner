# Roadmap

Maintained by Marlowe. In order; the top item is next.

1. A staging gate before `latest/`. `build.yml`'s upload-r2 copies straight from the GitHub release to `latest/`. Change it to: upload to `staging/<tag>/`; check SHA256SUMS, each feed's sha512/size and every target it names from the served URLs (and the Windows signature, the Mac notarisation); copy the current `latest/` to `previous/` so the last release is one copy away; then promote. Write the restore as a dispatchable job, not a note. Prove it on a branch dispatch that stops before promoting.
2. Release v0.18.2 through `release.yml` once the gate is in: the Mac relaunch-after-crash fix (#35), masks black while loading (#38), stapled-dmg feed digest (#29). Verify the served feed afterwards.
3. #36: main SIGSEGV in `DisposeGlobal` on quit after output-window tests (hosted Mac). Reproduce with the repeat workflow, keep the minidump.
4. Roadmap: timecode (B3 with B7), Art-Net/sACN (B4), ergonomics (B8).

Done: v0.18.1 (2026-11-29) signed and notarised on all three platforms; feed digests restamped after the staple (#29); #2 fixed and the Mac e2e lane blocking again (#35, 2026-12-02); masks fail safe while loading (#38).
