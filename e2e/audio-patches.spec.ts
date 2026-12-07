// Outputs with a name, against the engine's real output: a cue sent to one lands on the
// sockets it names; its own level and switch, and a socket's own level on the big meter, take
// it down where they should; its meter reads what it sends; and an output is named and a cue
// sent to it the way an operator does it, in the Sound sheet and the cue's own lines.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp } from './helpers'
import { audioCue, capturedChannelPeaks, openShow, writeSineWav } from './audioIo'
import {
  addLine, chooseWord, closeSheet, go, line, meterReading, namedOutput, openSound, press, selectPress, word, wordEditor
} from './window'

let app: ElectronApplication | undefined
let page: Page
let root: string
let mediaDir: string

test.beforeEach(() => {
  mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-audio-patches-'))
})

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  if (root) fs.rmSync(root, { recursive: true, force: true })
  fs.rmSync(mediaDir, { recursive: true, force: true })
})

const PATCHES = [
  { id: 'mains', name: 'Mains', deviceId: '', channels: [0, 1], gainDb: 0, muted: false },
  { id: 'fold', name: 'Foldback', deviceId: '', channels: [2, 3], gainDb: 0, muted: false }
]

test('a cue sent to a named output plays on its sockets, and the sheet\'s levels and switches take it down', async ({}, testInfo) => {
  test.setTimeout(90_000)
  const media = path.join(mediaDir, 'tone.wav')
  writeSineWav(media, { seconds: 30, levelDb: -6 })
  let capturePath: string
  ;({ app, page, root, capturePath } = await openShow(testInfo, 'Patched', {
    audioSettings: { outputPatches: PATCHES },
    cues: [audioCue('a1', '1', 'Monitor mix', media, { outputPatchId: 'fold' })]
  }, { CUERUNNER_AUDIO_CHANNELS: '4' }))
  await selectPress(press(page, 'Monitor mix'))
  // The cue says where it goes, in its own lines.
  await expect(line(page, /^Goes to/)).toHaveText('Goes to Foldback straight through.')
  await go(page)

  // Outputs 3 and 4 carry it; the mains hear nothing.
  await expect.poll(() => capturedChannelPeaks(capturePath, 200), { timeout: 10_000 })
    .toEqual([0, 0, expect.any(Number), expect.any(Number)])
  await expect.poll(() => capturedChannelPeaks(capturePath, 200)[2], { timeout: 5000 }).toBeGreaterThan(0.4)

  let sound = await openSound(page)
  await expect(sound.locator('.rd-so-out')).toHaveCount(2)
  // The big meter has a bar for each of the device's four outputs.
  await expect(sound.locator('.rd-so-big .rd-so-pop-b')).toHaveCount(4)

  // The named output's own meter reads what it sends, and the one nothing is sent to reads nothing.
  const fold = namedOutput(sound, 'Foldback')
  await expect(fold).toContainText('Foldback is outputs 3–4')
  await expect.poll(() => meterReading(fold), { timeout: 5000 }).toBeGreaterThan(0.5)
  expect(await meterReading(namedOutput(sound, 'Mains'))).toBe(0)

  // Its switch silences it, and lets it back.
  const on = fold.getByRole('switch', { name: 'Foldback on' })
  await on.click()
  await expect(fold).toHaveAttribute('data-off', 'true')
  await expect(fold).toContainText('switched off')
  await expect.poll(() => capturedChannelPeaks(capturePath, 150)[2], { timeout: 5000 }).toBe(0)
  await on.click()
  await expect(fold).toHaveAttribute('data-off', 'false')
  await expect.poll(() => capturedChannelPeaks(capturePath, 150)[2], { timeout: 5000 }).toBeGreaterThan(0.4)

  // Its level at −6 dB halves it, and a double click is normal again.
  const level = fold.getByRole('slider', { name: 'Foldback level' })
  await level.fill('-6')
  await expect(fold.locator('.rd-so-out-level b')).toHaveText('−6.0 dB')
  await expect.poll(() => capturedChannelPeaks(capturePath, 150)[2], { timeout: 5000 }).toBeLessThan(0.3)
  await level.dblclick()
  await expect(fold.locator('.rd-so-out-level b')).toHaveText('normal')
  await expect.poll(() => capturedChannelPeaks(capturePath, 150)[2], { timeout: 5000 }).toBeGreaterThan(0.4)

  // A socket's own level, behind its bar of the big meter, takes that socket down and leaves its neighbour.
  const bar3 = sound.locator('.rd-so-big .rd-so-pop-b').nth(2)
  await bar3.click()
  await sound.getByRole('slider', { name: 'Output 3 level' }).fill('-60')
  await expect(sound.locator('.rd-so-level')).toContainText('−∞')
  await expect.poll(() => capturedChannelPeaks(capturePath, 150), { timeout: 5000 })
    .toEqual([0, 0, 0, expect.any(Number)])
  expect(capturedChannelPeaks(capturePath, 150)[3]).toBeGreaterThan(0.4)
  // Its bar carries the level it was left at.
  await expect(bar3.locator('em')).toHaveText('−∞')

  // The levels are the show's, held where they were left: closed and opened again, the sheet
  // reads them back.
  await page.keyboard.press('Escape')
  await expect(sound.locator('.rd-so-level')).toHaveCount(0)
  await closeSheet(sound)
  sound = await openSound(page)
  await expect(sound.locator('.rd-so-big .rd-so-pop-b').nth(2).locator('em')).toHaveText('−∞')
  await expect(sound.locator('.rd-so-big .rd-so-pop-b').nth(3).locator('em')).toHaveCount(0)
})

