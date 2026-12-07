// A group that runs its cues together, each at its own time, and the timeline it is laid out
// on. There is no timeline panel: a press with more than one thing in it opens where it
// stands in the running order when it is the selected one, each thing a bar on the press's
// own clock. How the group runs is a word of its sentence.
//
// The tests are one story told in order, in one app.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import {
  addCue, chooseWord, cuePanel, expectRunning, expectSelected, go, line, openWord, pressAt, presses, selectPress, sentence,
  setGuardWindow, standAtTheEnd, stop, timeline, timelineBar, timelineRows, typeWord, waitUntilNothingRuns, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
  await setGuardWindow(page, 0)
})

test.afterAll(async () => {
  await closeApp(app)
})

const group = () => pressAt(page, 0)

test('how a group runs its cues is a word of its sentence, and "together, each at its own time" is one of the ways', async () => {
  await addCue(page, 'Group')
  await expect(sentence(page)).toHaveText('Run the things inside one after another. Then wait for GO.')

  const ways = await openWord(word(sentence(page), 'one after another'))
  await expect(ways.getByRole('button')).toHaveText([
    'one after another', 'together, each at its own time', 'one for each GO', 'one at random each time'
  ])
  await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)
})

test('a group set to run together says what that means', async () => {
  await chooseWord(word(sentence(page), 'one after another'), 'together, each at its own time')
  await expect(sentence(page)).toHaveText('Run the things inside together, each at its own time. Then wait for GO.')
  await expect(line(page, 'Each one starts after its own delay, counted from GO.')).toHaveCount(1)
})

test('an empty group says so, on its row and under its sentence, and has no timeline to open', async () => {
  await expect(group().locator('.rd-thing-words')).toHaveText('empty')
  await expect(line(page, 'Nothing is inside it yet. While this group is chosen, what you add goes inside it.')).toHaveCount(1)
  await expect(timeline(group())).toHaveCount(0)
})

test('one cue inside the group is read on the group’s row; a second opens the timeline, a bar each', async () => {
  // The group is still selected, so what is added goes inside it. It is still one press of GO.
  await addCue(page, 'Wait')
  await expect(presses(page)).toHaveCount(1)
  await expectSelected(group())
  await expect(group().locator('.rd-thing-words')).toHaveText('Wait')
  await expect(group().locator('.rd-thing-time')).toHaveText('2s')
  await expect(timeline(group())).toHaveCount(0)

  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), '2s'), 3)
  await expect(presses(page)).toHaveCount(1)
  await expect(timeline(group())).toBeVisible()
  await expect(timelineRows(group())).toHaveCount(2)
  await expect(group().locator('.rd-thing-words')).toHaveText('2 things')
})

test('each thing is named beside its bar', async () => {
  await expect(timelineRows(group()).locator('.rd-tl-name')).toHaveText(['Wait', 'Wait'])
})

test('run together, both bars start at GO, and the press is as long as the longer of them', async () => {
  const first = (await timelineBar(group(), 0).boundingBox())!
  const second = (await timelineBar(group(), 1).boundingBox())!
  expect(Math.abs(second.x - first.x)).toBeLessThan(1)
  // 2s beside 3s, on one clock.
  expect(second.width / first.width).toBeCloseTo(1.5, 1)
  await expect(group().locator('.rd-thing-time')).toHaveText('3s')
  // The ruler counts the press's own clock from GO.
  await expect(timeline(group()).locator('.rd-tl-ruler i').first()).toHaveText('0')
})

test('a press on a bar chooses that thing, and the cue panel is about it', async () => {
  await timelineBar(group(), 0).click()
  await expect(timelineRows(group()).nth(0)).toHaveAttribute('data-sel', 'true')
  await expect(timelineRows(group()).nth(1)).toHaveAttribute('data-sel', 'false')
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'wait')
  await expect(sentence(page)).toHaveText('Wait 2s.')
  // Its press is still the selected one, and still open: a bar that is only pressed moves nothing.
  await expectSelected(group())
  await expect(timeline(group())).toBeVisible()

  await timelineRows(group()).nth(1).locator('.rd-tl-name').click()
  await expect(timelineRows(group()).nth(1)).toHaveAttribute('data-sel', 'true')
  await expect(sentence(page)).toHaveText('Wait 3s.')
})

