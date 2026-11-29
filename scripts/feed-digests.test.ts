// The update feeds' digests, held to the files they name (#28): the dmg is rewritten by the
// stapler after electron-builder hashed it, so the mac job restamps its entry, and every
// platform's build checks its feed against the files it uploads before anything is published.
import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkFeed, digestOf, parseFeed, restamp } from './feed-digests.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(root, 'scripts', 'feed-digests.mjs')

// The shape electron-builder writes, as v0.18.1's latest-mac.yml had it before the mirror's rewrite.
const MAC_FEED = [
  'version: 0.18.1',
  'files:',
  '  - url: Cuerunner-0.18.1-universal-mac.zip',
  '    sha512: ZIPDIGEST',
  '    size: 3',
  '  - url: Cuerunner-0.18.1-universal.dmg',
  '    sha512: STALE',
  '    size: 1',
  '    blockMapSize: 99',
  'path: Cuerunner-0.18.1-universal-mac.zip',
  'sha512: ZIPDIGEST',
  "releaseDate: '2026-11-29T11:40:00.000Z'",
  'releaseNotes: |',
  '  ## [0.18.1](x)',
  '  - url: not-an-entry.dmg',
  '    sha512: notes are left alone',
  ''
].join('\n')

function scratch(): string {
  return mkdtempSync(join(tmpdir(), 'feed-digests-'))
}

function run(...args: string[]): { status: number | null; out: string } {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })
  return { status: result.status, out: result.stdout + result.stderr }
}

describe('reading a feed', () => {
  it('reads the entries and the top-level path, and stops at the notes', () => {
    const { entries, top } = parseFeed(MAC_FEED)
    expect(entries.map((each) => [each.url, each.sha512, each.size])).toEqual([
      ['Cuerunner-0.18.1-universal-mac.zip', 'ZIPDIGEST', 3],
      ['Cuerunner-0.18.1-universal.dmg', 'STALE', 1]
    ])
    expect([top.path, top.sha512]).toEqual(['Cuerunner-0.18.1-universal-mac.zip', 'ZIPDIGEST'])
  })
})

describe('restamping an entry', () => {
  it('replaces that entry’s digest and size, drops its stale blockmap size, and leaves the rest byte for byte', () => {
    const out = restamp(MAC_FEED, 'Cuerunner-0.18.1-universal.dmg', { sha512: 'FRESH', size: 7 })
    expect(out).toBe(
      MAC_FEED.replace('    sha512: STALE\n    size: 1\n    blockMapSize: 99\n', '    sha512: FRESH\n    size: 7\n')
    )
  })

  it('carries the new digest to the top level when the entry is the feed’s path', () => {
    const out = restamp(MAC_FEED, 'Cuerunner-0.18.1-universal-mac.zip', { sha512: 'NEWZIP', size: 4 })
    const { entries, top } = parseFeed(out)
    expect(entries[0].sha512).toBe('NEWZIP')
    expect(top.sha512).toBe('NEWZIP')
    expect(entries[1].sha512).toBe('STALE')
  })

  it('refuses a file the feed does not name', () => {
    expect(() => restamp(MAC_FEED, 'Other.dmg', { sha512: 'x', size: 1 })).toThrow(/names no file Other\.dmg/)
  })
})

