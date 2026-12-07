// One File menu. The application menu (a bar in the window on Windows and Linux) and the menu
// behind the mark draw the same items from one definition, and either one runs them.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import { openFileMenu, press, showName, transport } from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

const mac = process.platform === 'darwin'

async function menu(): Promise<{ top: string[]; file: string[]; words: Record<string, string> }> {
  return app.evaluate(({ Menu }) => {
    const items = Menu.getApplicationMenu()?.items ?? []
    const file = items.find(item => item.label === 'File')
    const entries = file?.submenu?.items.filter(item => item.type !== 'separator') ?? []
    return {
      top: items.map(item => item.label),
      // What each item does, and what it is called: the two menus share both.
      file: entries.map(item => item.id ?? item.label),
      words: Object.fromEntries(entries.map(item => [item.id ?? item.label, item.label]))
    }
  })
}

test('the menu bar is the conventional one for this platform, with no second Cuerunner', async () => {
  const { top } = await menu()
  expect(top).toEqual(mac ? ['Cuerunner', 'File', 'Edit', 'View', 'Playback'] : ['File', 'Edit', 'View', 'Playback', 'Help'])
})

test('the menu behind the mark and the File menu offer the same things, in the same order and the same words', async () => {
  const { file, words } = await menu()

  const drawn = await (await openFileMenu(page)).locator('button[data-action]')
    .evaluateAll(items => items.map(item => [`file-${item.getAttribute('data-action')}`, item.querySelector('span')?.textContent ?? '']))
  const inWindow = drawn.map(([id]) => id)

  // The window leaves out what its rail already holds: Settings is the gear at the rail's
  // foot and the show's own setup is the Mics and Packs pages. Exit is the menu bar's own.
  const shared = file.filter(id => id !== 'file-settings' && id !== 'file-show-settings' && id !== 'Exit')
  expect(inWindow).toEqual(shared)
  expect(inWindow).toContain('file-open-demo')
  // One name for each thing, whichever menu it is read in.
  expect(Object.fromEntries(drawn)).toEqual(Object.fromEntries(shared.map(id => [id, words[id]])))
  expect(words['file-export-bundle']).toBe('Pack the show to hand over…')
  // The two the window leaves out say where they go, and the View menu names the window's own things.
  expect([words['file-show-settings'], words['file-settings']]).toEqual(['The Mics page', mac ? undefined : 'The Settings page'])
  const view = await app.evaluate(({ Menu }) => ['view-show-mode', 'view-cart'].map(id => Menu.getApplicationMenu()?.getMenuItemById(id)?.label))
  expect(view).toEqual(['The Show room', 'Wall of buttons'])
})

test('the File menu opens the demo as the menu behind the mark does', async () => {
  // The window answers once it has drawn, so a click the moment the process is up can
  // arrive with nobody listening.
  await expect(transport(page)).toBeVisible()
  // Clicked the way the menu-undo spec clicks: with the window the menu belongs to.
  await app.evaluate(({ Menu, BrowserWindow }) => {
    Menu.getApplicationMenu()
      ?.getMenuItemById('file-open-demo')
      ?.click(undefined, BrowserWindow.getAllWindows()[0])
  })
  await expect(press(page, 'House music')).toBeVisible()
  await expect(showName(page)).toHaveText('Demo Show')
})
