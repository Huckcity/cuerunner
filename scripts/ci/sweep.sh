#!/usr/bin/env bash
# The last step of every Slipway job on the Mac mini: nothing a job started may outlive it, because
# the machine is Adam's and the next job is someone else's (decisions 2026-12-06). A process is this
# job's when its command line names this job's workspace (the app, its helpers and the engine all
# run from inside it), so nothing of Adam's own can match: each job's workspace path is unique.
# Matched by PID, never by a name pattern. Each one found is named and then killed.
#
#   bash scripts/ci/sweep.sh
set -uo pipefail
: "${SLIPWAY_WORKSPACE:?sweep runs inside a Slipway job}"

left() {
  ps -axo pid=,command= | awk -v ws="$SLIPWAY_WORKSPACE" -v me="$$" '
    { pid = $1; $1 = ""; if (pid != me && index($0, ws) > 0) print pid "\t" substr($0, 2) }'
}

found="$(left)"
if [ -z "$found" ]; then
  echo "sweep: nothing from this job is still running"
  exit 0
fi
echo "::warning::sweep: this job left $(printf '%s\n' "$found" | wc -l | tr -d ' ') process(es) running; stopping them"
printf '%s\n' "$found" | cut -c1-300
pids="$(printf '%s\n' "$found" | cut -f1)"
# shellcheck disable=SC2086
kill -TERM $pids 2>/dev/null || true
sleep 3
rest="$(left | cut -f1)"
# shellcheck disable=SC2086
[ -n "$rest" ] && kill -KILL $rest 2>/dev/null || true
exit 0
