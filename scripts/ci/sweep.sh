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

# The sweep and everything above it (the step's shell, the runner) are never this job's leftovers,
# whatever their command lines say.
mine=" $$ "
pid=$$
while [ "$pid" -gt 1 ] 2>/dev/null; do
  pid="$(ps -o ppid= -p "$pid" | tr -d ' ')"
  [ -n "$pid" ] || break
  mine="$mine$pid "
done

# The path reaches awk through its environment, not its arguments: an argument would put the path
# on awk's own command line, and the sweep would find itself.
left() {
  ps -axo pid=,command= | SWEEP_MINE="$mine" awk '
    { pid = $1; $1 = ""
      if (index(ENVIRON["SWEEP_MINE"], " " pid " ") == 0 && index($0, ENVIRON["SLIPWAY_WORKSPACE"]) > 0) print pid "\t" substr($0, 2) }'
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