test('the timeline sits inside its row: no bar and no name reaches past it', async () => {
  // The last bar ends at the press's own length, where a timeline that filled its row to the
  // edge would have it under the cue panel.
  const row = (await group().boundingBox())!
  const frame = (await timeline(group()).boundingBox())!
  expect(frame.x).toBeGreaterThanOrEqual(row.x)
  expect(frame.x + frame.width).toBeLessThanOrEqual(row.x + row.width)
  for (const index of [0, 1]) {
    const name = (await timelineRows(group()).nth(index).locator('.rd-tl-name').boundingBox())!
    const bar = (await timelineBar(group(), index).boundingBox())!
    expect(name.x).toBeGreaterThanOrEqual(frame.x + 8)
    expect(bar.x).toBeGreaterThanOrEqual(name.x + name.width)
    expect(bar.x + bar.width).toBeLessThanOrEqual(frame.x + frame.width - 8)
  }
})

test('set back to "one after another", the second bar starts where the first ends', async () => {
  // A press on the row's number is the group itself again, not one of the things inside it.
  await group().locator('.rd-num').click()
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'group')
  await chooseWord(word(sentence(page), 'together, each at its own time'), 'one after another')
  await expect(sentence(page)).toHaveText('Run the 2 things inside one after another. Then wait for GO.')
  await expect(line(page, 'Each one starts after its own delay, counted from GO.')).toHaveCount(0)

  // Still one open press, on one clock: 2s, then 3s.
  await expect(group().locator('.rd-thing-time')).toHaveText('5s')
  await expect(timelineRows(group())).toHaveCount(2)
  await expect.poll(async () => {
    const first = (await timelineBar(group(), 0).boundingBox())!
    const second = (await timelineBar(group(), 1).boundingBox())!
    return Math.abs(second.x - (first.x + first.width))
  }).toBeLessThan(1)
})

// A press on the open press's ruler is where the next GO starts a group run together: what lies
// before that moment is passed over, and the press runs on from there. Pressed near the start or
// end of a bar it is that bar's edge. GO takes the place; leaving the group lets go of it.
test('a press on the ruler sets where the group starts from, and leaving the group clears it', async () => {
  await chooseWord(word(sentence(page), 'one after another'), 'together, each at its own time')
  // The second wait runs long enough to be watched: 2s and 20s, both from GO.
  await timelineBar(group(), 1).click()
  await typeWord(word(sentence(page), '3s'), 20)
  await expect(sentence(page)).toHaveText('Wait 20s.')
  await selectPress(group())
  const ruler = timeline(group()).locator('.rd-tl-ruler > div')
  const from = timeline(group()).locator('.rd-tl-from')
  await expect(from).toHaveCount(0)

  /** A press on the ruler at the end of the first bar, a pixel or two short of it. */
  const pressAtTheFirstEnd = async (): Promise<void> => {
    const bar = (await timelineBar(group(), 0).boundingBox())!
    const box = (await ruler.boundingBox())!
    await page.mouse.click(bar.x + bar.width - 2, box.y + box.height / 2)
  }
  await pressAtTheFirstEnd()
  // It lands on the bar's end: two seconds in.
  await expect(from).toHaveText('2s')

  // GO runs the group from there: the 2s wait is over by then, and the 20s one plays on.
  await go(page)
  await selectPress(group())
  await expectRunning(group())
  await expect(timelineRows(group()).nth(1)).toHaveAttribute('data-live', 'true')
  await expect(timelineRows(group()).nth(0)).toHaveAttribute('data-live', 'false')
  // It started two seconds in, so the line is already past the first bar.
  const line = (await timeline(group()).locator('.rd-tl-now').boundingBox())!
  const first = (await timelineBar(group(), 0).boundingBox())!
  expect(line.x).toBeGreaterThanOrEqual(first.x + first.width - 2)
  // GO took the place: the next one is from the top.
  await expect(from).toHaveCount(0)
  await stop(page)
  await waitUntilNothingRuns(page)

  // Set again, then the hand leaves the group: the place goes with it.
  await selectPress(group())
  await pressAtTheFirstEnd()
  await expect(from).toHaveText('2s')
  await standAtTheEnd(page)
  await selectPress(group())
  await expect(from).toHaveCount(0)
  await go(page)
  await selectPress(group())
  await expect(timelineRows(group()).nth(0)).toHaveAttribute('data-live', 'true')
  await stop(page)
  await waitUntilNothingRuns(page)

  // Its time pressed takes it away too.
  await selectPress(group())
  await pressAtTheFirstEnd()
  await from.click()
  await expect(from).toHaveCount(0)
})
