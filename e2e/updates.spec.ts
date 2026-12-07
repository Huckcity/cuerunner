// Updating, against a feed of the suite's own: a local server on port 0 serving the
// `latest*.yml` electron-updater reads and a payload whose bytes are not the ones the feed
// promises. The app is pointed at it the way a build out of the source tree can be and a
// packaged one cannot (`CUERUNNER_UPDATE_FEED`), and the real updater runs against it: the
// launch check finds the release and offers it with its notes, a download asked for while a cue
// is running is held and fetches nothing, and once the show is idle the download is refused for
// the checksum it does not match. Nothing is ever installed — no feed here offers bytes that
// would pass — so the app the suite runs is never replaced.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  addCue, closeSheet, expectRunning, go, goToPage, mainPage, notice, noticeAct, openSettings, openWord, pressAt,
  sentence, settingsRow, sheet, stopEverything, transport, typeWord, word, wordEditor
} from './window'
import { PLATFORM_FEEDS, type FeedPlatform } from '../src/shared/update'

/** The bytes the server hands out as the update, and a digest that is not theirs. */
const PAYLOAD = Buffer.from('not an installer: the suite never offers bytes that would pass\n')
const WRONG_SHA512 = createHash('sha512').update('some other release entirely').digest('base64')

const NOTES = [
  '# [999.0.0](https://example.invalid/compare) (2026-12-01)',
  '',
  '### Features',
  '',
  '* **updates:** the release the suite pretends to publish ([abcdef1](https://example.invalid/commit/abcdef1))',
  ''
].join('\n')

/**
 * Every platform's feed, served the way the release mirror serves them: under `latest/`, each
 * entry rewritten to that release's own `versions/<tag>/` copy under the name the mirror writes
 * it by. Each platform's app asks for its own feed and installs its own file from it
 * (`PLATFORM_FEEDS`, held to electron-updater by `src/main/update/platformFeed.test.ts`), so the
 * server answers all three and the assertions read this platform's.
 */
const OFFERED: Record<string, string[]> = {
  'latest.yml': ['Cuerunner-Setup.exe'],
  'latest-mac.yml': ['Cuerunner-mac.zip', 'Cuerunner.dmg'],
  'latest-linux.yml': ['Cuerunner.AppImage', 'Cuerunner.deb']
}

/** Where the mirror puts a release's files, relative to the server's root. */
const VERSIONS = 'versions/v999.0.0/'

/** What this platform's app reads, and the path of the one file it would download. */
const PLATFORM = PLATFORM_FEEDS[process.platform as FeedPlatform]
const OWN_FEED = `latest/${PLATFORM.feed}`
const OWN_PAYLOAD = `${VERSIONS}${OFFERED[PLATFORM.feed].find(name => name.endsWith(`.${PLATFORM.installs}`))}`
const PAYLOADS = Object.values(OFFERED).flat().map(name => `${VERSIONS}${name}`)

function feedYaml(files: string[]): string {
  return [
    'version: 999.0.0',
    'files:',
    ...files.flatMap(file => [`  - url: ../${VERSIONS}${file}`, `    sha512: ${WRONG_SHA512}`, `    size: ${PAYLOAD.length}`]),
    `path: ../${VERSIONS}${files[0]}`,
    `sha512: ${WRONG_SHA512}`,
    'releaseNotes: |',
    ...NOTES.split('\n').map(line => (line === '' ? '' : `  ${line}`)),
    "releaseDate: '2026-12-01T00:00:00.000Z'",
    ''
  ].join('\n')
}

