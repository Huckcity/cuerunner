// Where GO leaves the selection: on the next press, never past it, and nowhere at the end of
// the show. A cue that starts the next one too makes the two of them one press of GO.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import {
  addCue, chooseWord, expectSelected, go, pressAt, presses, selectedPress, selectPress, sentence,
  setGuardWindow, standby, stopEverything, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  // These tests press GO one after another, faster than a hand does, and the firing window
  // would drop the second of two presses as a bounce. That window has a spec of its own.
  await setGuardWindow(page, 0)
})

test.afterAll(async () => {
  await closeApp(app)
})

test('GO advances selection to the next cue', async () => {
  await selectPress(pressAt(page, 0))

  await go(page)

  await expectSelected(pressAt(page, 1))
  await expectSelected(pressAt(page, 0), false)

  await stopEverything(page)
})

test('regression: GO does not skip over the next cue when advance is none', async () => {
  // This was the bug: cue.advance was undefined on old files, and
  // undefined !== 'none' caused the selection to skip two positions to null.
  await selectPress(pressAt(page, 0))
  await go(page)

  // Exactly one selected press, and it is the next one: not none (the bug state).
  await expect(selectedPress(page)).toHaveCount(1)
  await expectSelected(pressAt(page, 1))

  await stopEverything(page)
})

test('GO on the last cue clears selection', async () => {
  await selectPress(pressAt(page, 1))
  await go(page)

  // No next cue: nothing is selected, and GO says where the show is.
  await expect(selectedPress(page)).toHaveCount(0)
  await expect(standby(page)).toHaveText('End of the show')

  await stopEverything(page)
})

test('a cue that starts the next one too takes it into its own press, and GO moves past both', async () => {
  await selectPress(pressAt(page, 0))
  await chooseWord(word(sentence(page), 'wait for GO'), 'start the next one too')

  // The second wait no longer waits for a GO of its own, so it is not a press any more.
  await expect(presses(page)).toHaveCount(1)
  await go(page)

  // Both fired on the one press and nothing comes after them.
  await expect(selectedPress(page)).toHaveCount(0)
  await expect(standby(page)).toHaveText('End of the show')

  await stopEverything(page)

  // Back to a GO each, and the order has its two presses again.
  await selectPress(pressAt(page, 0))
  await chooseWord(word(sentence(page), 'start the next one too'), 'wait for GO')
  await expect(presses(page)).toHaveCount(2)
})
