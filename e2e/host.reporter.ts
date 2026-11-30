// What the machine looked like while the suite ran on it.
//
// The hosted Mac lane (#2) fails late in long runs, and its log has never said why. In the
// v0.18.1 build, 517 tests passed and every launch after that timed out waiting for a
// window, retries included, with nothing from the app and nothing about the host. Leaked
// processes, memory, disk and load all fit that shape, and the lane recorded none of them.
// This reporter records them: one line before the first test, one every
// `HOST_REPORT_EVERY` results, one at the end, and on every result that did not go as
// expected a line plus the app and engine processes still alive, with their parents and
// ages. A run that passes leaves a growth curve, and a run that fails says which of those
// it was (AD-24: the cause is read from the lane that ran, not guessed).
//
// It reads the host from the runner's process, which sees every app the workers started.
// With `workers: 1` the app of the test that just ended may be closing while the line is
// taken, so one app's processes are noise; a leak shows as a count that keeps growing.
// On a developer's desk the crashpad count also takes in the browsers' own handlers (Linux
// names them all `chrome_crashpad`); a fresh runner has only the suite's.
import { execFileSync } from 'child_process'
import { freemem, loadavg, totalmem } from 'os'
import { readFileSync, statfsSync } from 'fs'
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter'

/** How many results apart the regular lines are: about twelve lines over the suite. */
export const HOST_REPORT_EVERY = 50

/** The most processes a failure lists: enough to show a pile-up, without flooding the log. */
const LISTED_PROCESSES = 40

export interface ProcessEntry {
  pid: number
  ppid: number
  /** As `ps` prints it: `[[dd-]hh:]mm:ss`. */
  elapsed: string
  rssKiB: number
  command: string
}

export type ProcessKind = 'electron' | 'engine' | 'crashpad' | null

/** Which of the suite's own processes this is, from the executable `ps` names. */
export function kindOf(command: string): ProcessKind {
  const name = command.split('/').pop() ?? command
  if (/crashpad/i.test(name)) return 'crashpad'
  if (/cuerunner-audio/.test(name)) return 'engine'
  // macOS names the app `Electron` and its helpers `Electron Helper (Renderer)` and so on,
  // in the bundle's path; Linux names every one of them `electron`.
  if (/^electron\b/i.test(name) || /\/Electron\.app\//.test(command)) return 'electron'
  return null
}

/** Reads `ps -axo pid=,ppid=,etime=,rss=,comm=`. The command is the rest of the line, spaces and all. */
export function parsePs(output: string): ProcessEntry[] {
  const entries: ProcessEntry[] = []
  for (const line of output.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\d+)\s+(.+?)\s*$/.exec(line)
    if (match === null) continue
    entries.push({
      pid: Number(match[1]),
      ppid: Number(match[2]),
      elapsed: match[3],
      rssKiB: Number(match[4]),
      command: match[5]
    })
  }
  return entries
}

export interface HostSnapshot {
  /** Null where `ps` could not be read (Windows has none). */
  processes: ProcessEntry[] | null
  freeBytes: number
  totalBytes: number
  /** Null where the file system could not be asked. */
  diskFreeBytes: number | null
  load: number[]
  /** Null where the swap could not be read. */
  swap: { usedBytes: number; totalBytes: number } | null
  /**
   * The kernel's own word on memory pressure, which free memory is not: macOS counts its file
   * cache as used, so a Mac reads near zero free all through a healthy run. On a Mac this is
   * `kern.memorystatus_vm_pressure_level` by name; on Linux the share of the last ten seconds
   * some task spent stalled on memory (`/proc/pressure/memory`). Null where neither is there.
   */
  pressure: string | null
}

const MiB = 1024 ** 2

