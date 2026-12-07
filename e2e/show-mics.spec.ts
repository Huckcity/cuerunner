// The mics from the dark rooms. Sending a scene is running the show and never an edit, so the
// Show room, which offers nothing that changes the show, still says which scene the desk is on
// and sends another by hand: one sentence beside the presses, whose word is every scene.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  chooseRoom, chooseWord, expectRoom, expectRunning, fileMenu, go, goToPage, mainPage, openWord, pressAt, setGuardWindow, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
  // The demo show has two mic scenes, Act One and Wedding, and a desk that takes OSC.
  await fileMenu(page, 'open-demo')
  await expect(pressAt(page, 0)).toContainText('House music')
  await setGuardWindow(page, 0)
})

test.afterEach(async () => {
  await closeApp(app)
})

const mics = (): ReturnType<Page['locator']> => page.locator('.rd-showmics')
const said = (): ReturnType<Page['locator']> => mics().locator('.rd-sentence')

test('the Show room says which scene the desk is on and sends another by hand', async () => {
  await chooseRoom(page, 'Show')
  await expect(said()).toHaveText('Mics are on no scene yet.')

  // Its word is every scene of the show, and all mics off.
  const editor = await openWord(word(mics(), 'no scene yet'))
  await expect(editor.getByRole('button')).toHaveText(['Act One', 'Wedding', 'All mics off'])
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  // Escape closed the word and nothing else: the room is still the Show room.
  await expectRoom(page, 'Show')

  await chooseWord(word(mics(), 'no scene yet'), 'Wedding')
  await expect(said()).toHaveText('Mics are on Wedding.')
  await expect(mics()).toHaveAttribute('data-behind', 'false')
  await expect(mics().getByRole('button', { name: 'Send again' })).toHaveCount(0)

  await chooseWord(word(mics(), 'Wedding'), 'All mics off')
  await expect(said()).toHaveText('Mics are all off.')

  // Sending by hand changed nothing in the show itself: back in Build there is nothing to undo.
  await chooseRoom(page, 'Build')
  await expect(page.getByTitle('Undo', { exact: true })).toBeDisabled()
})

test('the full stop after the scene keeps clear of the word, at rest and while it is open', async () => {
  await chooseRoom(page, 'Show')
  await chooseWord(word(mics(), 'no scene yet'), 'Act One')
  await expect(said()).toHaveText('Mics are on Act One.')

  // How far the full stop sits from the word's box, and the width of the ring an open or
  // pointed-at word draws around that box (its `box-shadow` spread).
  const clearance = (): Promise<{ gap: number; ring: number }> => mics().evaluate(line => {
    const box = line.querySelector('.rd-sentence > .rd-tok-wrap > .rd-tok') as HTMLElement
    const after = box.parentElement!.nextSibling!
    const stop = document.createRange()
    stop.setStart(after, 0)
    stop.setEnd(after, 1)
    const spread = /0px 0px 0px ([\d.]+)px/.exec(getComputedStyle(box).boxShadow)
    return { gap: stop.getBoundingClientRect().left - box.getBoundingClientRect().right, ring: spread === null ? 0 : Number(spread[1]) }
  })
  expect(await mics().evaluate(line => line.querySelector('.rd-sentence > .rd-tok-wrap')?.nextSibling?.textContent?.[0])).toBe('.')
  const resting = await clearance()
  expect(resting.ring).toBe(0)
  expect(resting.gap).toBeGreaterThan(0)

  await openWord(word(mics(), 'Act One'))
  const open = await clearance()
  expect(open.ring).toBeGreaterThan(0)
  expect(open.gap).toBeGreaterThan(open.ring)
  await page.keyboard.press('Escape')
  await expectRoom(page, 'Show')
})

test('the same scene is the one the Mics page calls on now, and GO still runs the show after it', async () => {
  await chooseRoom(page, 'Rehearse')
  await chooseWord(word(mics(), 'no scene yet'), 'Act One')
  await expect(said()).toHaveText('Mics are on Act One.')

  // The word is closed again, so Space is GO.
  await go(page, 'key')
  await expectRunning(pressAt(page, 0))

  await chooseRoom(page, 'Build')
  await goToPage(page, 'Mics')
  const head = mainPage(page).locator('.rd-mx-head', { has: page.locator('input[value="Act One"]') })
  await expect(head).toHaveAttribute('data-now', 'true')
  await expect(head).toContainText('On now')
})
