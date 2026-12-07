// Copy and paste of cues: Edit → Copy, Cut and Paste reach the running order as they reach a
// text field, and so do their keys. A paste lands after the cue the operator stands on, in
// the group that cue is in, which is also how a cue is taken out of a group or put into one.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addCue, cueName, cuePanel, expectSelected, holdPresses, nameCue, press, pressAt, presses, pressNames, runningOrder,
  selectPress, sentence, undo
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
  // A previous test wrote cues to the real OS clipboard, which persists across restarts on macOS and Windows.
  await app.evaluate(({ clipboard }) => clipboard.clear())
})

test.afterEach(async () => {
  await closeApp(app)
})

/** What Edit → Copy / Cut / Paste do: the window's own editing command, sent to what has focus. */
async function edit(command: 'copy' | 'cut' | 'paste'): Promise<void> {
  await app.evaluate(({ BrowserWindow }, verb) => {
    const contents = BrowserWindow.getAllWindows()[0].webContents
    if (verb === 'copy') contents.copy()
    else if (verb === 'cut') contents.cut()
    else contents.paste()
  }, command)
}

/** Each press as its number and what kind of thing it does. */
async function shape(): Promise<string[]> {
  return presses(page).evaluateAll(rows => rows.map(row =>
    `${row.getAttribute('data-number')} ${row.querySelector('.rd-thing')?.getAttribute('data-type')}`))
}

test('Edit → Copy and Paste duplicate the selection after the cue the operator stands on', async () => {
  await addCue(page, 'Wait')
  await addCue(page, 'Fade')
  await addCue(page, 'Stop')
  await holdPresses(pressAt(page, 0), pressAt(page, 1))

  await edit('copy')
  await selectPress(pressAt(page, 2))
  await edit('paste')

  await expect(presses(page)).toHaveCount(5)
  expect(await shape()).toEqual(['1 wait', '2 fade', '3 stop', '4 wait', '5 fade'])
  // The first copy is what the operator holds now.
  await expectSelected(pressAt(page, 3))

  // The paste was one edit, however many cues it brought.
  await undo(page)
  await expect(presses(page)).toHaveCount(3)
})

test('Cut takes the cues out, and they paste back in somewhere else', async () => {
  await addCue(page, 'Wait')
  await addCue(page, 'Stop')
  await selectPress(pressAt(page, 0))
  await edit('cut')
  await expect(presses(page)).toHaveCount(1)

  await selectPress(pressAt(page, 0))
  await edit('paste')
  await expect.poll(shape).toEqual(['2 stop', '3 wait'])
})

test('Ctrl+C and Ctrl+V are the same copy and paste, from the keyboard', async () => {
  await addCue(page, 'Wait')
  await selectPress(pressAt(page, 0))
  // Nothing has been copied yet, so a paste brings nothing.
  await runningOrder(page).press('ControlOrMeta+v')
  await runningOrder(page).press('ControlOrMeta+c')
  await runningOrder(page).press('ControlOrMeta+v')

  await expect.poll(shape).toEqual(['1 wait', '2 wait'])

  // And Ctrl+X takes the copy out again.
  await runningOrder(page).press('ControlOrMeta+x')
  await expect.poll(shape).toEqual(['1 wait'])
})

test('a copy made in a text field is the field’s, not the cues', async () => {
  await addCue(page, 'Wait')
  await selectPress(pressAt(page, 0))
  await cueName(page).click()
  await cueName(page).selectText()
  await edit('copy')
  await selectPress(pressAt(page, 0))
  await edit('paste')
  // Nothing pasted into the order: the field's text was what was copied. The copy and the
  // paste are waited on by a second, real one, which lands where the first would have.
  await edit('copy')
  await edit('paste')
  await expect(presses(page)).toHaveCount(2)
})

test('a cue cut from inside a group and pasted after a cue outside it is out of the group', async () => {
  await addCue(page, 'Wait')
  await nameCue(page, 'Outside')
  await addCue(page, 'Group')
  for (const name of ['Stays', 'Leaves']) {
    await addCue(page, 'Wait')
    await nameCue(page, name)
  }
  expect(await pressNames(page)).toEqual(['Outside', 'Group'])

  // The group lists what is inside it; opening one from there puts the hand on it.
  await selectPress(press(page, 'Group'))
  await cuePanel(page).locator('.rd-para-name', { hasText: 'Leaves' }).click()
  await expect(cueName(page)).toHaveValue('Leaves')
  // The hand is on the panel, not the list: Cut there still means the cue it shows.
  await edit('cut')
  await selectPress(press(page, 'Outside'))
  await edit('paste')

  // A press of its own, between the two, said the way a cue outside any group is said.
  await expect.poll(() => pressNames(page)).toEqual(['Outside', 'Leaves', 'Group'])
  await expect(sentence(page)).toHaveText('Wait 2s. Then wait for GO.')
  await selectPress(press(page, 'Group'))
  await expect(cuePanel(page).locator('.rd-para-name')).toHaveText(['Stays'])

  // And back in: pasted while standing on a thing inside the group, it joins that group.
  await selectPress(press(page, 'Leaves'))
  await edit('cut')
  await selectPress(press(page, 'Group'))
  await cuePanel(page).locator('.rd-para-name', { hasText: 'Stays' }).click()
  await expect(cueName(page)).toHaveValue('Stays')
  await edit('paste')
  await expect.poll(() => pressNames(page)).toEqual(['Outside', 'Group'])
  await selectPress(press(page, 'Group'))
  await expect(cuePanel(page).locator('.rd-para-name')).toHaveText(['Stays', 'Leaves'])
})
