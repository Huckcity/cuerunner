// A QLab rehearsal track, brought across with its slices and devamps, and played: the count-in
// is held in a loop until its release, and the release moves the music on past the bar QLab set
// to play 0 times. The workspace is the import's own fixture (`rehearsalTrackWorkspace`), cut the way a
// real QLab 5 show cuts its tracks; where the music is comes from the engine itself, read
// through the bridge the window uses for a cue's progress.
//
//   0–1 s once · 1–2 s vamps · 2–3 s skipped · 3–5 s once · 5–6 s vamps · 6–7 s skipped · 7–8 s once
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  answerOpenDialog, closeSheet, cuePanel, cuts, expectRunning, fileMenu, go, heading, pressAt, presses, selectPress,
  sentence, sheet, slicePlays, slices, waitUntilRunning
} from './window'
import { writeSineWav } from './audioIo'
import { rehearsalTrackWorkspace } from '../src/main/import/archiveFixture'

let app: ElectronApplication | undefined
let root: string

test.beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-qlab-slices-'))
})

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  fs.rmSync(root, { recursive: true, force: true })
})

/** Where the engine is in the track's file, ms, or null when nothing plays it. */
async function position(page: Page): Promise<number | null> {
  const reading = await page.evaluate(async () => {
    const bridge = (window as unknown as {
      cuerunner: { audio: { progress: (id: string) => Promise<{ elapsedMs: number } | null> } }
    }).cuerunner
    return bridge.audio.progress('RT1')
  })
  return reading === null ? null : Math.round(reading.elapsedMs)
}

/** Where the engine was, read every few ms for `ms`. */
async function positionsFor(page: Page, ms: number): Promise<number[]> {
  const seen: number[] = []
  const until = Date.now() + ms
  while (Date.now() < until) {
    const at = await position(page)
    if (at !== null) seen.push(at)
    await page.waitForTimeout(20)
  }
  return seen
}

test('a QLab track’s held slice holds until its release, which moves on past the slice QLab set to play 0 times', async () => {
  test.setTimeout(90_000)
  const show = path.join(root, 'Rehearsal Tracks')
  fs.mkdirSync(path.join(show, 'audio'), { recursive: true })
  writeSineWav(path.join(show, 'audio', 'track.wav'), { seconds: 8 })
  const workspaceFile = path.join(show, 'Rehearsal Tracks.qlab5')
  fs.writeFileSync(workspaceFile, rehearsalTrackWorkspace())

  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  const launched = await launchApp({ userDataDir })
  app = launched.app
  const page = launched.page

  await answerOpenDialog(app, workspaceFile)
  await fileMenu(page, 'import-qlab')
  await sheet(page, 'Bring in a QLab show').getByRole('button', { name: 'Choose a QLab file' }).click()

  // What came across is a sheet named for the show.
  const report = sheet(page, 'Rehearsal Tracks')
  await expect(report.getByTestId('qlab-summary')).toContainText('4 cues came across from Rehearsal Tracks.qlab5. Every one has a cue here.')
  const became = (type: string, kind: string) => report.locator(`li[data-qlab-type="${type}"][data-became="${kind}"]`)
  await expect(became('Devamp', 'devamp')).toHaveText(/^2\s*Devamp\s*Release loop$/)
  await expect(became('Memo', 'memo')).toHaveText(/^1\s*Memo\s*Heading$/)
  // The 0 counts are a reading of QLab's data, and the report says so.
  await expect(report).toContainText('QLab does not document a count of 0')
  await expect(report.getByTestId('qlab-media-ok')).toBeVisible()
  await closeSheet(report)

  // The list is QLab's running order, not a group wrapping it: the track and its two
  // releases are a press each, and QLab's memo is the heading between them.
  await expect(presses(page)).toHaveCount(3)
  await expect(heading(page, 'Auto segue into the bus')).toBeVisible()
  const track = pressAt(page, 0)
  await expect(track.locator('.rd-title')).toHaveText('track')

  // The slices as the waveform draws them the moment the track is selected: a cut where each
  // slice meets the next, and the skipped bars in their place, struck through.
  await selectPress(track)
  await expect(cuts(page)).toHaveCount(6)
  await expect(slices(page)).toHaveCount(7)
  expect(await slicePlays(page)).toEqual(['once', 'held', 'skipped', 'once', 'held', 'skipped', 'once'])
  await expect(cuePanel(page).locator('.rd-sw-chip[data-kind="skipped"]')).toHaveCount(2)
  await expect(cuePanel(page).locator('.rd-sw-chip[data-kind="held"]')).toHaveCount(2)
  await expect(cuePanel(page).locator('.rd-sw-tint[data-kind="skipped"]')).toHaveCount(2)
  await expect(sentence(page)).toContainText(/in 7.slices\./)
  // It holds until it is released, so its row has no length to say.
  await expect(track.locator('.rd-thing-time')).toHaveText('')

  await go(page, 'key')
  await waitUntilRunning(track)
  // Past the count-in and into its loop, the engine stays in that bar, pass after pass. The
  // waveform counts the passes; by the second the loop has gone round once already.
  await selectPress(track)
  await expect(cuePanel(page).locator('.rd-sw-slices')).toHaveAttribute('data-playing-piece', '1', { timeout: 5000 })
  await expect(cuePanel(page).locator('.rd-sw-turning')).toHaveText(/^Pass ([2-9]|\d\d)\. Devamp bar 1 lets it go$/, { timeout: 5000 })
  const holding = await positionsFor(page, 1500)
  expect(holding.length).toBeGreaterThan(10)
  expect(holding.every(at => at >= 1000 && at <= 2000), `the loop held: ${holding.join(', ')}`).toBe(true)

  // The release: the loop finishes its pass, and the music goes on from 3 s. The bar from
  // 2 s to 3 s is never played.
  await selectPress(pressAt(page, 1))
  await go(page, 'key')
  const after = await positionsFor(page, 3000)
  expect(after.some(at => at >= 3100), `it moved on: ${after.join(', ')}`).toBe(true)
  expect(after.filter(at => at > 2050 && at < 2950), `the skipped bar was not heard: ${after.join(', ')}`).toEqual([])
  // And it holds again at the next loop, 5–6 s, until the next release.
  await expect.poll(() => position(page), { timeout: 5000 }).toBeGreaterThanOrEqual(5000)
  const second = await positionsFor(page, 1200)
  expect(second.every(at => at >= 5000 && at <= 6000), `the second loop held: ${second.join(', ')}`).toBe(true)
  await expectRunning(track)
})
