// The Show room (F5): the show in large type for running it. The rail, the Add menu and the
// cue panel give way to the presses and what is playing, the transport keeps working, and F5,
// View → The Show room or the Build tab brings the editor back.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addCue, chooseRoom, cuePanel, expectNext, expectRoom, expectRunning, go, pressAt, presses, rail, selectPress
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

test('F5 swaps the editor for the Show room, GO runs the show from it, and F5 swaps back', async () => {
  for (let i = 0; i < 3; i++) await addCue(page, 'Wait')
  await selectPress(pressAt(page, 0))

  await page.keyboard.press('F5')
  await expectRoom(page, 'Show')
  await expect(page.getByRole('tab', { name: 'Show', exact: true })).toHaveAttribute('aria-selected', 'true')
  // Nothing that changes the show is there to be pressed by mistake: no pages to go to, no
  // Add menu, no cue panel.
  await expect(rail(page)).toHaveCount(0)
  await expect(page.locator('.rd-add')).toHaveCount(0)
  await expect(cuePanel(page)).toHaveCount(0)
  await expect(presses(page)).toHaveCount(3)
  await expectNext(pressAt(page, 0))
  await expect(page.locator('.rd-now')).toHaveText('Nothing playing')

  await go(page, 'key')
  await expectRunning(pressAt(page, 0))
  await expectNext(pressAt(page, 1))
  // What is playing is said beside the list, with the time it has left.
  const playing = page.locator('.rd-snd')
  await expect(playing).toHaveCount(1)
  await expect(playing.locator('strong')).toHaveText('Wait')
  await expect(playing.locator('.rd-snd-time')).toHaveText(/^−0:0[0-2]$/)

  await page.keyboard.press('F5')
  await expectRoom(page, 'Build')
  await expect(rail(page)).toBeVisible()
  await expect(page.locator('.rd-add')).toBeVisible()
  // The show went on while the room changed.
  await expectRunning(pressAt(page, 0))
})

test('View → The Show room in the application menu does the same, and the Build tab leaves it', async () => {
  await addCue(page, 'Wait')
  await app.evaluate(({ Menu, BrowserWindow }) => {
    Menu.getApplicationMenu()
      ?.getMenuItemById('view-show-mode')
      ?.click(undefined, BrowserWindow.getAllWindows()[0])
  })
  await expectRoom(page, 'Show')
  await expect(rail(page)).toHaveCount(0)

  await chooseRoom(page, 'Build')
  await expect(rail(page)).toBeVisible()
  await expect(presses(page)).toHaveCount(1)
})
