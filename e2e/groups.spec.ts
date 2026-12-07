// A group in the running order: one press of GO, whatever is inside it. There is nothing to
// fold or unfold: the group is one row, and what is inside it is laid out in that row while
// the group is the press the hand is on, and read in the cue panel under the group's sentence.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import {
  addCue, cueName, cuePanel, expectSelected, nameCue, press, pressAt, presses, pressNames, runningOrder, selectedPress,
  selectPress, sentence, standAtTheEnd, timeline, timelineRows, undo
} from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
})

test.afterAll(async () => {
  await closeApp(app)
})

/** The things inside the selected group, by name, as the cue panel lists them under its sentence. */
const inside = () => cuePanel(page).locator('.rd-para-name')

test('creates a Group cue from the Add menu', async () => {
  await addCue(page, 'Group')
  await expect(presses(page)).toHaveCount(1)
  // It says what it is, and that there is nothing in it yet.
  await expect(sentence(page)).toHaveText(/^Run the things inside one after another\. Then wait for GO\./)
  await expect(pressAt(page, 0).locator('.rd-thing-words')).toHaveText('empty')
})

test('group is auto-selected after creation', async () => {
  await expect(selectedPress(page)).toHaveCount(1)
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'group')
})

test('adding a Wait while the group is selected puts it inside the group', async () => {
  await addCue(page, 'Wait')
  await nameCue(page, 'First')

  // Still one press of GO: the wait is something the group runs, not a row of its own.
  await expect(presses(page)).toHaveCount(1)
  await selectPress(pressAt(page, 0))
  await expect(sentence(page)).toContainText('Run the 1 thing inside')
  await expect(inside()).toHaveText(['First'])
})

test('a group with several things inside lays them out in its row while the hand is on it, and folds away when it is not', async () => {
  // Added with the hand on the group, so it lands inside as well.
  await addCue(page, 'Wait')
  await nameCue(page, 'Second')
  await standAtTheEnd(page)
  await addCue(page, 'Wait')
  await nameCue(page, 'After')
  expect(await pressNames(page)).toEqual(['Group', 'After'])

  // The hand is on the wait after it: the group is one line, a mark for each thing inside.
  const group = press(page, 'Group')
  await expect(group).toHaveAttribute('data-open', 'false')
  await expect(timeline(group)).toHaveCount(0)
  await expect(group.locator('.rd-strip-marks > span')).toHaveCount(2)

  // On the group, its things are set out by name, each on the group's own clock.
  await selectPress(group)
  await expect(group).toHaveAttribute('data-open', 'true')
  await expect(timelineRows(group).locator('.rd-tl-name')).toHaveText(['First', 'Second'])

  await selectPress(press(page, 'After'))
  await expect(group).toHaveAttribute('data-open', 'false')
})

test('a press on a thing inside the group puts the hand on that thing, and the group stays the selected press', async () => {
  const group = press(page, 'Group')
  await selectPress(group)
  await timelineRows(group).nth(1).locator('.rd-tl-name').click()

  await expect(cueName(page)).toHaveValue('Second')
  await expect(timelineRows(group).nth(1)).toHaveAttribute('data-sel', 'true')
  await expectSelected(group)
  // Inside a group a cue is run by the group: its sentence has no "then".
  await expect(sentence(page)).toHaveText('Wait 2s.')
})

test('deleting the selected thing takes it out of the group', async () => {
  // The hand is on Second, inside the group.
  await runningOrder(page).press('Control+Backspace')

  await expect(presses(page)).toHaveCount(2)
  await selectPress(press(page, 'Group'))
  await expect(inside()).toHaveText(['First'])
})

test('a group inside a group is still one press, with everything inside it set out together', async () => {
  // A group added with the hand on the group goes inside it, and so does what is added to that.
  await selectPress(press(page, 'Group'))
  await addCue(page, 'Group')
  await nameCue(page, 'Inner')
  await addCue(page, 'Wait')
  await nameCue(page, 'Deep')
  expect(await pressNames(page)).toEqual(['Group', 'After'])

  const group = press(page, 'Group')
  await selectPress(group)
  // The outer group counts what is directly inside it; its row sets out every thing that will run.
  await expect(sentence(page)).toContainText('Run the 2 things inside')
  await expect(timelineRows(group).locator('.rd-tl-name')).toHaveText(['First', 'Deep'])
})

test('deleting the group removes everything inside it too, and one undo brings it all back', async () => {
  await selectPress(press(page, 'Group'))
  await runningOrder(page).press('Meta+Backspace')
  expect(await pressNames(page)).toEqual(['After'])

  await undo(page)
  await expect.poll(() => pressNames(page)).toEqual(['Group', 'After'])
  await selectPress(press(page, 'Group'))
  await expect(timelineRows(press(page, 'Group')).locator('.rd-tl-name')).toHaveText(['First', 'Deep'])
})
