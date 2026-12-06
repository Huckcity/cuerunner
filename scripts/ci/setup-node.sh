#!/usr/bin/env bash
# The Node a Slipway job on the Mac mini runs, fetched into the runner's own cache rather than
# installed: the Mac mini is Adam's machine, so nothing here touches Homebrew, /usr/local or the
# user's own ~/.npm (decisions 2026-12-06). The macOS pool is a shell executor whose jobs live at
# <work>/jobs/<job>/workspace; the cache is <work>/cache/cuerunner, beside the jobs, and lasts.
#
#   bash scripts/ci/setup-node.sh <major>
#
# Takes the newest release of that major (what setup-node does with `node-version: 24`), checks
# the tarball against nodejs.org's SHASUMS256.txt, and hands the next steps its bin directory
# ($SLIPWAY_PATH) and the caches npm, node-gyp and Electron's download use ($SLIPWAY_ENV).
set -euo pipefail

major="${1:?usage: setup-node.sh <major>}"
[[ "$major" =~ ^[0-9]+$ ]] || { echo "setup-node: '$major' is not a Node major" >&2; exit 2; }
: "${SLIPWAY_WORKSPACE:?setup-node runs inside a Slipway job}"
: "${SLIPWAY_PATH:?}" "${SLIPWAY_ENV:?}"

jobs_dir="$(dirname "$(dirname "$SLIPWAY_WORKSPACE")")"
[ "$(basename "$jobs_dir")" = jobs ] || {
  echo "setup-node: expected the workspace at <work>/jobs/<job>/workspace, got $SLIPWAY_WORKSPACE" >&2
  exit 1
}
cache="$(dirname "$jobs_dir")/cache/cuerunner"
mkdir -p "$cache/node" "$cache/tmp"

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) platform=darwin-arm64 ;;
  Darwin-x86_64) platform=darwin-x64 ;;
  Linux-x86_64) platform=linux-x64 ;;
  *) echo "setup-node: no Node build chosen for $(uname -s)-$(uname -m)" >&2; exit 1 ;;
esac

sums="$cache/tmp/SHASUMS256-$major.txt"
for attempt in 1 2 3 4; do
  curl -fsSL --max-time 60 -o "$sums" "https://nodejs.org/dist/latest-v$major.x/SHASUMS256.txt" && break
  [ "$attempt" = 4 ] && { echo "setup-node: could not read the v$major.x checksums" >&2; exit 1; }
  sleep $((attempt * 5))
done
line="$(grep -E "  node-v$major\.[0-9]+\.[0-9]+-$platform\.tar\.gz$" "$sums" | head -n1)"
[ -n "$line" ] || { echo "setup-node: no $platform tarball listed for v$major.x" >&2; exit 1; }
want="${line%% *}"
file="${line##* }"
version="${file#node-}"
version="${version%-"$platform".tar.gz}"
home="$cache/node/$version-$platform"

# The macOS runner takes more than one job at a time, so two jobs can want the same Node at once: one
# fetches it under a lock (mkdir is atomic) while the other waits, and a lock left by a job that died
# is broken after ten minutes.
lock="$cache/tmp/lock-$version-$platform"
waited=0
until mkdir "$lock" 2>/dev/null; do
  if [ -n "$(find "$lock" -maxdepth 0 -mmin +10 2>/dev/null)" ]; then rm -rf "$lock"; continue; fi
  [ "$waited" -ge 600 ] && { echo "setup-node: waited 10 minutes for $lock" >&2; exit 1; }
  sleep 5; waited=$((waited + 5))
done
trap 'rm -rf "$lock"' EXIT
if [ ! -x "$home/bin/node" ]; then
  echo "setup-node: fetching $file"
  partial="$cache/tmp/$file.$$"
  for attempt in 1 2 3 4; do
    curl -fsSL --max-time 600 -o "$partial" "https://nodejs.org/dist/$version/$file" && break
    [ "$attempt" = 4 ] && { echo "setup-node: could not download $file" >&2; rm -f "$partial"; exit 1; }
    sleep $((attempt * 5))
  done
  got="$(shasum -a 256 "$partial" | cut -d' ' -f1)"
  [ "$got" = "$want" ] || { echo "setup-node: $file is $got, nodejs.org lists $want" >&2; rm -f "$partial"; exit 1; }
  unpack="$cache/tmp/unpack.$$"
  rm -rf "$unpack" && mkdir -p "$unpack"
  tar -xzf "$partial" -C "$unpack"
  rm -f "$partial"
  # Half a Node (a job killed mid-move) is not a Node: only a complete tree is moved into place.
  rm -rf "$home"
  mv "$unpack/node-$version-$platform" "$home"
  rm -rf "$unpack"
fi
rm -rf "$lock"
trap - EXIT

# npm's cache grows with every lockfile it has seen; past 4 GiB it starts again.
npm_cache="$cache/npm"
if [ -d "$npm_cache" ] && [ "$(du -sk "$npm_cache" | cut -f1)" -gt 4194304 ]; then
  echo "setup-node: npm cache over 4 GiB, clearing it"
  rm -rf "$npm_cache"
fi
mkdir -p "$npm_cache" "$cache/electron" "$cache/node-gyp"

echo "$home/bin" >> "$SLIPWAY_PATH"
{
  echo "npm_config_cache=$npm_cache"
  echo "npm_config_devdir=$cache/node-gyp"
  echo "electron_config_cache=$cache/electron"
  echo "npm_config_update_notifier=false"
} >> "$SLIPWAY_ENV"
"$home/bin/node" --version
