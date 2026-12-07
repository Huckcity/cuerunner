// A group that runs its cues together, each at its own time: how it is laid out on the open
// press's timeline, and how it runs. GO starts every cue at its own moment after the press, the
// press is running for as long as the slowest of them, and Stop takes all of it away.
//
// GO moves the hand on, and a press shows its timeline only while it is the selected one: to
// read which of its things are running now, each test selects the group again after GO.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import {
  addCue, chooseRoom, chooseWord, cuePanel, expectNext, expectRunning, expectSelected, go, pressAt, presses,
  selectPress, sentence, slideBar, standby, stop, timeline, timelineBar, timelineRows, transport, typeWord,
  waitUntilNothingRuns, word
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
const thing = (index: number): Locator => timelineRows(group()).nth(index)
const bar = (index: number): Locator => timelineBar(group(), index)

/**
 * A group run "together, each at its own time" holding a wait for each entry, the group
 * selected and its timeline open. A wait is put at its moment the way an operator does it:
 * its bar is slid clear of GO, then the time is typed into the word that appears in its
 * sentence ("After 1.5s, …").
 */
async function waitsOnATimeline(waits: Array<{ seconds: number; at?: number }>): Promise<void> {
  await addCue(page, 'Group')
  await chooseWord(word(sentence(page), 'one after another'), 'together, each at its own time')
  for (const wait of waits) {
    await addCue(page, 'Wait')
    await typeWord(word(sentence(page), '2s'), wait.seconds)
  }
  await expect(presses(page)).toHaveCount(1)
  // One thing in a press is read on its row; the timeline opens for two or more.
  await expect(timelineRows(group())).toHaveCount(waits.length > 1 ? waits.length : 0)
  for (const [index, wait] of waits.entries()) {
    if (wait.at === undefined || wait.at === 0) continue
    await slideBar(bar(index), 60)
    await expect(sentence(page)).toContainText(/^After [\d.]+s, /)
    await typeWord(sentence(page).locator('.rd-tok').first(), wait.at)
    await expect(sentence(page)).toContainText(`After ${wait.at}s, `)
  }
  await selectPress(group())
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'group')
}

/** GO on the group, then the group selected again so its timeline is on screen while it runs. */
async function goAndWatch(): Promise<void> {
  await expectNext(group())
  await go(page)
  await selectPress(group())
  await expect(timeline(group())).toBeVisible()
}

// ── How it is laid out ─────────────────────────────────────────────────────────

test('every cue in the group is a named bar, and the group is one press of GO', async () => {
  await waitsOnATimeline([{ seconds: 0.2 }, { seconds: 0.2 }, { seconds: 0.2 }])
  await expect(presses(page)).toHaveCount(1)
  await expect(timelineRows(group()).locator('.rd-tl-name')).toHaveText(['Wait', 'Wait', 'Wait'])
  await expect(group().locator('.rd-thing-words')).toHaveText('3 things')
  await expect(sentence(page)).toHaveText('Run the 3 things inside together, each at its own time. Then wait for GO.')
  await expect(standby(page)).toHaveText('1 Group')
})

test('a cue set to start later sits to the right of one that starts at GO, by that much', async () => {
  await waitsOnATimeline([{ seconds: 1 }, { seconds: 1, at: 2 }])
  const first = (await bar(0).boundingBox())!
  const second = (await bar(1).boundingBox())!
  // The first is one second wide, so two seconds on is two of its widths along.
  expect(Math.abs(second.x - (first.x + 2 * first.width))).toBeLessThan(1.5)
  // The press is as long as its last thing reaches.
  await expect(group().locator('.rd-thing-time')).toHaveText('3s')

  // A press on the bar chooses that cue: its own sentence says when it starts.
  await bar(1).click()
  await expect(thing(1)).toHaveAttribute('data-sel', 'true')
  await expect(thing(0)).toHaveAttribute('data-sel', 'false')
  await expect(sentence(page)).toHaveText('After 2s, wait 1s.')
  await expectSelected(group())
})

test('a bar slid to the right starts its cue later, and the time is read above it while it is held', async () => {
  await waitsOnATimeline([{ seconds: 0.5 }, { seconds: 0.5 }, { seconds: 0.5 }])
  const before = (await bar(2).boundingBox())!
  const scale = before.width / 0.5

  await slideBar(bar(2), 2 * scale, async () => {
    await expect(timeline(group()).locator('.rd-tl-readout')).toHaveText('2s')
    await expect(bar(2)).toHaveAttribute('data-dragging', 'true')
  })

  await expect(thing(2)).toHaveAttribute('data-sel', 'true')
  await expect(sentence(page)).toHaveText('After 2s, wait 0.5s.')
  await expect(group().locator('.rd-thing-time')).toHaveText('2.5s')
  // The others stayed at GO, and the group is still one press.
  expect(Math.abs((await bar(0).boundingBox())!.x - (await bar(1).boundingBox())!.x)).toBeLessThan(1)
  await expect(presses(page)).toHaveCount(1)
})

// ── How it runs ────────────────────────────────────────────────────────────────

