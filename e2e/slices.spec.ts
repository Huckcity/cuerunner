// Slices: a cue's file cut at a place chosen on its waveform, a slice held in a loop there, and
// the engine holding it there past the end of the file until a release set to stop at the end of
// the loop ends it. The sentence counts the slices and lists what each does.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { closeApp } from './helpers'
import { audioCue, capturedChannelPeaks, cueBase, openShow, writeSineWav } from './audioIo'
import {
  chooseSlice, chooseWord, cuePanel, cuts, cutTimes, expectRunning, go, openWord, press, pressWaveform, selectPress,
  sentence, slicePlays, slices, waitUntilRunning, waveform, waveTime, word, wordEditor
} from './window'

let app: ElectronApplication | undefined
let page: Page
let root: string

/**
 * A cut made on the waveform a fraction across it: the cursor there, then M. Its time, ms.
 * The press is made with Shift, the free hand: these tests are about where the cut was asked
 * for, and the engine hears a note here and there in a steady tone for a plain press to land on.
 */
async function cutAt(fraction: number): Promise<number> {
  await pressWaveform(page, fraction, { shift: true })
  await page.keyboard.press('m')
  await expect(cuts(page)).toHaveCount(1)
  // The cut is put on the cursor and then moved onto the zero crossing beside it.
  await expect(cuts(page).first()).toBeFocused()
  return (await cutTimes(page))[0]
}

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  if (root) fs.rmSync(root, { recursive: true, force: true })
})

test('a slice held in a loop holds the cue past its file until a release ends it at the loop', async ({}, testInfo) => {
  test.setTimeout(90_000)
  fs.mkdirSync(testInfo.outputDir, { recursive: true })
  const song = path.join(testInfo.outputDir, 'song.wav')
  writeSineWav(song, { seconds: 2, levelDb: -6 })
  let capturePath: string
  ;({ app, page, root, capturePath } = await openShow(testInfo, 'Sliced', {
    cues: [
      audioCue('a1', '1', 'Groove', song, { duration: 2000 }),
      { ...cueBase('d1', '2', 'Out'), type: 'devamp', targetCueId: 'a1' }
    ]
  }))

  const groove = press(page, 'Groove')
  const out = press(page, 'Out')
  await selectPress(groove)
  // One piece: the sentence says how many times it plays, and nothing is drawn over the file.
  await expect(sentence(page)).toContainText('Play song.wav at 100%, once.')
  await expect(slices(page)).toHaveCount(0)
  await expect(waveTime(page)).toHaveText('0:02.0')
  await expect(groove.locator('.rd-thing-time')).toHaveText('2s')

  // A cut at 0.5 s, and the second slice held in a loop: both made on the waveform.
  expect(Math.abs(await cutAt(0.25) - 500)).toBeLessThanOrEqual(10)
  await expect(slices(page)).toHaveCount(2)
  await chooseSlice(page, 1, /held in a loop/)
  expect(await slicePlays(page)).toEqual(['once', 'held'])
  await expect(slices(page).nth(1)).toHaveAttribute('data-kind', 'held')
  await expect(cuePanel(page).locator('.rd-sw-tint[data-kind="held"]')).toHaveCount(1)

  // The sentence counts them, and lists where each begins and what it does. The row no longer
  // says two seconds: the cue has no end of its own now.
  await expect(sentence(page)).toContainText(/Play song\.wav at 100%, in 2.slices\./)
  const list = await openWord(word(sentence(page), /^2.slices$/))
  await expect(list.getByRole('button').nth(0)).toHaveText('1 from the start plays once')
  await expect(list.getByRole('button').nth(1)).toHaveText(/^2 from 0:00\.5\d loops until released$/)
  await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)
  await expect(groove.locator('.rd-thing-time')).not.toContainText('2s')

  // The release stops its sound as the loop it is in ends.
  await selectPress(out)
  await chooseWord(word(sentence(page), 'let it play on'), 'stop it as that loop ends')
  await expect(sentence(page)).toContainText('Release Groove from its loop and stop it as that loop ends.')

  await selectPress(groove)
  await go(page, 'key')
  await waitUntilRunning(groove)
  // GO moved the hand on; back on the sound, its waveform counts the passes of the held slice.
  // Each is a second and a half of a two-second file: by the third the file is long over,
  // and it is still sounding.
  await selectPress(groove)
  await expect(cuePanel(page).locator('.rd-sw-turning')).toHaveText(/^Pass [3-9]\. Out lets it go$/, { timeout: 15_000 })
  await expectRunning(groove)
  expect(capturedChannelPeaks(capturePath, 200)[0]).toBeGreaterThan(0.3)

  await selectPress(out)
  await go(page, 'key')
  // The pass it is on finishes (at most 1.5 s), and the cue ends there.
  await expectRunning(groove, false)
  await expect.poll(() => Math.max(...capturedChannelPeaks(capturePath, 200)), { timeout: 4000 }).toBe(0)
})

test('a slice set to be skipped is struck out on the waveform and passed over when the cue plays', async ({}, testInfo) => {
  test.setTimeout(90_000)
  fs.mkdirSync(testInfo.outputDir, { recursive: true })
  const song = path.join(testInfo.outputDir, 'song.wav')
  writeSineWav(song, { seconds: 3, levelDb: -6 })
  ;({ app, page, root } = await openShow(testInfo, 'Skipped', {
    cues: [audioCue('a1', '1', 'Count-in', song, { duration: 3000 })]
  }))

  const cue = press(page, 'Count-in')
  await selectPress(cue)
  await expect(waveTime(page)).toHaveText('0:03.0')
  await expect(cue.locator('.rd-thing-time')).toHaveText('3s')
  const cut = await cutAt(1 / 3)
  expect(Math.abs(cut - 1000)).toBeLessThanOrEqual(10)
  await expect(slices(page)).toHaveCount(2)
  // The first second is a count-in this run leaves out: 0 on the focused slice skips it.
  await slices(page).first().focus()
  await page.keyboard.press('0')
  expect(await slicePlays(page)).toEqual(['skipped', 'once'])
  await expect(slices(page).first()).toHaveAttribute('data-kind', 'skipped')
  await expect(cuePanel(page).locator('.rd-sw-tint[data-kind="skipped"]')).toHaveCount(1)
  await expect(waveform(page)).toHaveAttribute('data-cuts', '1')
  // The cue is two slices and plays for two seconds, and its row says so.
  await expect(sentence(page)).toContainText(/in 2.slices\./)
  await expect(cue.locator('.rd-thing-time')).toHaveText('2s')

  await selectPress(cue)
  await go(page, 'key')
  await waitUntilRunning(cue)
  // The engine starts at the slice after the skipped one: nothing before the cut is played.
  const position = () => page.evaluate(async () => {
    const bridge = (window as unknown as {
      cuerunner: { audio: { progress: (id: string) => Promise<{ elapsedMs: number } | null> } }
    }).cuerunner
    return (await bridge.audio.progress('a1'))?.elapsedMs ?? null
  })
  await expect.poll(position, { timeout: 4000 }).not.toBeNull()
  expect(await position()).toBeGreaterThanOrEqual(cut - 1)
  await expectRunning(cue, false)
})
