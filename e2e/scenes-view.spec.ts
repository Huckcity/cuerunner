// Scenes on the Mics page: the grid of mics against scenes that a show's mics are built in
// and sent from. A row is a mic, a column is a scene, and a switch says the mic is on in it;
// nothing but a press of Send, a cue or the desk's own key tells the desk anything. The test
// owns a UDP port and the show's desk points at it, so what is asserted here is what actually
// left the app. The desk itself, the inputs and the cast are `show-settings.spec.ts`.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { buildDeskShow, closeApp, freePort, launchApp, listenOsc, pointDeskAtOsc } from './helpers'
import {
  addGroup, addScene, allOff, chooseDesk, dcaInList, dcaList, dcaWord, deskHolds, expectOnNow, groupRow, micName,
  micNames, micSwitch, micsListed, micsNote, micsPage, nameMics, openMics, putSceneInShow, removeScene, renameScene,
  sceneCues, sceneHead, sceneHeads, sceneName, sceneNames, sendScene, setMic, showMics
} from './mics'
import {
  addCue, chooseRoom, chooseWord, cuePanel, fileMenu, go, goToPage, logAbout, logLines, openActivity, press,
  selectPress, sentence, setGuardWindow, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

/** Undo, from the application menu: the window's own accelerator does not reach a window driven from here. */
async function undo(): Promise<void> {
  await app.evaluate(({ Menu, BrowserWindow }) => {
    Menu.getApplicationMenu()
      ?.getMenuItemById('edit-undo')
      ?.click(undefined, BrowserWindow.getAllWindows()[0])
  })
}

/** The box the grid scrolls in: the scenes go sideways under the names, which stay where they are. */
function gridScroller(): Locator {
  return micsPage(page).locator('.rd-mx-scroll')
}

/** How wide each scene's column is drawn, left to right. */
async function columnWidths(): Promise<number[]> {
  return sceneHeads(page).evaluateAll(heads => heads.map(head => Math.round(head.getBoundingClientRect().width)))
}

/**
 * How much of a scene's column is on screen, side to side: inside the box the grid scrolls in
 * and clear of the names, which stay put over it. (Up and down the page scrolls as any page
 * does, so a column's head can be off the top with its switches still in front of the operator.)
 */
async function columnShowing(head: Locator): Promise<'whole' | 'part' | 'none'> {
  const column = (await head.boundingBox())!
  const box = (await gridScroller().boundingBox())!
  const names = (await micsPage(page).locator('.rd-mx-corner').boundingBox())!
  const left = names.x + names.width
  const right = box.x + box.width
  if (column.x >= left - 1 && column.x + column.width <= right + 1) return 'whole'
  return column.x + column.width <= left || column.x >= right ? 'none' : 'part'
}

test('the page holds the show, and a scene is sent from its column', async () => {
  test.setTimeout(60_000)
  const desk = await listenOsc(freePort())

  try {
    await buildDeskShow(page, desk.port)

    // The show's twelve mics down the rows, by the desk input each is on and called by who
    // wears it, and one scene across the columns.
    await expect(micNames(page)).toHaveCount(12)
    expect((await micsListed(page)).slice(0, 3)).toEqual(['Ruth', 'Sancho', 'Cervantes'])
    expect(await sceneNames(page)).toEqual(['Scene 1'])
    // The scene the helper built has the one mic on, and nobody else's.
    await expect(micSwitch(page, 'Ruth', 'Scene 1')).toBeChecked()
    await expect(micSwitch(page, 'Sancho', 'Scene 1')).not.toBeChecked()
    await expect(deskHolds(page)).toHaveText('Nothing has been sent to the desk yet.')

    // Sending from the head of the column is what the page is for. The desk has never been
    // told anything, so the send says the whole show: the mic the scene has on is on, and the
    // eleven it says nothing about are off, each by its own number.
    await sendScene(sceneHead(page, 'Scene 1'))
    await expect.poll(() => desk.received.length).toBe(12)
    expect(desk.received[0]).toEqual({ address: '/dca/1/on', args: [1] })
    expect(desk.received.slice(1).map(message => message.address))
      .toEqual(Array.from({ length: 11 }, (_, index) => `/dca/${index + 2}/on`))
    expect(desk.received.slice(1).map(message => message.args[0])).toEqual(Array(11).fill(0))

    // And the page says where that left the desk: in the column, and in words over the grid.
    await expectOnNow(sceneHead(page, 'Scene 1'))
    await expect(deskHolds(page)).toHaveText('Scene 1 is on the desk: Ruth.')
  } finally {
    await desk.close()
  }
})

test('scenes are added, named and removed where they stand', async () => {
  test.setTimeout(60_000)

  await buildDeskShow(page, freePort())

  // A second scene, and a third to remove. A scene is nearly always the one before it with a
  // change or two, so it starts as that: Ruth is on in each.
  await addScene(page)
  await addScene(page)
  expect(await sceneNames(page)).toEqual(['Scene 1', 'Scene 2', 'Scene 3'])
  await expect(micSwitch(page, 'Ruth', 'Scene 3')).toBeChecked()

  // Renaming happens in the head of the column, where the name is read.
  await renameScene(sceneHeads(page).nth(1), 'Wedding')
  await expect(sceneName(sceneHeads(page).nth(1))).toHaveValue('Wedding')
  // And the switches under it are that scene's by name.
  await expect(micSwitch(page, 'Ruth', 'Wedding')).toBeChecked()

  // A scene called nothing is not taken: the name it had is back.
  await renameScene(sceneHeads(page).nth(1), '   ')
  await expect(sceneName(sceneHeads(page).nth(1))).toHaveValue('Wedding')

  // Removing a scene is the cross in its head, and it takes its mics with it.
  await removeScene(sceneHead(page, 'Scene 3'))
  expect(await sceneNames(page)).toEqual(['Scene 1', 'Wedding'])
  await expect(micSwitch(page, 'Ruth', 'Scene 3')).toHaveCount(0)

  // All off is not one of them: it is a press over the grid, with no name to type and no
  // cross to remove it by.
  await expect(allOff(page)).toBeVisible()
  await expect(sceneHeads(page).filter({ hasText: 'All off' })).toHaveCount(0)

  // A row is a mic, and a mic is the desk input it is plugged into: the first row reads 1 and
  // says so. Its name is typed over where it stands, and it is what the scenes call it.
  const first = micsPage(page).locator('.rd-mx-who').first()
  await expect(first.locator('.rd-mx-n')).toHaveText('1')
  await expect(first.locator('.rd-mx-n')).toHaveAttribute('title', 'Input 1 on the desk')
  await micName(page, 1).fill('Aldonza')
  await micName(page, 1).press('Enter')
  await expect(micName(page, 1)).toHaveValue('Aldonza')
  await expect(micSwitch(page, 'Aldonza', 'Wedding')).toBeChecked()
  // Who wears it is still said beside it, now that the name on the mic is not theirs.
  await expect(first.locator('.rd-mx-wearer')).toHaveText('Ruth')
})

test('a show with many scenes still fits the window', async () => {
  test.setTimeout(60_000)

  await buildDeskShow(page, freePort())
  for (let i = 0; i < 12; i++) await addScene(page)
  await expect(sceneHeads(page)).toHaveCount(13)
  // Every scene is the width a scene is: thirteen of them do not squeeze each other.
  expect(await columnWidths()).toEqual(Array(13).fill(138))

  // The grid scrolls inside the page. The page itself must not grow past the window, or the
  // far scenes and the press that adds one end up clipped somewhere unreachable.
  const measured = await page.evaluate(() => {
    const scroll = document.querySelector('.rd-mx-scroll') as HTMLElement
    const pageBox = document.querySelector('.rd-page[data-page="mics"]') as HTMLElement
    return {
      gridScrolls: scroll.scrollWidth > scroll.clientWidth,
      scrollRight: Math.round(scroll.getBoundingClientRect().right),
      pageScrollWidth: pageBox.scrollWidth,
      pageWidth: pageBox.clientWidth,
      documentScrollWidth: document.documentElement.scrollWidth,
      windowWidth: window.innerWidth
    }
  })
  expect(measured.gridScrolls).toBe(true)
  expect(measured.scrollRight).toBeLessThanOrEqual(measured.windowWidth)
  expect(measured.pageScrollWidth).toBeLessThanOrEqual(measured.pageWidth)
  expect(measured.documentScrollWidth).toBeLessThanOrEqual(measured.windowWidth)

  // And the far end of the show is reachable by scrolling to it: the last scene, and the
  // press that adds the next.
  await gridScroller().evaluate(el => { el.scrollLeft = 0 })
  expect(await columnShowing(sceneHeads(page).last())).toBe('none')
  await gridScroller().evaluate(el => { el.scrollLeft = el.scrollWidth })
  expect(await columnShowing(sceneHeads(page).last())).toBe('whole')
  await expect(micsPage(page).locator('.rd-mx-head-add').getByRole('button', { name: 'Scene' })).toBeInViewport({ ratio: 1 })
})

test('the list of DCAs goes when the grid is scrolled from under it', async () => {
  test.setTimeout(60_000)

  await buildDeskShow(page, freePort())
  // An SQ on the network is told which DCA each mic is on, so the DCA is said beside the
  // switch and changed by pressing it.
  await chooseDesk(page, 'Allen & Heath SQ')
  // A show wider than the window, so the grid has somewhere to scroll. What a DCA opens is
  // pinned to the window beside the word that was pressed: left there while the grid moved,
  // it would hang over whichever cell had come into its place while its presses edited this one.
  for (let i = 0; i < 12; i++) await addScene(page)
  await gridScroller().evaluate(el => { el.scrollLeft = 0 })

  const dca = dcaWord(page, 'Ruth', 'Scene 2')
  await expect(dca).toHaveText('DCA 1')
  await dca.click()
  await expect(dcaList(page)).toBeVisible()
  await expect(dcaList(page)).toContainText('Ruth in Scene 2')

  // It is drawn at the word it was opened from: starting at its left edge, directly under
  // it (or directly above it on a short display where opening down would run off the window).
  const list = (await dcaList(page).boundingBox())!
  const from = (await dca.boundingBox())!
  expect(Math.abs(list.x - from.x)).toBeLessThan(4)
  const below = list.y >= from.y + from.height
  const above = list.y + list.height <= from.y
  expect(below || above).toBe(true)

  // The operator scrolls the grid under it, and it goes rather than stay over another cell.
  await gridScroller().evaluate(el => { el.scrollLeft = 138 })
  await expect(dcaList(page)).toHaveCount(0)
  // Nothing was changed by that: the mic is where it was, and the word opens again.
  await expect(dca).toHaveText('DCA 1')
  await dca.click()
  await expect(dcaInList(page, 1)).toHaveAttribute('aria-pressed', 'true')
})

test('a scene column is the width a scene is, whatever the window', async () => {
  test.setTimeout(60_000)

  await buildDeskShow(page, freePort())

  const layout = (): Promise<{ scrolls: boolean; pageScrollWidth: number; pageWidth: number; documentScrollWidth: number; windowWidth: number }> =>
    page.evaluate(() => {
      const scroller = document.querySelector('.rd-mx-scroll') as HTMLElement
      const pageBox = document.querySelector('.rd-page[data-page="mics"]') as HTMLElement
      return {
        scrolls: scroller.scrollWidth > scroller.clientWidth,
        // The page itself must not grow past the window: what does not fit scrolls inside
        // the grid, and the document stays the width of the window.
        pageScrollWidth: pageBox.scrollWidth,
        pageWidth: pageBox.clientWidth,
        documentScrollWidth: document.documentElement.scrollWidth,
        windowWidth: window.innerWidth
      }
    })

  // One scene. Its column is its own width rather than a share of the window: a show this
  // short is not one column stretched across the page.
  expect(await columnWidths()).toEqual([138])

  // More scenes change nothing about the first, and while they fit the window they do not
  // scroll: fixed tracks take what they need rather than dividing what the window has.
  await addScene(page)
  const wide = await layout()
  expect(await columnWidths()).toEqual(Array(2).fill(138))
  expect(wide.scrolls).toBe(false)
  expect(wide.documentScrollWidth).toBeLessThanOrEqual(wide.windowWidth)

  // Four scenes in the narrowest window the app opens at, which is the one an operator on a
  // small laptop has. Neither the names nor a scene gave way to fit: the show scrolls inside
  // the grid instead of widening the page or the document behind it.
  for (let i = 0; i < 2; i++) await addScene(page)
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    const [width] = win.getMinimumSize()
    win.setSize(width, 800)
  })
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(1000)
  const narrow = await layout()
  expect(await columnWidths()).toEqual(Array(4).fill(138))
  expect(narrow.scrolls).toBe(true)
  expect(narrow.pageScrollWidth).toBeLessThanOrEqual(narrow.pageWidth)
  expect(narrow.documentScrollWidth).toBeLessThanOrEqual(narrow.windowWidth)

  // A name longer than its column is cut there with an ellipsis, and is whole in the head's
  // own tooltip and where it is said in words.
  const longName = 'The Wedding Scene, Act Two'
  await renameScene(sceneHeads(page).first(), longName)
  const field = sceneName(sceneHeads(page).first())
  await expect(field).toHaveValue(longName)
  await expect(field).toHaveAttribute('title', longName)
  expect(await field.evaluate(el => ({
    cut: el.scrollWidth > el.clientWidth,
    how: getComputedStyle(el).textOverflow
  }))).toEqual({ cut: true, how: 'ellipsis' })

  // The names stay where they are whichever way the grid is scrolled, so who each row is can
  // still be read when the show is at its far end.
  const name = micName(page, 1)
  const before = (await name.boundingBox())!
  await gridScroller().evaluate(el => { el.scrollLeft = el.scrollWidth })
  expect(await columnShowing(sceneHeads(page).last())).toBe('whole')
  const after = (await name.boundingBox())!
  expect(Math.round(after.x)).toBe(Math.round(before.x))
  await expect(name).toBeInViewport({ ratio: 1 })
})

