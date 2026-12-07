// The heading (a memo cue): a name and a note written into the running order, read where it
// stands, that the show runs through without it costing a press of GO.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addCue, cueName, cueNote, cueNumber, cuePanel, expectRunning, go, heading, nameCue, pressAt, presses, sentence,
  standby, typeWord, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

test('a heading is added from the Add menu, written in the cue panel, and read where it stands', async () => {
  await addCue(page, 'Heading')
  // A place in the order, not a press of GO: no row with a number, and none to give it.
  await expect(presses(page)).toHaveCount(0)
  // (It arrives under the cue type's own name, until it is given one.)
  await expect(heading(page, 'Heading')).toBeVisible()
  await expect(cueNumber(page)).toHaveValue('')

  // Its name and its note are all a heading has: no sentence, and no other way to fire it.
  await expect(cuePanel(page).locator('.rd-sentence')).toHaveCount(0)
  await expect(cuePanel(page).locator('.rd-adder')).toHaveCount(0)

  await nameCue(page, 'Act Two')
  await cueNote(page).fill('Hold for the bow\nHouse lights are the SM’s')
  await cueNote(page).blur()
  // Read on its row: the name, and the first line of the note after it.
  await expect(heading(page, 'Act Two').locator('h3')).toHaveText('Act TwoHold for the bow')
  await expect(heading(page, 'Act Two').locator('.rd-section-note')).toHaveText('Hold for the bow')
  // The whole of it is a hover away.
  await expect(heading(page, 'Act Two').locator('.rd-section-note')).toHaveAttribute('title', /House lights are the SM’s/)
})

test('GO from a heading fires the first cue under it: the heading holds nothing up', async () => {
  await addCue(page, 'Heading')
  await nameCue(page, 'Preshow')
  await addCue(page, 'Wait')
  // Long enough to be still running when it is read.
  await typeWord(word(sentence(page), '2s'), 30)

  // The hand on the heading: the panel is about the heading, and GO names the cue under it.
  await heading(page, 'Preshow').click()
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'memo')
  await expect(cueName(page)).toHaveValue('Preshow')
  await expect(standby(page)).toHaveText(/^1\s+Wait$/)

  await go(page, 'key')

  // One press, and the wait is running.
  await expectRunning(pressAt(page, 0))
})
