// .github/workflows/e2e-mac-repeat.yml exists to catch the hosted Mac lane's late failure (#2)
// on demand. It is only evidence if it runs the suite the way ci.yml's Mac lane does, on the
// same hosted runner, and keeps what every copy saw. These hold it to that. Like the other
// workflow guards here, it reads the files as text: the repository carries no YAML parser.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

/** The file without its comments, which may talk about anything. */
const code = (path: string): string =>
  readFileSync(path, 'utf8')
    .split('\n')
    .filter(line => !/^\s*#/.test(line))
    .join('\n')

const repeat = code('.github/workflows/e2e-mac-repeat.yml')
const ci = code('.github/workflows/ci.yml')

/** One job's block: from `  <name>:` to the next job at the same indent. */
function jobBlock(text: string, name: string): string {
  const start = text.indexOf(`\n  ${name}:\n`)
  if (start < 0) throw new Error(`no job ${name}`)
  const rest = text.slice(start + 1)
  const next = rest.slice(1).search(/\n {2}[A-Za-z0-9_-]+:\n/)
  return next < 0 ? rest : rest.slice(0, next + 1)
}

/**
 * A job's steps a Mac runs: each step's `uses:` or `run:`, leaving out Linux- and Windows-only
 * steps, the uploads, and the repeat's own `Host` diagnostics, which read the machine and run
 * nothing of the suite.
 */
function macSteps(job: string): string[] {
  const steps = job.split(/\n {6}- /).slice(1)
  return steps
    .filter(step => !/if: runner\.os == '(Linux|Windows)'/.test(step))
    .filter(step => !/^name: Host /.test(step))
    .filter(step => !/upload-artifact/.test(step))
    .map(step => {
      const action = /(?:^|\n)\s*(?:uses|run): (.+)/.exec(step)
      return action === null ? '' : action[1].trim()
    })
}

const repeatJob = jobBlock(repeat, 'e2e')
const ciJob = jobBlock(ci, 'e2e')

describe('the Mac e2e repeat workflow', () => {
  it('runs only when dispatched, never for a pull request, a push or on a schedule', () => {
    expect(repeat).toMatch(/\non:\n {2}workflow_dispatch:/)
    expect(repeat).not.toMatch(/pull_request|schedule:|\n {2}push:/)
  })

  it("runs on the hosted Mac that ci.yml's Mac lane uses, with the same time limit", () => {
    // ci.yml's `e2e` job is the Mac lane alone since the other platforms moved to Slipway.
    const macRunner = /\n {4}runs-on: (\[macos-[^\]]+\])\n/.exec(ciJob)?.[1]
    expect(macRunner).toBeDefined()
    expect(repeatJob).toContain(`runs-on: ${macRunner}`)
    const limit = (job: string) => /timeout-minutes: (\d+)/.exec(job)?.[1]
    expect(limit(repeatJob)).toBeDefined()
    expect(limit(repeatJob)).toBe(limit(ciJob))
  })

  it("runs the suite with the Mac lane's own steps and Node", () => {
    expect(macSteps(repeatJob)).toEqual(['actions/checkout@v7', 'actions/setup-node@v7', 'npm ci --legacy-peer-deps', 'node scripts/ensure-native.mjs && node native/audio/tests/inherited-fds.mjs', 'npm run test:e2e'])
    expect(macSteps(repeatJob)).toEqual(macSteps(ciJob))
    const node = (job: string) => /node-version: (\S+)/.exec(job)?.[1]
    expect(node(repeatJob)).toBe(node(ciJob))
  })

  it('reads the host before and after the suite, the after even when the suite failed', () => {
    const steps = repeatJob.split(/\n {6}- /).slice(1)
    const before = steps.findIndex(step => /^name: Host before the suite/.test(step))
    const suite = steps.findIndex(step => /run: npm run test:e2e/.test(step))
    const after = steps.findIndex(step => /^name: Host after the suite/.test(step))
    expect(before).toBeGreaterThanOrEqual(0)
    expect(before).toBeLessThan(suite)
    expect(after).toBeGreaterThan(suite)
    expect(steps[after]).toMatch(/if: always\(\)/)
    // What it reads goes where the upload takes it.
    expect(steps[after]).toContain('test-results/host-log.txt')
  })

  it("keeps every copy's results, passing or not, under a name of its own", () => {
    const upload = repeatJob.split(/\n {6}- /).find(step => /upload-artifact/.test(step)) ?? ''
    expect(upload).toMatch(/if: always\(\)/)
    expect(upload).toMatch(/path: test-results\//)
    expect(upload).toMatch(/name: .*\$\{\{ matrix\.copy \}\}/)
  })
})

// #2 is fixed (src/main/safety/windowRestore.ts, e2e/relaunch-after-crash.spec.ts), so the Mac
// e2e gates a merge and a release like every other lane. A failure there is a bug to read with
// the repeat workflow, not a lane to wave through.
describe('the Mac e2e lanes', () => {
  const build = code('.github/workflows/build.yml')

  it("block a pull request: ci.yml's e2e job lets no platform fail without failing the run", () => {
    expect(ciJob).not.toMatch(/continue-on-error/)
  })

  it("block a release: build.yml's Mac e2e may not fail quietly, and the builds wait on it", () => {
    const testE2e = jobBlock(build, 'test-e2e')
    expect(testE2e).toMatch(/runs-on: \[macos-15\]/)
    expect(testE2e).not.toMatch(/continue-on-error/)
    expect(build).toMatch(/needs: \[ test, test-e2e \]/)
  })
})
