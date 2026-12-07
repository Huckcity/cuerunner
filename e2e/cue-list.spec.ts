// The running order and the cue panel beside it: a cue added from the Add menu is a press in
// the order and the one the panel is showing, a click on a press selects it, and a double
// click on its name renames it where it stands.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import {
  addCue, cueName, cuePanel, expectSelected, pressAt, presses, renameField, selectedPress, selectPress, sentence
} from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
})

test.afterAll(async () => {
  await closeApp(app)
})

test('adds a Wait cue from the Add menu', async () => {
  await addCue(page, 'Wait')
  await expect(presses(page)).toHaveCount(1)
})

test('new cue is auto-selected', async () => {
  await expect(selectedPress(page)).toHaveCount(1)
})

test('the cue panel says what the selected cue is and does', async () => {
  // The panel is the cue: its name where it can be typed over, and what it does as a sentence.
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'wait')
  await expect(cueName(page)).toHaveValue('Wait')
  await expect(sentence(page)).toHaveText('Wait 2s. Then wait for GO.')
})

test('adds a second Wait cue', async () => {
  await addCue(page, 'Wait')
  await expect(presses(page)).toHaveCount(2)
})

test('clicking the first cue selects it', async () => {
  await selectPress(pressAt(page, 0))
  await expectSelected(pressAt(page, 0))
  await expectSelected(pressAt(page, 1), false)
})

test('double-clicking the name opens it to be typed over, where it stands', async () => {
  const first = pressAt(page, 0)
  await first.locator('.rd-title').dblclick()
  // The field is in the row, holds the name it replaces and already has the cursor.
  await expect(first.locator(renameField(page))).toBeFocused()
  await expect(renameField(page)).toHaveValue('Wait')
  await renameField(page).press('Escape')
  await expect(renameField(page)).toHaveCount(0)
})

test('confirms the new name with Enter', async () => {
  const first = pressAt(page, 0)
  await first.locator('.rd-title').dblclick()
  await renameField(page).fill('Intro Pause')
  await renameField(page).press('Enter')
  await expect(first.locator('.rd-title')).toHaveText('Intro Pause')
  // One name in two places: the panel reads the same as the row.
  await expect(cueName(page)).toHaveValue('Intro Pause')
  await expect(pressAt(page, 1).locator('.rd-title')).toHaveText('Wait')
})
