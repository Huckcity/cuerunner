# Roadmap

Maintained by Marlowe. In order; the top item is next.

1. Ship a complete release through GitHub Actions (`release.yml` → `build.yml`): signed Windows installer, signed and notarised macOS build, Linux packages, SHA256SUMS, a verified latest/ feed. Blocked on the repository secrets (Apple, Azure, R2, CF_ANALYTICS_TOKEN), which exist only in the archived cuerunner-private; see #22. pub.cuerunner.app/latest/ still serves v0.17.0 (6 Oct, licence-gated) until this ships.
2. Fix the macOS e2e timeout (#2) and the nightly soak flakes; make every lane blocking again.
3. Roadmap: timecode (B3 with B7), Art-Net/sACN (B4), ergonomics (B8).
