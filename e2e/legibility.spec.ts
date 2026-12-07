// What the window says, and whether it can be read: shortcut labels written for this keyboard,
// one icon column, an empty show that says so where the show will be, and every word and glyph
// on every page readable on the surface behind it, in the light room and the dark ones.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp, unreadableText } from './helpers'
import {
  addCue, chooseRoom, closeSheet, cuePanel, fileMenu, go, goButton, goToPage, openAddMenu, openCheck,
  openFileMenu, openWord, press, presses, pressNumbered, selectPress, sentence, sheet, shell, stopButton, stopEverything,
  transport, waitUntilRunning, word, type PageName
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

const mac = process.platform === 'darwin'

/** The show the app ships with: fifteen presses, sounds that play on, a script, a cast. */
async function openDemo(): Promise<void> {
  await fileMenu(page, 'open-demo')
  await expect(press(page, 'House music')).toBeVisible()
}

test('shortcuts are labelled for the keyboard this machine has', async () => {
  const menu = await openFileMenu(page)
  await expect(menu.locator('button[data-action="save-as"] kbd')).toHaveText(mac ? '⇧⌘S' : 'Ctrl+Shift+S')
  await expect(menu.locator('button[data-action="new"] kbd')).toHaveText(mac ? '⌘N' : 'Ctrl+N')
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)

  // The desk a show is run from names its two keys on the keys themselves.
  await addCue(page, 'Wait')
  await chooseRoom(page, 'Rehearse')
  await expect(goButton(page).locator('kbd')).toHaveText('Space')
  await expect(stopButton(page).locator('kbd')).toHaveText('Esc')
})

test('everything a press does keeps its icon in one column', async () => {
  await openDemo()
  // Each press says what it does on lines of its own; the icon that starts a line is in the
  // same place on every row, so the eye runs down one column to see what kind of show this is.
  const lefts = await presses(page).locator('.rd-thing:not(.rd-strip) > .rd-thing-icon').evaluateAll(icons =>
    icons.map(icon => Math.round(icon.getBoundingClientRect().left)))
  expect(lefts.length).toBeGreaterThan(10)
  expect([...new Set(lefts)]).toHaveLength(1)
})

test('a mic scene has a drawing of its own, and so has a group', async () => {
  await addCue(page, 'Mic scene')
  await addCue(page, 'Wait')
  const scene = presses(page).first().locator('.cue-icon').first()
  const wait = presses(page).nth(1).locator('.cue-icon').first()
  await expect(scene).toHaveAttribute('data-type', 'scene')
  await expect(wait).toHaveAttribute('data-type', 'wait')
  expect(await scene.innerHTML()).not.toBe(await wait.innerHTML())
  // The panel's head draws the same one, so a cue is the same picture wherever it is met.
  await selectPress(presses(page).first())
  expect(await cuePanel(page).locator('.rd-cue-head .cue-icon').innerHTML()).toBe(await scene.innerHTML())
})

test('an empty show says what to do in the middle of where the show will be', async () => {
  const order = await page.locator('.rd-order').boundingBox()
  const well = await page.getByRole('heading', { name: 'Drop your sound files here' }).boundingBox()
  const middle = order!.y + order!.height / 2
  expect(Math.abs(well!.y + well!.height / 2 - middle)).toBeLessThan(90)
  const centre = order!.x + order!.width / 2
  expect(Math.abs(well!.x + well!.width / 2 - centre)).toBeLessThan(4)
})

// scripts/theme.test.ts holds the tokens to 4.5:1. These hold the window itself to it: a token
// is only readable if the thing that uses it is drawn on a surface the token was measured
// against, and a colour typed by hand, an unexpected parent or a fade is how that stops being so.

/** Reads the window as it stands and keeps what cannot be read, under the name of where it was. */
async function read(where: string, into: string[]): Promise<void> {
  for (const line of await unreadableText(page)) into.push(`${where}: ${line}`)
}

/** Every page of the Build room, the cue panel with a word open, the menus and the two sheets. */
async function readBuild(room: string): Promise<string[]> {
  const bad: string[] = []
  await read(`${room} order`, bad)

  await selectPress(press(page, 'Thunder'))
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'audio')
  await read(`${room} cue`, bad)
  const folded = cuePanel(page).locator('.rd-adder-open')
  if (await folded.count() > 0) {
    await folded.first().click()
    await read(`${room} cue, more open`, bad)
  }
  await openWord(word(sentence(page), '100%'))
  await read(`${room} word`, bad)
  await page.keyboard.press('Escape')

  const add = await openAddMenu(page)
  await read(`${room} add menu`, bad)
  await page.keyboard.press('Escape')
  await expect(add).toHaveCount(0)

  const file = await openFileMenu(page)
  await read(`${room} file menu`, bad)
  await page.keyboard.press('Escape')
  await expect(file).toHaveCount(0)

  for (const name of ['Script', 'Mics', 'Packs', 'Lights', 'Screens', 'Activity', 'Settings'] as PageName[]) {
    await goToPage(page, name)
    await read(`${room} ${name}`, bad)
  }

  const check = await openCheck(page)
  await read(`${room} check`, bad)
  await page.keyboard.press('Escape')
  await expect(check).toHaveCount(0)

  await transport(page).getByTitle(/^Sound/).click()
  await expect(sheet(page)).toBeVisible()
  await read(`${room} sound`, bad)
  await closeSheet(sheet(page))

  await goToPage(page, 'Order')
  return bad
}

test('the light room reads: every page, the cue, its words, the menus and the sheets', async () => {
  await openDemo()
  await expect(shell(page)).toHaveClass(/rd-light/)
  const bad = await readBuild('light')
  expect(bad, bad.join('\n')).toEqual([])
})

test('the Build room reads with the lights down', async () => {
  await openDemo()
  await page.getByTitle('Dark', { exact: true }).click()
  await expect(shell(page)).toHaveClass(/rd-dark/)
  const bad = await readBuild('dark')
  expect(bad, bad.join('\n')).toEqual([])
})

test('Rehearse and Show read, standing by and with a sound running', async () => {
  await openDemo()
  const bad: string[] = []

  await chooseRoom(page, 'Rehearse')
  await expect(shell(page)).toHaveClass(/rd-dark/)
  await read('rehearse', bad)
  await go(page)
  await waitUntilRunning(pressNumbered(page, '1'))
  await expect(page.locator('.rd-snd').first()).toBeVisible()
  await read('rehearse, running', bad)

  await chooseRoom(page, 'Show')
  await read('show, running', bad)
  await stopEverything(page)
  await read('show', bad)

  expect(bad, bad.join('\n')).toEqual([])
})
