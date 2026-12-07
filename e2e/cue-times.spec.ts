// A cue's times, typed where they are read. The classic list had a cell for each; here a time
// is a word of the cue's own sentence (how long, the delay before it) or a line under it (the
// wait after it), and the row reads how long the press is.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addClause, addCue, addLine, chooseWord, line, pressAt, pressNumbered, removeLine, selectPress, sentence, typeWord,
  word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

test('a wait’s length is a word of its sentence, and its row reads the same length', async () => {
  await addCue(page, 'Wait')
  const row = pressAt(page, 0)
  await expect(row.locator('.rd-thing-time')).toHaveText('2s')

  await typeWord(word(sentence(page), '2s'), 4.5)
  await expect(sentence(page)).toHaveText('Wait 4.5s. Then wait for GO.')
  await expect(row.locator('.rd-thing-time')).toHaveText('4.5s')

  // Past a minute the row counts in minutes, as a running time is read.
  await typeWord(word(sentence(page), '4.5s'), 65)
  await expect(row.locator('.rd-thing-time')).toHaveText('1:05')
  await expect(sentence(page)).toHaveText('Wait 65s. Then wait for GO.')
})

test('a delay before a cue starts its sentence, and is taken away by setting it to nothing', async () => {
  await addCue(page, 'Stop')
  await expect(sentence(page)).not.toContainText('After')

  await addClause(page, 'A delay first')
  await wordEditor(page).locator('input').fill('2.5')
  await wordEditor(page).locator('input').press('Enter')
  await expect(sentence(page)).toContainText(/^After 2\.5s, stop /)

  // It is read back from the cue, not from the panel: another cue and back again.
  await addCue(page, 'Wait')
  await selectPress(pressNumbered(page, '1'))
  await expect(sentence(page)).toContainText(/^After 2\.5s, stop /)

  await typeWord(word(sentence(page), '2.5s'), 0)
  await expect(sentence(page)).toContainText(/^Stop /)
})

test('a wait after a cue is a line under it, offered only where something is waiting for the cue to end', async () => {
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  await selectPress(pressAt(page, 0))
  // Nothing follows this cue by itself, so a wait after it would hold nothing up.
  await chooseWord(word(sentence(page), 'wait for GO'), 'start the next one when this ends')

  await addLine(page, 'A wait after it')
  await typeWord(line(page, /After it ends/).locator('.rd-tok'), 1.5)
  await expect(line(page, /After it ends/)).toHaveText(/After it ends, wait 1\.5s before the next one\./)

  // The press now runs through both cues, and its row reads the whole of it: 2s, the 1.5s between, 2s.
  await expect(pressAt(page, 0).locator('.rd-thing-time').last()).toHaveText('5.5s')

  await removeLine(line(page, /After it ends/))
  await expect(pressAt(page, 0).locator('.rd-thing-time').last()).toHaveText('4s')
})
