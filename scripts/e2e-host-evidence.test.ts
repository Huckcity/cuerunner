// Tests for the evidence the e2e suite keeps about its host and its launches (#2):
// e2e/host.reporter.ts, which logs what the machine looked like through the run, and
// e2e/launchFailure.ts, which says what an app did when its window never came. Both exist
// so the next failure of the hosted Mac lane names its cause; these hold that they would.

import { describe, expect, it } from 'vitest'
import { spawn } from 'child_process'
import { mkdtempSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import HostReporter, {
  kindOf,
  listSuiteProcesses,
  parseMeminfoSwap,
  parsePs,
  parsePsi,
  parseSwapUsage,
  pressureName,
  summarise,
  takeSnapshot,
  type HostSnapshot
} from '../e2e/host.reporter'
import { keepOutputTail, launchFailure, mainThreadExcerpt, sampleHungApp } from '../e2e/launchFailure'

// What `ps -axo pid=,ppid=,etime=,rss=,comm=` prints on a hosted Mac mid-run, abridged:
// one live app with its helpers and engine, and an older app's engine and crashpad
// handler orphaned to launchd.
const MAC_PS = `
    1     0    12:03:44  13184 /sbin/launchd
  402     1       21:07   9120 /Applications/Xcode.app/Contents/Developer/usr/bin/xcodebuild
 9001   880    01:02:11  10404 /Users/runner/work/cuerunner/cuerunner/node_modules/electron/dist/Electron.app/Contents/Frameworks/Electron Framework.framework/Helpers/chrome_crashpad_handler
 9002     1    01:02:10   6200 /Users/runner/work/cuerunner/cuerunner/native/audio/build/cuerunner-audio
 9100   880       00:03 150000 /Users/runner/work/cuerunner/cuerunner/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron
 9101  9100       00:02  80000 /Users/runner/work/cuerunner/cuerunner/node_modules/electron/dist/Electron.app/Contents/Frameworks/Electron Helper (Renderer).app/Contents/MacOS/Electron Helper (Renderer)
 9102  9100       00:02  40000 /Users/runner/work/cuerunner/cuerunner/node_modules/electron/dist/Electron.app/Contents/Frameworks/Electron Helper (GPU).app/Contents/MacOS/Electron Helper (GPU)
 9103  9100       00:01   5000 /Users/runner/work/cuerunner/cuerunner/native/audio/build/cuerunner-audio
`

// Linux prints the 15-character process name instead of the path.
const LINUX_PS = `
      1       0  2-01:00:00 23052 systemd
   5000    4000       00:05 120000 electron
   5001    5000       00:05  60000 electron
   5002    5000       00:04   4000 cuerunner-audio
   5003       1    10:00   2000 chrome_crashpad
`

function snapshotOf(processes: ReturnType<typeof parsePs> | null): HostSnapshot {
  return { processes, freeBytes: 2 * 1024 ** 3, totalBytes: 14 * 1024 ** 3, diskFreeBytes: 40 * 1024 ** 3, load: [3.25, 2, 1.5],
    swap: { usedBytes: 1.5 * 1024 ** 3, totalBytes: 3 * 1024 ** 3 }, pressure: 'warn' }
}

describe('reading the host', () => {
  it('reads every process, keeping a command that has spaces in it whole', () => {
    const entries = parsePs(MAC_PS)
    expect(entries).toHaveLength(8)
    expect(entries[5]).toEqual({
      pid: 9101,
      ppid: 9100,
      elapsed: '00:02',
      rssKiB: 80000,
      command:
        '/Users/runner/work/cuerunner/cuerunner/node_modules/electron/dist/Electron.app/Contents/Frameworks/Electron Helper (Renderer).app/Contents/MacOS/Electron Helper (Renderer)'
    })
  })

  it("tells the suite's own processes from the rest, on a Mac's paths and Linux's names alike", () => {
    const kinds = (output: string) => parsePs(output).map(entry => kindOf(entry.command))
    expect(kinds(MAC_PS)).toEqual([null, null, 'crashpad', 'engine', 'electron', 'electron', 'electron', 'engine'])
    expect(kinds(LINUX_PS)).toEqual([null, 'electron', 'electron', 'engine', 'crashpad'])
  })

  it('counts them by kind, says how many were orphaned, and gives the headroom left', () => {
    expect(summarise(snapshotOf(parsePs(MAC_PS)))).toBe(
      'processes 8 (electron 3, engine 2, crashpad 1; orphaned 1; their rss 285 MiB), ' +
        'memory free 2.0/14.0 GiB, swap used 1.5/3.0 GiB, pressure warn, disk free 40.0 GiB, load 3.3 2.0 1.5'
    )
  })

  it('says what it could not read rather than printing a zero', () => {
    const line = summarise({ ...snapshotOf(null), diskFreeBytes: null, swap: null, pressure: null })
    expect(line).toContain('processes unread')
    expect(line).toContain('disk unread')
    expect(line).toContain('swap unread')
    expect(line).toContain('pressure unread')
  })

  it("reads a Mac's swap and pressure level, which free memory cannot show", () => {
    expect(parseSwapUsage('total = 2048.00M  used = 1023.25M  free = 1024.75M  (encrypted)\n')).toEqual({
      usedBytes: 1023.25 * 1024 ** 2,
      totalBytes: 2048 * 1024 ** 2
    })
    expect(parseSwapUsage('total = 0.00M  used = 0.00M  free = 0.00M  (encrypted)')).toEqual({ usedBytes: 0, totalBytes: 0 })
    expect(parseSwapUsage('nonsense')).toBeNull()
    expect(['1\n', '2\n', '4\n', '3\n'].map(pressureName)).toEqual(['normal', 'warn', 'critical', null])
  })

  it("reads Linux's swap from meminfo and its memory stall share from the pressure file", () => {
    const meminfo = 'MemTotal:       16000000 kB\nSwapTotal:       8388604 kB\nSwapFree:        8299924 kB\n'
    expect(parseMeminfoSwap(meminfo)).toEqual({ usedBytes: (8388604 - 8299924) * 1024, totalBytes: 8388604 * 1024 })
    expect(parseMeminfoSwap('MemTotal: 1 kB\n')).toBeNull()
    expect(parsePsi('some avg10=1.25 avg60=0.50 avg300=0.10 total=9\nfull avg10=0.00 avg60=0.00 avg300=0.00 total=1\n')).toBe(
      'stalled 1.25% of 10 s'
    )
    expect(parsePsi('')).toBeNull()
  })

  it('lists the oldest first, so an orphan from an earlier test is at the top', () => {
    const lines = listSuiteProcesses(snapshotOf(parsePs(LINUX_PS)))
    expect(lines).toHaveLength(4)
    expect(lines[0]).toContain('pid 5003 parent 1 up 10:00')
    expect(lines.slice(1).map(line => /pid (\d+)/.exec(line)?.[1])).toEqual(['5000', '5001', '5002'])
  })

  it('reads this machine without failing', () => {
    const snapshot = takeSnapshot()
    expect(snapshot.totalBytes).toBeGreaterThan(0)
    if (process.platform !== 'win32') expect(snapshot.processes?.length).toBeGreaterThan(0)
    expect(summarise(snapshot)).toMatch(/^processes /)
    if (process.platform === 'linux' || process.platform === 'darwin') expect(snapshot.swap).not.toBeNull()
  })
})

describe('the host reporter', () => {
  type End = Parameters<HostReporter['onTestEnd']>
  const test = { expectedStatus: 'passed', location: { file: '/repo/e2e/wireless.spec.ts', line: 66 } } as unknown as End[0]
  const result = (status: string) => ({ status }) as unknown as End[1]

  function run(statuses: string[]): string[] {
    const written: string[] = []
    const reporter = new HostReporter({ every: 3, snapshot: () => snapshotOf(parsePs(LINUX_PS)), write: text => written.push(text) })
    reporter.onBegin()
    for (const status of statuses) reporter.onTestEnd(test, result(status))
    reporter.onEnd({ status: 'passed' } as Parameters<HostReporter['onEnd']>[0])
    return written
  }

  it('writes a line before the first test, every few results, and at the end', () => {
    const written = run(['passed', 'passed', 'passed', 'passed', 'skipped', 'passed', 'passed'])
    expect(written.map(text => /^\[host\] ([^:]+):/.exec(text)?.[1])).toEqual([
      'before the first test',
      'after 3 results',
      'after 6 results',
      'at the end, after 7 results'
    ])
  })

  it('writes a failed or timed-out result with the processes still alive, whichever result it is', () => {
    const written = run(['passed', 'timedOut', 'failed'])
    const failures = written.filter(text => /^\[host\] (timedOut|failed) /.test(text))
    expect(failures).toHaveLength(2)
    expect(failures[0]).toContain('timedOut wireless.spec.ts:66 (result 2): processes 5')
    expect(failures[1]).toContain('failed wireless.spec.ts:66 (result 3)')
    // Each failure is followed by the list of the suite's processes.
    const listing = written[written.indexOf(failures[0]) + 1]
    expect(listing).toContain('pid 5003 parent 1')
  })

  it('is registered by the e2e suite', () => {
    expect(readFileSync('playwright.config.ts', 'utf8')).toMatch(/\['\.\/e2e\/host\.reporter\.ts'\]/)
  })
})

describe('a launch that never shows a window', () => {
  const node = (code: string) => spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'pipe'] })
  const ended = (proc: ReturnType<typeof node>) => new Promise(resolve => proc.once('close', resolve))

  it("keeps the last of the app's stdout and stderr, in the order it wrote them", async () => {
    const proc = node("process.stdout.write('engine up\\n'); process.stderr.write('main: no display\\n')")
    const output = keepOutputTail(proc)
    await ended(proc)
    expect(output()).toContain('engine up')
    expect(output()).toContain('main: no display')
  })

  it('keeps only the tail of an app that says a great deal', async () => {
    const proc = node("process.stdout.write('x'.repeat(50000) + 'LAST')")
    const output = keepOutputTail(proc, 1000)
    await ended(proc)
    expect(output()).toHaveLength(1000)
    expect(output().endsWith('LAST')).toBe(true)
  })

  it('says the app had exited, and what it said, when it crashed during startup', async () => {
    const proc = node("console.error('fatal: cannot open window server'); process.exit(3)")
    const output = keepOutputTail(proc)
    await ended(proc)
    const error = launchFailure(new Error('firstWindow: Timeout 30000ms exceeded'), proc, output())
    expect(error.message).toMatch(/^firstWindow: Timeout 30000ms exceeded\n/)
    expect(error.message).toContain('was exited with code 3; its last output:\nfatal: cannot open window server')
    expect(error.cause).toBeInstanceOf(Error)
  })

  it('says the app was still running, and that it printed nothing, when it hung silent', async () => {
    const proc = node('setTimeout(() => {}, 60000)')
    try {
      const error = launchFailure(new Error('timeout'), proc, keepOutputTail(proc)())
      expect(error.message).toContain(`The app (pid ${proc.pid}) was still running with no window; it printed nothing`)
    } finally {
      proc.kill('SIGKILL')
      await ended(proc)
    }
  })

  it('names where a hung app is held when it has been sampled', async () => {
    const proc = node('setTimeout(() => {}, 60000)')
    try {
      const sample = { file: 'test-results/launch-hangs/app-1.sample.txt', excerpt: '    2000 Thread_1   DispatchQueue_1: com.apple.main-thread  (serial)' }
      const error = launchFailure(new Error('timeout'), proc, '', sample)
      expect(error.message).toContain('it printed nothing\nIts stacks are in test-results/launch-hangs/app-1.sample.txt; the main thread was:\n')
      expect(error.message).toContain('com.apple.main-thread')
    } finally {
      proc.kill('SIGKILL')
      await ended(proc)
    }
  })
})

