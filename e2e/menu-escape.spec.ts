/**
 * Escape closes what is open, and nothing else.
 *
 * Escape is Stop, anywhere but a text field. A menu is not a text field, and an operator
 * backing out of one with the key every menu closes on must not stop the show behind it. Each
 * thing in this window that opens over the show is on trial: the file menu behind the mark,
 * the Add menu and its More, a list opened by its name and the question it asks before it is
 * deleted, and a button on the wall while it waits for its key. Each takes the press for
 * itself. GO is deliberately not on trial here: `go-press.spec.ts`.
 */
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addCue, addList, expectRunning, go, goToList, listPanel, openAddMenu, openFileMenu, openList, pressAt,
  selectPress, sentence, transport, typeWord, wall, wallButtons, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
  // A cue that is still running whenever something is closed: far longer than this file takes.
  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), '2s'), 120)
  await selectPress(pressAt(page, 0))
  await go(page)
  await expectRunning(pressAt(page, 0))
})

test.afterAll(async () => {
  await closeApp(app)
})

/** The show behind whatever was closed is still going. */
async function expectStillRunning(): Promise<void> {
  await expect(transport(page)).toHaveAttribute('data-running', '1')
}

test('Escape closes the file menu and leaves the show running', async () => {
  const menu = await openFileMenu(page)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expectStillRunning()
})

test('Escape closes the Add menu and leaves the show running', async () => {
  const menu = await openAddMenu(page)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expectStillRunning()
})

test('Escape closes the Add menu with its More laid out, all of it at once', async () => {
  const menu = await openAddMenu(page)
  await menu.getByRole('button', { name: 'More', exact: true }).click()
  await expect(menu.getByRole('button', { name: 'Web request', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expectStillRunning()
})

test('Escape closes an open list, then the question it asks before it is deleted, one press each', async () => {
  await addList(page, 'Effects')
  await addCue(page, 'Wait')
  await expectStillRunning()

  await openList(page, 'Effects')
  await page.keyboard.press('Escape')
  await expect(listPanel(page)).toHaveCount(0)
  await expectStillRunning()

  // The question is put down first and the list stays open; a second press closes the list.
  await openList(page, 'Effects')
  await listPanel(page).getByRole('button', { name: 'Delete this list' }).click()
  const asks = page.getByRole('alertdialog', { name: 'Delete this list' })
  await expect(asks).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(asks).toHaveCount(0)
  await expect(listPanel(page)).toBeVisible()
  await expectStillRunning()
  await page.keyboard.press('Escape')
  await expect(listPanel(page)).toHaveCount(0)
  await expectStillRunning()
  // Nothing was deleted on the way.
  await expect(page.getByRole('tablist', { name: 'Lists' }).getByRole('tab')).toHaveCount(2)
})

test('Escape lets go of a wall button that is waiting for its key, and leaves its key as it was', async () => {
  await goToList(page, 'Effects')
  await page.keyboard.press('F6')
  await expect(wall(page)).toBeVisible()
  const cap = wallButtons(page).first().locator('.rd-ls-cap')
  await cap.click()
  await expect(cap).toHaveText('Press a key')

  await page.keyboard.press('Escape')
  await expect(cap).toHaveText('1')
  await expectStillRunning()
  await page.keyboard.press('F6')
  await expect(wall(page)).toHaveCount(0)
})

test('with nothing open, Escape is Stop again', async () => {
  // Stop is the list in front's, so the list with the running cue is brought to the front.
  await goToList(page, 'Main list')
  await expectRunning(pressAt(page, 0))
  await page.keyboard.press('Escape')
  await expectRunning(pressAt(page, 0), false)
  await expect(transport(page)).toHaveAttribute('data-running', '0')
})
