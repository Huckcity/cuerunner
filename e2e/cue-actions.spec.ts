// What is done to a cue with the hand on it: a copy, a new name, taking it out of tonight's
// show, deleting it. The classic window kept these in a right-click menu on the row; here they
// are the buttons in the cue panel's head, each with a key on the running order, and a name is
// typed over where it stands.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import {
  addCue, cueAction, cueName, expectDisarmed, expectRunning, expectSelected, go, pressAt, presses, pressNumbers,
  renameField, runningOrder, selectPress, sentence, stopEverything, typeWord, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
  // Each file starts with two Wait cues.
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
})

test.afterAll(async () => {
  await closeApp(app)
})

test('Duplicate makes a copy after the original, and the copy is the one held', async () => {
  await selectPress(pressAt(page, 0))
  await cueAction(page, 'Duplicate').click()

  await expect(presses(page)).toHaveCount(3)
  // The copy sits straight after the cue it was made from, with the next free number.
  expect(await pressNumbers(page)).toEqual(['1', '3', '2'])
  await expectSelected(pressAt(page, 1))
})

test('Enter on the running order opens the held cue’s name to be typed over', async () => {
  await selectPress(pressAt(page, 0))
  await runningOrder(page).press('Enter')

  await expect(pressAt(page, 0).locator(renameField(page))).toBeFocused()
  await renameField(page).fill('Curtain up')
  await renameField(page).press('Enter')

  await expect(pressAt(page, 0).locator('.rd-title')).toHaveText('Curtain up')
  await expect(cueName(page)).toHaveValue('Curtain up')
})

test('Escape in the name drops what was typed, and does not stop the show', async () => {
  // Something running, long enough that only a Stop could have ended it.
  await selectPress(pressAt(page, 2))
  await typeWord(word(sentence(page), '2s'), 30)
  await go(page)
  await expectRunning(pressAt(page, 2))

  await selectPress(pressAt(page, 0))
  await runningOrder(page).press('Enter')
  await renameField(page).fill('Thrown away')
  await renameField(page).press('Escape')

  await expect(renameField(page)).toHaveCount(0)
  await expect(pressAt(page, 0).locator('.rd-title')).toHaveText('Curtain up')
  await expectRunning(pressAt(page, 2))
  await stopEverything(page)
})

test('Delete removes the cue', async () => {
  await selectPress(pressAt(page, 1))
  await cueAction(page, 'Delete').click()

  await expect(presses(page)).toHaveCount(2)
  expect(await pressNumbers(page)).toEqual(['1', '2'])
})

test('the eye takes the cue out of tonight’s show and puts it back, and says which it will do', async () => {
  const row = pressAt(page, 0)
  await selectPress(row)
  await expectDisarmed(row, false)

  await cueAction(page, 'Skip this cue tonight').click()
  await expectDisarmed(row)
  // The same button is now the way back, and is named for it.
  await expect(cueAction(page, 'Skip this cue tonight')).toHaveCount(0)
  await cueAction(page, 'Put this cue back in the show').click()
  await expectDisarmed(row, false)
  await expect(cueAction(page, 'Skip this cue tonight')).toBeVisible()
})

test('each of them can be done from the keyboard, with the hand on the running order', async () => {
  // Every one of these is an edit an operator makes mid-run, on a desk that may have no mouse.
  const row = pressAt(page, 0)
  await selectPress(row)

  await runningOrder(page).press('Control+Shift+a')
  await expectDisarmed(row)
  await runningOrder(page).press('Control+Shift+a')
  await expectDisarmed(row, false)

  await runningOrder(page).press('Control+d')
  await expect(presses(page)).toHaveCount(3)
  await expectSelected(pressAt(page, 1))

  await runningOrder(page).press('Delete')
  await expect(presses(page)).toHaveCount(2)

  // The head's buttons are buttons: Tab reaches them and Enter presses the one in focus.
  await selectPress(row)
  await cueAction(page, 'Skip this cue tonight').focus()
  await page.keyboard.press('Enter')
  await expectDisarmed(row)
  await cueAction(page, 'Put this cue back in the show').focus()
  await page.keyboard.press('Enter')
  await expectDisarmed(row, false)
})