test('the page follows the show past the side of the window', async () => {
  test.setTimeout(120_000)
  // Two presses of GO in this test, a breath apart: the firing window is the operator's own
  // guard against a double press and is not what is under test.
  await setGuardWindow(page, 0)

  await buildDeskShow(page, freePort())

  // Twenty numbers: a musical is wider than any window, so the scene the show is in can sit
  // thousands of pixels off the side.
  await renameScene(sceneHeads(page).first(), 'Number 1')
  for (let i = 2; i <= 20; i++) await addScene(page, `Number ${i}`)
  await expect(sceneHeads(page)).toHaveCount(20)

  // The show reaches the nineteenth through the running order: the operator is watching the
  // stage, and nothing has been pressed in the grid at all. A second cue comes back to the
  // same scene later in the show, for the last press of this test.
  await putSceneInShow(page, 'Number 19')
  await putSceneInShow(page, 'Number 19')
  await expect(sceneCues(page, 'Number 19')).toHaveText(['1', '2'])
  await gridScroller().evaluate(el => { el.scrollLeft = 0 })

  // The cue's chip is the way to it in the order, standing on it.
  await sceneCues(page, 'Number 19').first().click()
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'scene')
  await expect(sentence(page)).toHaveText('Send the mic scene Number 19 to the desk. Then wait for GO.')
  await go(page)
  await goToPage(page, 'Mics')

  // The desk has moved, and the page shows where to: the nineteenth of twenty is on screen,
  // whole, and not behind the names.
  const nineteenth = sceneHead(page, 'Number 19')
  await expect(nineteenth).toHaveAttribute('data-now', 'true')
  await expect(micsPage(page).locator('.rd-mx-head[data-now="true"]')).toHaveCount(1)
  await expect.poll(() => columnShowing(nineteenth)).toBe('whole')
  await expect(sceneHead(page, 'Number 20')).toHaveAttribute('data-now', 'false')

  // A scene sent by hand, deep in the show: it is the one the desk is in, and is on screen.
  await gridScroller().evaluate(el => { el.scrollLeft = 0 })
  await sendScene(sceneHead(page, 'Number 15'))
  await expect(sceneHead(page, 'Number 15')).toHaveAttribute('data-now', 'true')
  await expect.poll(() => columnShowing(sceneHead(page, 'Number 15'))).toBe('whole')

  // Scrolling by hand belongs to the operator: the page does not drag it back while nothing
  // is moving the show.
  await gridScroller().evaluate(el => { el.scrollLeft = 0 })
  expect(await columnShowing(sceneHead(page, 'Number 15'))).toBe('none')
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  expect(await gridScroller().evaluate(el => el.scrollLeft)).toBe(0)

  // And the next cue brings it back to the show, whichever hand moved the desk: GO is on
  // every page, and it is standing on the second scene cue.
  await go(page)
  await expect(nineteenth).toHaveAttribute('data-now', 'true')
  await expect.poll(() => columnShowing(nineteenth)).toBe('whole')
})

