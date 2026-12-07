// A group that runs "one for each GO" fires one of the things inside it per press. What tells
// it from a group that runs them one after another is that a step never drags the next thing
// along with it.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addCue, chooseWord, expectSelected, go, goToPage, line, logAbout, nameCue, openActivity, pressAt, presses,
  selectedPress, selectPress, sentence, setGuardWindow, standby, stopEverything, typeWord, waitUntilNothingRuns, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
  await setGuardWindow(page, 0)
})

test.afterEach(async () => {
  await closeApp(app)
})

/** A group of two short waits, First and Second, set to run one for each GO, and left selected. */
async function buildPlaylist(): Promise<void> {
  await addCue(page, 'Group')
  await nameCue(page, 'Steps')
  for (const name of ['First', 'Second']) {
    await selectPress(pressAt(page, 0))
    await addCue(page, 'Wait')
    await nameCue(page, name)
    await typeWord(word(sentence(page), '2s'), 0.5)
  }
  await selectPress(pressAt(page, 0))
  await chooseWord(word(sentence(page), 'one after another'), 'one for each GO')
  await expect(sentence(page)).toHaveText(/^Run the 2 things inside one for each GO\./)
  // What that way of running does is said under the sentence, since its few words cannot.
  await expect(line(page, /Each GO runs the next one/)).toBeVisible()
  // The group and the two things in it are one row.
  await expect(presses(page)).toHaveCount(1)
}

/** How many times the log says this thing of the group was started. */
function started(name: string): Locator {
  return logAbout(page, new RegExp(` ${name}$`)).filter({ hasText: 'started' })
}

test('a group that runs one for each GO fires one thing per press, then hands the selection over', async () => {
  await buildPlaylist()

  await go(page)

  // The group keeps the selection, so the next GO steps it.
  await expectSelected(pressAt(page, 0))
  await expect(standby(page)).toHaveText('1 Steps')
  await openActivity(page)
  await expect(started('First')).toHaveCount(1)

  // Once the first has finished nothing follows it: the show is at rest. Running them one
  // after another, the second would have started as the first ended, and be running now.
  await waitUntilNothingRuns(page)
  await expect(started('Second')).toHaveCount(0)
  await expect(standby(page)).toHaveText('1 Steps')

  // The second GO fires the second thing, and that was the last step: the group hands over.
  await go(page)
  await expect(started('Second')).toHaveCount(1)
  await expect(started('First')).toHaveCount(1)
  await expect(standby(page)).toHaveText('End of the show')
  await goToPage(page, 'Order')
  await expect(selectedPress(page)).toHaveCount(0)
})

test('Stop returns the group to its first thing', async () => {
  await buildPlaylist()
  await openActivity(page)

  await go(page)
  await expect(started('First')).toHaveCount(1)
  await waitUntilNothingRuns(page)

  await stopEverything(page)
  await go(page)

  // Back to the first, not on to the second.
  await expect(started('First')).toHaveCount(2)
  await expect(started('Second')).toHaveCount(0)
})
