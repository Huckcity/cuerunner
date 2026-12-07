// Several cues held at once on the running order (ROADMAP R4).
//
// Shift takes the run between two rows, Ctrl/Cmd takes one row in or out of the set, Shift
// and an arrow reach one row further, and the cue panel then speaks of the set as one thing:
// a swatch writes its colour across the whole set as a single edit that one undo takes back,
// the eye skips them all tonight, Delete takes them all, and a drag of one carries the rest.
//
// The set is a way to edit, not a second transport: GO still fires the one cue the
// operator's hand is on.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addCue, cuePanel, expectDisarmed, expectRunning, expectSelected, go, holdPresses, pressAt, presses, pressNumbered,
  pressNumbers, runningOrder, selectedPress, selectPress, several, standby, stopEverything, undo
} from './window'

let app: ElectronApplication
let page: Page

/** `--cue-color-blue`, as the browser computes it. */
const BLUE = 'rgb(61, 143, 224)'
/** No colour at all: the tab beside the number is not drawn. */
const NONE = 'rgba(0, 0, 0, 0)'

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
  for (let cue = 0; cue < 4; cue++) await addCue(page, 'Wait')
})

test.afterAll(async () => {
  await closeApp(app)
})

function row(index: number): Locator {
  return pressAt(page, index)
}

/** Ctrl (Cmd on a Mac) and a click: the row comes into the set, or goes out of it. */
async function ctrlClick(target: Locator): Promise<void> {
  await target.locator('.rd-num').click({ modifiers: ['ControlOrMeta'] })
}

/** The colour of the tab drawn beside a row's number. */
function tab(target: Locator): Promise<string> {
  return target.locator('.rd-num').evaluate(number => getComputedStyle(number, '::before').backgroundColor)
}

test('shift-click takes the run of rows between the two clicks', async () => {
  await holdPresses(row(0), row(2))

  await expectSelected(row(0))
  await expectSelected(row(1))
  await expectSelected(row(2))
  await expectSelected(row(3), false)
  // The panel speaks of the three together, and no one of them lies open in the order.
  await expect(several(page).locator('.rd-cue-count')).toHaveText('3 cues')
  await expect(page.locator('[data-press][data-open="true"]')).toHaveCount(0)
})

test('cmd-click takes one row in, and out, of the set', async () => {
  await selectPress(row(0))
  await ctrlClick(row(2))

  await expectSelected(row(0))
  await expectSelected(row(1), false)
  await expectSelected(row(2))
  await expect(several(page).locator('.rd-cue-count')).toHaveText('2 cues')

  // The same press again takes it back out, and one cue held is the cue panel as it always is.
  await ctrlClick(row(2))
  await expectSelected(row(0))
  await expectSelected(row(2), false)
  await expect(several(page)).toHaveCount(0)
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'wait')
})

test('Shift and an arrow key take the next row into the set', async () => {
  await selectPress(row(1))
  await runningOrder(page).press('Shift+ArrowDown')
  await runningOrder(page).press('Shift+ArrowDown')

  await expect(selectedPress(page)).toHaveCount(3)
  await expectSelected(row(0), false)
  await expectSelected(row(3))
  // Back up one: the run is from where the hand started to where it is now.
  await runningOrder(page).press('Shift+ArrowUp')
  await expect(selectedPress(page)).toHaveCount(2)
  await expectSelected(row(3), false)

  // An arrow alone is one row again.
  await runningOrder(page).press('ArrowUp')
  await expect(selectedPress(page)).toHaveCount(1)
})

test('one swatch colours the whole selection, and one undo takes it back', async () => {
  await holdPresses(row(0), row(2))

  // The set has no colour of its own yet; the press writes to all three.
  await several(page).getByRole('group', { name: 'Colour' }).getByTitle('blue').click()
  for (const index of [0, 1, 2]) await expect.poll(() => tab(row(index))).toBe(BLUE)
  expect(await tab(row(3))).toBe(NONE)

  // One edit, one undo: the three go back together.
  await undo(page)
  for (const index of [0, 1, 2]) await expect.poll(() => tab(row(index))).toBe(NONE)
})

test('the eye skips the whole set tonight, and Ctrl+Shift+A puts it back', async () => {
  await holdPresses(row(0), row(2))

  await several(page).getByRole('button', { name: 'Skip these tonight' }).click()
  for (const index of [0, 1, 2]) await expectDisarmed(row(index))
  await expectDisarmed(row(3), false)

  // The key is the same switch, for a hand that is not on the mouse.
  await runningOrder(page).press('Control+Shift+a')
  for (const index of [0, 1, 2]) await expectDisarmed(row(index), false)
})

test('GO fires the cue the hand is on, and the set is not a second transport', async () => {
  await stopEverything(page)
  await holdPresses(row(0), row(2))
  // GO names the one it will fire: the row pressed last.
  await expect(standby(page)).toHaveText(/^3\s+Wait$/)
  await go(page, 'key')

  // The cue that was clicked last fires; the two behind it do not.
  await expectRunning(row(2))
  await expectRunning(row(0), false)
  await expectRunning(row(1), false)

  // And the advance is a selection of its own: the set is gone, and the hand is on the next cue.
  await expect(several(page)).toHaveCount(0)
  await expect(selectedPress(page)).toHaveCount(1)
  await expectSelected(row(3))
  await stopEverything(page)
})

test('Delete takes the whole set, and one undo puts it back', async () => {
  await holdPresses(row(0), row(2))

  await runningOrder(page).press('Delete')
  await expect(presses(page)).toHaveCount(1)
  expect(await pressNumbers(page)).toEqual(['4'])

  await undo(page)
  await expect(presses(page)).toHaveCount(4)
  expect(await pressNumbers(page)).toEqual(['1', '2', '3', '4'])
})

test('dragging one of the held rows moves them all, in the order they stood in', async () => {
  await holdPresses(pressNumbered(page, '3'), pressNumbered(page, '4'))

  // Picked up by the second of the two and let go on the first row of the show.
  await pressNumbered(page, '4').locator('.rd-title').dragTo(pressNumbered(page, '1'))

  await expect.poll(() => pressNumbers(page)).toEqual(['3', '4', '1', '2'])
  await expect(several(page).locator('.rd-cue-count')).toHaveText('2 cues')

  // The drag was one thing the hand did, so one undo puts both back: an undo for each cue
  // would stop half way, at an order nobody made.
  await undo(page)
  await expect.poll(() => pressNumbers(page)).toEqual(['1', '2', '3', '4'])
})