test('removing a scene leaves the page where it is, and undo puts it back', async () => {
  test.setTimeout(120_000)

  await buildDeskShow(page, freePort())

  // Fifteen numbers, one of them named for what it does and with a mic of its own. It is the
  // second scene because this test removes it, which is also why the press has to be one the
  // operator can make without moving the grid.
  for (let i = 2; i <= 15; i++) await addScene(page, `Number ${i}`)
  await renameScene(sceneHead(page, 'Number 2'), 'Vows')
  await setMic(page, 'Sancho', 'Vows', true)

  // The show reaches the fifteenth through a cue, fired from this page: the desk is on the
  // last scene, which is brought into view from wherever the grid was.
  await putSceneInShow(page, 'Number 15')
  const scroll = gridScroller()
  await scroll.evaluate(el => { el.scrollLeft = 0 })
  await go(page)
  await expect(sceneHead(page, 'Number 15')).toHaveAttribute('data-now', 'true')
  await expect.poll(() => columnShowing(sceneHead(page, 'Number 15'))).toBe('whole')
  expect(await scroll.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)

  // The operator scrolls back to the top of the show and removes a scene they do not want.
  // That is an edit: the desk has not moved, so the page must not either, as though the
  // removal had been a send. The second scene is the one that goes because its cross is on
  // screen from the top of the show: a control that is not on screen is scrolled into view
  // before it is pressed, and that scroll would be the harness's own hand inside the
  // measurement made below.
  await scroll.evaluate(el => { el.scrollLeft = 0 })
  await page.locator('.rd-page[data-page="mics"]').evaluate(el => { el.scrollTop = 0 })
  await expect(sceneHead(page, 'Vows')).toBeInViewport({ ratio: 1 })
  await removeScene(sceneHead(page, 'Vows'))
  await expect(sceneHeads(page)).toHaveCount(14)
  expect(await scroll.evaluate(el => el.scrollLeft)).toBe(0)
  expect(await columnShowing(sceneHead(page, 'Number 15'))).toBe('none')

  // Undo returns it where it was, with the mic it has on.
  await undo()
  await expect(sceneHeads(page)).toHaveCount(15)
  expect((await sceneNames(page)).slice(0, 3)).toEqual(['Scene 1', 'Vows', 'Number 3'])
  await expect(micSwitch(page, 'Sancho', 'Vows')).toBeChecked()
  await expect(micSwitch(page, 'Sancho', 'Number 3')).not.toBeChecked()
})