// The call graph of a `sample` report, abridged: the main thread held in a Mach message, and a
// second thread after it.
const SAMPLE_REPORT = `Analysis of sampling Electron (pid 32276) every 1 millisecond
Process:         Electron [32276]

Call graph:
    1620 Thread_402911   DispatchQueue_1: com.apple.main-thread  (serial)
    + 1620 start  (in dyld) + 6076  [0x18c2a0274]
    +   1620 main  (in Electron) + 104  [0x102a1c6a8]
    +     1620 ElectronMain  (in Electron Framework) + 128  [0x1067e2a00]
    +       1620 mach_msg2_trap  (in libsystem_kernel.dylib) + 8  [0x18c5e1c34]
    1620 Thread_402930: ThreadPoolServiceThread
    + 1620 thread_start  (in libsystem_pthread.dylib) + 8  [0x18c61bb80]

Total number in stack (recursive counted multiple, when >=5):
`

describe('sampling a launch that hung on a Mac', () => {
  it("keeps the main thread's call graph and nothing of the other threads", () => {
    const excerpt = mainThreadExcerpt(SAMPLE_REPORT)
    expect(excerpt?.split('\n')).toHaveLength(5)
    expect(excerpt).toMatch(/^ {4}1620 Thread_402911 .*com\.apple\.main-thread/)
    expect(excerpt).toContain('mach_msg2_trap')
    expect(excerpt).not.toContain('ThreadPoolServiceThread')
    expect(mainThreadExcerpt('no call graph here')).toBeNull()
  })

  it('keeps the head and the tail of a deep stack, where it entered and where it is held', () => {
    const deep = ['    9 Thread_1   DispatchQueue_1: com.apple.main-thread  (serial)']
    for (let i = 0; i < 200; i++) deep.push(`    + 9 frame${i}  (in Electron Framework)`)
    const excerpt = mainThreadExcerpt(deep.join('\n'), 20)?.split('\n') ?? []
    expect(excerpt).toHaveLength(21)
    expect(excerpt[0]).toContain('com.apple.main-thread')
    expect(excerpt[5]).toBe('  … 181 lines …')
    expect(excerpt[20]).toContain('frame199 ')
  })

  it('samples for two seconds into test-results and reads the report back', () => {
    const calls: string[][] = []
    const sample = sampleHungApp(32276, {
      platform: 'darwin',
      dir: mkdtempSync(join(tmpdir(), 'hang-')),
      run: args => calls.push(args),
      read: () => SAMPLE_REPORT
    })
    expect(calls).toHaveLength(1)
    expect(calls[0].slice(0, 3)).toEqual(['32276', '2', '-mayDie'])
    expect(calls[0][3]).toBe('-file')
    expect(calls[0][4]).toMatch(/app-32276\.sample\.txt$/)
    expect(sample?.file).toBe(calls[0][4])
    expect(sample?.excerpt).toContain('mach_msg2_trap')
  })

  it('does nothing off a Mac, and gives up quietly if sampling fails, so the launch error survives', () => {
    expect(sampleHungApp(1, { platform: 'linux', run: () => { throw new Error('should not run') } })).toBeNull()
    expect(sampleHungApp(1, { platform: 'darwin', dir: mkdtempSync(join(tmpdir(), 'hang-')), run: () => { throw new Error('sample: permission denied') } })).toBeNull()
  })

  it('is called by the launch helper, before the hung app is killed', () => {
    const helpers = readFileSync('e2e/helpers.ts', 'utf8')
    const sampled = helpers.indexOf('sampleHungApp(proc.pid')
    const killed = helpers.indexOf("kill('SIGKILL')", sampled)
    expect(sampled).toBeGreaterThan(0)
    expect(killed).toBeGreaterThan(sampled)
  })
})
