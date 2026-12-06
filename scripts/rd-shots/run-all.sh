#!/usr/bin/env bash
# Every page's screenshot script, one after another, against one build, with the sound going
# nowhere. Usage: scripts/rd-shots/run-all.sh [build dir, default out] [shots dir] [names…]
set -u
cd "$(dirname "$0")/../.."
BUILD="${1:-out}"
SHOTS="${2:-/tmp/rd-shots-all}"
shift 2 2>/dev/null || true
NAMES=("$@")
if [ ${#NAMES[@]} -eq 0 ]; then
  for file in scripts/rd-shots/*.mjs; do NAMES+=("$(basename "$file" .mjs)"); done
fi
MOD=$(pactl load-module module-null-sink sink_name=rd_all)
trap 'pactl unload-module "$MOD"' EXIT
FAILED=()
for name in "${NAMES[@]}"; do
  echo "== $name"
  mkdir -p "$SHOTS/$name"
  if ! RD_OUT="$BUILD" PULSE_SINK=rd_all SDL_AUDIODRIVER=dummy timeout 300 \
    node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "scripts/rd-shots/$name.mjs" "$SHOTS/$name" \
    > "$SHOTS/$name/run.log" 2>&1; then
    FAILED+=("$name")
  fi
  grep -iE "console|error|warn" "$SHOTS/$name/run.log" | head -20
done
echo "failed: ${FAILED[*]:-none}"