let server: Server
let feedUrl: string
/** Every path the app asked the feed for, in order. */
let requests: string[]
let root: string
let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  requests = []
  server = createServer((request, response) => {
    const name = decodeURIComponent(new URL(request.url ?? '/', 'http://feed').pathname.slice(1))
    requests.push(name)
    const feed = name.startsWith('latest/') ? OFFERED[name.slice('latest/'.length)] : undefined
    if (feed !== undefined) {
      response.writeHead(200, { 'content-type': 'text/yaml' })
      response.end(feedYaml(feed))
      return
    }
    if (PAYLOADS.includes(name)) {
      response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': String(PAYLOAD.length) })
      response.end(PAYLOAD)
      return
    }
    response.writeHead(404)
    response.end()
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  feedUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/latest/`
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'feat-ship-updates-'))
})

test.afterEach(async () => {
  if (app) await closeApp(app)
  await new Promise<void>(resolve => server.close(() => resolve()))
  fs.rmSync(root, { recursive: true, force: true })
})

/** The app, pointed at the suite's feed, as an AppImage would be on Linux. */
async function launch(extra: Record<string, string> = {}, userDataDir?: string): Promise<void> {
  // An AppImage's runtime names the file it was started from; the updater replaces it only on
  // an install, which this suite never reaches.
  const appImage = path.join(root, 'Cuerunner.AppImage')
  fs.writeFileSync(appImage, 'the suite’s stand-in for the running AppImage\n')
  ;({ app, page } = await launchApp({
    userDataDir,
    env: {
      CUERUNNER_UPDATE_FEED: feedUrl,
      CUERUNNER_UPDATE_LAUNCH_DELAY_MS: '300',
      APPIMAGE: appImage,
      // Where electron-updater keeps a download on Linux: the suite's own folder, not the desk's.
      XDG_CACHE_HOME: path.join(root, 'cache'),
      ...extra
    }
  }))
}

/** The note a newer version is said in: one card at the bottom left, of the kind that can wait. */
const offer = (): ReturnType<Page['locator']> => notice(page, 'update')

/** The Updates sheet, opened from the Settings row that says which CueRunner this is, with nothing asked. */
async function openUpdates(): Promise<ReturnType<Page['locator']>> {
  await openSettings(page)
  await settingsRow(page, /^This is CueRunner /).locator('.rd-st-press').click()
  const updates = sheet(page, 'Updates')
  await expect(updates).toBeVisible()
  return updates
}

test('offers the release the feed publishes, holds it during a show, and refuses bytes that do not match', async () => {
  await launch()

  // The launch check, on its own: the release is offered, not fetched.
  await expect(offer()).toContainText('CueRunner 999.0.0 is out.')
  await expect(offer()).toHaveAttribute('data-rank', 'wait')
  expect(requests, `this platform reads ${OWN_FEED}`).toContain(OWN_FEED)
  expect(requests.filter(name => PAYLOADS.includes(name)), 'a check downloaded something').toEqual([])

  // Its notes, as words, where updates are kept: Settings, in the sheet under this copy's version.
  await offer().getByRole('button', { name: 'What it changes', exact: true }).click()
  await expect(mainPage(page)).toHaveAttribute('data-view', 'settings')
  const updates = sheet(page, 'Updates')
  await expect(updates.locator('.rd-st-standing')).toContainText('CueRunner 999.0.0 is available.')
  // Asked for on the note, they are up when the sheet opens: one press, not two.
  await expect(updates.getByRole('button', { name: 'What it changes', exact: true })).toHaveAttribute('data-on', 'true')
  const notes = updates.locator('.rd-st-notes')
  await expect(notes).toContainText('the release the suite pretends to publish')
  await expect(notes).not.toContainText('abcdef1')
  await expect(updates).toContainText('released 2026-12-01')
  await closeSheet(updates)
  // Reading about it fetched nothing, and the Settings row says there is one to see.
  await expect(settingsRow(page, /^This is CueRunner /)).toContainText('CueRunner 999.0.0 is available.')
  await expect(settingsRow(page, /^This is CueRunner /).getByRole('button', { name: 'See it', exact: true })).toBeVisible()
  expect(requests.filter(name => PAYLOADS.includes(name)), 'reading the notes downloaded something').toEqual([])

  // A show running: a long wait, fired.
  await goToPage(page, 'Order')
  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), '2s'), 60)
  await go(page)
  await expectRunning(pressAt(page, 0))

  await noticeAct(page, 'Get it').click()
  await expect(offer()).toContainText('CueRunner 999.0.0 is waiting.')
  await expect(offer()).toContainText(
    'Held: something in the show is running. Nothing is downloaded or installed during a show — ask again once the show is idle.'
  )
  expect(requests.filter(name => PAYLOADS.includes(name)), 'a download went out during the show').toEqual([])

  // The show stopped: the operator asks again, and the bytes are refused for their checksum.
  await stopEverything(page)
  await noticeAct(page, 'Get it again').click()
  await expect(offer()).toContainText(
    'Refused: the download did not match the checksum its release published, so it was deleted and nothing was installed.'
  )
  // The download went out for this platform's own file, from the release's own folder, and no other.
  expect(requests.filter(name => PAYLOADS.includes(name)), 'the download never went out').toEqual([OWN_PAYLOAD])
  // Refused is the end of it: nothing to restart into, here or in Settings.
  await expect(offer().getByRole('button', { name: 'Restart now' })).toHaveCount(0)
  const after = await openUpdates()
  await expect(after.locator('.rd-st-standing')).toContainText('CueRunner 999.0.0 is waiting.')
  await expect(after.getByRole('button', { name: 'Restart now' })).toHaveCount(0)
  await expect(after.getByRole('button', { name: 'Get it again', exact: true })).toBeVisible()
})

test('a newer version is never said in the Show room, and is said again on the way out', async () => {
  await launch()
  await expect(offer()).toContainText('CueRunner 999.0.0 is out.')

  // F5 is the Show room. Nothing that can wait interrupts a show: no card, and no pill either.
  await page.keyboard.press('F5')
  await expect(page.locator('.rd')).toHaveAttribute('data-mode', 'show')
  await expect(offer()).toHaveCount(0)
  await expect(page.locator('.rd-nt-pill')).toHaveCount(0)

  await page.keyboard.press('F5')
  await expect(page.locator('.rd')).toHaveAttribute('data-mode', 'build')
  await expect(offer()).toContainText('CueRunner 999.0.0 is out.')

  // Later puts it away until the app next starts.
  await noticeAct(page, 'Later').click()
  await expect(offer()).toHaveCount(0)
})

test('checks nothing in the show hours, and says so when asked', async () => {
  await launch({ CUERUNNER_UPDATE_LAUNCH_DELAY_MS: '600000' })
  const updates = await openUpdates()

  // A window around now, whatever the clock says now.
  const now = await page.evaluate(() => {
    const date = new Date()
    return date.getHours() * 60 + date.getMinutes()
  })
  const at = (minutes: number): string => {
    const whole = ((minutes % 1440) + 1440) % 1440
    return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`
  }
  // The hours it must never look in are not said until they are asked for.
  await expect(updates).not.toContainText('It never looks between')
  await updates.getByRole('button', { name: 'Hours it must never look in', exact: true }).click()
  const hours = updates.locator('.rd-row').filter({ hasText: 'It never looks between' })
  await expect(hours).toBeVisible()
  /** Sets one end of the hours: a time of day typed into its word, kept as it is set. */
  const setHour = async (which: 0 | 1, time: string): Promise<void> => {
    const editor = await openWord(hours.locator('.rd-tok').nth(which))
    await editor.locator('input[type="time"]').fill(time)
    await page.keyboard.press('Escape')
    await expect(wordEditor(page)).toHaveCount(0)
    await expect(hours.locator('.rd-tok').nth(which)).toHaveText(time)
  }
  await setHour(0, at(now - 60))
  await setHour(1, at(now + 60))
  await expect(updates).toContainText(`Update checks are locked out from ${at(now - 60)} to ${at(now + 60)}.`)

  const before = requests.length
  await updates.getByRole('button', { name: 'Check now' }).click()
  // The refusal is the updater's own, said with where this is kept in this window.
  await expect(updates.locator('.rd-st-caution')).toHaveText(
    `Update checks are locked out from ${at(now - 60)} to ${at(now + 60)}. Change that in Settings, under this copy’s version.`
  )
  expect(requests.length, 'a locked-out check reached the feed').toBe(before)

  // Out of the window, the same press checks.
  await updates.getByRole('button', { name: 'Take these hours away' }).click()
  await expect(hours).toHaveCount(0)
  await updates.getByRole('button', { name: 'Check now' }).click()
  await expect(updates.locator('.rd-st-standing')).toContainText('CueRunner 999.0.0 is available.')
  await expect(updates.locator('.rd-st-caution')).toHaveCount(0)
  expect(requests.slice(before), 'the check never reached the feed').toContain(OWN_FEED)
})

