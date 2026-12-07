// Where a sound cue comes out: straight through unless it is said otherwise, a grid of the
// file's channels against the device's outputs when asked for, and silent only when it is
// meant to be. The grid belongs to the cue, so it survives the cue being left and come back to.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { capturedOutputPeak, closeApp, launchApp } from './helpers'
import { writeSineWav } from './audioIo'
import {
  addCue, addLine, addSound, chooseWord, cuePanel, go, line, pressAt, selectPress, setGuardWindow, stopEverything, transport, word
} from './window'

let app: ElectronApplication
let page: Page
let dir: string
let capturePath: string

test.beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-routing-grid-'))
  const media = path.join(dir, 'Tone.wav')
  writeSineWav(media, { seconds: 20, levelDb: -6 })
  capturePath = path.join(dir, 'engine-output.wav')
  ;({ app, page } = await launchApp({ env: { CUERUNNER_TEST_AUDIO_CAPTURE: capturePath } }))
  await addSound(app, page, media)
})

test.afterEach(async () => {
  await closeApp(app)
  fs.rmSync(dir, { recursive: true, force: true })
})

const goes = (): Locator => line(page, /^Goes to/)
const grid = (): Locator => cuePanel(page).locator('.rd-csd-grid')
/** The squares of the grid that are joined: a channel of the file feeding an output. */
const joined = (): Locator => grid().locator('td button[aria-pressed="true"]')
const square = (name: string | RegExp): Locator => grid().getByRole('button', { name })

/** Asks for the grid on a cue that goes straight through. */
async function askForTheGrid(): Promise<void> {
  await addLine(page, 'Where it comes out')
  await chooseWord(word(goes(), 'straight through'), 'through the grid below')
  await expect(goes()).toHaveText('Goes to the main output through the grid below.')
}

test('a sound goes straight through until the grid is asked for', async () => {
  // Nothing is said about where it goes, and there is no grid.
  await expect(goes()).toHaveCount(0)
  await expect(grid()).toHaveCount(0)

  await askForTheGrid()
  // The grid starts as what straight through already does: left to 1 and right to 2.
  await expect(grid().locator('thead th')).toHaveText(['1', '2'])
  await expect(grid().locator('tbody th')).toHaveText(['Left', 'Right'])
  await expect(joined()).toHaveCount(2)
  await expect(square('Left to output 1, 100%')).toHaveAttribute('aria-pressed', 'true')
  await expect(square('Right to output 2, 100%')).toHaveAttribute('aria-pressed', 'true')

  // A press on an empty square joins the two, and parting them takes it out again.
  await square('Left to output 2').click()
  await expect(joined()).toHaveCount(3)
  await grid().getByRole('button', { name: 'Part Left from output 2' }).click()
  await expect(joined()).toHaveCount(2)
  await expect(square('Left to output 2')).toHaveAttribute('aria-pressed', 'false')
})

test('a square carries how much of the channel goes through', async () => {
  await askForTheGrid()

  // Pressing a joined square picks it; how much goes through is set under the grid.
  await square('Left to output 1, 100%').click()
  const foot = grid().locator('.rd-csd-grid-foot')
  await expect(foot).toContainText('Left to output 1')
  await foot.getByRole('slider', { name: 'How much goes through' }).fill('0.5')

  await expect(foot.locator('b')).toHaveText('50%')
  await expect(square('Left to output 1, 50%')).toHaveText('50')
  // Its neighbour is as it was.
  await expect(square('Right to output 2, 100%')).toHaveText('')
})

test('the grid is the cue’s own, so coming back to the cue finds it as it was left', async () => {
  await askForTheGrid()
  await square('Left to output 2').click()
  await square('Left to output 1, 100%').click()
  await grid().getByRole('slider', { name: 'How much goes through' }).fill('0.5')

  // Another cue takes the panel; the sound is then selected again.
  await addCue(page, 'Wait')
  await expect(grid()).toHaveCount(0)
  await selectPress(pressAt(page, 0))

  await expect(goes()).toHaveText('Goes to the main output through the grid below.')
  await expect(joined()).toHaveCount(3)
  await expect(square('Left to output 1, 50%')).toHaveAttribute('aria-pressed', 'true')
  await expect(square('Left to output 2, 100%')).toHaveAttribute('aria-pressed', 'true')
})

test('kept silent is a way of its own, and straight through again really is', async () => {
  // GO is pressed twice, sooner than a hand would: the firing window would take the second for a bounce.
  await setGuardWindow(page, 0)
  await addLine(page, 'Where it comes out')
  await chooseWord(word(goes(), 'straight through'), 'but is kept silent')
  await expect(goes()).toHaveText('Goes to the main output but is kept silent.')
  await expect(grid()).toHaveCount(0)

  // It runs, and nothing leaves the engine.
  await selectPress(pressAt(page, 0))
  await go(page)
  await expect(transport(page)).toHaveAttribute('data-running', '1')
  await expect.poll(() => fs.existsSync(capturePath) ? fs.statSync(capturePath).size : 0, { timeout: 8000 }).toBeGreaterThan(48000)
  expect(capturedOutputPeak(capturePath, 200)).toBe(0)
  await stopEverything(page)

  // Straight through again: the line has nothing left to say, and the sound is heard.
  await selectPress(pressAt(page, 0))
  await chooseWord(word(goes(), 'but is kept silent'), 'straight through')
  await expect(goes()).toHaveCount(0)
  await expect(grid()).toHaveCount(0)
  await go(page)
  await expect.poll(() => capturedOutputPeak(capturePath, 200), { timeout: 8000 }).toBeGreaterThan(0.3)
})
