// The session log on disk: what the Activity page's log says is also written to a file in the
// app's logs folder, which outlives the window, and the folder is one press away.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import { addCue, go, openActivity, openFileMenu, sentence, typeWord, word } from './window'

let app: ElectronApplication
let page: Page
let userDataDir: string

test.beforeEach(async () => {
  ;({ app, page, userDataDir } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

function logText(): string {
  // Inside the user-data folder on Windows and Linux; a Mac keeps it in ~/Library/Logs.
  const file = path.join(userDataDir, 'logs', 'cuerunner.log')
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : ''
}

test('a cue’s run is written to the log file, stamped, under the cue it is about', async () => {
  test.skip(process.platform === 'darwin', 'the logs folder is ~/Library/Logs on a Mac, outside the run’s own folder')
  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), '2s'), 0.3)
  await go(page)

  await expect.poll(logText).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z INFO \[1 · Wait\] started$/m)
  await expect.poll(logText, { timeout: 8000 }).toMatch(/INFO \[1 · Wait\] completed in \d+ms/)
})

/** Records where the app asks the system to open a folder, in place of opening a file manager on the desk. */
async function recordOpenedFolders(): Promise<void> {
  await app.evaluate(({ shell }) => {
    const opened: string[] = []
    ;(globalThis as Record<string, unknown>).__openedFolders = opened
    shell.openPath = async (target: string) => { opened.push(target); return '' }
  })
}

function openedFolders(): Promise<string[]> {
  return app.evaluate(() => ((globalThis as Record<string, unknown>).__openedFolders as string[] | undefined) ?? [])
}

test('the File menu, the menu behind the mark and the Activity page all open the folder the log is in', async () => {
  const items = await app.evaluate(({ Menu }) => {
    const file = Menu.getApplicationMenu()?.items.find(item => item.label === 'File')
    return file?.submenu?.items.map(item => item.label) ?? []
  })
  expect(items).toContain('Open the logs folder')

  await recordOpenedFolders()
  const menu = await openFileMenu(page)
  await expect(menu.locator('[data-action="open-logs"]')).toHaveText('Open the logs folder')
  await menu.locator('[data-action="open-logs"]').click()
  await expect.poll(openedFolders).toHaveLength(1)

  await openActivity(page)
  await page.getByRole('button', { name: /^Open the log folder/ }).click()
  await expect.poll(openedFolders).toHaveLength(2)

  // Both presses open the same folder, and it is the one the log file is written in.
  const [fromMenu, fromActivity] = await openedFolders()
  expect(fromActivity).toBe(fromMenu)
  // (A Mac keeps it in ~/Library/Logs, outside the run's own folder.)
  if (process.platform !== 'darwin') expect(path.resolve(fromMenu)).toBe(path.resolve(userDataDir, 'logs'))
})