/** Reads macOS's `sysctl -n vm.swapusage`: `total = 2048.00M  used = 1023.25M  free = 1024.75M  (encrypted)`. */
export function parseSwapUsage(output: string): { usedBytes: number; totalBytes: number } | null {
  const scale: Record<string, number> = { K: 1024, M: MiB, G: 1024 ** 3 }
  const field = (name: string): number | null => {
    const match = new RegExp(`${name} = ([\\d.]+)([KMG])`).exec(output)
    return match === null ? null : Number(match[1]) * scale[match[2]]
  }
  const totalBytes = field('total')
  const usedBytes = field('used')
  return totalBytes === null || usedBytes === null ? null : { usedBytes, totalBytes }
}

/** Reads the swap lines of Linux's `/proc/meminfo`, which are in KiB. */
export function parseMeminfoSwap(meminfo: string): { usedBytes: number; totalBytes: number } | null {
  const total = /^SwapTotal:\s+(\d+) kB/m.exec(meminfo)
  const free = /^SwapFree:\s+(\d+) kB/m.exec(meminfo)
  if (total === null || free === null) return null
  return { usedBytes: (Number(total[1]) - Number(free[1])) * 1024, totalBytes: Number(total[1]) * 1024 }
}

/** macOS's pressure level, which the kernel gives as a number: 1, 2 or 4. */
export function pressureName(level: string): string | null {
  const names: Record<string, string> = { '1': 'normal', '2': 'warn', '4': 'critical' }
  return names[level.trim()] ?? null
}

/** Linux's pressure stall line: `some avg10=1.25 avg60=…`, of which the ten-second share is kept. */
export function parsePsi(text: string): string | null {
  const match = /^some avg10=([\d.]+)/m.exec(text)
  return match === null ? null : `stalled ${match[1]}% of 10 s`
}

function readSwapAndPressure(): Pick<HostSnapshot, 'swap' | 'pressure'> {
  const sysctl = (name: string): string | null => {
    try {
      return execFileSync('sysctl', ['-n', name], { encoding: 'utf8', timeout: 5000 })
    } catch {
      return null
    }
  }
  const file = (path: string): string | null => {
    try {
      return readFileSync(path, 'utf8')
    } catch {
      return null
    }
  }
  if (process.platform === 'darwin') {
    const swap = sysctl('vm.swapusage')
    const level = sysctl('kern.memorystatus_vm_pressure_level')
    return { swap: swap === null ? null : parseSwapUsage(swap), pressure: level === null ? null : pressureName(level) }
  }
  if (process.platform === 'linux') {
    const meminfo = file('/proc/meminfo')
    const psi = file('/proc/pressure/memory')
    return { swap: meminfo === null ? null : parseMeminfoSwap(meminfo), pressure: psi === null ? null : parsePsi(psi) }
  }
  return { swap: null, pressure: null }
}

export function takeSnapshot(): HostSnapshot {
  let processes: ProcessEntry[] | null = null
  if (process.platform !== 'win32') {
    try {
      const output = execFileSync('ps', ['-axo', 'pid=,ppid=,etime=,rss=,comm='], {
        encoding: 'utf8',
        timeout: 5000,
        maxBuffer: 8 * 1024 * 1024
      })
      processes = parsePs(output)
    } catch {
      processes = null
    }
  }
  let diskFreeBytes: number | null = null
  try {
    const stats = statfsSync(process.cwd())
    diskFreeBytes = stats.bavail * stats.bsize
  } catch {
    diskFreeBytes = null
  }
  return { processes, freeBytes: freemem(), totalBytes: totalmem(), diskFreeBytes, load: loadavg(), ...readSwapAndPressure() }
}

const GiB = 1024 ** 3