describe('checking a feed', () => {
  const digests = new Map([
    ['Cuerunner-0.18.1-universal-mac.zip', { sha512: 'ZIPDIGEST', size: 3 }],
    ['Cuerunner-0.18.1-universal.dmg', { sha512: 'STAPLED', size: 2 }]
  ])

  it('names the entry whose digest is not its file’s: the v0.18.1 dmg', () => {
    expect(checkFeed(MAC_FEED, digests)).toEqual([
      "the feed's sha512 for Cuerunner-0.18.1-universal.dmg is not the file's: STALE against STAPLED",
      "the feed's size for Cuerunner-0.18.1-universal.dmg is not the file's: 1 against 2"
    ])
  })

  it('passes once the entry is restamped', () => {
    const fixed = restamp(MAC_FEED, 'Cuerunner-0.18.1-universal.dmg', { sha512: 'STAPLED', size: 2 })
    expect(checkFeed(fixed, digests)).toEqual([])
  })

  it('refuses a feed naming a file it was not checked against', () => {
    const only = new Map([...digests].slice(0, 1))
    expect(checkFeed(MAC_FEED, only)).toContain(
      "the feed names Cuerunner-0.18.1-universal.dmg, which is not one of the files it was checked against"
    )
  })

  it('refuses a top-level digest that is not its path’s entry', () => {
    const drifted = MAC_FEED.replace('sha512: ZIPDIGEST\nreleaseDate', 'sha512: OTHER\nreleaseDate')
    expect(checkFeed(drifted, digests)).toContain(
      "the feed's top-level sha512 is not the one its entry for Cuerunner-0.18.1-universal-mac.zip carries"
    )
  })

  it('refuses a feed with no entries', () => {
    expect(checkFeed('version: 1\nreleaseNotes: x\n', new Map())).toEqual(['the feed names no files'])
  })
})

describe('the command, on real files', () => {
  it('restamps a changed file and then checks clean; fails before', async () => {
    const dir = scratch()
    const zip = join(dir, 'Cuerunner-0.18.1-universal-mac.zip')
    const dmg = join(dir, 'Cuerunner-0.18.1-universal.dmg')
    const feed = join(dir, 'latest-mac.yml')
    writeFileSync(zip, 'zip')
    writeFileSync(dmg, 'dmg before the staple')
    const zipDigest = await digestOf(zip)
    const before = await digestOf(dmg)
    writeFileSync(
      feed,
      MAC_FEED.replaceAll('ZIPDIGEST', zipDigest.sha512)
        .replace('size: 3', `size: ${zipDigest.size}`)
        .replace('sha512: STALE', `sha512: ${before.sha512}`)
        .replace('size: 1', `size: ${before.size}`)
    )
    expect(run('check', feed, dmg, zip).status).toBe(0)

    writeFileSync(dmg, 'dmg after the staple, with its ticket')
    const stale = run('check', feed, dmg, zip)
    expect(stale.status).toBe(1)
    expect(stale.out).toMatch(/::error::.*sha512 for Cuerunner-0\.18\.1-universal\.dmg/)

    expect(run('restamp', feed, dmg).status).toBe(0)
    expect(run('check', feed, dmg, zip).status).toBe(0)
    expect(readFileSync(feed, 'utf8')).toContain('  ## [0.18.1](x)\n  - url: not-an-entry.dmg\n')
  })

  it('answers a wrong call with its usage', () => {
    expect(run('check').status).toBe(2)
  })
})

describe('the build runs it', () => {
  const build = readFileSync(join(root, '.github', 'workflows', 'build.yml'), 'utf8')

  it('restamps the dmg in latest-mac.yml after the ticket is stapled into it', () => {
    const staple = build.indexOf('xcrun stapler validate "$DMG"')
    const stamp = build.indexOf('node scripts/feed-digests.mjs restamp dist/latest-mac.yml "$DMG"')
    expect(staple).toBeGreaterThan(-1)
    expect(stamp).toBeGreaterThan(staple)
  })

  it('checks every platform’s feed against the files it uploads, before the uploads', () => {
    const checks: Array<[string, string]> = [
      ['node scripts/feed-digests.mjs check dist/latest-mac.yml "$DMG" "$ZIP"', 'name: Upload dmg'],
      ['node scripts/feed-digests.mjs check dist/latest-linux.yml "$APPI" "$DEB"', 'name: Upload AppImage'],
      ['node scripts/feed-digests.mjs check dist/latest.yml $installer.FullName', 'name: Upload installer']
    ]
    for (const [command, upload] of checks) {
      const at = build.indexOf(command)
      expect(at, command).toBeGreaterThan(-1)
      expect(build.indexOf(upload, at), `${command} runs before ${upload}`).toBeGreaterThan(at)
    }
  })
})