test('an output is given a name in the Sound sheet, and a cue sent to it plays there', async ({}, testInfo) => {
  test.setTimeout(60_000)
  const media = path.join(mediaDir, 'tone.wav')
  writeSineWav(media, { seconds: 20, levelDb: -6 })
  let capturePath: string
  ;({ app, page, root, capturePath } = await openShow(testInfo, 'Plain', { cues: [audioCue('a1', '1', 'Song', media)] },
    { CUERUNNER_AUDIO_CHANNELS: '8' }))

  const sound = await openSound(page)
  // A new output arrives on its name, the whole of it taken up, so typing replaces it.
  await sound.getByRole('button', { name: 'Another output' }).click()
  await page.keyboard.type('Delays')
  await page.keyboard.press('Enter')
  const delays = namedOutput(sound, 'Delays')
  // It took the first pair of the device's outputs; its sockets are pressed on and off.
  await expect(delays).toContainText('Delays is outputs 1–2')
  await word(delays, '1–2').click()
  const sockets = delays.locator('.rd-so-socks')
  for (const socket of ['1', '2', '5', '6']) await sockets.getByRole('button', { name: socket, exact: true }).click()
  // Said the way it reads: two neighbouring outputs are a range, and which is left and which right.
  await expect(sockets).toContainText('Left on 5, right on 6.')
  await page.keyboard.press('Escape')
  await expect(delays).toContainText('Delays is outputs 5–6')

  // It is also what a cue heard on its own can play through.
  await chooseWord(word(sound, 'nothing yet'), 'Delays')
  await expect(sound.locator('.rd-so-try')).toHaveText('A cue heard on its own, away from the audience, plays through Delays.')
  await closeSheet(sound)

  // The cue is sent to it by name. Its line arrives open on the outputs, and stays while one
  // of its two words is left for the other: the way through is looked at first, and left as it is.
  await selectPress(press(page, 'Song'))
  await addLine(page, 'Where it comes out')
  await expect(wordEditor(page).getByRole('button', { name: /^Delays/ })).toBeVisible()
  await chooseWord(word(line(page, /^Goes to/), 'straight through'), 'straight through')
  await expect(line(page, /^Goes to/)).toHaveText('Goes to the main output straight through.')
  await chooseWord(word(line(page, /^Goes to/), 'the main output'), /^Delays/)
  await expect(line(page, /^Goes to/)).toHaveText('Goes to Delays straight through.')

  // And so it plays: outputs 5 and 6, and no other.
  await go(page)
  await expect.poll(() => capturedChannelPeaks(capturePath, 200)[4] ?? 0, { timeout: 10_000 }).toBeGreaterThan(0.4)
  const peaks = capturedChannelPeaks(capturePath, 200)
  expect(peaks[5]).toBeGreaterThan(0.4)
  expect([peaks[0], peaks[1], peaks[2], peaks[3], peaks[6], peaks[7]]).toEqual([0, 0, 0, 0, 0, 0])
})
