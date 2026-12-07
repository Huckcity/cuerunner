/**
 * A cue skipped tonight is skipped by GO.
 *
 * The eye in the cue panel's head takes a cue out of tonight's show, and the runner used to
 * return on such a cue without moving: the press fired nothing, the selection stayed where
 * it was, and every press after it landed on the same cue. What is on trial here is both
 * halves of "skipped": after a GO the selection comes to rest on the next cue that can be
 * fired, and a GO pressed while standing on a skipped cue fires the next one in the show
 * instead of nothing — which is the cue GO names while the hand is on the skipped one.
 */
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import {
  addCue, cueAction, expectDisarmed, expectRunning, expectSelected, go, nameCue, pressAt, presses, selectPress,
  sentence, setGuardWindow, standby, stopEverything, typeWord, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
  // Three waits, each added after the one before it and long enough to still be running when
  // it is read, and the middle one taken out of tonight's show.
  for (const name of ['First', 'Middle', 'Last']) {
    await addCue(page, 'Wait')
    await nameCue(page, name)
    await typeWord(word(sentence(page), '2s'), 30)
  }
  await expect(presses(page)).toHaveCount(3)
  await selectPress(pressAt(page, 1))
  await cueAction(page, 'Skip this cue tonight').click()
  await expectDisarmed(pressAt(page, 1))
  await expectDisarmed(pressAt(page, 0), false)
  // One press a test, each on the heels of the last: the firing window is not on trial here.
  await setGuardWindow(page, 0)
})

test.afterAll(async () => {
  await closeApp(app)
})

test('after a GO the selection rests on the next cue in the show, past the skipped one', async () => {
  await selectPress(pressAt(page, 0))
  await go(page)

  await expectRunning(pressAt(page, 0))
  await expectSelected(pressAt(page, 2))
  await expectSelected(pressAt(page, 1), false)
  await expect(standby(page)).toHaveText('3 Last')
})

test('a GO pressed on a skipped cue fires the next one in the show, and GO says so beforehand', async () => {
  await stopEverything(page)

  await selectPress(pressAt(page, 1))
  // The hand is on the skipped cue; the press will not be spent on it.
  await expect(cueAction(page, 'Put this cue back in the show')).toBeVisible()
  await expect(standby(page)).toHaveText('3 Last')
  await go(page)

  await expectRunning(pressAt(page, 2))
  await expectRunning(pressAt(page, 1), false)
  await expectRunning(pressAt(page, 0), false)
  await expect(standby(page)).toHaveText('End of the show')
})

test('put back in the show, the cue is GO’s again', async () => {
  await stopEverything(page)
  await selectPress(pressAt(page, 1))
  await cueAction(page, 'Put this cue back in the show').click()
  await expectDisarmed(pressAt(page, 1), false)
  await expect(standby(page)).toHaveText('2 Middle')

  await go(page)
  await expectRunning(pressAt(page, 1))
  await expectSelected(pressAt(page, 2))
})
