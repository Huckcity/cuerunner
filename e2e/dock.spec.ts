// The window does not move under the operator.
//
// The classic window kept the cue's details, the timeline and the log in a dock along the
// bottom, and this file held the dock to one height so that walking the list never moved where
// the list ended. This window has no dock: the cue is a panel beside the running order, a press
// opens its timeline inside its own row, and the log is a page. What is held is the same
// promise where it now lives: whatever is selected and whatever page is up, the running order,
// the cue panel and the transport stay where they are, and a window too short for the show
// scrolls the rows inside the list rather than pushing anything off the window.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  cuePanel, fileMenu, goButton, goToPage, heading, press, presses, runningOrder, selectPress, timeline, transport,
  type PageName
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

async function openDemo(): Promise<void> {
  await fileMenu(page, 'open-demo')
  await expect(press(page, 'House music')).toBeVisible()
}

interface Box { left: number; top: number; right: number; bottom: number }

async function boxOf(target: Locator): Promise<Box> {
  const box = await target.boundingBox()
  if (box === null) throw new Error('not on screen')
  return { left: Math.round(box.x), top: Math.round(box.y), right: Math.round(box.x + box.width), bottom: Math.round(box.y + box.height) }
}

/** Where the three things an operator's hands are on sit: the running order, the cue panel, the transport. */
async function layout(): Promise<{ order: Box; panel: Box; transport: Box; go: Box }> {
  return {
    order: await boxOf(runningOrder(page)),
    panel: await boxOf(cuePanel(page)),
    transport: await boxOf(transport(page)),
    go: await boxOf(goButton(page))
  }
}

test('walking the running order changes what the cue panel shows and which press is open, never where anything sits', async () => {
  await openDemo()
  await selectPress(press(page, 'House music'))
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'audio')
  const before = await layout()

  // A press with several things in it opens its timeline inside its own row. The rows under it
  // move down the list; the list itself, the panel and the transport do not move.
  const several = press(page, 'Scene change')
  await selectPress(several)
  await expect(timeline(several)).toBeVisible()
  expect(await layout()).toEqual(before)

  // A heading has no sound to draw and nothing to open.
  await heading(page, 'Act One').click()
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'memo')
  expect(await layout()).toEqual(before)

  // The log is a page. Going to it and coming back puts everything where it was.
  await goToPage(page, 'Activity')
  await goToPage(page, 'Order')
  await selectPress(press(page, 'House music'))
  expect(await layout()).toEqual(before)
})

test('a window too short for the show: the rows scroll inside the list, and the list still ends where it did', async () => {
  await openDemo()
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.setSize(1280, Math.max(620, win.getMinimumSize()[1]))
  })
  await expect.poll(() => page.evaluate(() => window.innerHeight)).toBeLessThan(700)

  await selectPress(presses(page).first())
  const rows = page.locator('.rd-order-rows')
  const before = await layout()
  const scroller = await boxOf(rows)
  // The show is longer than the room it has: the list is the height it was given, not of its rows.
  expect(await rows.evaluate(el => el.scrollHeight > el.clientHeight + 100)).toBe(true)

  // The last press is reached by scrolling the rows, with the list's own box where it was.
  const last = presses(page).last()
  await last.scrollIntoViewIfNeeded()
  await selectPress(last)
  expect(await layout()).toEqual(before)
  expect(await boxOf(rows)).toEqual(scroller)
  const lastBox = await boxOf(last.locator('.rd-num'))
  expect(lastBox.top).toBeGreaterThanOrEqual(scroller.top)
  expect(lastBox.bottom).toBeLessThanOrEqual(scroller.bottom)

  // Nothing is pushed off the window: the list ends at the transport, and the transport inside the window.
  const innerHeight = await page.evaluate(() => window.innerHeight)
  expect(before.order.bottom).toBeLessThanOrEqual(before.transport.top)
  expect(before.panel.bottom).toBeLessThanOrEqual(before.transport.top)
  expect(before.transport.bottom).toBeLessThanOrEqual(innerHeight)
})

test('a new show gives the running order the whole room, and the cue panel arrives with the first cue', async () => {
  // Nothing to say about a cue while there is none: no empty panel stands beside the list.
  await expect(page.getByRole('heading', { name: 'Drop your sound files here' })).toBeVisible()
  await expect(cuePanel(page)).toHaveCount(0)
  const windowWidth = await page.evaluate(() => window.innerWidth)
  const alone = await boxOf(runningOrder(page))
  expect(windowWidth - alone.right).toBeLessThan(24)

  // The demo is a show: opening it brings the panel in beside the list.
  await page.getByRole('button', { name: 'Open the demo show', exact: true }).click()
  await expect(press(page, 'House music')).toBeVisible()
  await expect(cuePanel(page)).toBeVisible()
  const beside = await layout()
  expect(beside.order.right).toBeLessThanOrEqual(beside.panel.left)
  expect(beside.panel.right).toBeLessThanOrEqual(windowWidth)
  expect(beside.order.left).toBe(alone.left)
})

test('GO is in the same place on every page', async () => {
  await openDemo()
  const before = { transport: await boxOf(transport(page)), go: await boxOf(goButton(page)) }
  for (const name of ['Script', 'Mics', 'Packs', 'Lights', 'Screens', 'Activity', 'Settings', 'Order'] as PageName[]) {
    await goToPage(page, name)
    expect({ transport: await boxOf(transport(page)), go: await boxOf(goButton(page)) }, `on the ${name} page`).toEqual(before)
  }
})