test('changing a scene tells the desk nothing until it is sent again', async () => {
  test.setTimeout(60_000)
  const desk = await listenOsc(freePort())

  try {
    await buildDeskShow(page, desk.port)
    const scene = sceneHead(page, 'Scene 1')

    // The first send says the whole show, because the desk has never been told anything.
    await sendScene(scene)
    await expect.poll(() => desk.received.length).toBe(12)
    expect(desk.received[0]).toEqual({ address: '/dca/1/on', args: [1] })
    await expectOnNow(scene)

    // Editing is not sending. Ruth goes off and Sancho comes on in the scene the desk is in,
    // and the desk hears nothing: the head stops saying "On now" and offers the send that is
    // owed, and the line over the grid still says what the desk holds, which is Ruth.
    await setMic(page, 'Ruth', 'Scene 1', false)
    await setMic(page, 'Sancho', 'Scene 1', true)
    await expect(scene.locator('.rd-mx-send')).toHaveText('Send again')
    await expect(scene.locator('.rd-mx-onnow')).toHaveCount(0)
    await expect(deskHolds(page)).toHaveText('Scene 1 is on the desk: Ruth.')
    // Long enough for a datagram that was never sent to not arrive: the edit above is drawn,
    // and a send would have been on the wire before the head changed.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    expect(desk.received).toHaveLength(12)

    // The press that moves the room: the mic that came on is turned on by its own number, the
    // one that went off is turned off by its own, and nobody else is mentioned.
    await sendScene(scene)
    await expect.poll(() => desk.received.length).toBe(14)
    expect(desk.received[12]).toEqual({ address: '/dca/2/on', args: [1] })
    expect(desk.received[13]).toEqual({ address: '/dca/1/on', args: [0] })

    // The desk is where the scene is, so there is nothing left to send and nothing to press.
    await expectOnNow(scene)
    await expect(deskHolds(page)).toHaveText('Scene 1 is on the desk: Sancho.')
    expect(desk.received).toHaveLength(14)

    // A desk that takes OSC has no DCAs to be told about, so nothing in the log calls one a gap.
    await openActivity(page)
    await expect(logLines(page).filter({ hasText: 'Scene "Scene 1"' })).toHaveCount(2)
    await expect(logLines(page).filter({ hasText: 'Cannot be told to this desk' })).toHaveCount(0)
  } finally {
    await desk.close()
  }
})

