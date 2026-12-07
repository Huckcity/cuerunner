// The folder a file dialog opens in. Since Electron 43 a dialog given no starting folder opens
// in Downloads and the OS forgets where the operator last was; the app remembers it instead
// (src/main/dialogs.ts). The dialog itself is the OS's and cannot be driven, so it is answered
// in the main process, and what is asserted is the folder the app asked the next one to open in.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import path from 'path'
import os from 'os'
import fs from 'fs'
import { closeApp, launchApp } from './helpers'
import { addCue, chooseWord, goToPage, mainPage, word } from './window'

let app: ElectronApplication
let page: Page
const tempDirs: string[] = []

test.afterEach(async () => {
  await closeApp(app)
})

test.afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true })
})

function scriptIn(folderName: string): string {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-dialogs-')), folderName)
  tempDirs.push(path.dirname(dir))
  fs.mkdirSync(dir)
  const file = path.join(dir, 'act1.txt')
  fs.writeFileSync(file, 'ACT ONE\n\nALDonza enters downstage.\nSANCHO: I am Sancho.\n')
  return file
}

/** Answers every open dialog with `picked`, and keeps the options each was opened with. */
async function answerOpenDialogs(picked: string): Promise<void> {
  await app.evaluate(async ({ dialog }, answer) => {
    const asked: unknown[] = []
    ;(globalThis as { asked?: unknown[] }).asked = asked
    dialog.showOpenDialog = async (...args: unknown[]) => {
      asked.push(args[args.length - 1])
      return { canceled: false, filePaths: [answer] }
    }
  }, picked)
}

async function askedDefaultPaths(): Promise<Array<string | undefined>> {
  return app.evaluate(() =>
    ((globalThis as { asked?: Array<{ defaultPath?: string }> }).asked ?? []).map(options => options.defaultPath)
  )
}

/** Loads the script through the Script page's own Choose the script… / filename menu, as the operator would. */
async function chooseScript(asked: number, replace?: string): Promise<void> {
  if (await mainPage(page).getAttribute('data-view') !== 'script') await goToPage(page, 'Script')
  if (replace !== undefined) {
    await chooseWord(word(page.locator('.rd-sc-head .rd-lead'), replace), 'Choose another…')
  } else {
    await page.locator('.rd-main').getByRole('button', { name: 'Choose the script…', exact: true }).click()
  }
  await expect.poll(async () => (await askedDefaultPaths()).length).toBe(asked)
  await expect(page.locator('.rd-sc-line')).toHaveCount(4)
}

test('a file dialog opens in the folder the last one was answered in, after a restart too', async () => {
  const script = scriptIn('Show Folder')
  let userDataDir: string
  ;({ app, page, userDataDir } = await launchApp())

  await answerOpenDialogs(script)
  await addCue(page, 'Wait')
  await chooseScript(1)
  // The first dialog on a new machine has nothing to remember, so the OS places it.
  expect(await askedDefaultPaths()).toEqual([undefined])

  await chooseScript(2, path.basename(script))
  expect(await askedDefaultPaths()).toEqual([undefined, path.dirname(script)])

  // Written down as the dialog closed: wait on the file, not on the window.
  const remembered = path.join(userDataDir, 'dialog-folder.json')
  await expect.poll(() => fs.existsSync(remembered) && JSON.parse(fs.readFileSync(remembered, 'utf8')).folder).toBe(path.dirname(script))

  await closeApp(app)
  ;({ app, page } = await launchApp({ userDataDir }))
  await answerOpenDialogs(script)
  await addCue(page, 'Wait')
  await chooseScript(1)
  expect(await askedDefaultPaths()).toEqual([path.dirname(script)])
})
