// Slipway starts nothing for a fork's pull request (PIPELINE_SPEC section 2), so the Linux lanes
// that `.slipway/ci.yaml` and `.slipway/records.yaml` run for the repository's own branches stay on
// GitHub for forks only (decisions 2026-11-18, 2026-12-06). A Linux job here without the fork
// condition would run twice on every same-repository pull request; a lane Slipway runs that GitHub
// drops entirely would leave a fork's pull request with no feedback.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const FORK = 'github.event.pull_request.head.repo.full_name != github.repository'
const read = (file: string): string => readFileSync(join(__dirname, '..', file), 'utf-8')

/** The text of one top-level job: from its key to the next job key. */
const job = (text: string, name: string): string => {
  const start = text.indexOf(`\n  ${name}:\n`)
  expect(start, `job ${name}`).toBeGreaterThan(-1)
  const rest = text.slice(start + 1)
  const next = rest.slice(1).search(/\n  [a-z0-9-]+:\n/)
  return next < 0 ? rest : rest.slice(0, next + 1)
}
const ifLine = (text: string): string => /^    if: (.*)$/m.exec(text)?.[1] ?? ''
const runsOn = (text: string): string => /^    runs-on: (.*)$/m.exec(text)?.[1] ?? ''

/** A Slipway pipeline's job names, as its `jobs:` list declares them. */
const slipwayJobs = (file: string): string[] => [...read(file).matchAll(/^ {2}- name: (\S+)\s*$/gm)].map((m) => m[1])

describe('Linux lanes Slipway also runs', () => {
  it.each([
    ['ci.yml', 'typecheck', 'typecheck'],
    ['ci.yml', 'unit-test', 'unit-test-linux'],
    ['ci.yml', 'electron-install', 'electron-install'],
    ['ci.yml', 'e2e-linux', 'e2e-linux'],
    ['ci.yml', 'integration', 'integration'],
    ['native.yml', 'native-engine', 'native'],
    ['records.yml', 'records', 'records']
  ])("%s %s runs on GitHub's Linux for a fork's pull request only, and Slipway runs %s", (file, name, twin) => {
    const block = job(read(`.github/workflows/${file}`), name)
    expect(runsOn(block)).toBe('[ubuntu-24.04]')
    expect(ifLine(block)).toContain(FORK)
    const pipeline = file === 'records.yml' ? '.slipway/records.yaml' : '.slipway/ci.yaml'
    expect(slipwayJobs(pipeline)).toContain(twin)
  })

  it('leaves the native engine dispatchable by hand', () => {
    expect(ifLine(job(read('.github/workflows/native.yml'), 'native-engine'))).toMatch(/github\.event_name == 'workflow_dispatch' \|\|/)
  })
})

describe('the lanes that left GitHub', () => {
  const ci = read('.github/workflows/ci.yml')

  it('runs nothing on Windows: the NUC runs those lanes on Slipway', () => {
    expect(ci).not.toMatch(/windows-\d+/)
    expect(slipwayJobs('.slipway/ci.yaml')).toEqual(expect.arrayContaining(['unit-test-windows', 'e2e-windows']))
  })

  it('runs the macOS unit suite on the Mac mini, and keeps only the e2e lane on the hosted Mac', () => {
    expect(slipwayJobs('.slipway/ci.yaml')).toContain('unit-test-macos')
    const macJobs = [...ci.matchAll(/^ {2}([a-z0-9-]+):\n(?:(?! {2}[a-z0-9-]+:\n).*\n)*? {4}runs-on: \[macos-\d+\]/gm)].map((m) => m[1])
    expect(macJobs).toEqual(['e2e'])
    // For every pull request, not only a fork's: the repository's own branches have no other Mac e2e.
    expect(ifLine(job(ci, 'e2e'))).toBe('')
  })
})
