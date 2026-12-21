#!/usr/bin/env bash
# Checks a Cuerunner release from the served URLs: the feeds, SHA256SUMS against the release
#   bash .owner/tools/verify-served.sh <version> <previous version>   (e.g. 0.20.1 0.20.0)
# asset digests, the Windows installer's sha512 through latest.yml's own URL, and rollback.
set -uo pipefail
v="$1"; prev="$2"; base=https://pub.cuerunner.app
dir=$(mktemp -d /tmp/cr-verify.XXXX); cd "$dir"
fail=0
for f in latest.yml latest-mac.yml latest-linux.yml; do
  curl -fsS "$base/latest/$f" -o "$f" || { echo "FAIL fetch $f"; fail=1; continue; }
  got=$(sed -n 's/^version: //p' "$f"); [ "$got" = "$v" ] && echo "ok   $f says $got" || { echo "FAIL $f says $got"; fail=1; }
done
curl -fsS "$base/versions/v$v/SHA256SUMS" -o SHA256SUMS && echo "ok   SHA256SUMS served ($(wc -l < SHA256SUMS) lines)" || { echo "FAIL SHA256SUMS"; fail=1; }
gh release view "v$v" -R Huckcity/cuerunner --json assets --jq '.assets[]|"\(.digest|sub("sha256:";"")) \(.name)"' > release-digests
while read -r sum name; do
  [ -z "$sum" ] && continue
  if grep -q "^$sum " release-digests; then echo "ok   $name digest is a release asset digest"; else echo "FAIL $name ($sum) not among release digests"; fail=1; fi
done < SHA256SUMS
url=$(sed -n 's/^  - url: //p' latest.yml | head -1); want=$(sed -n 's/^    sha512: //p' latest.yml | head -1)
curl -fsS "$base/latest/$url" -o installer.exe && got=$(openssl dgst -sha512 -binary installer.exe | base64 -w0)
[ "${got:-}" = "$want" ] && echo "ok   installer via latest.yml matches its sha512 ($(stat -c %s installer.exe) bytes)" || { echo "FAIL installer sha512"; fail=1; }
size=$(sed -n 's/^    size: //p' latest.yml | head -1); [ "$size" = "$(stat -c %s installer.exe)" ] && echo "ok   size matches latest.yml" || { echo "FAIL size"; fail=1; }
rb=$(curl -fsS "$base/previous/v$v/latest.yml" | sed -n 's/^version: //p'); [ "$rb" = "$prev" ] && echo "ok   previous/v$v/latest.yml says $rb (rollback)" || { echo "FAIL rollback says '$rb'"; fail=1; }
echo "result=$fail"