test('a scene cue moves the desk when GO reaches it', async () => {
  test.setTimeout(60_000)
  const desk = await listenOsc(freePort())

  try {
    await buildDeskShow(page, desk.port)

    // A cue in the order that names the scene, so the desk follows the show rather than the
    // operator remembering to press Send.
    await goToPage(page, 'Order')
    await addCue(page, 'Mic scene')
    await chooseWord(word(sentence(page), 'a mic scene to choose'), 'Scene 1')
    await expect(sentence(page)).toHaveText('Send the mic scene Scene 1 to the desk. Then wait for GO.')
    // The cue says what sending it does, in the mics' own names.
    await expect(cuePanel(page)).toContainText('It turns on Ruth, and every other mic off.')

    await selectPress(press(page, 'Mic scene'))
    await go(page)

    // The desk has heard nothing yet, so the cue says the whole show: the mic the scene has on
    // turned on by its own number, and the eleven the scene does not have on turned off.
    await expect.poll(() => desk.received.length).toBe(12)
    expect(desk.received[0]).toEqual({ address: '/dca/1/on', args: [1] })
    expect(desk.received.slice(1).map(message => message.args[0])).toEqual(Array(11).fill(0))

    // What it did is written down under the cue's own name.
    await openActivity(page)
    await expect(logAbout(page, '1 Mic scene').filter({ hasText: 'Scene "Scene 1" — 1 opened, 11 closed' })).toHaveCount(1)

    // And the Mics page shows the scene the cue left the desk in, with the cue under it.
    await goToPage(page, 'Mics')
    await expectOnNow(sceneHead(page, 'Scene 1'))
    await expect(sceneCues(page, 'Scene 1')).toHaveText(['1'])
  } finally {
    await desk.close()
  }
})

test('All off turns off every mic the show has', async () => {
  test.setTimeout(60_000)
  const desk = await listenOsc(freePort())

  try {
    await buildDeskShow(page, desk.port)

    // A scene of its own is not needed to get the desk back to nothing: All off turns every
    // mic the show has off, each by its own number.
    await allOff(page).click()
    await expect.poll(() => desk.received.length).toBe(12)
    expect(desk.received.map(message => message.address)).toEqual(
      Array.from({ length: 12 }, (_, index) => `/dca/${index + 1}/on`)
    )
    expect(desk.received.map(message => message.args[0])).toEqual(Array(12).fill(0))

    // The desk is left somewhere the page can say: every mic off is a state it is in, not an
    // absence of one, and there is nothing more for the press to do.
    await expect(deskHolds(page)).toHaveText('Every mic is off.')
    await expect(allOff(page)).toBeDisabled()
    await expect(sceneHead(page, 'Scene 1')).toHaveAttribute('data-now', 'false')
  } finally {
    await desk.close()
  }
})

