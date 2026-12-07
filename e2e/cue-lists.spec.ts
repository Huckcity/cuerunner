// Several cue lists in one show: a name each above the running order, each with its own
// place and its own GO; cues and whole groups moved between them; every list operation one
// undo; the lists saved in the file and read back; a remote naming a list over OSC; and each
// list on the incoming clock at its own offset.
//
// A list is changed where it is named: a press on the name of the list in front opens it,
// with its name in a field and one sentence under it whose words are its settings.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { createSocket, type Socket } from 'node:dgram'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp, sendOsc } from './helpers'
import {
  addCue, addLine, addList, chooseRoom, chooseWord, closeList, closeSheet, cuePanel, expectListPlaying,
  expectRunning, expectSelected, fileMenu, go, goToList, goToPage, line, listNamed, listNames, listPanel, lists,
  logLine, openActivity, openList, openSetup, oscPortOfItsOwn, pressNumbered, pressNumbers, presses, selectPress,
  sentence, setGuardWindow, standAtTheEnd, stop, transport, typeWord, undo, redo, wall, wallButtons, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page
let root: string
const sockets: Socket[] = []
const timers: NodeJS.Timeout[] = []

test.beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'feat-cue-lists-'))
})

test.afterEach(async () => {
  for (const timer of timers.splice(0)) clearInterval(timer)
  for (const socket of sockets.splice(0)) socket.close()
  if (app) await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

/** The sentence that says what the open list is. */
const saying = (): Locator => listPanel(page).locator('.rd-ls-say')

/** One of the things an open list could also be, offered by name under its sentence. */
const offer = (label: string): Locator => listPanel(page).locator('.rd-ls-adder').getByRole('button', { name: label, exact: true })

/** A wait far longer than a test gives it: "still running" is never a race with the cue ending. */
async function addLongWait(): Promise<void> {
  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), '2s'), 60)
}

/** Two lists: the main one with cues 1–3, and "Effects" with cues 4–5, standing on the main list. */
async function twoLists(): Promise<void> {
  for (let i = 0; i < 3; i++) await addLongWait()
  // A show with one plain list has no row of lists: the second is made from the Add menu.
  await expect(lists(page)).toHaveCount(0)
  await addList(page, 'Effects')
  expect(await listNames(page)).toEqual(['Main list', 'Effects'])
  await expect(listNamed(page, 'Effects')).toHaveAttribute('aria-selected', 'true')
  await expect(presses(page)).toHaveCount(0)
  for (let i = 0; i < 2; i++) await addLongWait()
  expect(await pressNumbers(page)).toEqual(['4', '5'])
  await goToList(page, 'Main list')
  expect(await pressNumbers(page)).toEqual(['1', '2', '3'])
}

