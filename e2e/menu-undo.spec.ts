// Undo and redo driven from the native Edit menu. A programmatic click has no focused
// window, so the menu falls back to the first open window (which the test supplies). The two
// buttons on the bar are the same undo, and say whether there is anything to take back.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import { addCue, addSound, cuePanel, pressAt, pressNames, presses, sentence, transport } from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

async function clickMenu(id: 'edit-undo' | 'edit-redo'): Promise<void> {
  await app.evaluate(({ Menu, BrowserWindow }, item) => {
    Menu.getApplicationMenu()
      ?.getMenuItemById(item)
      ?.click(undefined, BrowserWindow.getAllWindows()[0])
  }, id)
}

test('Edit menu exposes Undo and Redo with their accelerators', async () => {
  const menu = await app.evaluate(({ Menu }) => {
    const edit = Menu.getApplicationMenu()?.items.find(item => item.label === 'Edit')
    return {
      menuLabels: Menu.getApplicationMenu()?.items.map(item => item.label) ?? [],
      items: edit?.submenu?.items.map(item => ({
        id: item.id,
        label: item.label,
        accelerator: item.accelerator
      })) ?? []
    }
  })

  expect(menu.menuLabels).toContain('Edit')

  const undo = menu.items.find(item => item.id === 'edit-undo')
  const redo = menu.items.find(item => item.id === 'edit-redo')
  expect(undo?.label).toBe('Undo')
  expect(undo?.accelerator).toBe('CmdOrCtrl+Z')
  expect(redo?.label).toBe('Redo')
  expect(redo?.accelerator).toBe('Shift+CmdOrCtrl+Z')
})

test('Edit menu undo removes one cue and redo restores it, and the bar’s buttons follow', async () => {
  // The window answers once it has drawn.
  await expect(transport(page)).toBeVisible()
  const undo = page.getByRole('button', { name: 'Undo', exact: true })
  const redo = page.getByRole('button', { name: 'Redo', exact: true })
  // A new show has nothing to take back.
  await expect(undo).toBeDisabled()
  await expect(redo).toBeDisabled()

  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  await expect(presses(page)).toHaveCount(2)
  await expect(undo).toBeEnabled()

  await clickMenu('edit-undo')
  await expect(presses(page)).toHaveCount(1)
  await expect(redo).toBeEnabled()

  await clickMenu('edit-redo')
  await expect(presses(page)).toHaveCount(2)
  await expect(redo).toBeDisabled()

  // The button on the bar is the same undo as the menu's.
  await undo.click()
  await expect(presses(page)).toHaveCount(1)
  await clickMenu('edit-redo')
  await expect(presses(page)).toHaveCount(2)
})

test('a fade added from a selected sound is one edit: one undo takes the whole cue away', async () => {
  await addSound(app, page, path.resolve('resources/demo/doorbell.flac'))
  await expect(presses(page)).toHaveCount(1)
  await addCue(page, 'Fade')
  // Born named for the sound it was made from, and aimed at it.
  expect(await pressNames(page)).toEqual(['doorbell', 'Fade doorbell'])
  await expect(sentence(page)).toContainText('doorbell')

  // Naming and aiming it used to be a second edit, so the first undo only un-named the
  // fade and left it in the list.
  await clickMenu('edit-undo')
  expect(await pressNames(page)).toEqual(['doorbell'])
  await expect(pressAt(page, 0)).toBeVisible()

  // And one redo brings it back whole: named, and still aimed at the sound.
  await clickMenu('edit-redo')
  expect(await pressNames(page)).toEqual(['doorbell', 'Fade doorbell'])
  await pressAt(page, 1).locator('.rd-num').click()
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'fade')
  await expect(sentence(page)).toContainText('doorbell')
})
