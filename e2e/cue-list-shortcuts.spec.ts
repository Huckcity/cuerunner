// The running order's editing keys on Windows and Linux, where there is no Cmd key.
// The order listens where the focus is, so each test presses its keys on the order itself.
// Undo and redo live in the Edit menu (see menu-undo.spec.ts): Electron handles the
// menu accelerators in the browser process, so a synthesised key press here would
// never reach them.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addCue, cueAction, expectDisarmed, pressAt, presses, pressNumbers, runningOrder, selectedPress,
  selectPress, standby
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

test('Ctrl+D duplicates the selected cue', async () => {
  await addCue(page, 'Wait')
  await expect(presses(page)).toHaveCount(1)

  await runningOrder(page).press('Control+d')

  await expect(presses(page)).toHaveCount(2)
  // The copy is a cue of its own, with the next number, and it is the one now held.
  expect(await pressNumbers(page)).toEqual(['1', '2'])
  await expect(selectedPress(page)).toHaveAttribute('data-number', '2')
})

test('Ctrl+Backspace deletes the selected cue', async () => {
  await addCue(page, 'Wait')
  await expect(presses(page)).toHaveCount(1)

  await runningOrder(page).press('Control+Backspace')

  await expect(presses(page)).toHaveCount(0)
})

// Deleting the cue the operator is standing on used to leave them standing on nothing:
// a second Delete did nothing, and the next GO fired the first cue of the show.
test('Delete leaves the selection on the cue that took the deleted one\'s place', async () => {
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  await selectPress(pressAt(page, 1))
  await expect(selectedPress(page)).toHaveAttribute('data-number', '2')

  await runningOrder(page).press('Delete')
  await expect(presses(page)).toHaveCount(2)
  await expect(selectedPress(page)).toHaveAttribute('data-number', '3')
  // Where GO points is the same cue, said where the operator reads it.
  await expect(standby(page)).toHaveText(/^3\s+Wait$/)

  // So a run of Deletes takes a run of cues.
  await runningOrder(page).press('Delete')
  await expect(presses(page)).toHaveCount(1)
  await expect(selectedPress(page)).toHaveAttribute('data-number', '1')
  await runningOrder(page).press('Delete')
  await expect(presses(page)).toHaveCount(0)
})

test('Ctrl+Shift+A takes the selected cue out of the show and puts it back', async () => {
  // Skipping a cue tonight is the one edit that happens mid-run, so it has to be a key:
  // the operator is watching the stage, not the mouse.
  await addCue(page, 'Wait')
  const row = pressAt(page, 0)
  await expectDisarmed(row, false)

  await runningOrder(page).press('Control+Shift+a')
  await expectDisarmed(row)
  // The eye in the cue panel's head says the same, and offers the way back.
  await expect(cueAction(page, 'Put this cue back in the show')).toBeVisible()

  await runningOrder(page).press('Control+Shift+a')
  await expectDisarmed(row, false)
  await expect(cueAction(page, 'Skip this cue tonight')).toBeVisible()
})