test('each list has its own cues and its own place, and GO and Stop act on the one in front', async () => {
  ;({ app, page } = await launchApp())
  await twoLists()
  await setGuardWindow(page, 0)

  // Standing on cue 2 of the main list; the effects list's place is where it was left, on the
  // cue last added there. Its hand is put on its first cue.
  await selectPress(pressNumbered(page, '2'))
  await goToList(page, 'Effects')
  await expectSelected(pressNumbered(page, '5'))
  await selectPress(pressNumbered(page, '4'))

  await go(page, 'key')
  await expectRunning(pressNumbered(page, '4'))
  await expectSelected(pressNumbered(page, '5'))

  // Back on the main list, the hand is where it was left, and GO fires from there.
  await goToList(page, 'Main list')
  await expectSelected(pressNumbered(page, '2'))
  await expectRunning(pressNumbered(page, '1'), false)
  await expectRunning(pressNumbered(page, '2'), false)
  // The effects list says it has something playing while it is not on screen.
  await expectListPlaying(listNamed(page, 'Effects'))
  await expectListPlaying(listNamed(page, 'Main list'), false)
  await go(page, 'key')
  await expectRunning(pressNumbered(page, '2'))
  await expectListPlaying(listNamed(page, 'Main list'))
  await expect(transport(page)).toHaveAttribute('data-running', '2')

  // Stop is the list in front's: the effects cue plays on.
  await stop(page, 'key')
  await expectRunning(pressNumbered(page, '2'), false)
  await expectListPlaying(listNamed(page, 'Main list'), false)
  await expectListPlaying(listNamed(page, 'Effects'))
  await expect(transport(page)).toHaveAttribute('data-running', '1')

  // The Show room has the same names to go to, and nothing about them to change.
  await chooseRoom(page, 'Show')
  expect(await listNames(page)).toEqual(['Main list', 'Effects'])
  await expectListPlaying(listNamed(page, 'Effects'))
  await goToList(page, 'Effects')
  await expectRunning(pressNumbered(page, '4'))
  await listNamed(page, 'Effects').click()
  await expect(listPanel(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Another list' })).toHaveCount(0)
})

test('a press dropped on a list’s name moves to that list, a group goes whole, and one undo puts it back', async () => {
  ;({ app, page } = await launchApp())
  await twoLists()

  await pressNumbered(page, '1').locator('.rd-title').dragTo(listNamed(page, 'Effects'))
  expect(await pressNumbers(page)).toEqual(['2', '3'])
  await goToList(page, 'Effects')
  expect(await pressNumbers(page)).toEqual(['4', '5', '1'])
  await undo(page)
  expect(await pressNumbers(page)).toEqual(['4', '5'])
  await goToList(page, 'Main list')
  expect(await pressNumbers(page)).toEqual(['1', '2', '3'])

  // A group with two cues inside it: one press, and both go with it.
  await standAtTheEnd(page)
  await addCue(page, 'Group')
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  await expect(presses(page)).toHaveCount(4)
  const group = presses(page).nth(3)
  await selectPress(group)
  await expect(group.locator('.rd-tl-row')).toHaveCount(2)

  await group.locator('.rd-title').dragTo(listNamed(page, 'Effects'))
  expect(await pressNumbers(page)).toEqual(['1', '2', '3'])

  await goToList(page, 'Effects')
  await expect(presses(page)).toHaveCount(3)
  await selectPress(presses(page).nth(2))
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'group')
  await expect(sentence(page)).toContainText('Run the 2 things inside')
  await expect(presses(page).nth(2).locator('.rd-tl-row')).toHaveCount(2)

  // The undo is read on both lists: which one it leaves in front is not what is on trial.
  await undo(page)
  await goToList(page, 'Effects')
  expect(await pressNumbers(page)).toEqual(['4', '5'])
  await goToList(page, 'Main list')
  await expect(presses(page)).toHaveCount(4)
  await selectPress(presses(page).nth(3))
  await expect(sentence(page)).toContainText('Run the 2 things inside')
  await expect(presses(page).nth(3).locator('.rd-tl-row')).toHaveCount(2)
})

test('a list is renamed, coloured, made a wall, moved and deleted, each one undo, and saved with the show', async () => {
  ;({ app, page } = await launchApp())
  await twoLists()

  // Its name is typed over where it stands, and one undo gives the old one back.
  await openList(page, 'Effects')
  await expect(saying()).toHaveText('This list is a running order.')
  const name = page.getByRole('textbox', { name: 'List name' })
  await name.fill('Spot effects')
  await name.press('Enter')
  await closeList(page)
  expect(await listNames(page)).toEqual(['Main list', 'Spot effects'])
  await undo(page)
  expect(await listNames(page)).toEqual(['Main list', 'Effects'])

  // The words of its sentence are what it is.
  await openList(page, 'Effects')
  await chooseWord(word(listPanel(page), 'running order'), 'Wall of buttons')
  await expect(wall(page)).toBeVisible()
  await offer('A colour').click()
  await wordEditor(page).getByRole('button', { name: 'blue', exact: true }).click()
  await expect(saying()).toHaveText('This list is a wall of buttons, marked blue.')
  await closeList(page)
  await undo(page)
  await openList(page, 'Effects')
  await expect(saying()).toHaveText('This list is a wall of buttons.')
  await closeList(page)
  await redo(page)

  // Alt and an arrow walk a list along the row.
  await goToList(page, 'Main list')
  await listNamed(page, 'Effects').focus()
  await page.keyboard.press('Alt+ArrowLeft')
  expect(await listNames(page)).toEqual(['Effects', 'Main list'])
  await undo(page)
  expect(await listNames(page)).toEqual(['Main list', 'Effects'])

  // Saved, the file carries the lists and each cue's list.
  const saved = path.join(root, 'Lists.cuerunner')
  await app.evaluate(async ({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, saved)
  await fileMenu(page, 'save-as')
  await expect.poll(() => fs.existsSync(saved)).toBe(true)
  const file = JSON.parse(fs.readFileSync(saved, 'utf-8')) as {
    cueLists: Array<{ id: string; name: string; color?: string; cart?: boolean }>
    cues: Array<{ number: string; listId?: string }>
  }
  expect(file.cueLists.map(list => [list.name, list.color ?? 'none', list.cart === true]))
    .toEqual([['Main list', 'none', false], ['Effects', 'blue', true]])
  expect(file.cues.map(cue => [cue.number, cue.listId ?? 'main']))
    .toEqual([['1', 'main'], ['2', 'main'], ['3', 'main'], ['4', file.cueLists[1].id], ['5', file.cueLists[1].id]])

  // Deleting asks first, and counts what goes with it.
  await openList(page, 'Effects')
  const bin = listPanel(page).getByRole('button', { name: 'Delete this list' })
  await bin.click()
  const asks = page.getByRole('alertdialog', { name: 'Delete this list' })
  await expect(asks).toContainText('Delete Effects and its 2 cues? Undo brings them back.')
  await asks.getByRole('button', { name: 'Keep', exact: true }).click()
  await expect(asks).toHaveCount(0)
  expect(await listNames(page)).toEqual(['Main list', 'Effects'])
  await bin.click()
  await asks.getByRole('button', { name: 'Delete', exact: true }).click()
  // One plain list is left, so there is no row of lists, and the main list is in front.
  await expect(lists(page)).toHaveCount(0)
  expect(await pressNumbers(page)).toEqual(['1', '2', '3'])
  await undo(page)
  expect(await listNames(page)).toEqual(['Main list', 'Effects'])
  await goToList(page, 'Effects')
  await expect(wallButtons(page)).toHaveCount(2)

  // The main list cannot be deleted: it is where a cue with no list runs.
  await openList(page, 'Main list')
  await expect(bin).toBeDisabled()
  await expect(bin).toHaveAttribute('title', 'This list came with the show, and stays')
})

test('a wall plays its buttons, and a button given a key plays from any list', async () => {
  ;({ app, page } = await launchApp())
  await twoLists()
  await goToList(page, 'Effects')
  await page.keyboard.press('F6')
  await expect(wallButtons(page)).toHaveCount(2)

  // A button's key is caught from the keyboard. A key the window already answers is refused
  // with the reason, and the button goes on waiting.
  const second = wallButtons(page).nth(1)
  const cap = second.locator('.rd-ls-cap')
  await expect(cap).toHaveText('2')
  await cap.click()
  await expect(cap).toHaveText('Press a key')
  await page.keyboard.press('Space')
  await expect(second.locator('.rd-ls-tile-hint')).toHaveText('Space already does something in the window')
  await expect(transport(page)).toHaveAttribute('data-running', '0')
  await page.keyboard.press('q')
  await expect(cap).toHaveText('Q')
  await expect(cap).toHaveAttribute('data-own', 'true')

  // From the main list, the key plays the button behind it.
  await goToList(page, 'Main list')
  await selectPress(pressNumbered(page, '1'))
  await page.keyboard.press('q')
  await expectListPlaying(listNamed(page, 'Effects'))
  await expectRunning(pressNumbered(page, '1'), false)
  await goToList(page, 'Effects')
  await expect(second).toHaveAttribute('data-state', 'playing')
  await expect(wallButtons(page).nth(0)).toHaveAttribute('data-state', 'idle')
})

test('a list left out tonight fires nothing, and says so', async () => {
  ;({ app, page } = await launchApp())
  await twoLists()
  await openList(page, 'Effects')
  await offer('Leave it out tonight').click()
  await expect(saying()).toHaveText('This list is a running order. It is left out tonight.')
  await closeList(page)
  await expect(listNamed(page, 'Effects')).toHaveAttribute('data-out', 'true')
  await expect(listNamed(page, 'Main list')).toHaveAttribute('data-out', 'false')

  await selectPress(pressNumbered(page, '4'))
  await go(page, 'key')
  await openActivity(page)
  await expect(logLine(page, 'not fired: the list “Effects” is left out tonight')).toHaveCount(1)
  await expect(transport(page)).toHaveAttribute('data-running', '0')
  await goToPage(page, 'Order')
  await expectRunning(pressNumbered(page, '4'), false)

  // Put back in the show by the same word, it fires again.
  await openList(page, 'Effects')
  await chooseWord(word(listPanel(page), 'left out tonight'), 'In the show')
  await expect(saying()).toHaveText('This list is a running order.')
  await closeList(page)
  await selectPress(pressNumbered(page, '4'))
  await go(page, 'key')
  await expectRunning(pressNumbered(page, '4'))
})

test('a remote names a list over OSC: GO and STOP on it, and /go stays the list in front’s', async () => {
  ;({ app, page } = await launchApp())
  const port = await oscPortOfItsOwn(page)
  await twoLists()
  await selectPress(pressNumbered(page, '1'))
  const effects = listNamed(page, 'Effects')

  // GO on the effects list, by name, with the main list in front.
  await expect.poll(async () => {
    await sendOsc(port, '/list/Effects/go')
    return effects.locator('.rd-ls-live').count()
  }).toBeGreaterThan(0)
  await expect(listNamed(page, 'Main list')).toHaveAttribute('aria-selected', 'true')
  await expectRunning(pressNumbered(page, '1'), false)

  // /go is the list in front's.
  await sendOsc(port, '/go')
  await expectRunning(pressNumbered(page, '1'))

  // QLab's /cue_id/{list id}/stop, the way a QLab remote names a list.
  const id = await effects.getAttribute('data-list-id')
  await sendOsc(port, `/cue_id/${id}/stop`)
  await expectListPlaying(effects, false)
  await expectRunning(pressNumbered(page, '1'))

  // /cuerunner/list/2/select brings the second list to the front.
  await sendOsc(port, '/cuerunner/list/2/select')
  await expect(effects).toHaveAttribute('aria-selected', 'true')
  expect(await pressNumbers(page)).toEqual(['4', '5'])
})

function artTimecode(hours: number, minutes: number, seconds: number, frames: number): Buffer {
  const packet = Buffer.alloc(19)
  packet.write('Art-Net\0', 0, 'latin1')
  packet[9] = 0x97
  packet[11] = 14
  packet[14] = frames
  packet[15] = seconds
  packet[16] = minutes
  packet[17] = hours
  packet[18] = 1
  return packet
}

test('each list follows the clock at its own offset, or not at all', async () => {
  ;({ app, page } = await launchApp())
  const port = 47900 + Math.floor(Math.random() * 90)
  // Where the clock arrives is this computer's: Settings, Timecode, as Art-Net on a port.
  const clock = await openSetup(page, 'Timecode')
  const arrives = clock.locator('.rd-row').filter({ hasText: 'The clock arrives as' })
  await chooseWord(word(clock, 'choose how'), 'Art-Net, over the network')
  // The port is a word only once this computer has taken the choice.
  await expect(arrives).toContainText('Art-Net on port')
  await typeWord(word(arrives, /^\d+$/), port)
  await expect(arrives).toContainText(`Art-Net on port ${port}`)
  await expect(clock.locator('.rd-st-standing')).toContainText('On. Listening for the clock.')
  await closeSheet(clock)
  await goToPage(page, 'Order')

  const waitAt = async (label: string): Promise<void> => {
    await addCue(page, 'Wait')
    await addLine(page, 'A message from other gear')
    await wordEditor(page).getByRole('button', { name: 'Timecode', exact: true }).click()
    const field = wordEditor(page).locator('input')
    await field.fill(label)
    await field.press('Enter')
    await expect(line(page, `Also fires when the timecode reaches ${label}.`)).toHaveCount(1)
  }
  // A cue in the main list, and one in each of two more lists, all on 01:00:01:00.
  await waitAt('01:00:01:00')
  for (const name of ['Later', 'Off']) {
    await addList(page, name)
    await waitAt('01:00:01:00')
  }
  // "Later" sits a second further on the clock; "Off" does not follow it.
  await openList(page, 'Later')
  // The clause arrives with its first word open.
  await offer('Timecode').click()
  await wordEditor(page).getByRole('button', { name: 'Follow timecode', exact: true }).click()
  await expect(saying()).toHaveText('This list is a running order. Its cues follow timecode, on time.')
  await typeWord(word(listPanel(page), 'on time'), 25)
  await expect(saying()).toHaveText('This list is a running order. Its cues follow timecode, 25 frames late.')
  await openList(page, 'Off')
  await offer('Timecode').click()
  await wordEditor(page).getByRole('button', { name: 'Ignore timecode', exact: true }).click()
  await expect(saying()).toHaveText('This list is a running order. Its cues ignore timecode.')
  await closeList(page)

  const socket = createSocket('udp4')
  sockets.push(socket)
  // The clock starts at 01:00:00:00 and runs at 25 frames a second.
  let frame = 0
  timers.push(setInterval(() => {
    const total = 90_000 + frame++
    socket.send(artTimecode(Math.floor(total / 90_000), Math.floor(total / 1500) % 60, Math.floor(total / 25) % 60, total % 25), port, '127.0.0.1')
  }, 40))

  await openActivity(page)
  await expect(logLine(page, 'Triggered by timecode 01:00:01:00')).toHaveCount(1, { timeout: 10_000 })
  await expect(logLine(page, 'Triggered by timecode 01:00:02:00')).toHaveCount(1, { timeout: 10_000 })
  // The clock is let run well past both frames: the list that does not follow it stayed quiet.
  await expect.poll(() => frame, { timeout: 10_000 }).toBeGreaterThan(90)
  await expect(logLine(page, /Triggered by timecode/)).toHaveCount(2)
  await expect(logLine(page, '3 Wait')).toHaveCount(0)
})
