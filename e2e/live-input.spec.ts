// The Live input cue against the engine's real output: a test input (the engine's 1 kHz tone at
// −12 dBFS, offered when the machine has no input device the suite can rely on) played through
// as a voice, its level seen in the cue's panel with how far behind it runs, held by the
// show-wide pause, and closed over its fade by Stop.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import { closeApp } from './helpers'
import { capturedChannelPeaks, cueBase, openShow } from './audioIo'
import {
  addClause, addCue, cuePanel, expectRunning, go, lastRan, openWord, pause, pauseButton, press, pressAt, presses, selectPress, sentence,
  stop, word, wordEditor
} from './window'

let app: ElectronApplication | undefined
let page: Page
let root: string

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  if (root) fs.rmSync(root, { recursive: true, force: true })
})

/** Presses a channel on or off in the word that says which channels the input uses, and closes the word. */
async function toggleChannel(current: string | RegExp, channel: number): Promise<void> {
  const editor = await openWord(word(sentence(page), current))
  await editor.getByRole('group', { name: 'Channels' }).getByRole('button', { name: String(channel), exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
}

test('a live input plays through the engine, shows its level, pauses with the show and closes over its fade', async ({}, testInfo) => {
  test.setTimeout(90_000)
  let capturePath: string
  ;({ app, page, root, capturePath } = await openShow(testInfo, 'Live', {
    cues: [{
      ...cueBase('in1', '1', 'Lectern'), type: 'input', device: '', inputChannels: [0], volume: 1, pan: 0,
      fadeInDuration: 50, fadeOutDuration: 200, outputs: null
    }]
  }, { CUERUNNER_TEST_INPUTS: '1' }))
  const row = press(page, 'Lectern')

  await selectPress(row)
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'input')
  await expect(sentence(page)).toHaveText('Open the usual input channel 1 at 100%. Then wait for GO.')

  // The test inputs are offered beside whatever the machine has; pick the tone, and both its channels.
  const inputs = await openWord(word(sentence(page), 'the usual input'))
  const tone = inputs.getByRole('button', { name: /^Test tone/ })
  await expect(tone).toContainText('2 channels')
  await tone.click()
  await expect(inputs).toHaveCount(0)
  await toggleChannel('1', 2)
  await expect(sentence(page)).toHaveText(/^Open Test tone .+ channels 1 and 2 at 100%\./)

  // Opened ahead of the cue, the input shows its level and how far behind the engine runs it.
  const level = cuePanel(page).locator('.rd-csd-level')
  await expect(level).toHaveCount(0)
  await cuePanel(page).getByRole('button', { name: 'Check its level' }).click()
  await expect(level.locator('p')).toHaveText(/^Test tone .+ at 48 kHz, \d+\.\d ms behind/)
  await expect(level.locator('.rd-csd-meter')).toHaveCount(2)
  // −12 dBFS is four fifths of the way up a meter whose foot is −60.
  await expect.poll(async () => level.locator('.rd-csd-meter').first().locator('i b')
    .evaluate(node => parseFloat((node as HTMLElement).style.width)), { timeout: 5000 }).toBeGreaterThan(50)
  // Open already, so the offer to open it is gone.
  await expect(cuePanel(page).getByRole('button', { name: 'Check its level' })).toHaveCount(0)

  // GO: the tone is on the outputs, at its level (straight through, a pair as stereo).
  await go(page, 'key')
  await expectRunning(row)
  await expect.poll(() => capturedChannelPeaks(capturePath, 200)[0] ?? 0, { timeout: 8000 }).toBeGreaterThan(0.2)
  expect(capturedChannelPeaks(capturePath, 200)[1]).toBeGreaterThan(0.2)

  // The show-wide pause holds it silent, and lets it go on.
  await pause(page, 'key')
  await expect(pauseButton(page)).toHaveText('Resume')
  await expect.poll(() => Math.max(...capturedChannelPeaks(capturePath, 200)), { timeout: 5000 }).toBe(0)
  await pause(page)
  await expect(pauseButton(page)).toHaveText('Pause')
  await expect.poll(() => capturedChannelPeaks(capturePath, 200)[0] ?? 0, { timeout: 5000 }).toBeGreaterThan(0.2)

  // A change to its level reaches it while it plays.
  await selectPress(row)
  const volume = await openWord(word(sentence(page), '100%'))
  await volume.getByRole('slider').fill('0.5')
  await expect.poll(() => capturedChannelPeaks(capturePath, 150)[0] ?? 0, { timeout: 5000 }).toBeLessThan(0.15)
  expect(capturedChannelPeaks(capturePath, 150)[0]).toBeGreaterThan(0.05)
  // Escape belongs to the open word first; with it closed, Escape is Stop.
  await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)
  await expect(word(sentence(page), '50%')).toBeVisible()

  // Stop closes it over its own fade out, and it ends.
  await stop(page, 'key')
  await expectRunning(row, false)
  await expect.poll(() => Math.max(...capturedChannelPeaks(capturePath, 200)), { timeout: 5000 }).toBe(0)
})

