// Tests for scripts/electron-headers.mjs, the fetch that keeps one slow connection to
// electronjs.org from failing a release (#41). The fetch only helps if it lands where the
// packager's rebuild looks and under the URL it asks for, so those are held to
// @electron/rebuild's own values, and every packaging job is held to running it first.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
// @ts-ignore — mjs file, no type declarations
import { DEV_DIR, HEADER_URL, installArgs, withRetries } from './electron-headers.mjs'
// @ts-ignore — the rebuilder's own constant, read from the installed package
import { ELECTRON_GYP_DIR } from '../node_modules/@electron/rebuild/lib/constants.js'

const root = path.join(__dirname, '..')
const read = (file: string): string => readFileSync(path.join(root, file), 'utf8')
// Source is read for what it decides, not how a release happens to wrap the line.
const code = (file: string): string => read(file).replace(/\s+/g, ' ')

describe('where the headers go', () => {
  it('is the directory @electron/rebuild builds from in electron-builder’s sequential mode', () => {
    expect(DEV_DIR).toBe(ELECTRON_GYP_DIR)
    const rebuild = code('node_modules/@electron/rebuild/lib/module-type/node-gyp/node-gyp.js')
    expect(rebuild).toContain("devDir: this.rebuilder.mode === 'sequential' ? ELECTRON_GYP_DIR")
    // electron-builder 26.18 maps an unset `nativeRebuilder` (and "legacy") to sequential.
    const builder = code('node_modules/app-builder-lib/out/util/yarn.js')
    expect(builder).toContain('const mode = config.nativeRebuilder === "legacy" || !config.nativeRebuilder ? "sequential" : config.nativeRebuilder;')
    expect(builder).toMatch(/const rebuildOptions = \{[^}]* mode, /)
    expect(JSON.parse(read('package.json')).build?.nativeRebuilder).toBeUndefined()
  })

  it('comes from the URL @electron/rebuild asks node-gyp for', () => {
    expect(read('node_modules/@electron/rebuild/lib/rebuild.js')).toContain(`options.headerURL || '${HEADER_URL}'`)
    expect(installArgs('41.5.0', 'x64', '/d')).toEqual([
      'install', '--target=41.5.0', '--arch=x64', `--dist-url=${HEADER_URL}`, '--devdir=/d'
    ])
  })
})

describe('the retries', () => {
  const quiet = { sleep: async () => {}, log: () => {} }

  it('stop at the first attempt that works', async () => {
    const tried: number[] = []
    const n = await withRetries((attempt: number) => { tried.push(attempt); return attempt === 3 }, quiet)
    expect(n).toBe(3)
    expect(tried).toEqual([1, 2, 3])
  })

  it('wait longer each time, and give up after the last attempt with a reason', async () => {
    const waits: number[] = []
    await expect(withRetries(() => false, { attempts: 3, delayMs: 10, sleep: async (ms: number) => { waits.push(ms) }, log: () => {} }))
      .rejects.toThrow('could not be fetched in 3 attempts')
    expect(waits).toEqual([10, 20])
  })
})

describe('build.yml', () => {
  it('fetches the headers in every packaging job before it packages', () => {
    const workflow = read('.github/workflows/build.yml')
    const jobs = workflow.split(/\n {2}(?=[a-z][\w-]*:\n)/)
    const packaging = jobs.filter(job => job.includes('- name: Build and package'))
    expect(packaging.map(job => job.slice(0, job.indexOf(':')))).toEqual(['build-windows', 'build-mac', 'build-linux'])
    for (const job of packaging) {
      const fetch = job.indexOf('run: node scripts/electron-headers.mjs')
      expect(fetch, job.slice(0, 40)).toBeGreaterThan(job.indexOf('npm ci'))
      expect(fetch, job.slice(0, 40)).toBeLessThan(job.indexOf('- name: Build and package'))
    }
  })
})
