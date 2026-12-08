// `midi` is the app's one native addon, and only the packager builds it for Electron. Moving to
// Electron 45 broke every packaging job twice with every PR lane green: the lockfile's node-abi
// (4.29.0) had no ABI for 45.6.1, so @electron/rebuild stopped with "Could not detect abi", and
// past that, nan 2.26.2 did not compile against Electron 45's V8. These tests hold the first on
// every unit lane, and hold the electron-install lane to scripts/midi-in-electron.mjs, which
// builds the addon the packager's way and loads it in Electron, for the second.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { createRequire } from 'module'
import path from 'path'
// @ts-ignore — mjs file, no type declarations
import { LOAD_PROBE, judgeLoad, rebuildArgs } from './midi-in-electron.mjs'

const root = path.join(__dirname, '..')
const read = (file: string): string => readFileSync(path.join(root, file), 'utf8')
const lock = JSON.parse(read('package-lock.json')) as { packages: Record<string, { version?: string }> }

// The node-abi the rebuilder itself resolves, not whichever copy sits at the top of the tree.
const rebuildEntry = createRequire(path.join(root, 'package.json')).resolve('@electron/rebuild')
const nodeAbiPath = createRequire(rebuildEntry).resolve('node-abi')
const { getAbi } = createRequire(rebuildEntry)('node-abi') as { getAbi: (target: string, runtime: string) => string }

describe('the ABI the packager asks for', () => {
  it('is looked up through node-abi by @electron/rebuild', () => {
    const rebuild = read('node_modules/@electron/rebuild/lib/rebuild.js')
    expect(rebuild).toContain("import { getAbi } from 'node-abi'")
    expect(rebuild).toContain("getAbi(this.electronVersion, 'electron')")
  })

  it('is known for the Electron the lockfile installs', () => {
    const electron = lock.packages['node_modules/electron']?.version
    expect(electron, 'package-lock.json names no electron').toMatch(/^\d+\.\d+\.\d+$/)
    expect(JSON.parse(read('node_modules/electron/package.json')).version).toBe(electron)
    let abi = ''
    expect(() => { abi = getAbi(electron!, 'electron') },
      `node-abi at ${path.relative(root, nodeAbiPath)} does not know Electron ${electron}: ` +
      'run `npm update node-abi` so the lockfile carries a release that does').not.toThrow()
    expect(Number(abi)).toBeGreaterThan(0)
  })
})

describe('scripts/midi-in-electron.mjs', () => {
  it('rebuilds only midi, forced, in the sequential mode electron-builder uses', () => {
    expect(rebuildArgs('45.6.1')).toEqual(['--version', '45.6.1', '--only', 'midi', '--force', '--sequential', '--module-dir', '.'])
    // electron-builder 26.18 maps an unset `nativeRebuilder` (and "legacy") to sequential.
    const builder = read('node_modules/app-builder-lib/out/util/yarn.js').replace(/\s+/g, ' ')
    expect(builder).toContain('const mode = config.nativeRebuilder === "legacy" || !config.nativeRebuilder ? "sequential" : config.nativeRebuilder;')
    expect(builder).toMatch(/const rebuildOptions = \{[^}]* mode, /)
    expect(JSON.parse(read('package.json')).build?.nativeRebuilder).toBeUndefined()
  })

  it('loads the addon itself, not just its package', () => {
    expect(LOAD_PROBE).toContain("require('midi')")
    expect(LOAD_PROBE).toContain('process.versions.modules')
  })

  it('passes only the Electron and the ABI it was asked for', () => {
    const want = { version: '45.6.1', abi: '150' }
    expect(judgeLoad('rebuild noise\n{"electron":"45.6.1","modules":"150"}\n', want)).toBeNull()
    expect(judgeLoad('{"electron":"45.6.1","modules":"137"}', want)).toMatch(/reports ABI 137; node-abi gave the rebuild 150/)
    expect(judgeLoad('{"electron":"41.5.0","modules":"150"}', want)).toMatch(/ran in Electron 41\.5\.0/)
    expect(judgeLoad('', want)).toMatch(/printed no report/)
  })
})

// Slipway runs the lane for the repository's own pull requests and GitHub for a fork's
// (decisions 2026-12-06): both copies build and load it.
const lanes: Array<[string, string]> = [
  ['.slipway/ci.yaml', (() => {
    const ci = read('.slipway/ci.yaml')
    const start = ci.indexOf('\n  - name: electron-install\n')
    return ci.slice(start, ci.indexOf('\n  - name: ', start + 1))
  })()],
  ['.github/workflows/ci.yml', (() => {
    const ci = read('.github/workflows/ci.yml')
    const start = ci.indexOf('\n  electron-install:\n')
    const next = ci.slice(start + 1).search(/\n {2}[a-z0-9-]+:\n/)
    return ci.slice(start, start + 1 + next)
  })()]
]

describe.each(lanes)('the electron-install lane in %s', (_file, lane) => {
  it('fetches the headers, then builds and loads midi in Electron, after npm ci', () => {
    const install = lane.indexOf('npm ci')
    const headers = lane.indexOf('run: node scripts/electron-headers.mjs')
    const midi = lane.indexOf('run: node scripts/midi-in-electron.mjs')
    expect(install).toBeGreaterThan(0)
    expect(headers).toBeGreaterThan(install)
    expect(midi).toBeGreaterThan(headers)
  })

  it('has the ALSA headers the addon compiles against on Linux', () => {
    expect(lane).toContain('libasound2-dev')
  })
})