test('a group that is on in a scene turns on every mic in it', async () => {
  test.setTimeout(60_000)
  const desk = await listenOsc(freePort())

  try {
    await buildDeskShow(page, desk.port)

    // Two performers, the one the scene has on and the one after them, made into one group.
    // The group is a row of its own under the mics, and says how many mics it holds and whose.
    await addGroup(page, 'Principals', ['Ruth', 'Sancho'])
    const row = groupRow(page, 'Principals')
    await expect(row.locator('.rd-mx-members-of')).toHaveText('2 mics')
    await expect(row.locator('.rd-mx-members-of')).toHaveAttribute('title', 'Ruth and Sancho. Change who is in Principals.')

    // It is on or off in a scene as one thing. Off, it turns nothing on; on, every mic in it
    // reads as on with it.
    await expect(micSwitch(page, 'Principals', 'Scene 1')).not.toBeChecked()
    await expect(micSwitch(page, 'Sancho', 'Scene 1')).not.toBeChecked()
    await setMic(page, 'Ruth', 'Scene 1', false)
    await setMic(page, 'Principals', 'Scene 1', true)
    for (const member of ['Ruth', 'Sancho']) {
      await expect(micSwitch(page, member, 'Scene 1')).toBeChecked()
      await expect(micSwitch(page, member, 'Scene 1')).toHaveAttribute('title', 'On with a group')
    }

    // One mic is not taken out of a group that is on: the page says how that is done instead.
    await micSwitch(page, 'Sancho', 'Scene 1').click()
    await expect(micsNote(page)).toContainText('Sancho is on in Scene 1 with Principals.')
    await expect(micSwitch(page, 'Sancho', 'Scene 1')).toBeChecked()

    // It is one grid: a switch sits under its own scene, whichever kind of row it is in.
    const head = (await sceneHead(page, 'Scene 1').boundingBox())!
    for (const who of ['Ruth', 'Principals']) {
      const box = (await micSwitch(page, who, 'Scene 1').boundingBox())!
      expect(Math.abs(box.x - head.x)).toBeLessThan(4)
      expect(Math.abs(box.width - head.width)).toBeLessThan(4)
    }

    // Both members are told by their own numbers, at the addresses those numbers make, and
    // the ten the scene says nothing about are turned off.
    await sendScene(sceneHead(page, 'Scene 1'))
    await expect.poll(() => desk.received.length).toBe(12)
    expect(desk.received[0]).toEqual({ address: '/dca/1/on', args: [1] })
    expect(desk.received[1]).toEqual({ address: '/dca/2/on', args: [1] })
    expect(desk.received.slice(2).map(message => message.args[0])).toEqual(Array(10).fill(0))
    await expect(deskHolds(page)).toHaveText('Scene 1 is on the desk: Ruth and Sancho.')
  } finally {
    await desk.close()
  }
})

test('a long hostile name is drawn as text, whole in its tooltip, and never widens the grid', async () => {
  test.setTimeout(60_000)
  const desk = await listenOsc(freePort())

  try {
    await buildDeskShow(page, desk.port)

    // A name as long as a company's own and as hostile as one pasted out of a browser. The
    // mic and the scene each take it; the row's number cannot, because it is a number.
    const hostileName = '<img src=x onerror="window.__scenePwned=1"> & the rest of a name no column holds'
    await micName(page, 1).fill(hostileName)
    await micName(page, 1).press('Enter')
    await expect(micName(page, 1)).toHaveValue(hostileName)
    await renameScene(sceneHeads(page).first(), hostileName)
    await expect(sceneName(sceneHeads(page).first())).toHaveValue(hostileName)

    // Sent, so the page says both in words over the grid as well as in their fields.
    await sendScene(sceneHeads(page).first())
    await expect.poll(() => desk.received.length).toBe(12)
    await expect(deskHolds(page)).toHaveText(`${hostileName} is on the desk: ${hostileName}.`)

    // Each reads as text: characters to read, nothing to load, nothing to run.
    await expect(micsPage(page).locator('img')).toHaveCount(0)
    expect(await page.evaluate(() => (window as Window & { __scenePwned?: number }).__scenePwned))
      .toBeUndefined()
    await expect(micSwitch(page, hostileName, hostileName)).toBeChecked()

    // The column cuts the scene's name; the whole of it is on the field it is typed in. The
    // row's number is the desk input and never a name, so the hostile one cannot reach it.
    await expect(sceneName(sceneHeads(page).first())).toHaveAttribute('title', hostileName)
    await expect(micName(page, 1)).toHaveAttribute('title', hostileName)
    await expect(micsPage(page).locator('.rd-mx-who').first().locator('.rd-mx-n')).toHaveText('1')

    // The cut reads as an ellipsis rather than a name that stops mid-word, the scene's column
    // is still the width a scene is, and none of it widens the page.
    const measured = await page.evaluate(() => {
      const pageBox = document.querySelector('.rd-page[data-page="mics"]') as HTMLElement
      const scene = document.querySelector('.rd-mx-head input[data-scene]') as HTMLInputElement
      const mic = document.querySelector('.rd-mx-who input[data-mic]') as HTMLInputElement
      return {
        pageScrollWidth: pageBox.scrollWidth,
        pageWidth: pageBox.clientWidth,
        documentScrollWidth: document.documentElement.scrollWidth,
        windowWidth: window.innerWidth,
        cut: [scene, mic].map(field => field.scrollWidth > field.clientWidth),
        how: [scene, mic].map(field => getComputedStyle(field).textOverflow),
        column: Math.round((document.querySelector('.rd-mx-head') as HTMLElement).getBoundingClientRect().width)
      }
    })
    expect(measured.pageScrollWidth).toBeLessThanOrEqual(measured.pageWidth)
    expect(measured.documentScrollWidth).toBeLessThanOrEqual(measured.windowWidth)
    expect(measured.cut).toEqual([true, true])
    expect(measured.how).toEqual(['ellipsis', 'ellipsis'])
    expect(measured.column).toBe(138)
  } finally {
    await desk.close()
  }
})

