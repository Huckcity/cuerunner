// Editing several cues at once: the cues are held on the running order, and the cue panel
// says one sentence about all of them. A word changed there is written to every cue that has
// that fact, numbers are given to the set in steps, and one fade or one stop is made for what
// is held. Each is one undo.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import { writeSineWav } from './audioIo'
import {
  addCue, addLine, addSound, chooseWord, cuePanel, holdPresses, line, openWord, press, presses, pressNames,
  pressNumbered, pressNumbers, selectPress, sentence, several, undo, word
} from './window'

let app: ElectronApplication
let page: Page
let root: string

test.beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-several-'))
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

/** A sound cue on a short tone of its own, named for its file. */
async function addTone(name: string): Promise<void> {
  const file = path.join(root, `${name}.wav`)
  writeSineWav(file, { seconds: 2 })
  await addSound(app, page, file)
}

/** Types into a number word a key at a time, as a hand does, and closes the word with Enter. */
async function typeKeys(target: Locator, text: string): Promise<void> {
  const editor = await openWord(target)
  const field = editor.locator('input')
  await field.press('ControlOrMeta+a')
  await field.pressSequentially(text)
  await field.press('Enter')
  await expect(editor).toHaveCount(0)
}

test('a wait before each and what follows each are written to every held cue, each as one undo', async () => {
  for (let i = 0; i < 3; i++) await addCue(page, 'Wait')
  await holdPresses(pressNumbered(page, '1'), pressNumbered(page, '3'))

  // A set with no sound in it is not offered a sound's words.
  await expect(several(page).locator('.rd-cue-count')).toHaveText('3 cues')
  await expect(sentence(page)).toHaveText('After each of them, wait for GO.')

  await addLine(page, 'A wait before each')
  await typeKeys(line(page, /Each waits .* before it starts/).locator('.rd-tok'), '1.5')
  await expect(line(page, 'before it starts')).toHaveText('Each waits 1.5s before it starts.')

  // Every one of them took it: each says so as its own sentence begins.
  for (const number of ['1', '2', '3']) {
    await selectPress(pressNumbered(page, number))
    await expect(sentence(page)).toHaveText('After 1.5s, wait 2s. Then wait for GO.')
  }

  // One edit, one undo, however many keys it took to type: every cue goes back together.
  await undo(page)
  for (const number of ['1', '2', '3']) {
    await selectPress(pressNumbered(page, number))
    await expect(sentence(page)).toHaveText('Wait 2s. Then wait for GO.')
  }

  // What follows each of them is one word for all three. Cues that each start the next are
  // one press of GO, so the three rows become one.
  await holdPresses(pressNumbered(page, '1'), pressNumbered(page, '3'))
  await chooseWord(word(sentence(page), 'wait for GO'), 'start the next one when this ends')
  await expect(sentence(page)).toHaveText('After each of them, start the next one when this ends.')
  await expect(presses(page)).toHaveCount(1)
  await expect(several(page).locator('.rd-cue-count')).toHaveText('3 cues')

  await undo(page)
  await expect(presses(page)).toHaveCount(3)
})

test('the held cues are renumbered by a step, and a number another cue has is refused', async () => {
  for (let i = 0; i < 4; i++) await addCue(page, 'Wait')
  await holdPresses(pressNumbered(page, '1'), pressNumbered(page, '3'))

  await addLine(page, 'New numbers')
  const numbers = line(page, 'Numbered from')
  // It starts from the first held cue's own number, in ones.
  await expect(numbers).toContainText('Numbered from 1 in steps of 1.')

  // Cue 4 is not held and keeps its number: a plan that would hand it out again is refused, in words.
  // It is said while the plan is typed, before anything is asked for.
  await typeKeys(numbers.locator('.rd-tok').nth(0), '2')
  await expect(numbers.locator('.rd-warn')).toHaveText('Cue 4 is already called that')
  await expect(numbers.getByRole('button', { name: 'Renumber' })).toBeDisabled()
  expect(await pressNumbers(page)).toEqual(['1', '2', '3', '4'])

  await typeKeys(numbers.locator('.rd-tok').nth(0), '10')
  // The refusal was about the plan it was given, so it goes when the plan changes.
  await expect(numbers.locator('.rd-warn')).toHaveCount(0)
  await typeKeys(numbers.locator('.rd-tok').nth(1), '0.5')
  await numbers.getByRole('button', { name: 'Renumber' }).click()

  await expect.poll(() => pressNumbers(page)).toEqual(['10', '10.5', '11', '4'])

  // The three numbers were one edit.
  await undo(page)
  await expect.poll(() => pressNumbers(page)).toEqual(['1', '2', '3', '4'])
})

