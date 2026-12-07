// Selection behaviour of the running order. Each test launches its own app so it starts
// from an empty show (selection is app state, not per-test state).
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import {
  addCue, cuePanelEmpty, expectRunning, expectSelected, go, pressAt, presses, pressNames, renameField,
  selectedPress, selectPress, sentence, standAtTheEnd, standby, typeWord, waitUntilNothingRuns, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

test('a press on the floor below the cues clears the selection', async () => {
  await addCue(page, 'Wait')
  await expect(selectedPress(page)).toHaveCount(1)

  await standAtTheEnd(page)

  // Nothing is selected: the panel has no cue in it, and GO has nothing under it to fire.
  await expect(selectedPress(page)).toHaveCount(0)
  await expect(cuePanelEmpty(page)).toBeVisible()
  await expect(standby(page)).toHaveText('End of the show')
})

test('Escape stops the show and leaves the selection where it is', async () => {
  await addCue(page, 'Wait')
  const row = pressAt(page, 0)

  // Long enough that nothing but the Escape can have ended it.
  await typeWord(word(sentence(page), '2s'), 30)
  await go(page)
  await expectRunning(row)

  // GO moves the selection on, and there is nothing after this cue: the operator puts
  // their hand back on the row they are watching.
  await selectPress(row)

  // Escape is the show's press.
  await page.locator('.rd-order').press('Escape')

  await waitUntilNothingRuns(page)
  await expectRunning(row, false)
  await expectSelected(row)
})

test('cues created after deselecting a group are top-level', async () => {
  // A new group is selected, so the next cue lands inside it: still one press of GO, which
  // now has a thing to run.
  await addCue(page, 'Group')
  await addCue(page, 'Wait')
  await expect(presses(page)).toHaveCount(1)
  await selectPress(pressAt(page, 0))
  await expect(sentence(page)).toContainText('Run the 1 thing inside')

  // ...until the selection is dropped: the next cue goes to the end of the show, a press of
  // its own, and the group still holds only the one.
  await standAtTheEnd(page)
  await addCue(page, 'Wait')

  expect(await pressNames(page)).toEqual(['Group', 'Wait'])
  await selectPress(pressAt(page, 0))
  await expect(sentence(page)).toContainText('Run the 1 thing inside')
})

test('Escape while renaming cancels the rename and keeps the selection', async () => {
  await addCue(page, 'Wait')
  const row = pressAt(page, 0)
  await row.locator('.rd-title').dblclick()
  await renameField(page).fill('Discard me')
  await renameField(page).press('Escape')

  await expect(renameField(page)).toHaveCount(0)
  await expect(row.locator('.rd-title')).toHaveText('Wait')
  await expectSelected(row)
})
