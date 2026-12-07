// The shape of the cue panel: a cue is its sentence, and what is under it is only what that
// cue has been given. Ways of firing wait behind one quiet line until one is asked for, a way
// back appears only on what has been changed, and a place on a timeline is said only inside
// a group that runs on one.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addClause, addCue, addLine, chooseWord, cuePanel, line, pressAt, removeLine, selectPress, sentence, timeline,
  timelineBar, timelineRows, typeWord, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

/** The quiet line a cue's ways of firing wait behind until it is pressed. */
const howElse = () => cuePanel(page).getByRole('button', { name: 'How else it is fired' })

test('a new cue is its sentence and nothing else, and each way of firing it is a line of its own once asked for', async () => {
  await addCue(page, 'Wait')
  await expect(sentence(page)).toHaveText('Wait 2s. Then wait for GO.')
  // Nothing about firing is laid out on a cue that is only fired by GO.
  await expect(cuePanel(page).locator('.rd-line')).toHaveCount(0)
  await expect(howElse()).toBeVisible()
  await expect(cuePanel(page).getByRole('button', { name: 'A message from other gear' })).toHaveCount(0)

  await addLine(page, 'A message from other gear')
  await wordEditor(page).getByRole('button', { name: 'OSC', exact: true }).click()
  await wordEditor(page).locator('input').fill('/eos/cue/12/fire')
  await wordEditor(page).locator('input').press('Enter')

  // What the cue answers to is counted by reading it: one line for each.
  await expect(line(page, /^Also fires when/)).toHaveText(['Also fires when the OSC message /eos/cue/12/fire arrives.'])

  await addLine(page, 'A message from other gear')
  await wordEditor(page).getByRole('button', { name: 'OSC', exact: true }).click()
  await wordEditor(page).locator('input').fill('/eos/cue/13/fire')
  await wordEditor(page).locator('input').press('Enter')
  await expect(line(page, /^Also fires when/)).toHaveCount(2)
})

test('the way back shows only on what has been changed', async () => {
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  await selectPress(pressAt(page, 0))
  // A cue as it was made has nothing to put back: no line, and no cross.
  await expect(cuePanel(page).locator('.rd-drop')).toHaveCount(0)

  // A wait after it means something once the next cue starts when this one ends.
  await chooseWord(word(sentence(page), 'wait for GO'), 'start the next one when this ends')
  await addLine(page, 'A wait after it')
  await typeWord(word(line(page, /^After it ends/), '0s'), 1.5)

  // The one thing that was changed has its line, and the cross that puts it back; what was
  // left alone (what it does if it is fired again) has neither.
  await expect(line(page, /^After it ends/)).toHaveText('After it ends, wait 1.5s before the next one.')
  await expect(line(page, /^After it ends/).locator('.rd-drop')).toHaveAttribute('title', 'No wait after it')
  await expect(cuePanel(page).locator('.rd-drop')).toHaveCount(1)
  await expect(line(page, /^If it is fired again/)).toHaveCount(0)

  // The cross puts it back as a plain cue has it, and goes with the line.
  await removeLine(line(page, /^After it ends/))
  await expect(cuePanel(page).locator('.rd-drop')).toHaveCount(0)
  // Asked for again, the wait is none: it was put back, not hidden.
  await addLine(page, 'A wait after it')
  await expect(word(line(page, /^After it ends/), '0s')).toBeVisible()
})

test('a place on a timeline is said only in a group that runs on one', async () => {
  const group = () => pressAt(page, 0)
  await addCue(page, 'Group')
  await chooseWord(word(sentence(page), 'one after another'), 'together, each at its own time')
  await addCue(page, 'Wait')
  await addCue(page, 'OSC')
  await expect(timelineRows(group())).toHaveCount(2)

  // The delay in its sentence is where the cue sits on the group's clock: its bar starts there,
  // and it is not a wait the cue has on top of its place.
  const start = async (): Promise<number> => {
    const track = (await timelineRows(group()).nth(1).locator('.rd-tl-track').boundingBox())!
    const bar = (await timelineBar(group(), 1).boundingBox())!
    return bar.x - track.x
  }
  expect(await start()).toBeLessThan(1)
  await addClause(page, 'A delay first')
  await typeWord(word(sentence(page), '0s'), 3)
  await expect(sentence(page)).toHaveText(/^After 3s, send /)
  await expect.poll(start).toBeGreaterThan(20)
  await expect(group().locator('.rd-thing-time')).toHaveText('3s')
  await expect(line(page, /^From its place on the timeline/)).toHaveCount(0)

  // The same group run one after another has no clock to place it on: the cue's sentence
  // no longer says a time, and the press is only as long as the wait inside it.
  await selectPress(group())
  await chooseWord(word(sentence(page), 'together, each at its own time'), 'one after another')
  await expect(group().locator('.rd-thing-time')).toHaveText('2s')
  await timelineRows(group()).nth(1).locator('.rd-tl-name').click()
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'osc')
  await expect(sentence(page)).toHaveText(/^Send /)
  await expect(timeline(group())).toBeVisible()
})
