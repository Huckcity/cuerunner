// Listening against the engine's real output: a cue, several cues and a whole file are heard on
// the output the show listens on and nowhere else, the show does not move while they play, and
// the same place stops them. A show that has not said where it listens is asked once, by one cue
// or several alike, and plays nothing until it is told; a show with no named outputs has nowhere
// apart to listen, and no panel offers it.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { closeApp } from './helpers'
import { audioCue, capturedChannelPeaks, openShow, writeSineWav } from './audioIo'
import {
  cuePanel, expectRunning, expectSelected, holdPresses, press, runningPresses, selectPress, sentence, several,
  waitUntilNothingRuns, waveform
} from './window'

let app: ElectronApplication | undefined
let page: Page
let root: string
let capturePath: string

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  if (root) fs.rmSync(root, { recursive: true, force: true })
})

/** The house on the first pair of the device, and the desk's headphones on the second. */
const PATCHES = [
  { id: 'mains', name: 'Mains', deviceId: '', channels: [0, 1], gainDb: 0, muted: false },
  { id: 'phones', name: 'Phones', deviceId: '', channels: [2, 3], gainDb: 0, muted: false }
]
const FOUR_OUTPUTS = { CUERUNNER_AUDIO_CHANNELS: '4' }

function media(testInfo: { outputDir: string }, name: string, seconds: number): string {
  fs.mkdirSync(testInfo.outputDir, { recursive: true })
  const file = path.join(testInfo.outputDir, name)
  writeSineWav(file, { seconds, levelDb: -6 })
  return file
}

/** What is leaving the engine now, a peak for each output of the device. */
const peaks = (windowMs = 200): number[] => capturedChannelPeaks(capturePath, windowMs)
const loudest = (windowMs = 150): number => Math.max(0, ...peaks(windowMs))

/** Sound on the headphones and none in the house, with nothing in the show running. */
async function expectHeardOnPhonesOnly(): Promise<void> {
  await expect.poll(() => peaks()[2] ?? 0, { timeout: 8000 }).toBeGreaterThan(0.4)
  const now = peaks()
  expect(now[3]).toBeGreaterThan(0.4)
  expect(now[0]).toBe(0)
  expect(now[1]).toBe(0)
  await expect(runningPresses(page)).toHaveCount(0)
  await waitUntilNothingRuns(page)
}

const listen = (name: string) => cuePanel(page).getByRole('button', { name, exact: true })

test('a cue is heard where the show listens without firing the show, and the same place stops it', async ({}, testInfo) => {
  test.setTimeout(90_000)
  const song = media(testInfo, 'song.wav', 30)
  ;({ app, page, root, capturePath } = await openShow(testInfo, 'Audition', {
    audioSettings: { outputPatches: PATCHES, auditionPatchId: 'phones' },
    cues: [audioCue('a1', '1', 'Song', song), audioCue('a2', '2', 'Other', song, { startTime: 20_000 })]
  }, FOUR_OUTPUTS))

  const songRow = press(page, 'Song')
  const otherRow = press(page, 'Other')
  await selectPress(songRow)
  // A sound that plays its whole file has one thing to hear.
  await expect(listen('Hear the whole file')).toHaveCount(0)
  await listen('Hear it').click()

  // Heard on the phones only; the house is silent and the show has not moved.
  await expectHeardOnPhonesOnly()
  await expectRunning(songRow, false)
  await expectSelected(songRow)
  await expect(listen('Hear it')).toHaveCount(0)
  await listen('Stop listening').click()
  await expect.poll(() => loudest(), { timeout: 5000 }).toBe(0)
  await expect(listen('Hear it')).toBeVisible()

  // Several held cues, the same way, and stopped where they were started.
  await holdPresses(songRow, otherRow)
  await several(page).getByRole('button', { name: 'Hear them', exact: true }).click()
  await expectHeardOnPhonesOnly()
  await expect(several(page).getByRole('button', { name: 'Hear them', exact: true })).toHaveCount(0)
  await several(page).getByRole('button', { name: 'Stop listening', exact: true }).click()
  await expect.poll(() => loudest(), { timeout: 5000 }).toBe(0)
  await expect(several(page).getByRole('button', { name: 'Hear them', exact: true })).toBeVisible()

  // A sound that plays only part of its file can be heard whole.
  await selectPress(otherRow)
  await expect(sentence(page)).toContainText('Play song.wav')
  await listen('Hear the whole file').click()
  await expectHeardOnPhonesOnly()

  // Stopping everything ends listening with it.
  await page.keyboard.press('Shift+Escape')
  await expect.poll(() => loudest(), { timeout: 5000 }).toBe(0)
  await expect(listen('Hear it')).toBeVisible()
})

test('a show that has not said where it listens is asked once, and plays nothing until it is told', async ({}, testInfo) => {
  test.setTimeout(90_000)
  const song = media(testInfo, 'song.wav', 30)
  ;({ app, page, root, capturePath } = await openShow(testInfo, 'Unasked', {
    audioSettings: { outputPatches: PATCHES },
    cues: [audioCue('a1', '1', 'Song', song), audioCue('a2', '2', 'Other', song)]
  }, FOUR_OUTPUTS))

  // Several cues at once are asked there and then, the same way one cue is, and play nothing yet.
  await holdPresses(press(page, 'Song'), press(page, 'Other'))
  await several(page).getByRole('button', { name: 'Hear them', exact: true }).click()
  await expect(several(page).locator('.rd-sw-ask')).toHaveText('Listen onMainsPhones')
  expect(loudest(400)).toBe(0)

  // One cue asks there and then, naming the show's outputs.
  await selectPress(press(page, 'Song'))
  await listen('Hear it').click()
  const ask = cuePanel(page).locator('.rd-sw-ask')
  await expect(ask).toHaveText('Listen onMainsPhones')
  expect(loudest(400)).toBe(0)

  // Told, it plays what was asked for, there and nowhere else.
  await ask.getByRole('button', { name: 'Phones', exact: true }).click()
  await expectHeardOnPhonesOnly()
  await listen('Stop listening').click()
  await expect.poll(() => loudest(), { timeout: 5000 }).toBe(0)

  // The answer is the show's: it is not asked again.
  await listen('Hear it').click()
  await expect(listen('Stop listening')).toBeVisible()
  await expect(ask).toHaveCount(0)
  await expectHeardOnPhonesOnly()
  await listen('Stop listening').click()
  await expect.poll(() => loudest(), { timeout: 5000 }).toBe(0)
})

test('a show with one output has nowhere apart to listen, so nothing is offered and nothing plays', async ({}, testInfo) => {
  test.setTimeout(60_000)
  const song = media(testInfo, 'song.wav', 5)
  ;({ app, page, root, capturePath } = await openShow(testInfo, 'NoAudition', {
    cues: [audioCue('a1', '1', 'Song', song), audioCue('a2', '2', 'Other', song)]
  }))
  await selectPress(press(page, 'Song'))
  // The waveform is drawn, and there is no way to hear the cue apart from GO.
  await expect(waveform(page)).toHaveAttribute('data-drawn', 'true')
  await expect(listen('Hear it')).toHaveCount(0)

  // Several held cues the same: nothing to hear them by, and nothing reaches the house.
  await holdPresses(press(page, 'Song'), press(page, 'Other'))
  await expect(several(page)).toHaveAttribute('data-several', '2')
  await expect(several(page).getByRole('button', { name: 'Hear them', exact: true })).toHaveCount(0)
  await expect(several(page).getByRole('button', { name: 'Stop them later', exact: true })).toBeVisible()
  expect(loudest(400)).toBe(0)
})
