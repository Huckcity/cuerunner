// Sliding a bar on an open press's timeline: let go close to where another bar starts or ends,
// it lands flush against it, by whichever of its own ends is nearer; let go anywhere else it
// stays where it was put, to the tenth of a second. While it is held, a line marks the edge it
// is lying against and the time it would land on is read above it.
//
// The lengths here are off the tenth-of-a-second grid on purpose: a bar that only rounded to
// the nearest tenth could not land on them.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import {
  addCue, chooseWord, expectSelected, openWord, pressAt, presses, sentence, slideBar, timeline, timelineBar,
  timelineRows, typeWord, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

const group = (): Locator => pressAt(page, 0)
const bar = (index: number): Locator => timelineBar(group(), index)
const flush = (): Locator => timeline(group()).locator('.rd-tl-flush')

/**
 * When a thing of the open press starts, in seconds after GO, as its own sentence holds it:
 * "After 2.05s, wait 2s." The word shows a tenth; its field holds the whole of it. A thing
 * that starts at GO has no such clause.
 */
async function startsAt(index: number): Promise<number> {
  await timelineRows(group()).nth(index).locator('.rd-tl-name').click()
  await expect(timelineRows(group()).nth(index)).toHaveAttribute('data-sel', 'true')
  if (!(await sentence(page).innerText()).startsWith('After ')) return 0
  const editor = await openWord(sentence(page).locator('.rd-tok').first())
  const value = Number(await editor.locator('input').inputValue())
  await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)
  return value
}

/** Pixels to a second on the open timeline, read off a bar whose length is known. */
async function pxPerSecond(index: number, seconds: number): Promise<number> {
  return (await bar(index).boundingBox())!.width / seconds
}

/**
 * A group run "together, each at its own time", with a wait of each of these lengths inside
 * it, all starting at GO, and its timeline open.
 */
async function waitsOnATimeline(lengths: number[]): Promise<void> {
  await addCue(page, 'Group')
  await chooseWord(word(sentence(page), 'one after another'), 'together, each at its own time')
  for (const seconds of lengths) {
    await addCue(page, 'Wait')
    await typeWord(word(sentence(page), '2s'), seconds)
  }
  await expect(presses(page)).toHaveCount(1)
  await expectSelected(group())
  await expect(timelineRows(group())).toHaveCount(lengths.length)
}

test('a bar let go near the end of the one before it lands flush against it', async () => {
  await waitsOnATimeline([2.05, 2])
  const scale = await pxPerSecond(1, 2)
  const first = (await bar(0).boundingBox())!

  // Its start is left 5px short of where the first bar ends.
  await slideBar(bar(1), 2.05 * scale - 5, async () => {
    await expect(flush()).toBeVisible()
    // The line is on the edge the bar locked onto: the end of the first bar.
    const mark = (await flush().boundingBox())!
    expect(Math.abs(mark.x + mark.width / 2 - (first.x + first.width))).toBeLessThan(1.5)
    const held = (await bar(1).boundingBox())!
    expect(Math.abs(held.x - (first.x + first.width))).toBeLessThan(1.5)
  })
  await expect(flush()).toHaveCount(0)

  expect(await startsAt(1)).toBe(2.05)
  await expect(sentence(page)).toContainText('wait 2s.')
  expect(await startsAt(0)).toBe(0)
})

test('a bar let go with its end near the start of the one after it lands ending there', async () => {
  await waitsOnATimeline([1.25, 1])
  // The second wait is put at 4s: slid clear of everything, then its time typed.
  await slideBar(bar(1), 3 * await pxPerSecond(1, 1))
  await expect(sentence(page)).toContainText(/^After [\d.]+s, wait 1s\.$/)
  await typeWord(sentence(page).locator('.rd-tok').first(), 4)
  await expect(sentence(page)).toHaveText('After 4s, wait 1s.')

  // The first is 1.25s long, so flush against the second it starts at 2.75s. It is let go
  // with its end 4px past the second's start.
  const scale = await pxPerSecond(1, 1)
  await slideBar(bar(0), 2.75 * scale + 4, async () => {
    await expect(flush()).toBeVisible()
    const second = (await bar(1).boundingBox())!
    const held = (await bar(0).boundingBox())!
    expect(Math.abs(held.x + held.width - second.x)).toBeLessThan(1.5)
  })

  expect(await startsAt(0)).toBe(2.75)
  expect(await startsAt(1)).toBe(4)
})

test('a bar let go away from every edge stays where it was put, to the tenth of a second', async () => {
  await waitsOnATimeline([0.5, 0.5, 0.5])
  const scale = await pxPerSecond(2, 0.5)

  // 1.52s is a second clear of the nearest edge in the press.
  await slideBar(bar(2), 1.52 * scale, async () => {
    await expect(timeline(group()).locator('.rd-tl-readout')).toHaveText('1.5s')
    await expect(flush()).toHaveCount(0)
  })

  expect(await startsAt(2)).toBe(1.5)
  await expect(sentence(page)).toHaveText('After 1.5s, wait 0.5s.')
})

test('a bar slid back near GO lands on it, and a bar that is only pressed does not move', async () => {
  await waitsOnATimeline([2.05, 1])
  await slideBar(bar(1), 2.05 * await pxPerSecond(1, 1) - 5)
  expect(await startsAt(1)).toBe(2.05)

  // A press that does not travel: the bar is chosen and stays flush where it was.
  await bar(1).click()
  expect(await startsAt(1)).toBe(2.05)

  // Back to within a few pixels of the start of the press, with its own end near nothing.
  await slideBar(bar(1), -(2.05 * await pxPerSecond(1, 1)) + 4, async () => {
    await expect(flush()).toBeVisible()
  })
  expect(await startsAt(1)).toBe(0)
  await expect(sentence(page)).toHaveText('Wait 1s.')
})