/** One line: the suite's own processes by kind, how many of them were orphaned, and the host's headroom. */
export function summarise(snapshot: HostSnapshot): string {
  const parts: string[] = []
  if (snapshot.processes === null) {
    parts.push('processes unread')
  } else {
    const counts = { electron: 0, engine: 0, crashpad: 0 }
    let orphans = 0
    let rssKiB = 0
    for (const entry of snapshot.processes) {
      const kind = kindOf(entry.command)
      if (kind === null) continue
      counts[kind]++
      rssKiB += entry.rssKiB
      if (entry.ppid === 1) orphans++
    }
    parts.push(
      `processes ${snapshot.processes.length} (electron ${counts.electron}, engine ${counts.engine}, ` +
        `crashpad ${counts.crashpad}; orphaned ${orphans}; their rss ${Math.round(rssKiB / 1024)} MiB)`
    )
  }
  parts.push(`memory free ${(snapshot.freeBytes / GiB).toFixed(1)}/${(snapshot.totalBytes / GiB).toFixed(1)} GiB`)
  parts.push(
    snapshot.swap === null
      ? 'swap unread'
      : `swap used ${(snapshot.swap.usedBytes / GiB).toFixed(1)}/${(snapshot.swap.totalBytes / GiB).toFixed(1)} GiB`
  )
  parts.push(`pressure ${snapshot.pressure ?? 'unread'}`)
  parts.push(snapshot.diskFreeBytes === null ? 'disk unread' : `disk free ${(snapshot.diskFreeBytes / GiB).toFixed(1)} GiB`)
  parts.push(`load ${snapshot.load.map(value => value.toFixed(1)).join(' ')}`)
  return parts.join(', ')
}

/** The suite's own processes, one per line, oldest first: an orphan from an earlier test is at the top. */
export function listSuiteProcesses(snapshot: HostSnapshot): string[] {
  if (snapshot.processes === null) return []
  const ours = snapshot.processes.filter(entry => kindOf(entry.command) !== null)
  const seconds = (elapsed: string): number => {
    const [days, rest] = elapsed.includes('-') ? elapsed.split('-') : ['0', elapsed]
    return rest.split(':').reduce((total, part) => total * 60 + Number(part), 0) + Number(days) * 86_400
  }
  ours.sort((a, b) => seconds(b.elapsed) - seconds(a.elapsed))
  const lines = ours
    .slice(0, LISTED_PROCESSES)
    .map(entry => `  pid ${entry.pid} parent ${entry.ppid} up ${entry.elapsed} rss ${Math.round(entry.rssKiB / 1024)} MiB ${entry.command}`)
  if (ours.length > LISTED_PROCESSES) lines.push(`  … and ${ours.length - LISTED_PROCESSES} more`)
  return lines
}

export interface HostReporterOptions {
  every?: number
  snapshot?: () => HostSnapshot
  write?: (text: string) => void
}

export default class HostReporter implements Reporter {
  private readonly every: number
  private readonly snapshot: () => HostSnapshot
  private readonly write: (text: string) => void
  private results = 0

  constructor(options: HostReporterOptions = {}) {
    this.every = options.every ?? HOST_REPORT_EVERY
    this.snapshot = options.snapshot ?? takeSnapshot
    this.write = options.write ?? (text => process.stdout.write(text))
  }

  printsToStdio(): boolean {
    // `list` stays the reporter that owns the terminal; these lines are added to it.
    return false
  }

  onBegin(): void {
    this.line('before the first test')
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    this.results++
    if (result.status !== test.expectedStatus && result.status !== 'skipped') {
      const snapshot = this.snapshot()
      const where = `${test.location.file.split(/[\\/]/).pop()}:${test.location.line}`
      this.write(`[host] ${result.status} ${where} (result ${this.results}): ${summarise(snapshot)}\n`)
      const listed = listSuiteProcesses(snapshot)
      if (listed.length > 0) this.write(`${listed.join('\n')}\n`)
      return
    }
    if (this.results % this.every === 0) this.line(`after ${this.results} results`)
  }

  onEnd(_result: FullResult): void {
    this.line(`at the end, after ${this.results} results`)
  }

  private line(when: string): void {
    this.write(`[host] ${when}: ${summarise(this.snapshot())}\n`)
  }
}
