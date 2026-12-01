// What an app said, and whether it was still running, when its window never came.
//
// A launch that times out on `firstWindow` reports only the timeout. The hosted Mac lane
// (#2) has failed that way for weeks, once for every test after the 517th of a run, and
// the log could not tell an app that crashed during startup from one that was alive with
// no window. Playwright reads the app's stdio but keeps none of it, so `launchApp` keeps
// the last part of it here and puts it, with the process's state, into the error.
//
// The first failure read with that (PR #33's run, 30 Nov) said "still running with no window; it
// printed nothing" for every launch from 1070 s into the job: Playwright had connected, so the
// main process was up, and it never made a window. Where it was held is a question only its
// stack can answer, so on a Mac a hung app is sampled before it is killed (`sample`, which
// ships with macOS): the report goes into test-results/ for the upload, and the main thread's
// part of it into the error.
import { execFileSync, type ChildProcess } from 'child_process'
import { mkdirSync, readFileSync } from 'fs'
import { join } from 'path'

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

/** Where a hung app's stack report is written: inside test-results/, which every e2e lane uploads on failure. */
export const HANG_REPORT_DIR = join('test-results', 'launch-hangs')

/** The most lines of the main thread's stack the error carries; the whole report is in the file. */
export const STACK_EXCERPT_LINES = 60

export interface HangSample {
  file: string
  /** The main thread's call graph, cut to `STACK_EXCERPT_LINES`, or null if the report had none. */
  excerpt: string | null
}

/**
 * The main thread's part of a `sample` report's call graph. The report lists every thread;
 * the main one is the queue `com.apple.main-thread`, and it ends where the next thread
 * begins. A long one keeps its head (where the thread entered) and its tail (where it is held).
 */
export function mainThreadExcerpt(report: string, maxLines = STACK_EXCERPT_LINES): string | null {
  const lines = report.split('\n')
  const start = lines.findIndex(line => /^\s+\d+ Thread_\S+.*com\.apple\.main-thread/.test(line))
  if (start < 0) return null
  let end = start + 1
  while (end < lines.length && !/^\s+\d+ Thread_/.test(lines[end]) && lines[end].trim() !== '') end++
  const thread = lines.slice(start, end).map(line => (line.length > 220 ? `${line.slice(0, 219)}…` : line))
  if (thread.length <= maxLines) return thread.join('\n')
  const head = Math.floor(maxLines / 4)
  const tail = maxLines - head
  return [...thread.slice(0, head), `  … ${thread.length - maxLines} lines …`, ...thread.slice(-tail)].join('\n')
}

export interface SampleOptions {
  platform?: NodeJS.Platform
  dir?: string
  /** Runs `sample`; the default calls the real one and waits for it. */
  run?: (args: string[]) => void
  read?: (file: string) => string
}

/**
 * Samples a hung app's stacks for two seconds and keeps the report. Null off a Mac, where
 * there is no `sample`, and null if sampling failed: the launch has already failed, and the
 * error it throws must not be lost to the evidence gathering.
 */
export function sampleHungApp(pid: number, options: SampleOptions = {}): HangSample | null {
  if ((options.platform ?? process.platform) !== 'darwin') return null
  const dir = options.dir ?? HANG_REPORT_DIR
  const file = join(dir, `app-${pid}.sample.txt`)
  const run = options.run ?? (args => execFileSync('sample', args, { stdio: 'ignore', timeout: 20_000 }))
  const read = options.read ?? (path => readFileSync(path, 'utf8'))
  try {
    mkdirSync(dir, { recursive: true })
    run([String(pid), '2', '-mayDie', '-file', file])
    return { file, excerpt: mainThreadExcerpt(read(file)) }
  } catch {
    return null
  }
}

/** The error a failed launch throws: the original's message, then the process's state and its last output. */
export function launchFailure(error: unknown, proc: ChildProcess, output: string, sample: HangSample | null = null): Error {
  const original = error instanceof Error ? error.message : String(error)
  const state =
    proc.exitCode !== null
      ? `exited with code ${proc.exitCode}`
      : proc.signalCode !== null
        ? `ended by ${proc.signalCode}`
        : 'still running with no window'
  const said = output.trim() === '' ? 'it printed nothing' : `its last output:\n${output.trimEnd()}`
  const stack =
    sample === null
      ? ''
      : `\nIts stacks are in ${sample.file}` +
        (sample.excerpt === null ? '' : `; the main thread was:\n${sample.excerpt}`)
  return new Error(`${original}\nThe app (pid ${proc.pid ?? 'unknown'}) was ${state}; ${said}${stack}`, { cause: error })
}