test('a sound’s own words go to the sounds in a mixed set and to nothing else', async () => {
  await addTone('Tone')
  await addCue(page, 'Wait')
  await holdPresses(press(page, 'Tone'), press(page, 'Wait'))

  // The sentence says which of them the level and the fades are about.
  await expect(sentence(page)).toHaveText(
    'After each of them, wait for GO. The sound plays at 100%, fading in over 0s and out over 0s.'
  )
  await typeKeys(sentence(page).locator('.rd-tok').last(), '2')
  await expect(sentence(page)).toContainText('and out over 2s.')

  await selectPress(press(page, 'Tone'))
  await expect(sentence(page)).toContainText('fading out over 2s')
  // The wait was handed nothing it has nowhere to use.
  await selectPress(press(page, 'Wait'))
  await expect(sentence(page)).toHaveText('Wait 2s. Then wait for GO.')
})

test('Fade them out later makes one fade aimed at every held sound', async () => {
  await addTone('Rain')
  await addTone('Wind')
  await addCue(page, 'Wait')
  await holdPresses(press(page, 'Rain'), press(page, 'Wind'))

  await several(page).getByRole('button', { name: 'Fade them out later' }).click()

  // One cue after the last of them, naming both: one row, one GO, one fade time.
  await expect(presses(page)).toHaveCount(4)
  expect(await pressNames(page)).toEqual(['Rain', 'Wind', 'Fade out 2 cues', 'Wait'])
  const fade = press(page, 'Fade out 2 cues')
  await expect(fade).toHaveAttribute('data-number', '4')
  await expect(fade.locator('.rd-thing')).toHaveAttribute('data-type', 'fade')
  await expect(fade.locator('.rd-thing-words')).toHaveText('Rain, Wind')
  // The new cue is the one held, and its sentence is about both sounds.
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'fade')
  await expect(sentence(page)).toContainText('Rain and Wind')

  await undo(page)
  await expect(presses(page)).toHaveCount(3)
  expect(await pressNames(page)).toEqual(['Rain', 'Wind', 'Wait'])
})

test('Stop them later makes one stop aimed at the held cues, and nothing that cannot fade is offered a fade', async () => {
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  await holdPresses(pressNumbered(page, '1'), pressNumbered(page, '2'))

  // Two waits cannot be faded, so no fade is offered for them.
  await expect(several(page).getByRole('button', { name: 'Fade them out later' })).toHaveCount(0)
  await several(page).getByRole('button', { name: 'Stop them later' }).click()

  await expect(pressNumbered(page, '3').locator('.rd-title')).toHaveText('Stop 2 cues')
  await expect(pressNumbered(page, '3').locator('.rd-thing')).toHaveAttribute('data-type', 'stop')
  await expect(pressNumbered(page, '3').locator('.rd-thing-words')).toHaveText('Wait, Wait')
})

test('a Stop added while standing on a sound is a stop of that sound', async () => {
  await addTone('Rain')
  await addCue(page, 'Stop')

  await expect(pressNumbered(page, '2').locator('.rd-title')).toHaveText('Stop Rain')
  await expect(pressNumbered(page, '2').locator('.rd-thing-words')).toHaveText('Rain')
  await expect(sentence(page)).toContainText('Stop Rain')
})
