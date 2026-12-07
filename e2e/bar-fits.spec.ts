// The window's controls stay inside the window.
//
// The bar along the top is one row that does not wrap, in a window that clips rather than
// scrolls, and at its right are the rooms and the check lamp: what an operator reaches for to
// run the show. Along the foot is the transport, with GO in it. Two things can push a control
// off the edge: a window at the smallest size the app allows, and a show's name drawn at
// whatever length it has.
//
// Both are read here off the real window: where each control's edges are against the
// window's own, at the sizes the app permits.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import { addCue, press, showName, standAtTheEnd, unsavedDot } from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

interface Edge {
  what: string
  left: number
  right: number
  top: number
  bottom: number
}

interface Read {
  windowWidth: number
  windowHeight: number
  bar: Edge[]
  transport: Edge[]
  rail: Edge[]
  barBox: { top: number; bottom: number }
}

/** Every control of the bar, the transport and the rail, with where it is, and the size of the window it is in. */
async function controls(): Promise<Read> {
  return page.evaluate(() => {
    const read = (selector: string): Edge[] => [...document.querySelectorAll<HTMLElement>(selector)].map(control => {
      const box = control.getBoundingClientRect()
      return {
        what: (control.getAttribute('title') ?? control.textContent ?? '').trim().slice(0, 40),
        left: Math.round(box.left), right: Math.round(box.right), top: Math.round(box.top), bottom: Math.round(box.bottom)
      }
    })
    const bar = document.querySelector('.rd-bar')!.getBoundingClientRect()
    return {
      windowWidth: window.innerWidth,
      windowHeight: window.innerHeight,
      bar: read('.rd-bar button'),
      transport: read('.rd-desk button'),
      rail: read('.rd-rail button'),
      barBox: { top: Math.round(bar.top), bottom: Math.round(bar.bottom) }
    }
  })
}

async function expectEveryControlOnScreen(): Promise<void> {
  const { windowWidth, windowHeight, bar, transport, rail, barBox } = await controls()
  // The whole of it is there to be measured: the file mark and the show's name, the three
  // rooms, undo and redo, light or dark, and the check lamp; Pause, GO, the meter and Stop;
  // the six pages of the rail and the two at its foot.
  expect(bar.map(control => control.what)).toEqual(expect.arrayContaining(['File', 'Build', 'Rehearse', 'Show', 'Undo', 'Redo', 'Check the show']))
  expect(bar).toHaveLength(9)
  expect(transport.map(control => control.what)).toEqual(expect.arrayContaining(['Space']))
  expect(transport.length).toBeGreaterThanOrEqual(4)
  expect(rail).toHaveLength(8)
  for (const control of [...bar, ...transport, ...rail]) {
    expect(control.left, `${control.what} starts inside the window`).toBeGreaterThanOrEqual(0)
    expect(control.right, `${control.what} ends inside a window ${windowWidth}px wide`).toBeLessThanOrEqual(windowWidth)
    expect(control.top, `${control.what} is below the top of the window`).toBeGreaterThanOrEqual(0)
    expect(control.bottom, `${control.what} is above the foot of a window ${windowHeight}px high`).toBeLessThanOrEqual(windowHeight)
  }
  // One row means every control of the bar is inside the bar: one that wrapped would hang below it.
  for (const control of bar) {
    expect(control.top, `${control.what} is in the bar's one row`).toBeGreaterThanOrEqual(barBox.top)
    expect(control.bottom, `${control.what} is in the bar's one row`).toBeLessThanOrEqual(barBox.bottom)
  }
  // And no control lies over the one beside it.
  const inOrder = [...bar].sort((a, b) => a.left - b.left)
  for (let i = 1; i < inOrder.length; i++) {
    expect(inOrder[i].left, `${inOrder[i].what} starts after ${inOrder[i - 1].what} ends`).toBeGreaterThanOrEqual(inOrder[i - 1].right)
  }
}

/** The window made as small as it will go: its own minimum, less `inset` across for a frame. */
async function shrinkTo(inset: number): Promise<number> {
  const width = await app.evaluate(({ BrowserWindow }, inset) => {
    const win = BrowserWindow.getAllWindows()[0]
    const [minWidth, minHeight] = win.getMinimumSize()
    // A frame takes its width out of the window's: this lane draws none, so the room one
    // takes is taken by hand, which needs the floor out of the way first.
    if (inset > 0) win.setMinimumSize(minWidth - inset, minHeight)
    win.setContentSize(minWidth - inset, minHeight)
    return minWidth - inset
  }, inset)
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(width)
  return width
}

for (const [name, inset] of [
  ['the smallest window the app allows', 0],
  // Windows draws the resize border inside the window's own bounds, about eight pixels a
  // side: the same minimum is that much narrower where the page is.
  ['that window inside a Windows frame', 16]
] as const) {
  test(`every control of the bar, the transport and the rail is on screen in ${name}`, async () => {
    await page.getByRole('button', { name: 'Open the demo show' }).click()
    await expect(press(page, 'House music')).toBeVisible()
    // An unsaved show, so the dot beside the name is taking its room too.
    await standAtTheEnd(page)
    await addCue(page, 'Wait')
    await expect(unsavedDot(page)).toBeVisible()

    await shrinkTo(inset)

    await expectEveryControlOnScreen()
  })
}

test('a long show name is cut short rather than pushing the rooms and the lamp off the window', async () => {
  const long = 'The Complete Works of William Shakespeare (Abridged) — Spring Tour 2027 — Venue B rig'
  await addCue(page, 'Wait')
  await showName(page).dblclick()
  await page.locator('.rd-showname-input').fill(long)
  await page.locator('.rd-showname-input').press('Enter')
  await expect(page).toHaveTitle(new RegExp('Venue B rig'))

  // At the size the window opens at, and at the smallest it goes.
  await expectEveryControlOnScreen()
  await shrinkTo(16)
  await expectEveryControlOnScreen()

  // The name is all there — the title bar and a rename still have it — and is drawn as
  // far as it fits.
  const words = page.locator('.rd-showname-words')
  await expect(words).toHaveText(long)
  const cut = await words.evaluate(element => ({
    shown: element.clientWidth,
    whole: element.scrollWidth,
    ellipsis: getComputedStyle(element).textOverflow
  }))
  expect(cut.whole).toBeGreaterThan(cut.shown)
  expect(cut.ellipsis).toBe('ellipsis')

  // What the ellipsis must not take: the dot that says the show is unsaved.
  const dot = await unsavedDot(page).boundingBox()
  const firstRoom = await page.getByRole('tab', { name: 'Build', exact: true }).boundingBox()
  expect(dot).not.toBeNull()
  expect(dot!.width).toBeGreaterThan(0)
  expect(dot!.x + dot!.width).toBeLessThanOrEqual(firstRoom!.x)
})
