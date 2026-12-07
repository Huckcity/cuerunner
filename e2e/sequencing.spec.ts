// What follows a press without another press: a delay before a cue starts, a wait after it
// ends, a cue that starts the next one too or when it ends, and a group that runs the things
// inside it one after another. Each is set in the cue's sentence and read where an operator
// reads a running show: the cards of what is playing in the Show room, and the log.
//
// A wait after a cue is offered only where something is waiting for the cue to end (it starts
// the next one when it ends, or it sits in a group that runs in turn), so it is held here with
// the handover it delays and not on a cue that stands alone.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import {
  addClause, addCue, addLine, chooseRoom, chooseWord, expectRunning, go, line, logAbout, nameCue, openActivity,
  playing, playingCue, playingTime, pressAt, presses, selectPress, sentence, standAtTheEnd, typeWord,
  waitUntilNothingRuns, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

/** A wait of this many seconds, with this name, added after the selection and left selected. */
async function addWait(name: string, seconds: number): Promise<void> {
  await addCue(page, 'Wait')
  await nameCue(page, name)
  await typeWord(word(sentence(page), '2s'), seconds)
}

/** Stands on the first press, in the Show room, where what is playing is said cue by cue. */
async function runFromTheTop(): Promise<void> {
  await selectPress(pressAt(page, 0))
  await chooseRoom(page, 'Show')
}

test('a delay first: the cue counts down to its start, and does nothing until it has', async () => {
  // A wait to be stopped, and a stop that is told to hold off for three seconds.
  await addWait('Hold', 60)
  await addCue(page, 'Stop')
  await nameCue(page, 'Cut')
  await addClause(page, 'A delay first')
  await typeWord(word(sentence(page), '0s'), 3)
  await expect(sentence(page)).toHaveText(/^After 3s, stop everything at once\. Then wait for GO\./)

  // One press runs both: the wait starts the stop too.
  await selectPress(pressAt(page, 0))
  await chooseWord(word(sentence(page), 'wait for GO'), 'start the next one too')
  await expect(presses(page)).toHaveCount(1)
  await runFromTheTop()
  await go(page)

  // The stop is on its way and says how long it has to go; the wait it will stop plays on.
  const cut = playingCue(page, 'Cut')
  await expect(cut).toHaveAttribute('data-state', 'pre-wait')
  await expect(playingTime(cut)).toHaveText(/^starts in 0:0[1-3]$/)
  await expect(playingCue(page, 'Hold')).toHaveAttribute('data-state', 'playing')

  // Then it does what it is: the wait has fifty-odd seconds left and is gone all the same.
  await waitUntilNothingRuns(page, { timeout: 10_000 })
  await expect(playing(page)).toHaveCount(0)
})

test('a cue that starts the next one when it ends hands over as it finishes, and not before', async () => {
  await addWait('First', 3)
  await chooseWord(word(sentence(page), 'wait for GO'), 'start the next one when this ends')
  await addWait('Second', 60)
  // The two are one press of GO now.
  await expect(presses(page)).toHaveCount(1)

  await runFromTheTop()
  await go(page)

  // The first is running alone.
  await expect(playingCue(page, 'First')).toHaveCount(1)
  await expect(playingCue(page, 'Second')).toHaveCount(0)

  // When it has finished, the second is, without another press.
  await expect(playingCue(page, 'Second')).toHaveCount(1)
  await expect(playingCue(page, 'First')).toHaveCount(0)
})

test('a wait after it ends holds the next cue back until the wait is over', async () => {
  await addWait('First', 0.3)
  await chooseWord(word(sentence(page), 'wait for GO'), 'start the next one when this ends')
  // The wait after it is offered once something is waiting for the cue to end.
  await addLine(page, 'A wait after it')
  await typeWord(word(line(page, /After it ends, wait/), '0s'), 4)
  await expect(line(page, /After it ends/)).toHaveText(/After it ends, wait 4s before the next one\./)
  await addWait('Second', 60)

  await runFromTheTop()
  await go(page)

  // Its own 0.3 seconds are done and it is in the wait after them: the second has not started.
  const first = playingCue(page, 'First')
  await expect(first).toHaveAttribute('data-state', 'post-wait')
  await expect(playingCue(page, 'Second')).toHaveCount(0)

  // After the wait it has, and the first is over.
  await expect(playingCue(page, 'Second')).toHaveCount(1, { timeout: 10_000 })
  await expect(first).toHaveCount(0)
})

test('a cue that starts the next one too runs both at once, and each ends in its own time', async () => {
  await addWait('Long', 60)
  await chooseWord(word(sentence(page), 'wait for GO'), 'start the next one too')
  await addWait('Short', 3)
  await expect(presses(page)).toHaveCount(1)

  await runFromTheTop()
  await go(page)

  // Both from the one press, the second without waiting for the first.
  await expect(playingCue(page, 'Long')).toHaveCount(1)
  await expect(playingCue(page, 'Short')).toHaveCount(1)

  // The short one ends well before the long one, which is still going.
  await expect(playingCue(page, 'Short')).toHaveCount(0)
  await expect(playingCue(page, 'Long')).toHaveCount(1)
})

test('a group runs the things inside it one after another, and is over when the last is', async () => {
  // With the group chosen, what is added goes inside it.
  await addCue(page, 'Group')
  await expect(sentence(page)).toHaveText(/^Run the things inside one after another\./)
  for (const name of ['One', 'Two', 'Three']) {
    await selectPress(pressAt(page, 0))
    await addWait(name, 0.4)
  }
  await selectPress(pressAt(page, 0))
  await expect(sentence(page)).toHaveText(/^Run the 3 things inside one after another\./)
  // A group and what is inside it are one press of GO.
  await expect(presses(page)).toHaveCount(1)
  await standAtTheEnd(page)
  await addWait('After', 60)
  await expect(presses(page)).toHaveCount(2)

  await selectPress(pressAt(page, 0))
  await go(page)
  await expectRunning(pressAt(page, 0))
  // Over by itself once the three have run, about 1.2 seconds on.
  await expectRunning(pressAt(page, 0), false)
  await expectRunning(pressAt(page, 1), false)

  // The log has each of them in turn: the next began only once the one before had finished.
  await openActivity(page)
  const order = await logAbout(page, /\b(One|Two|Three)$/).evaluateAll(lines => lines.map(row =>
    `${(row.querySelector('b')?.textContent ?? '').replace(/^\S+ /, '')} ${(row.querySelector('span:last-child')?.textContent ?? '').split(' ')[0]}`))
  expect(order).toEqual(['One started', 'One completed', 'Two started', 'Two completed', 'Three started', 'Three completed'])
})
