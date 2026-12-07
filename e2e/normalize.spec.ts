// Matching loudness: a cue's file measured by the engine (EBU R128) and turned up or down to
// the show's target, the reading said on the cue; several cues matched as one edit, which one
// undo takes back whole.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { closeApp } from './helpers'
import {
  addLine, holdPresses, line, press, selectPress, several, undo, wordEditor
} from './window'
import { audioCue, openShow, writeSineWav } from './audioIo'

let app: ElectronApplication | undefined
let page: Page
let root: string

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  if (root) fs.rmSync(root, { recursive: true, force: true })
})

/** The line that says how loud the cue's file is played: there only while it is not as the file is. */
const loudness = () => line(page, /^The file is/)

/** Closes the open word: Escape with a word open closes the word and nothing else. */
async function closeWord(): Promise<void> {
  await expect(wordEditor(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)
}

test('a cue is matched to the target, and several cues as one undo step', async ({}, testInfo) => {
  test.setTimeout(90_000)
  fs.mkdirSync(testInfo.outputDir, { recursive: true })
  // A 1 kHz sine at −20 dBFS in both channels reads −20 LUFS; one at −14 reads −14.
  const quiet = path.join(testInfo.outputDir, 'quiet.wav')
  const loud = path.join(testInfo.outputDir, 'loud.wav')
  writeSineWav(quiet, { seconds: 6, levelDb: -20, hz: 1000 })
  writeSineWav(loud, { seconds: 6, levelDb: -14, hz: 1000 })
  ;({ app, page, root } = await openShow(testInfo, 'Loudness', {
    cues: [audioCue('a1', '1', 'Quiet', quiet), audioCue('a2', '2', 'Loud', loud)]
  }))

  await selectPress(press(page, 'Quiet'))
  // Nothing measured, nothing changed: the cue has no line about its loudness until it is asked for.
  await expect(loudness()).toHaveCount(0)
  await addLine(page, 'Loudness')
  await expect(loudness()).toContainText('The file is left as loud as it is')
  const editor = wordEditor(page)
  await expect(editor).not.toContainText('The file measures')
  await editor.getByRole('button', { name: 'Match the show at −23.0 LUFS' }).click()
  // −20 to −23 is −3 dB: the file turned down to 71%. What the file measured is said where it was asked.
  await expect(editor).toContainText('The file measures −20.0 LUFS')
  await closeWord()
  await expect(loudness()).toHaveText('The file is turned down to 71%, which plays it at −23.0 LUFS.')

  // One undo puts the file back as loud as it is, and the line goes with it.
  await undo(page)
  await expect(loudness()).toHaveCount(0)

  // Both held, and matched from the panel that speaks for them all: one edit for the two.
  await holdPresses(press(page, 'Quiet'), press(page, 'Loud'))
  await several(page).getByRole('button', { name: 'Match their loudness' }).click()
  await selectPress(press(page, 'Loud'))
  // −14 to −23 is −9 dB: 35%.
  await expect(loudness()).toHaveText('The file is turned down to 35%, which plays it at −23.0 LUFS.')
  await selectPress(press(page, 'Quiet'))
  await expect(loudness()).toHaveText('The file is turned down to 71%, which plays it at −23.0 LUFS.')

  // One undo takes the whole batch back.
  await undo(page)
  await expect(loudness()).toHaveCount(0)
  await selectPress(press(page, 'Loud'))
  await expect(loudness()).toHaveCount(0)
})

test('the target is the show\'s own', async ({}, testInfo) => {
  test.setTimeout(60_000)
  fs.mkdirSync(testInfo.outputDir, { recursive: true })
  const quiet = path.join(testInfo.outputDir, 'quiet.wav')
  writeSineWav(quiet, { seconds: 6, levelDb: -20, hz: 1000 })
  ;({ app, page, root } = await openShow(testInfo, 'Target', {
    audioSettings: { loudnessTargetLufs: -16 },
    cues: [audioCue('a1', '1', 'Quiet', quiet)]
  }))
  await selectPress(press(page, 'Quiet'))
  await addLine(page, 'Loudness')
  const match = wordEditor(page).getByRole('button', { name: /^Match the show at/ })
  await expect(match).toHaveText('Match the show at −16.0 LUFS')
  await match.click()
  // +4 dB is the file turned up to 158%.
  await expect(wordEditor(page)).toContainText('The file measures −20.0 LUFS')
  await closeWord()
  await expect(loudness()).toHaveText('The file is turned up to 158%, which plays it at −16.0 LUFS.')
})