test('making a group and putting it on tells the desk nothing, and one undo takes it off again', async () => {
  test.setTimeout(60_000)
  const desk = await listenOsc(freePort())

  try {
    await buildDeskShow(page, desk.port)

    // The scene as the helper built it: one performer's mic, on by itself.
    await expect(micSwitch(page, 'Ruth', 'Scene 1')).toBeChecked()
    await expect(micSwitch(page, 'Ruth', 'Scene 1')).not.toHaveAttribute('title', 'On with a group')

    // Grouping is an edit of the show and not a command to the desk: the desk has heard
    // nothing, and neither the group nor putting it on in the scene changes that.
    await addGroup(page, 'Principals', ['Ruth', 'Sancho'])
    await setMic(page, 'Principals', 'Scene 1', true)
    await expect(micSwitch(page, 'Sancho', 'Scene 1')).toBeChecked()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    expect(desk.received).toHaveLength(0)

    // What the scene holds is what a send writes: the group's two members on, and the ten
    // mics the scene says nothing about off.
    await sendScene(sceneHead(page, 'Scene 1'))
    await expect.poll(() => desk.received.length).toBe(12)
    expect(desk.received[0]).toEqual({ address: '/dca/1/on', args: [1] })
    expect(desk.received[1]).toEqual({ address: '/dca/2/on', args: [1] })
    expect(desk.received.slice(2).map(message => message.args[0])).toEqual(Array(10).fill(0))

    // Undo is one press for putting the group on: the scene is the one mic by itself that it
    // was, the group is still there to use, and the head says the desk is owed a send.
    await undo()
    await expect(micSwitch(page, 'Principals', 'Scene 1')).not.toBeChecked()
    await expect(micSwitch(page, 'Sancho', 'Scene 1')).not.toBeChecked()
    await expect(micSwitch(page, 'Ruth', 'Scene 1')).toBeChecked()
    await expect(groupRow(page, 'Principals')).toHaveCount(1)
    await expect(sceneHead(page, 'Scene 1').locator('.rd-mx-send')).toHaveText('Send again')
  } finally {
    await desk.close()
  }
})

test('the Show room sends a scene by hand and changes nothing about it', async () => {
  test.setTimeout(60_000)
  const desk = await listenOsc(freePort())

  try {
    await buildDeskShow(page, desk.port)
    await addScene(page, 'Wedding')
    await setMic(page, 'Sancho', 'Wedding', true)

    // The Show room is where the show is run, and a stray press there changes nothing: there
    // is no grid and no switch, only one line that says which scene the desk is on.
    await chooseRoom(page, 'Show')
    await expect(micsPage(page)).toHaveCount(0)
    await expect(page.getByRole('switch')).toHaveCount(0)
    await expect(showMics(page).locator('.rd-sentence')).toHaveText('Mics are on no scene yet.')

    // Sending is running the show, so it stays live: the line's word is every scene, and
    // choosing one sends it. The desk has heard nothing, so the send says the whole show.
    await chooseWord(showMics(page).locator('.rd-tok'), 'Scene 1')
    await expect.poll(() => desk.received.length).toBe(12)
    expect(desk.received[0]).toEqual({ address: '/dca/1/on', args: [1] })
    await expect(showMics(page).locator('.rd-sentence')).toHaveText('Mics are on Scene 1.')

    // The next scene says only what it changes: the one mic it adds.
    await chooseWord(showMics(page).locator('.rd-tok'), 'Wedding')
    await expect.poll(() => desk.received.length).toBe(13)
    expect(desk.received[12]).toEqual({ address: '/dca/2/on', args: [1] })
    await expect(showMics(page).locator('.rd-sentence')).toHaveText('Mics are on Wedding.')

    // And back in the Build room the show is as it was left, the scene the desk is in marked.
    await chooseRoom(page, 'Build')
    await openMics(page)
    await expectOnNow(sceneHead(page, 'Wedding'))
    await setMic(page, 'Cervantes', 'Wedding', true)
    await expect(sceneHead(page, 'Wedding').locator('.rd-mx-send')).toHaveText('Send again')
  } finally {
    await desk.close()
  }
})

