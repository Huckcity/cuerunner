// What is playing and what GO fires next, each with the cue's own note. The classic window
// kept both on a bar of their own; here GO itself names what it will fire, on every page, the
// Show room sets the next press out with its note, and a running cue is a card that counts down.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addCue, chooseRoom, cueNote, go, goToPage, nextPress, press, selectedPress, selectPress, standAtTheEnd, standby, stop,
  waitUntilNothingRuns
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
  await page.getByRole('button', { name: 'Open the demo show' }).click()
  await expect(press(page, 'House music')).toBeVisible()
})

test.afterEach(async () => {
  await closeApp(app)
})

/** The cards of what is running, in the Show room. */
const sounding = (page: Page) => page.locator('.rd-snd')

test('GO names the press it will fire: it follows the selection, and GO moves it on', async () => {
  await selectPress(press(page, 'Doorbell'))
  await expect(standby(page)).toHaveText(/^5\s+Doorbell$/)

  await go(page)

  await expect(standby(page)).toHaveText(/^6\s+Phone$/)
})

test('the next press carries the cue’s own note, which is what it is written for', async () => {
  // In Build a cue's note is on its row, under its name: its first line.
  await expect(press(page, 'House music').locator('.rd-note')).toHaveText('Doors open')

  // A cue with no line of the script to stand by: its note is what there is to go on.
  await standAtTheEnd(page)
  await addCue(page, 'Wait')
  await cueNote(page).fill('Hold for the bow\nHouse lights are the SM’s')
  await cueNote(page).blur()
  await expect(selectedPress(page).locator('.rd-note')).toHaveText('Hold for the bow')

  // In the Show room the press GO fires next is set out large, with the note under its name.
  await chooseRoom(page, 'Show')
  await expect(nextPress(page).locator('.rd-next-body > h2')).toHaveText('Wait')
  await expect(nextPress(page).locator('.rd-next-note')).toHaveText('Hold for the bow')
})

test('a running cue counts down on its card, and the card goes when it is stopped', async () => {
  // Thunder is eleven and a half seconds of one sound: long enough to read a countdown off.
  await selectPress(press(page, 'Thunder'))
  await chooseRoom(page, 'Show')
  await go(page)

  const card = sounding(page).filter({ has: page.locator('strong', { hasText: /^Thunder$/ }) })
  await expect(card.locator('.rd-snd-time')).toHaveText(/^−0:(1[01]|0\d)$/)
  // The note that was written for the cue is as true while it runs.
  await expect(card.locator('.rd-snd-note')).toHaveText('ANNA: "It\'s getting closer."')
  // And it does count: the time read now is not the time read a moment on.
  const first = await card.locator('.rd-snd-time').textContent()
  await expect(card.locator('.rd-snd-time')).not.toHaveText(first ?? '')

  // Stopped, nothing is said to be playing, and the press reads how long it is again.
  await stop(page)
  await waitUntilNothingRuns(page)
  await expect(sounding(page)).toHaveCount(0)
  await expect(press(page, 'Thunder').locator('.rd-then-time')).toHaveText('12s')
})

test('on another page GO still says what it fires', async () => {
  await selectPress(press(page, 'House music out'))
  await goToPage(page, 'Mics')

  await expect(standby(page)).toHaveText(/^2\s+House music out$/)
})
