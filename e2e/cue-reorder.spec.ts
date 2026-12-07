// Reordering the running order by the mouse. A row is a press of GO, so what is dragged is
// the whole press: a group goes with everything inside it, and a drop on the floor under the
// last row is the end of the show, never the inside of the group above. A press let go low on a
// group's row goes inside it; a cue inside a group is picked up by its name wherever the group
// lists it (the open press's clock, the group's paragraph in the cue panel, the one line of a
// group with one cue) and let go out of the group or in another place inside it.
// Each scenario needs a clean show, so every test launches its own app.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import {
  addCue, addLine, chooseWord, cueName, cuePanel, expectSelected, holdPresses, line, nameCue, press, presses, pressNames,
  pressNumbers, renameField, runningOrder, selectPress, sentence, standAtTheEnd, timeline, timelineRows, undo, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

/** The floor under the last row: the one place to aim at for "the end of the show". */
const floor = (): Locator => page.locator('.rd-order-end')

/** Picks a press up by its name and lets it go on another row (it lands in front of it) or on the floor. */
async function drag(name: string, onto: Locator): Promise<void> {
  await press(page, name).locator('.rd-title').dragTo(onto)
}

/** The names of the things inside a group, read where the cue panel lists them under the group's sentence. */
async function inside(group: string): Promise<string[]> {
  await selectPress(press(page, group))
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'group')
  return cuePanel(page).locator('.rd-para-name').allInnerTexts()
}

/** A group with these waits inside it, added after whatever is selected. */
async function addGroupOf(...children: string[]): Promise<void> {
  await addCue(page, 'Group')
  for (const child of children) {
    // Added with the group (or the last thing put in it) selected, so it lands inside.
    await addCue(page, 'Wait')
    await nameCue(page, child)
  }
}

test('dragging a group carries its children along', async () => {
  await addCue(page, 'Wait')
  await nameCue(page, 'Before')
  await addGroupOf('First', 'Second')
  expect(await pressNames(page)).toEqual(['Before', 'Group'])

  await drag('Group', press(page, 'Before'))

  // The group lands above the wait with both children still inside it, in their order.
  await expect.poll(() => pressNames(page)).toEqual(['Group', 'Before'])
  expect(await inside('Group')).toEqual(['First', 'Second'])
})

test('a group let go on the floor under it stays where it is, with what is inside it', async () => {
  await addGroupOf('Only')
  expect(await pressNames(page)).toEqual(['Group'])

  await drag('Group', floor())

  // Still one press, still a show (not the empty one), and the child is still the group's.
  await expect(presses(page)).toHaveCount(1)
  expect(await pressNames(page)).toEqual(['Group'])
  expect(await inside('Group')).toEqual(['Only'])
  await expect(sentence(page)).toContainText('Run the 1 thing inside')
})

test('dropping onto the floor below the rows lands at the top level, not in the group above', async () => {
  await addCue(page, 'Wait')
  await nameCue(page, 'Loose')
  await addGroupOf('Held')
  expect(await pressNames(page)).toEqual(['Loose', 'Group'])

  // The floor under the last row is the end of the show. A drop there that joined the group
  // above would leave nowhere to aim at to put a cue after a group that ends the show.
  await drag('Loose', floor())

  await expect.poll(() => pressNames(page)).toEqual(['Group', 'Loose'])
  // It is a press of its own, said the way a cue outside any group is said…
  await selectPress(press(page, 'Loose'))
  await expect(sentence(page)).toHaveText('Wait 2s. Then wait for GO.')
  // …and the group holds what it held.
  expect(await inside('Group')).toEqual(['Held'])
})

test('a press that starts the next one too is moved with the cue it starts', async () => {
  for (const name of ['One', 'Two', 'Three']) {
    await addCue(page, 'Wait')
    await nameCue(page, name)
  }
  // One and Two become a single press of GO.
  await selectPress(press(page, 'One'))
  await chooseWord(word(sentence(page), 'wait for GO'), 'start the next one too')
  await expect(presses(page)).toHaveCount(2)
  expect(await pressNumbers(page)).toEqual(['1', '3'])

  await drag('One', floor())

  // Both cues of the press went, in their order: Three is first, and the press is still one row.
  await expect.poll(() => pressNumbers(page)).toEqual(['3', '1'])
  await selectPress(press(page, 'One'))
  await expect(cuePanel(page).locator('.rd-para-name')).toHaveText(['Two'])

  // One drag, one undo: the press goes back whole, not one of its cues at a time.
  await undo(page)
  await expect.poll(() => pressNumbers(page)).toEqual(['1', '3'])
  await selectPress(press(page, 'One'))
  await expect(cuePanel(page).locator('.rd-para-name')).toHaveText(['Two'])
})

