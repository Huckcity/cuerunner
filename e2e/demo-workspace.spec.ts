// The demo show ships inside the app's resources and copies its audio into the
// user-data folder when it opens. Both halves run in the real app here: the resource is
// resolved from the build's main/index.js, and the cue the panel shows must point at a file
// that exists on disk.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import { closeApp, launchApp } from './helpers'
import {
  expectRunning, fileMenu, go, heading, press, selectPress, sentence, showName, transport, unsavedDot, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

test('the file menu opens the demo show', async () => {
  await fileMenu(page, 'open-demo')

  await expect(press(page, 'House music')).toBeVisible()
  await expect(heading(page, 'Act One')).toBeVisible()
  await expect(press(page, 'Thunder')).toBeVisible()
  await expect(showName(page)).toHaveText('Demo Show')
})

test('an empty show offers the demo', async () => {
  const first = page.locator('.rd-first')
  await expect(first).toBeVisible()

  await first.getByRole('button', { name: 'Open the demo show', exact: true }).click()

  await expect(first).toHaveCount(0)
  await expect(press(page, 'House music')).toBeVisible()
})

test('the demo opens clean and does not join the recent shows', async () => {
  const userData = await app.evaluate(({ app: electronApp }) => electronApp.getPath('userData'))
  const recentFile = `${userData}/recent.json`
  const readRecents = () => (fs.existsSync(recentFile) ? fs.readFileSync(recentFile, 'utf-8') : '')
  const before = readRecents()

  await fileMenu(page, 'open-demo')
  await expect(heading(page, 'Act One')).toBeVisible()

  // No path and no edits yet: saving it asks where to put the user's copy.
  await expect(page).toHaveTitle('Demo Show — Cuerunner')
  await expect(unsavedDot(page)).toHaveCount(0)
  await expect(showName(page)).toHaveAttribute('title', 'Not saved yet')
  expect(readRecents()).toBe(before)
})

test('demo audio is copied out of the app and played from there', async () => {
  await fileMenu(page, 'open-demo')
  await selectPress(press(page, 'House music'))

  // The sentence says the file's name; the whole path rides on the word.
  const file = word(sentence(page), /^house-music\.\w+$/)
  await expect(file).toHaveCount(1)
  const filePath = (await file.getAttribute('title')) ?? ''
  expect(filePath.endsWith((await file.innerText()).trim())).toBe(true)
  expect(fs.existsSync(filePath)).toBe(true)

  // Copied into the app's user-data folder rather than played from the bundle.
  const userData = await app.evaluate(({ app: electronApp }) => electronApp.getPath('userData'))
  expect(filePath.startsWith(userData)).toBe(true)
})

test('the demo plays straight from the running order, with its sound never looked at', async () => {
  await fileMenu(page, 'open-demo')

  // The show opens standing on its first press, so GO is the first thing pressed: nothing has
  // drawn the cue's waveform, and the media has to have been prepared by the fire path itself.
  // An engine that was never asked to prepare it refuses the start.
  const houseMusic = press(page, 'House music')
  await expect(houseMusic).toBeVisible()
  await selectPress(houseMusic)
  await go(page)

  await expectRunning(houseMusic)
  await expect(transport(page)).toHaveAttribute('data-running', '1')
  // The engine's own answer: a voice really is playing, not just a cue marked running.
  // Polled, because a start is scheduled on the engine's clock with a lookahead: the
  // window marks the cue running a moment before the engine's voice exists, and a
  // loaded runner makes that gap longer than one read can cover.
  await expect
    .poll(
      async () =>
        app.evaluate(async () => (await globalThis.__cuerunnerDevHarness?.engineInfo())?.activeVoices ?? 0),
      { timeout: 5000, message: 'the engine should have a voice playing' }
    )
    .toBeGreaterThan(0)
})
