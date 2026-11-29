// What an app said, and whether it was still running, when its window never came.
//
// A launch that times out on `firstWindow` reports only the timeout. The hosted Mac lane
// (#2) has failed that way for weeks, once for every test after the 517th of a run, and
// the log could not tell an app that crashed during startup from one that was alive with
// no window. Playwright reads the app's stdio but keeps none of it, so `launchApp` keeps
// the last part of it here and puts it, with the process's state, into the error.
import type { ChildProcess } from 'child_process'

/** Enough for the engine's startup lines and main's own reports, without one launch flooding the log. */
export const OUTPUT_TAIL_BYTES = 8 * 1024

/** Keeps the last `limit` bytes the process writes to stdout and stderr, interleaved as they arrive. */
export function keepOutputTail(proc: ChildProcess, limit = OUTPUT_TAIL_BYTES): () => string {
  let tail = ''
  const keep = (chunk: Buffer | string): void => {
    tail += chunk.toString()
    if (tail.length > limit) tail = tail.slice(tail.length - limit)
  }
  proc.stdout?.on('data', keep)
  proc.stderr?.on('data', keep)
  return () => tail
}

/** The error a failed launch throws: the original's message, then the process's state and its last output. */
export function launchFailure(error: unknown, proc: ChildProcess, output: string): Error {
  const original = error instanceof Error ? error.message : String(error)
  const state =
    proc.exitCode !== null
      ? `exited with code ${proc.exitCode}`
      : proc.signalCode !== null
        ? `ended by ${proc.signalCode}`
        : 'still running with no window'
  const said = output.trim() === '' ? 'it printed nothing' : `its last output:\n${output.trimEnd()}`
  return new Error(`${original}\nThe app (pid ${proc.pid ?? 'unknown'}) was ${state}; ${said}`, { cause: error })
}
