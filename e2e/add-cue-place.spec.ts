// Where a new cue lands. There is no tray of cue types to drag from: a cue is added from the
// Add menu and goes straight after the cue the hand is on — between two cues, inside the
// group the hand is in — and to the end of the show when the hand is on nothing. From there it
// is dragged like any other press, to the very top of the show too.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addCue, cueNumber, cuePanel, expectSelected, nameCue, openAddMenu, press, pressAt, presses, pressNames, selectPress,
  standAtTheEnd, standby
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

/** Each press by what kind of thing it does, top to bottom. */
async function shape(): Promise<string[]> {
  return presses(page).evaluateAll(rows => rows.map(row => row.querySelector('.rd-thing')?.getAttribute('data-type') ?? ''))
}

test('a cue added with the hand on a cue lands between it and the next, numbered between them, and is the one held', async () => {
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  await selectPress(pressAt(page, 0))

  await addCue(page, 'Fade')

  expect(await shape()).toEqual(['wait', 'fade', 'wait'])
  const fade = pressAt(page, 1)
  await expect(fade).toHaveAttribute('data-number', '1.5')
  await expectSelected(fade)
  // The cue GO fires next is the one just made: it can be tried at once.
  await expect(standby(page)).toHaveText(/^1\.5\s+Fade$/)
})

test('with the hand on nothing a new cue goes to the end of the show', async () => {
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  await selectPress(pressAt(page, 0))
  await standAtTheEnd(page)

  await addCue(page, 'Stop')

  expect(await shape()).toEqual(['wait', 'wait', 'stop'])
  await expect(pressAt(page, 2)).toHaveAttribute('data-number', '3')
})

test('a new cue is put in front of the whole show by dragging it onto the first row', async () => {
  await addCue(page, 'Wait')
  await addCue(page, 'Stop')
  expect(await shape()).toEqual(['wait', 'stop'])

  await pressAt(page, 1).locator('.rd-title').dragTo(pressAt(page, 0))

  await expect.poll(shape).toEqual(['stop', 'wait'])
  // The line that showed where it would land is gone once it has.
  await expect(page.locator('[data-press][data-drop="true"], .rd-order-end[data-drop="true"]')).toHaveCount(0)
})

test('a cue added with the hand on a thing inside a group lands in the group, straight after that thing', async () => {
  await addCue(page, 'Group')
  for (const name of ['First', 'Last']) {
    await addCue(page, 'Wait')
    await nameCue(page, name)
  }
  await selectPress(press(page, 'Group'))
  await cuePanel(page).locator('.rd-para-name', { hasText: 'First' }).click()
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'wait')

  await addCue(page, 'Fade')

  // Still one press: the fade is the group's, between the two waits.
  expect(await pressNames(page)).toEqual(['Group'])
  await expect(cueNumber(page)).toHaveValue('2.5')
  await selectPress(press(page, 'Group'))
  await expect(cuePanel(page).locator('.rd-para-name')).toHaveText(['First', 'Fade', 'Last'])
})

test('the Add menu put away without choosing adds nothing', async () => {
  await addCue(page, 'Wait')
  const menu = await openAddMenu(page)
  await page.locator('.rd-order-count').click()

  await expect(menu).toHaveCount(0)
  expect(await shape()).toEqual(['wait'])
  await expectSelected(pressAt(page, 0))
})