// The order's file-drop veil is raised and lowered by counting drag enters and leaves, and a
// reorder used to be counted too: its drop is taken by the row before the order sees it, so
// every reorder left the count one high. The next file dragged over the order and away again
// left the veil over it until a file was actually dropped.
test('a file dragged over the order and away leaves no drop veil behind, after a reorder', async () => {
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  expect(await pressNumbers(page)).toEqual(['1', '2', '3'])

  // A real reorder, by the mouse: this is what left the count high.
  await presses(page).first().locator('.rd-title').dragTo(floor())
  await expect.poll(() => pressNumbers(page)).toEqual(['2', '3', '1'])

  // A file from the desktop cannot be dragged by the suite, so the two events the order
  // hears from one are sent to it: over the order, and away again without a drop. Each is
  // waited on by what it does to the window.
  const fileDrag = (type: 'dragenter' | 'dragleave'): Promise<void> => page.evaluate(type => {
    const order = document.querySelector('.rd-order')
    if (order === null) throw new Error('no running order on screen')
    const data = new DataTransfer()
    data.items.add(new File(['RIFF'], 'sting.wav', { type: 'audio/wav' }))
    order.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }))
  }, type)

  await fileDrag('dragenter')
  // The veil did come up — otherwise its absence below would prove nothing.
  await expect(page.locator('.rd-dropveil')).toHaveText('Drop to add')
  await fileDrag('dragleave')

  await expect(page.locator('.rd-dropveil')).toHaveCount(0)
  await expect(runningOrder(page)).toHaveAttribute('data-files-over', 'false')
})

// ── Into a group, out of it, and inside it ─────────────────────────────────────

/** The low part of a group's row: a press let go there goes inside the group, at its end. */
const inside_ = { targetPosition: { x: 120, y: 36 } }

/** The name of one of a group's cues on the open press's clock. */
const onTheClock = (group: string, name: string): Locator =>
  timelineRows(press(page, group)).filter({ has: page.locator('.rd-tl-name', { hasText: name }) })

/** The name of one of a group's cues in the group's paragraph in the cue panel. */
const inThePanel = (name: string): Locator =>
  cuePanel(page).locator('.rd-para-item').filter({ has: page.locator('.rd-para-name', { hasText: name }) })

test('a press let go low on a group\'s row goes inside it, at its end, and one undo takes it out again', async () => {
  await addCue(page, 'Wait')
  await nameCue(page, 'Loose')
  await addGroupOf('First', 'Second')
  expect(await pressNames(page)).toEqual(['Loose', 'Group'])

  await press(page, 'Loose').locator('.rd-title').dragTo(press(page, 'Group'), inside_)

  await expect.poll(() => pressNames(page)).toEqual(['Group'])
  expect(await inside('Group')).toEqual(['First', 'Second', 'Loose'])

  await undo(page)
  await expect.poll(() => pressNames(page)).toEqual(['Loose', 'Group'])
  expect(await inside('Group')).toEqual(['First', 'Second'])
})

test('a press let go on the top edge of a group\'s row lands in front of the group, not inside it', async () => {
  await addGroupOf('Held')
  await standAtTheEnd(page)
  await addCue(page, 'Wait')
  await nameCue(page, 'Loose')
  expect(await pressNames(page)).toEqual(['Group', 'Loose'])

  await press(page, 'Loose').locator('.rd-title').dragTo(press(page, 'Group'), { targetPosition: { x: 120, y: 3 } })

  await expect.poll(() => pressNames(page)).toEqual(['Loose', 'Group'])
  expect(await inside('Group')).toEqual(['Held'])
})

test('several held rows let go on a group all go inside it, in their order', async () => {
  await addGroupOf('Held')
  await standAtTheEnd(page)
  for (const name of ['One', 'Two']) {
    await addCue(page, 'Wait')
    await nameCue(page, name)
  }
  await holdPresses(press(page, 'One'), press(page, 'Two'))

  await press(page, 'Two').locator('.rd-title').dragTo(press(page, 'Group'), inside_)

  await expect.poll(() => pressNames(page)).toEqual(['Group'])
  expect(await inside('Group')).toEqual(['Held', 'One', 'Two'])
})

test('a cue picked up by its name on the open press\'s clock leaves the group where it is let go', async () => {
  await addGroupOf('First', 'Second', 'Third')
  await selectPress(press(page, 'Group'))
  await expect(timelineRows(press(page, 'Group'))).toHaveCount(3)

  await onTheClock('Group', 'Second').locator('.rd-tl-name').dragTo(floor())

  await expect.poll(() => pressNames(page)).toEqual(['Group', 'Second'])
  expect(await inside('Group')).toEqual(['First', 'Third'])
  // It is a press of its own now, said the way a cue outside any group is said.
  await selectPress(press(page, 'Second'))
  await expect(sentence(page)).toHaveText('Wait 2s. Then wait for GO.')

  // One move, one undo: it is back inside, in its place.
  await undo(page)
  await expect.poll(() => pressNames(page)).toEqual(['Group'])
  expect(await inside('Group')).toEqual(['First', 'Second', 'Third'])
})

