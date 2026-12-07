// The wall of buttons (F6): the list as a button for each cue, played in whatever order the
// scene asks for them. A press or a number key plays a button's cue wherever the show is
// standing, each button stops its own, and F6 or View → Wall of buttons turns the wall back into the
// running order it was. What a list is belongs to the show, so undo puts it back and the
// Show room cannot change it.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addCue, chooseRoom, cuePanel, expectRoom, expectRunning, expectSelected, listPanel, lists, openList, pressAt,
  presses, selectPress, sentence, setGuardWindow, transport, typeWord, undo, wall, wallButtons, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

const button = (index: number) => wallButtons(page).nth(index)

/** Three waits, each far longer than a test gives it, so "still playing" is never a race with its end. */
async function threeLongWaits(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await addCue(page, 'Wait')
    await typeWord(word(sentence(page), '2s'), 30)
  }
}

test('F6 turns the list into buttons; a press and a number key each play their own cue', async () => {
  await threeLongWaits()
  // A key that follows a press within the firing window would be dropped as a bounce.
  await setGuardWindow(page, 0)
  await selectPress(pressAt(page, 0))

  await page.keyboard.press('F6')
  await expect(wall(page)).toBeVisible()
  await expect(wallButtons(page)).toHaveCount(3)
  await expect(page.locator('.rd-ls-count')).toHaveText('3 buttons')
  // The rows are gone with the running order, and the list now says what it is by its name.
  await expect(presses(page)).toHaveCount(0)
  await expect(lists(page)).toHaveCount(1)

  // A press plays that button and no other, wherever the show was standing (on the first).
  await button(2).click()
  await expect(button(2)).toHaveAttribute('data-state', 'playing')
  await expect(button(0)).toHaveAttribute('data-state', 'idle')
  await expect(button(1)).toHaveAttribute('data-state', 'idle')
  // The button just played is the one the cue panel is about.
  await expect(button(2)).toHaveAttribute('data-sel', 'true')
  await expect(button(2).locator('.rd-ls-tile-time')).toHaveText(/^−0:(30|2\d)$/)

  // The number keys are the first ten buttons, by their place.
  await page.keyboard.press('1')
  await expect(button(0)).toHaveAttribute('data-state', 'playing')
  await expect(button(1)).toHaveAttribute('data-state', 'idle')
  await expect(transport(page)).toHaveAttribute('data-running', '2')

  // Each button stops its own cue and leaves the rest playing.
  await button(2).getByRole('button', { name: 'Stop Wait' }).click()
  await expect(button(2)).toHaveAttribute('data-state', 'idle')
  await expect(button(0)).toHaveAttribute('data-state', 'playing')

  // F6 again is the running order, with the show still going.
  await page.keyboard.press('F6')
  await expect(wall(page)).toHaveCount(0)
  await expect(presses(page)).toHaveCount(3)
  await expectRunning(pressAt(page, 0))
  await expectRunning(pressAt(page, 2), false)
})

test('the pencil chooses a button without playing it, and its cue is changed in the cue panel', async () => {
  await threeLongWaits()
  await page.keyboard.press('F6')
  await expect(wallButtons(page)).toHaveCount(3)

  await button(1).getByRole('button', { name: 'Change Wait' }).click()
  await expect(button(1)).toHaveAttribute('data-sel', 'true')
  await expect(button(1)).toHaveAttribute('data-state', 'idle')
  await expect(transport(page)).toHaveAttribute('data-running', '0')

  await expect(cuePanel(page)).toHaveAttribute('data-type', 'wait')
  await typeWord(word(sentence(page), '30s'), 45)
  await expect(button(1).locator('.rd-ls-tile-time')).toHaveText('45s')
  await expect(button(0).locator('.rd-ls-tile-time')).toHaveText('30s')
})

test('View → Wall of buttons in the application menu does the same, and the list’s own sentence says it', async () => {
  await addCue(page, 'Wait')
  await app.evaluate(({ Menu, BrowserWindow }) => {
    Menu.getApplicationMenu()
      ?.getMenuItemById('view-cart')
      ?.click(undefined, BrowserWindow.getAllWindows()[0])
  })
  await expect(wall(page)).toBeVisible()
  await expect(wallButtons(page)).toHaveCount(1)

  // What the list is, where an operator reads it: its name opens onto one sentence.
  await openList(page, 'Main list')
  await expect(listPanel(page).locator('.rd-ls-say')).toHaveText('This list is a wall of buttons.')
  await page.keyboard.press('Escape')
  await expect(listPanel(page)).toHaveCount(0)

  await page.keyboard.press('F6')
  await expect(wall(page)).toHaveCount(0)
  await expect(presses(page)).toHaveCount(1)
  // One plain list again: there is no row of lists to read.
  await expect(lists(page)).toHaveCount(0)
})

test('a wall is part of the show: undo turns it back, and the Show room plays it and cannot change it', async () => {
  await threeLongWaits()
  await page.keyboard.press('F6')
  await expect(wall(page)).toBeVisible()
  await undo(page)
  await expect(wall(page)).toHaveCount(0)
  await expect(presses(page)).toHaveCount(3)
  await expectSelected(pressAt(page, 2))

  await page.keyboard.press('F6')
  await expect(wall(page)).toBeVisible()
  await chooseRoom(page, 'Show')
  await expect(wallButtons(page)).toHaveCount(3)
  // Running the show, F6 leaves the list what it was made, and a button has no pencil.
  await page.keyboard.press('F6')
  await expectRoom(page, 'Show')
  await expect(wall(page)).toBeVisible()
  await expect(button(0).getByRole('button', { name: 'Change Wait' })).toHaveCount(0)
  await expect(page.locator('.rd-ls-add')).toHaveCount(0)

  await button(1).click()
  await expect(button(1)).toHaveAttribute('data-state', 'playing')
  await expect(button(0)).toHaveAttribute('data-state', 'idle')
})