test('GO on the group runs it, and every cue that starts at GO starts together', async () => {
  await waitsOnATimeline([{ seconds: 20 }, { seconds: 20 }])

  await goAndWatch()
  await expectRunning(group())
  await expect(thing(0)).toHaveAttribute('data-live', 'true')
  await expect(thing(1)).toHaveAttribute('data-live', 'true')

  // Stop takes the press and everything in it away at once.
  await stop(page)
  await expectRunning(group(), false)
  await expect(thing(0)).toHaveAttribute('data-live', 'false')
  await expect(thing(1)).toHaveAttribute('data-live', 'false')
  await waitUntilNothingRuns(page)
})

test('the slowest cue decides when the group is done', async () => {
  await waitsOnATimeline([{ seconds: 0.5 }, { seconds: 3 }])

  await goAndWatch()
  await expectRunning(group())
  await expect(thing(1)).toHaveAttribute('data-live', 'true')

  // The short one ends first, and the press is still running: the long one is still going.
  await expect(thing(0)).toHaveAttribute('data-live', 'false')
  await expectRunning(group())
  await expect(thing(1)).toHaveAttribute('data-live', 'true')

  // When the long one ends, so does the press.
  await expect(thing(1)).toHaveAttribute('data-live', 'false')
  await expectRunning(group(), false)
  await waitUntilNothingRuns(page)
})

test('a cue set to start later starts later, while the first is still running', async () => {
  await waitsOnATimeline([{ seconds: 20 }, { seconds: 20, at: 1.5 }])

  await goAndWatch()
  // The first starts with the press; the second has a second and a half to wait.
  await expect(thing(0)).toHaveAttribute('data-live', 'true')
  await expect(thing(1)).toHaveAttribute('data-live', 'false')
  await expectRunning(group())

  await expect(thing(1)).toHaveAttribute('data-live', 'true')
  await expect(thing(0)).toHaveAttribute('data-live', 'true')

  await stop(page)
  await waitUntilNothingRuns(page)
})

test('a group with one cue in it runs that cue and is done when it is', async () => {
  await waitsOnATimeline([{ seconds: 0.5 }])
  await expect(group().locator('.rd-thing-time')).toHaveText('0.5s')

  await go(page)
  await expect(transport(page)).not.toHaveAttribute('data-running', '0')
  await waitUntilNothingRuns(page)
  await expectRunning(group(), false)
})

test('in the Show room the group is one thing playing, counted down to its slowest cue', async () => {
  await waitsOnATimeline([{ seconds: 20 }, { seconds: 40, at: 2 }])
  await chooseRoom(page, 'Show')
  await go(page)

  const playing = page.locator('.rd-snd')
  await expect(playing).toHaveCount(1)
  await expect(playing.locator('strong')).toHaveText('Group')
  // 2s in, then 40s: the press has 42 seconds to run.
  await expect(playing.locator('.rd-snd-time')).toHaveText(/^−0:(42|41|40|3\d)$/)

  await stop(page)
  await expect(playing).toHaveCount(0)
})

// While the press runs, a line crosses its bars at the moment it has reached, moving on with the
// clock; it is drawn where the clock says (a bar is a second wide here, so 1.5s in is a bar and
// a half from GO), passes the short bar once that one is done, and goes when the press ends.
test('a line crosses the bars at the moment the press has reached while it runs, and goes when it ends', async () => {
  await waitsOnATimeline([{ seconds: 1 }, { seconds: 4 }])
  const now = timeline(group()).locator('.rd-tl-now')
  await expect(now).toHaveCount(0)

  await goAndWatch()
  await expect(now).toHaveCount(1)
  await expectRunning(group())

  /** Where the line is, and the moment it says it stands for, read in one frame; and where a second is. */
  const reading = (): Promise<{ x: number; ms: number; zero: number; second: number }> => page.evaluate(() => {
    const line = document.querySelector<HTMLElement>('.rd-press[data-sel="true"] .rd-tl-now')!
    const bar = document.querySelector<HTMLElement>('.rd-press[data-sel="true"] .rd-tl-clip')!.getBoundingClientRect()
    const box = line.getBoundingClientRect()
    return { x: box.x + box.width / 2, ms: Number(line.dataset.ms), zero: bar.x, second: bar.width }
  })
  const first = await reading()
  // It stands where its moment is on the clock.
  expect(Math.abs(first.x - (first.zero + (first.ms / 1000) * first.second))).toBeLessThan(2)

  // The short one ends, and the line is past its bar while the long one plays on.
  await expect(thing(0)).toHaveAttribute('data-live', 'false')
  await expect.poll(async () => (await reading()).x).toBeGreaterThan(first.zero + first.second)
  const later = await reading()
  expect(later.ms).toBeGreaterThan(first.ms)
  expect(Math.abs(later.x - (later.zero + (later.ms / 1000) * later.second))).toBeLessThan(2)
  await expect(thing(1)).toHaveAttribute('data-live', 'true')

  // When the press is done, so is the line.
  await expectRunning(group(), false)
  await expect(now).toHaveCount(0)
  await waitUntilNothingRuns(page)
})

test('Stop takes the line away with the press', async () => {
  await waitsOnATimeline([{ seconds: 20 }, { seconds: 20 }])
  await goAndWatch()
  const now = timeline(group()).locator('.rd-tl-now')
  await expect(now).toHaveCount(1)
  await stop(page)
  await expectRunning(group(), false)
  await expect(now).toHaveCount(0)
  await waitUntilNothingRuns(page)
})