test('a live input whose computer cannot list its inputs says why in its chooser, and keeps the usual input', async ({}, testInfo) => {
  test.setTimeout(60_000)
  // The list process dies as a faulting driver killed it (#84): SIGFPE on Linux, SIGKILL on a
  // Mac, exit code 3 on Windows. With no test sources to fall back on, the chooser says so (#90).
  ;({ app, page, root } = await openShow(testInfo, 'Refused', {
    cues: [{
      ...cueBase('in1', '1', 'Lectern'), type: 'input', device: 'Desk mic', inputChannels: [0], volume: 1, pan: 0,
      fadeInDuration: 0, fadeOutDuration: 0, outputs: null
    }]
  }, { CUERUNNER_TEST_PROBE_FAULT: 'crash' }))
  await selectPress(press(page, 'Lectern'))
  await expect(sentence(page)).toHaveText(/^Open Desk mic, which is not plugged in channel 1 at 100%/)

  const inputs = await openWord(word(sentence(page), 'Desk mic, which is not plugged in'))
  await expect(inputs.getByRole('status')).toHaveText(
    "This computer's audio system failed while listing its inputs; the show's sound was not touched"
  )
  await inputs.getByRole('button', { name: 'the usual input', exact: true }).click()
  await expect(inputs).toHaveCount(0)
  await expect(sentence(page)).toHaveText(/^Open the usual input channel 1 at 100%/)
})

test('a live input is added from the Add menu, and with no channel chosen says so rather than playing', async ({}, testInfo) => {
  test.setTimeout(60_000)
  ;({ app, page, root } = await openShow(testInfo, 'Empty', { cues: [] }, { CUERUNNER_TEST_INPUTS: '1' }))
  await addCue(page, 'Live input')
  await expect(presses(page)).toHaveCount(1)
  const added = pressAt(page, 0)
  await expect(sentence(page)).toHaveText('Open the usual input channel 1 at 100%. Then wait for GO.')

  // Its one channel pressed off, the sentence says there is one to choose.
  await toggleChannel('1', 1)
  await expect(sentence(page)).toHaveText('Open the usual input channels to choose at 100%. Then wait for GO.')

  await selectPress(added)
  await go(page, 'key')
  // GO moves the selection on; the cue's own row and panel say what its run did.
  await expect(added).toHaveAttribute('data-failed', 'true')
  await expect(added.locator('.rd-failed')).toContainText('no input channels chosen')
  await selectPress(added)
  await expect(lastRan(page)).toHaveAttribute('data-failed', 'true')
  await expect(lastRan(page)).toContainText('no input channels chosen')
})

test('a live input given a length closes itself when that is up, over its fade out', async ({}, testInfo) => {
  test.setTimeout(60_000)
  let capturePath: string
  ;({ app, page, root, capturePath } = await openShow(testInfo, 'Timed', {
    cues: [{
      ...cueBase('in1', '1', 'Lectern'), type: 'input', device: '', inputChannels: [0], volume: 1, pan: 0,
      fadeInDuration: 50, fadeOutDuration: 200, outputs: null
    }]
  }, { CUERUNNER_TEST_INPUTS: '1' }))
  const row = press(page, 'Lectern')
  await selectPress(row)
  const inputs = await openWord(word(sentence(page), 'the usual input'))
  await inputs.getByRole('button', { name: /^Test tone/ }).click()
  await expect(inputs).toHaveCount(0)

  // The length is a clause of the sentence, from its plus.
  const editor = await addClause(page, 'A length')
  await editor.locator('input').fill('2')
  await editor.locator('input').press('Enter')
  await expect(wordEditor(page)).toHaveCount(0)
  await expect(sentence(page)).toHaveText(/^Open Test tone .+ channel 1 at 100% for 2s\. Then wait for GO\.\s*$/)

  // Opened ahead, so GO is instant; then it plays (mono centred: −12 dBFS with −3 dB pan law ≈ 0.18)
  // and, with nothing stopping it, closes itself when the length is up.
  await cuePanel(page).getByRole('button', { name: 'Check its level' }).click()
  await expect(cuePanel(page).locator('.rd-csd-level')).toHaveCount(1)
  await go(page, 'key')
  await expectRunning(row)
  await expect.poll(() => capturedChannelPeaks(capturePath, 200)[0] ?? 0, { timeout: 5000 }).toBeGreaterThan(0.1)
  await expectRunning(row, false)
  await expect.poll(() => Math.max(...capturedChannelPeaks(capturePath, 200)), { timeout: 5000 }).toBe(0)
})
