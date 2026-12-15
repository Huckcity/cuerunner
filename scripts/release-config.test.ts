// The release's version decision (release.config.cjs, scripts/release/major-guard.cjs). On 15 Dec 2026
// a body line beginning "breaking change is the Node range" (#80) was read as a breaking note, and
// semantic-release cut v1.0.0. These hold the parser to capitals and a colon, and a major to a run
// that asked for it.
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { analyzeCommits } from '@semantic-release/commit-analyzer'
import { generateNotes } from '@semantic-release/release-notes-generator'

const require = createRequire(import.meta.url)
const config = require('../release.config.cjs') as { plugins: (string | [string, Record<string, unknown>])[] }
const { refuseMajor, verifyRelease } = require('./release/major-guard.cjs') as {
  refuseMajor: (context: unknown) => string | null
  verifyRelease: (pluginConfig: unknown, context: unknown) => Promise<void>
}

const options = (name: string): Record<string, unknown> => {
  const entry = config.plugins.find((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) === name)
  expect(entry, name).toBeDefined()
  return Array.isArray(entry) ? entry[1] : {}
}

const quiet = { log: () => {}, error: () => {}, warn: () => {}, success: () => {} }
const context = (messages: string[]) => ({
  cwd: process.cwd(),
  env: {},
  logger: quiet,
  options: { repositoryUrl: 'https://github.com/Huckcity/cuerunner' },
  lastRelease: { version: '0.19.0', gitTag: 'v0.19.0' },
  nextRelease: { version: '0.19.1', gitTag: 'v0.19.1' },
  commits: messages.map((message, index) => ({ message, hash: `${index}`.padStart(40, '0'), commit: { short: `${index}` } }))
})
const release = (...messages: string[]) => analyzeCommits(options('@semantic-release/commit-analyzer'), context(messages))

// #80's message, as it was merged: the line that cut v1.0.0 begins "breaking change is".
const issue80 = [
  'build(deps): node-gyp 13.2 under @electron/rebuild, so the Electron headers extract with tar 8 (#80)',
  '',
  'SHA-256 only after extraction, so the tar advisories (symlink escapes, PAX parsing) applied',
  'to a download before anything verified it. node-gyp 13.2.0 moves to tar 8; its only other',
  'breaking change is the Node range (^24.15.0 on 24), which every lane meets. @electron/rebuild',
  '4.2.1 still asks for ^12.2.0, so a scoped override moves it.'
].join('\n')

describe('release.config.cjs', () => {
  it('does not read a body line that mentions a breaking change as a breaking note', async () => {
    expect(await release(issue80)).toBeNull()
    expect(await release(issue80.replace(/^build\(deps\)/, 'fix(deps)'))).toBe('patch')
    expect(await release('fix: x\n\nbreaking change: lower case is prose')).toBe('patch')
    expect(await release('fix: x\n\nBREAKING CHANGE without a colon is prose')).toBe('patch')
  })

  it('still reads a real breaking footer as a major', async () => {
    expect(await release('fix: x\n\nBREAKING CHANGE: the showfile format changes')).toBe('major')
    expect(await release('feat: x\n\nBREAKING-CHANGE: the OSC address space moves')).toBe('major')
  })

  it('writes no breaking section into the notes for prose', async () => {
    const notes = await generateNotes(options('@semantic-release/release-notes-generator'), context([issue80.replace(/^build\(deps\)/, 'fix(deps)')]))
    expect(notes).not.toMatch(/BREAKING/)
  })

  it('reads notes with the same options it decides the version with', () => {
    expect(options('@semantic-release/release-notes-generator').parserOpts).toBe(options('@semantic-release/commit-analyzer').parserOpts)
  })

  it('checks the version before anything is written: the guard runs before notes, changelog, tag and release', () => {
    const names = config.plugins.map((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin))
    expect(names.indexOf('./scripts/release/major-guard.cjs')).toBeGreaterThan(-1)
    expect(names.indexOf('./scripts/release/major-guard.cjs')).toBeLessThan(names.indexOf('@semantic-release/changelog'))
  })
})

describe('scripts/release/major-guard.cjs', () => {
  const next = (version: string, type: string, asked?: string) => ({
    nextRelease: { version, type },
    lastRelease: { version: '0.19.0' },
    env: asked === undefined ? {} : { CUERUNNER_RELEASE_MAJOR: asked },
    logger: quiet
  })

  it('lets a patch or a minor through', () => {
    expect(refuseMajor(next('0.19.1', 'patch'))).toBeNull()
    expect(refuseMajor(next('0.20.0', 'minor'))).toBeNull()
  })

  it('refuses a major nobody asked for, and says how to ask', async () => {
    expect(refuseMajor(next('1.0.0', 'major'))).toMatch(/v1\.0\.0, a major version, and this run was not asked for one\. .*major=1/)
    await expect(verifyRelease({}, next('1.0.0', 'major'))).rejects.toThrow(/not asked for one/)
  })

  it('refuses a major other than the one asked for', () => {
    expect(refuseMajor(next('2.0.0', 'major', '1'))).toMatch(/asked for major 1, not 2/)
  })

  it('cuts the major that was asked for', async () => {
    expect(refuseMajor(next('1.0.0', 'major', '1'))).toBeNull()
    await expect(verifyRelease({}, next('1.0.0', 'major', ' 1 '))).resolves.toBeUndefined()
  })
})
