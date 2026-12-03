#!/usr/bin/env bash
# The writes the download mirror's gate makes, shared by build.yml and restore-latest.yml so a
# promotion, a snapshot and a restore are the same code wherever they run. Every read goes through
# scripts/mirror.mjs over HTTPS, so what is checked is what the CDN serves.
#
#   scripts/mirror-r2.sh promote <dir> <prefix>
#     Serves <dir> (a release scripts/mirror.mjs verified and kept) as <prefix>: `latest`, or a
#     dry run's `staging/<run>/latest`. Every card name and update feed <dir> holds is uploaded
#     with `latest/`'s short cache lifetime; every card name it does not hold is removed, so a
#     withheld installer does not leave an earlier release's file under the name its card links;
#     SHA256SUMS goes last, so a failure part-way leaves the earlier sums beside the earlier
#     files. A feed <dir> lacks is left as it is: a platform that published nothing keeps being
#     offered what it was.
#
#   scripts/mirror-r2.sh snapshot <from> <to>
#     Keeps what <from> (`latest`) serves under <to> (`previous/<tag>`), MANIFEST last, unless a
#     MANIFEST is already served there: a re-run of a promotion that got part-way must not
#     overwrite the record of what was served before it with a half-promoted `latest/`.
#
#   scripts/mirror-r2.sh restore <from> <to>
#     Puts the snapshot kept under <from> back as <to>: the files are downloaded, checked against
#     their MANIFEST, promoted, and <to> is read back and matched against the MANIFEST.
#
# Needs PUB_URL (the mirror's public address, ending in `/`), R2_BUCKET, R2_ENDPOINT and the
# AWS_* credentials for the bucket; BUST, when set, is passed to every read.
set -euo pipefail

# The names the site's download cards link, and the feeds the app polls. build.yml's stage step
# writes the same card names; scripts/mirror-gate.test.ts holds the two lists together.
CARDS='Cuerunner-Setup.exe Cuerunner.dmg Cuerunner.AppImage Cuerunner.deb'
FEEDS='latest.yml latest-mac.yml latest-linux.yml'

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
command=${1:-}
from=${2:-}
to=${3:-}
if [ -z "$command" ] || [ -z "$from" ] || [ -z "$to" ]; then
  echo 'usage: mirror-r2.sh promote <dir> <prefix> | snapshot <from> <to> | restore <from> <to>' >&2
  exit 2
fi
: "${R2_BUCKET:?R2_BUCKET is not set}"
: "${R2_ENDPOINT:?R2_ENDPOINT is not set}"
: "${PUB_URL:?PUB_URL is not set}"
BUST=${BUST:-$(date +%s)}

put() {
  aws s3 cp "$1" "s3://$R2_BUCKET/$2" --cache-control "$3" --endpoint-url "$R2_ENDPOINT"
}

promote() {
  local dir=$1 prefix=$2
  if [ ! -f "$dir/SHA256SUMS" ]; then
    echo "::error::$dir holds no SHA256SUMS, so it is not a checked release and nothing is promoted" >&2
    exit 1
  fi
  for name in $CARDS $FEEDS; do
    if [ -f "$dir/$name" ]; then
      put "$dir/$name" "$prefix/$name" 'public, max-age=300'
    fi
  done
  for name in $CARDS; do
    if [ ! -f "$dir/$name" ]; then
      aws s3 rm "s3://$R2_BUCKET/$prefix/$name" --endpoint-url "$R2_ENDPOINT"
    fi
  done
  put "$dir/SHA256SUMS" "$prefix/SHA256SUMS" 'public, max-age=300'
  echo "promoted $dir to $prefix/"
}

# The HTTP status the mirror answers for a URL: 200 and 404 are answers, anything else is not.
status() {
  local code
  code=$(curl -sS -o /dev/null -w '%{http_code}' "$1?mirror=$BUST") || code=000
  printf '%s' "$code"
}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

case "$command" in
  promote)
    promote "$from" "$to"
    ;;
  snapshot)
    code=$(status "$PUB_URL$to/MANIFEST")
    case "$code" in
      200)
        echo "$to/MANIFEST is already served: the snapshot was taken by an earlier attempt and is kept as it is"
        exit 0
        ;;
      404) ;;
      *)
        echo "::error::$PUB_URL$to/MANIFEST answered $code, so whether a snapshot exists is unknown" >&2
        exit 1
        ;;
    esac
    node "$here/mirror.mjs" snapshot --base "$PUB_URL$from/" --names "$CARDS $FEEDS SHA256SUMS" \
      --out "$work/kept" --bust "$BUST"
    for file in "$work/kept"/*; do
      name=$(basename "$file")
      [ "$name" = MANIFEST ] && continue
      put "$file" "$to/$name" 'no-cache'
    done
    put "$work/kept/MANIFEST" "$to/MANIFEST" 'no-cache'
    echo "kept what $from/ served under $to/"
    ;;
  restore)
    if ! curl -fsS "$PUB_URL$from/MANIFEST?mirror=$BUST" -o "$work/MANIFEST"; then
      echo "::error::$PUB_URL$from/MANIFEST cannot be read, so there is no snapshot to restore" >&2
      exit 1
    fi
    names=$(awk '{ print $2 }' "$work/MANIFEST")
    node "$here/mirror.mjs" snapshot --base "$PUB_URL$from/" --names "$names" --out "$work/kept" --bust "$BUST"
    if ! diff "$work/MANIFEST" "$work/kept/MANIFEST"; then
      echo "::error::what $from/ serves is not what its MANIFEST records, so it is not restored" >&2
      exit 1
    fi
    rm "$work/kept/MANIFEST"
    promote "$work/kept" "$to"
    node "$here/mirror.mjs" match --base "$PUB_URL$to/" --manifest "$work/MANIFEST" --names "$CARDS" --bust "$BUST-restored"
    ;;
  *)
    echo 'usage: mirror-r2.sh promote <dir> <prefix> | snapshot <from> <to> | restore <from> <to>' >&2
    exit 2
    ;;
esac
