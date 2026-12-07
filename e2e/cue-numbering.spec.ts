/**
 * A new cue's number follows the show it is added to.
 *
 * The number used to come from a counter the window kept, started at 1 with the app and
 * never told about a show that was opened: the first cue added to the demo was a second
 * cue 1, and a show made after it began wherever the last one's count had got to. The
 * reference page promises "next free", so that is what is on trial — against an opened
 * show, and against a new one made after it. A cue put in part-way down takes a number
 * between its neighbours, the way a late cue is written into a prompt book.
 */
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  addCue, cueNumber, cuePanel, fileMenu, press, pressAt, presses, pressNumbered, pressNumbers, runningOrder,
  selectedPress, selectPress, sentence, standAtTheEnd
} from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
})

test.afterAll(async () => {
  await closeApp(app)
})

/** The numbers the shipped demo's cues carry, read from the file the app opens. */
function demoCueNumbers(): number[] {
  const demo = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'resources/demo/Demo Show.cuerunner'), 'utf-8')
  ) as { cues: Array<{ number: string }> }
  return demo.cues.filter(cue => cue.number !== '').map(cue => Number(cue.number))
}

test('a cue added at the end of an opened show takes the number after its highest', async () => {
  await page.getByRole('button', { name: 'Open the demo show' }).click()
  await expect(press(page, 'House music')).toBeVisible()
  // What its highest number is comes from the shipped file rather than from the rows on screen.
  const highest = Math.max(...demoCueNumbers())
  expect(highest).toBeGreaterThan(1)

  // Standing at the end of the show: the new cue goes last and is the one held.
  await standAtTheEnd(page)
  await addCue(page, 'Wait')

  await expect(selectedPress(page)).toHaveAttribute('data-number', String(highest + 1))
  await expect(cueNumber(page)).toHaveValue(String(highest + 1))
})

test('a cue added part-way down takes a number between its neighbours, and no other cue is renumbered', async () => {
  const before = await pressNumbers(page)
  // Rain is cue 3 and Thunder cue 4.
  await selectPress(press(page, 'Rain'))
  await addCue(page, 'Wait')

  await expect(selectedPress(page)).toHaveAttribute('data-number', '3.5')
  const after = await pressNumbers(page)
  expect(after.filter(number => number !== '3.5')).toEqual(before)
  expect(after.indexOf('3.5')).toBe(after.indexOf('3') + 1)
})

/** A new, empty show: the one before it has edits, and New's prompt is answered Don't Save. */
async function newShow(): Promise<void> {
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as typeof dialog.showMessageBox
  })
  await fileMenu(page, 'new')
  await expect(runningOrder(page)).toHaveAttribute('data-empty', 'true')
}

test('a new show starts at cue 1, whatever the last one reached', async () => {
  // The demo has an edit in it now, so New asks; the answer is Don't Save.
  await newShow()

  await addCue(page, 'Wait')
  await expect(selectedPress(page)).toHaveAttribute('data-number', '1')
  await addCue(page, 'Wait')
  await expect(selectedPress(page)).toHaveAttribute('data-number', '2')
})

/** The number of the one thing inside the selected group, read where that thing is opened from the group. */
async function numberOfTheThingInside(): Promise<string> {
  const group = await selectedPress(page).getAttribute('data-press')
  await cuePanel(page).locator('.rd-para-name').click()
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'stop')
  const number = await cueNumber(page).inputValue()
  // Back to the group it is in: the press is the row, and its number is the way onto it.
  await selectPress(page.locator(`[data-press="${group}"]`))
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'group')
  return number
}

// A copy is a new cue. It used to be numbered after its original — "4 copy", then
// "4 copy copy" — in a column with no room for the word, and a duplicated group's children
// kept their originals' numbers, so the show had two of each.
test('a duplicate takes the next free number, and so does every cue in a duplicated group', async () => {
  await newShow()
  await addCue(page, 'Wait')
  await addCue(page, 'Group')
  // Added with the group selected, so it lands inside it: a third cue, and no third press.
  await addCue(page, 'Stop')
  expect(await pressNumbers(page)).toEqual(['1', '2'])
  await expect(cueNumber(page)).toHaveValue('3')

  await selectPress(pressNumbered(page, '2'))
  await runningOrder(page).press('ControlOrMeta+d')
  await expect(presses(page)).toHaveCount(3)
  expect(await pressNumbers(page)).toEqual(['1', '2', '4'])
  // One press was selected and one press is: the copy, with its own copy of the child in it.
  await expect(selectedPress(page)).toHaveCount(1)
  await expect(selectedPress(page)).toHaveAttribute('data-number', '4')
  await expect(sentence(page)).toContainText('Run the 1 thing inside')
  expect(await numberOfTheThingInside()).toBe('5')

  // The copy is what is selected, so the same press again duplicates the copy — and only
  // the copy: its child is not duplicated a second time inside it.
  await runningOrder(page).press('ControlOrMeta+d')
  await expect(presses(page)).toHaveCount(4)
  expect(await pressNumbers(page)).toEqual(['1', '2', '4', '6'])
  await expect(selectedPress(page)).toHaveAttribute('data-number', '6')
  await expect(sentence(page)).toContainText('Run the 1 thing inside')
  expect(await numberOfTheThingInside()).toBe('7')
})

// A number is text — the reference gives `12.5` and `LX 12` — and it is drawn in a column
// of its own beside the name: one that broke onto two lines, or ran out over the name,
// would be a row nobody can read at a glance.
test('a number is drawn on one line, whole when it fits and cut short clear of the name when it does not', async () => {
  await newShow()
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  const row = pressAt(page, 1)
  const number = row.locator('.rd-num')

  /** How the number is drawn: its lines, whether it is cut, and where it ends against the name. */
  const drawn = (): Promise<{ lines: number; cut: boolean; clearOfName: boolean; insideRow: boolean }> =>
    number.evaluate(element => {
      const box = element.getBoundingClientRect()
      const rowBox = element.closest('[data-press]')!.getBoundingClientRect()
      const name = element.closest('[data-press]')!.querySelector('.rd-title')!.getBoundingClientRect()
      const style = getComputedStyle(element)
      const lineHeight = parseFloat(style.lineHeight)
      const text = element.scrollHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
      return {
        lines: Math.round(text / lineHeight),
        cut: element.scrollWidth > element.clientWidth,
        clearOfName: box.right <= name.left + 0.5,
        insideRow: box.left >= rowBox.left && box.top >= rowBox.top && box.bottom <= rowBox.bottom + 0.5
      }
    })

  const setNumber = async (text: string): Promise<void> => {
    await cueNumber(page).fill(text)
    await cueNumber(page).press('Enter')
    await expect(row).toHaveAttribute('data-number', text)
    await expect(number).toHaveText(text)
  }

  for (const fits of ['12.5', '100.5', 'LX 12']) {
    await setNumber(fits)
    expect(await drawn(), `"${fits}" is whole, on one line`).toEqual({
      lines: 1, cut: false, clearOfName: true, insideRow: true
    })
  }

  const long = 'Preshow-A.15 (alt)'
  await setNumber(long)
  expect(await drawn(), 'a long number is cut, on one line').toEqual({
    lines: 1, cut: true, clearOfName: true, insideRow: true
  })
  // It is cut with a mark that says so, and what the mark took is a hover away.
  await expect(number).toHaveCSS('text-overflow', 'ellipsis')
  await expect(number).toHaveAttribute('title', long)
})