test('says what is new once, after an update, and not again', async () => {
  // The version an app run out of the source tree reports is Electron's own.
  const version = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'node_modules', 'electron', 'package.json'), 'utf-8')
  ).version as string
  const [major, minor] = version.split('.').map(Number)
  const previous = `${major}.${minor}.0-before`
  const changelog = path.join(root, 'CHANGELOG.md')
  fs.writeFileSync(changelog, [
    `# [${version}](x) (2026-12-01)`,
    '',
    '### Features',
    '',
    '* **updates:** what this version brought',
    '',
    `# [${major}.${minor}.0-before](x) (2026-11-01)`,
    '',
    '* already seen'
  ].join('\n'))
  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  fs.writeFileSync(path.join(userDataDir, 'updates.json'), JSON.stringify({ lastSeenVersion: previous }))

  await launch({ CUERUNNER_TEST_CHANGELOG: changelog, CUERUNNER_UPDATE_LAUNCH_DELAY_MS: '600000' }, userDataDir)
  // Said as a note that can wait, with the notes one press away.
  const news = notice(page, 'news')
  await expect(news).toContainText(`CueRunner was updated to ${version}.`)
  await noticeAct(page, 'See what is new').click()
  const reading = sheet(page, `New in CueRunner ${version}`)
  await expect(reading).toContainText(`Updated from ${previous}.`)
  await expect(reading).toContainText('what this version brought')
  await expect(reading).not.toContainText('already seen')
  // Read is read: closing the notes puts the note away with them.
  await closeSheet(reading)
  await expect(news).toHaveCount(0)

  await closeApp(app)
  await launch({ CUERUNNER_TEST_CHANGELOG: changelog, CUERUNNER_UPDATE_LAUNCH_DELAY_MS: '600000' }, userDataDir)
  await expect(transport(page)).toBeVisible()
  // The window asked main what is new as it opened. Asked again after it, main has answered
  // the window's own question by the time it answers this one, and it has nothing to say.
  const again = await page.evaluate(() =>
    (window as unknown as { cuerunner: { update: { whatsNew: () => Promise<unknown> } } }).cuerunner.update.whatsNew())
  expect(again).toBeNull()
  await expect(notice(page, 'news')).toHaveCount(0)
  await expect(notice(page)).toHaveCount(0)
})