test('a group\'s cues are put in another order by their names, on the clock and in the cue panel', async () => {
  await addGroupOf('First', 'Second', 'Third')
  await selectPress(press(page, 'Group'))

  // On the clock: Third let go on First goes in front of it.
  await onTheClock('Group', 'Third').locator('.rd-tl-name').dragTo(onTheClock('Group', 'First'))
  await expect(timelineRows(press(page, 'Group')).locator('.rd-tl-name')).toHaveText(['Third', 'First', 'Second'])
  await expect(cuePanel(page).locator('.rd-para-name')).toHaveText(['Third', 'First', 'Second'])

  // In the panel's paragraph: First let go on Third goes in front of it.
  await inThePanel('First').locator('.rd-para-name').dragTo(inThePanel('Third'))
  await expect(cuePanel(page).locator('.rd-para-name')).toHaveText(['First', 'Third', 'Second'])
  await expect(timelineRows(press(page, 'Group')).locator('.rd-tl-name')).toHaveText(['First', 'Third', 'Second'])
  // Still one press of GO: moving inside a group moves nothing on the running order.
  expect(await pressNames(page)).toEqual(['Group'])

  // Each move is one undo.
  await undo(page)
  await expect(cuePanel(page).locator('.rd-para-name')).toHaveText(['Third', 'First', 'Second'])
})

test('a cue picked up from one group\'s clock and let go low on another group\'s row moves into that group', async () => {
  await addGroupOf('A1', 'A2')
  await standAtTheEnd(page)
  await addGroupOf('B1')
  await nameGroup(1, 'Other')
  await selectPress(presses(page).nth(0))

  await onTheClock('Group', 'A2').locator('.rd-tl-name').dragTo(press(page, 'Other'), inside_)

  await expect.poll(() => inside('Other')).toEqual(['B1', 'A2'])
  expect(await inside('Group')).toEqual(['A1'])
})

test('a group with one cue in it: the line on its row opens the cue, and takes it out of the group', async () => {
  await addGroupOf('Only')
  await standAtTheEnd(page)
  await addCue(page, 'Wait')
  await nameCue(page, 'After')
  const group = press(page, 'Group')
  const lone = group.locator('.rd-lone')
  await expect(timeline(group)).toHaveCount(0)
  await expect(lone).toContainText('Only')

  // The first press is on the group, as a press anywhere on its row is.
  await lone.click()
  await expectSelected(group)
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'group')
  // The next opens the cue inside it; the group is still the press the hand is on.
  await lone.click()
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'wait')
  await expect(cueName(page)).toHaveValue('Only')
  await expect(lone).toHaveAttribute('data-sel', 'true')
  await expectSelected(group)
  // Its number is the group again.
  await group.locator('.rd-num').click()
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'group')

  // Picked up by that line, it leaves the group, in front of the row it is let go on.
  await lone.dragTo(press(page, 'After'), { targetPosition: { x: 120, y: 3 } })
  await expect.poll(() => pressNames(page)).toEqual(['Group', 'Only', 'After'])
  await expect(group.locator('.rd-thing-words')).toHaveText('empty')
})

// The mark for a way of firing besides GO sits on the title's line. A press is still picked up
// anywhere on that line, the mark too, and a double click there still opens the name to rename.
test('a press that a key fires is dragged by its mark as by its name, and renamed where it stands', async () => {
  await addCue(page, 'Wait')
  await nameCue(page, 'First')
  await addCue(page, 'Wait')
  await nameCue(page, 'Keyed')
  await addLine(page, 'A key to fire it')
  const catcher = wordEditor(page).getByRole('button', { name: 'Press the key now' })
  await expect(catcher).toBeFocused()
  await page.keyboard.press('Shift+F8')
  await expect(line(page, /Also fires when .*F8 is pressed\./)).toHaveCount(1)
  const keyed = press(page, 'Keyed')
  await expect(keyed.locator('.rd-fires')).toContainText('F8')

  await keyed.locator('.rd-fires').dragTo(press(page, 'First'), { targetPosition: { x: 120, y: 3 } })
  await expect.poll(() => pressNames(page)).toEqual(['Keyed', 'First'])

  await keyed.locator('.rd-title').dblclick()
  await expect(renameField(page)).toBeFocused()
  await renameField(page).fill('Keyed again')
  await renameField(page).press('Enter')
  await expect.poll(() => pressNames(page)).toEqual(['Keyed again', 'First'])
  await expect(press(page, 'Keyed again').locator('.rd-fires')).toContainText('F8')
})

/** Names the group at a row by its cue panel. */
async function nameGroup(index: number, name: string): Promise<void> {
  await selectPress(presses(page).nth(index))
  await nameCue(page, name)
}