test('a show with nobody cast can be grouped, because a group holds mics', async () => {
  test.setTimeout(60_000)
  const desk = await listenOsc(freePort())

  try {
    // A fresh show: twelve inputs and no cast at all. The page asks who has a mic, and the
    // two that are named are rows; nobody wears either.
    await nameMics(page, ['Playback L', 'Playback R'])
    expect(await micsListed(page)).toEqual(['Playback L', 'Playback R'])
    await pointDeskAtOsc(page, desk.port)
    await addScene(page)

    await addGroup(page, 'Playback', ['Playback L', 'Playback R'])
    await setMic(page, 'Playback', 'Scene 1', true)
    await expect(groupRow(page, 'Playback').locator('.rd-mx-members-of'))
      .toHaveAttribute('title', 'Playback L and Playback R. Change who is in Playback.')

    // The scene holds the group, and the group holds the mics: a send turns both on and the
    // ten the scene says nothing about off.
    await sendScene(sceneHead(page, 'Scene 1'))
    await expect.poll(() => desk.received.length).toBe(12)
    expect(desk.received[0]).toEqual({ address: '/dca/1/on', args: [1] })
    expect(desk.received[1]).toEqual({ address: '/dca/2/on', args: [1] })
    expect(desk.received.slice(2).map(message => message.args[0])).toEqual(Array(10).fill(0))
  } finally {
    await desk.close()
  }
})

test('removing every scene leaves the grid in order', async () => {
  test.setTimeout(60_000)
  // A show with no scenes is a grid like any other: the mics down the side, and the press
  // that adds a scene beside them.
  await nameMics(page, ['Narrator'])
  await addScene(page)
  await addScene(page)
  await expect(sceneHeads(page)).toHaveCount(2)
  await setMic(page, 'Narrator', 'Scene 1', true)

  await removeScene(sceneHeads(page).first())
  await removeScene(sceneHeads(page).first())
  await expect(sceneHeads(page)).toHaveCount(0)

  const laid = await page.evaluate(() => {
    const box = (selector: string): { x: number; right: number } => {
      const rect = document.querySelector(selector)!.getBoundingClientRect()
      return { x: Math.round(rect.x), right: Math.round(rect.right) }
    }
    return {
      grid: box('.rd-mx-grid'),
      corner: box('.rd-mx-corner'),
      who: box('.rd-mx-who'),
      add: box('.rd-mx-head-add')
    }
  })
  // The names start at the grid's left edge, under their own corner, and the press that adds
  // a scene is the next column along rather than somewhere across the window.
  expect(laid.corner.x).toBe(laid.grid.x)
  expect(laid.who.x).toBe(laid.grid.x)
  expect(laid.who.right).toBe(laid.corner.right)
  expect(laid.add.x).toBe(laid.corner.right)

  // The mic is still a row, by its number and its name, with nothing left to switch.
  expect(await micsListed(page)).toEqual(['Narrator'])
  await expect(micsPage(page).locator('.rd-mx-who').first().locator('.rd-mx-n')).toHaveText('1')
  await expect(micsPage(page).getByRole('switch')).toHaveCount(0)
  // And the next scene is the first again.
  await addScene(page)
  expect(await sceneNames(page)).toEqual(['Scene 1'])
  await expect(micSwitch(page, 'Narrator', 'Scene 1')).not.toBeChecked()
})

test('the demo ships the scenes it is run from', async () => {
  // The demo is a show somebody can send a scene on: two scenes are in the file, so the page
  // has something in it the moment the demo is opened. Nothing has to be built first.
  await fileMenu(page, 'open-demo')
  await expect(press(page, 'House music')).toBeVisible()
  await openMics(page)

  expect(await sceneNames(page)).toEqual(['Act One', 'Wedding'])

  // Each scene has four of the show's twelve mics on. Nobody is cast and nothing is named, so
  // a mic is called by its number, and the four no scene has on have no row until asked for.
  expect(await micsListed(page)).toEqual(Array.from({ length: 8 }, (_, index) => `Mic ${index + 1}`))
  const on = async (scene: string): Promise<boolean[]> => {
    const read: boolean[] = []
    for (let mic = 1; mic <= 8; mic++) read.push(await micSwitch(page, `Mic ${mic}`, scene).getAttribute('aria-checked') === 'true')
    return read
  }
  expect(await on('Act One')).toEqual([true, true, true, true, false, false, false, false])
  expect(await on('Wedding')).toEqual([false, false, false, false, true, true, true, true])
  await expect(micsPage(page).getByRole('button', { name: 'Show the 4 nobody is on' })).toBeVisible()
})
