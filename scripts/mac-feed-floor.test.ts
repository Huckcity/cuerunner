// Tests for scripts/mac-feed-floor.mjs: the oldest macOS the Mac update feed offers an update
// to. Electron 44 dropped macOS 12, and electron-updater only holds back an update the feed
// marks with `minimumSystemVersion`, compared with `os.release()` (the Darwin version). Without
// the mark, a Monterey Mac would download an app it cannot open and lose the one that worked.
import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'fs'
import os from 'os'
import path from 'path'
import { AppUpdater } from 'electron-updater/out/AppUpdater'
import { MacUpdater } from 'electron-updater/out/MacUpdater'
import { UPDATE_FEED_URL } from '../src/shared/update'
// @ts-ignore — mjs file, no type declarations
import { checkFloor, darwinFloor, expectedFloor, readFloor, stampFloor } from './mac-feed-floor.mjs'

const root = path.join(__dirname, '..')
const read = (file: string): string => readFileSync(path.join(root, file), 'utf8')

// The shape electron-builder writes, with the release date after the notes as it puts it.
const FEED = [
  'version: 0.19.0',
  'files:',
  '  - url: Cuerunner-mac.zip',
  '    sha512: abc==',
  '    size: 10',
  'path: Cuerunner-mac.zip',
  'sha512: abc==',
  'releaseNotes: |',
  '  minimumSystemVersion: 1.0.0 is text in the notes, not the field',
  "releaseDate: '2026-12-05T00:00:00.000Z'",
  ''
].join('\n')

describe('darwinFloor', () => {
  it('names the Darwin version each macOS floor runs at least', () => {
    expect(darwinFloor('12.0')).toBe('21.0.0')
    expect(darwinFloor('13.0')).toBe('22.0.0')
    expect(darwinFloor('15')).toBe('24.0.0')
    expect(darwinFloor('26.0')).toBe('25.0.0')
  })

  it('refuses a floor it cannot translate rather than writing a wrong one', () => {
    expect(() => darwinFloor('13.5')).toThrow('no Darwin version')
    expect(() => darwinFloor('16.0')).toThrow('no Darwin version')
    expect(() => darwinFloor(undefined)).toThrow('no Darwin version')
  })
})

/**
 * Whether electron-updater offers the update in `feed` to a Mac whose `os.release()` is `darwin`,
 * running `installed`. The Mac's own updater class is asked through its public
 * `checkForUpdates()`, for a feed served at the address the app reads. It is built by its parent's
 * constructor, because its own only hooks up Squirrel's native updater, which needs Electron and
 * plays no part in a check. So a library upgrade that moved the floor check, or read the feed
 * another way, fails here, before a Monterey Mac downloads an app it cannot open.
 */
async function offered(feed: string, darwin: string, installed = '0.18.2'): Promise<boolean> {
  const userData = mkdtempSync(path.join(os.tmpdir(), 'cuerunner-floor-'))
  const release = vi.spyOn(os, 'release').mockReturnValue(darwin)
  const asked: string[] = []
  try {
    const app = { version: installed, isPackaged: true, userDataPath: userData, whenReady: () => Promise.resolve() }
    const updater = Reflect.construct(AppUpdater, [null, app], MacUpdater) as MacUpdater
    updater.logger = null
    updater.autoDownload = false
    // What the updater fetches with and the platform it reads the feed for, as its own tests set
    // them; both are read when the feed is named, so they come first.
    Object.assign(updater, {
      httpExecutor: {
        request: async (options: { path?: string }) => {
          asked.push((options.path ?? '').split('?')[0])
          return feed
        }
      },
      _testOnlyOptions: { platform: 'darwin' }
    })
    updater.setFeedURL({ provider: 'generic', url: UPDATE_FEED_URL })
    const result = await updater.checkForUpdates()
    expect(asked).toEqual(['/latest/latest-mac.yml'])
    expect(release).toHaveBeenCalled()
    return result?.isUpdateAvailable ?? false
  } finally {
    release.mockRestore()
    rmSync(userData, { recursive: true, force: true })
  }
}

describe('the floor, as electron-updater reads it from the feed the release stamps', () => {
  // os.release() on the last Monterey and on the first Ventura.
  const MONTEREY = '21.6.0'
  const VENTURA = '22.1.0'

  it('holds back Monterey, which keeps the version it has', async () => {
    expect(await offered(stampFloor(FEED, expectedFloor()), MONTEREY)).toBe(false)
  })

  it('offers the update to Ventura', async () => {
    expect(await offered(stampFloor(FEED, expectedFloor()), VENTURA)).toBe(true)
  })

  it('would offer it to Monterey without the floor, which is why the gate refuses such a feed', async () => {
    expect(await offered(FEED, MONTEREY)).toBe(true)
  })
})

describe('the feed', () => {
  it('gains the floor as a top-level key before the notes, and nothing else changes', () => {
    const stamped = stampFloor(FEED, '22.0.0')
    expect(stamped).toBe(FEED.replace('releaseNotes: |', 'minimumSystemVersion: 22.0.0\nreleaseNotes: |'))
    expect(readFloor(stamped)).toBe('22.0.0')
    expect(stampFloor(stamped, '22.0.0')).toBe(stamped)
  })

  it('replaces a floor that is already there', () => {
    const stamped = stampFloor(stampFloor(FEED, '21.0.0'), '22.0.0')
    expect(stamped.match(/^minimumSystemVersion:/gm)).toHaveLength(1)
    expect(readFloor(stamped)).toBe('22.0.0')
  })

  it('reads no floor out of the release notes', () => {
    expect(readFloor(FEED)).toBeNull()
  })

  it('is refused without the floor, or with another one', () => {
    expect(checkFloor(FEED, '22.0.0')).toContain('carries no minimumSystemVersion')
    expect(checkFloor(stampFloor(FEED, '21.0.0'), '22.0.0')).toBe('carries minimumSystemVersion 21.0.0, not 22.0.0')
    expect(checkFloor(stampFloor(FEED, '22.0.0'), '22.0.0')).toBeNull()
  })
})

describe('the release', () => {
  it('takes the floor from the one package.json gives the Mac build', () => {
    const pkg = JSON.parse(read('package.json'))
    expect(expectedFloor(pkg)).toBe(darwinFloor(pkg.build.mac.minimumSystemVersion))
    // Electron 44 and later do not run on macOS 12, so the floor cannot sit below 13.
    const electron = Number(/(\d+)\./.exec(pkg.devDependencies.electron)![1])
    if (electron >= 44) expect(Number.parseInt(pkg.build.mac.minimumSystemVersion, 10)).toBeGreaterThanOrEqual(13)
  })

  it('stamps the Mac feed before the job checks and uploads it', () => {
    const workflow = read('.github/workflows/build.yml')
    const stamp = workflow.indexOf('node scripts/mac-feed-floor.mjs stamp dist/latest-mac.yml')
    expect(stamp).toBeGreaterThan(-1)
    expect(stamp).toBeLessThan(workflow.indexOf('node scripts/feed-digests.mjs check dist/latest-mac.yml'))
  })

  it('has the gate refuse a Mac feed without the floor, every time it reads the feed back', () => {
    const workflow = read('.github/workflows/build.yml')
    const verifies = workflow.split('node scripts/mirror.mjs verify').slice(1)
    expect(verifies).toHaveLength(3)
    for (const call of verifies) {
      const command = call.slice(0, call.search(/\n\s*\n|\n\s+- name:/))
      expect(command).toContain('--mac-floor "$(node scripts/mac-feed-floor.mjs expected)"')
    }
  })
})
