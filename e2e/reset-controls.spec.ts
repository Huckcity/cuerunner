// The way back to a plain cue. A cue says only what it does beyond a plain one, so each of
// those things has its way back where it is set: a level that is slid has the place it rests
// beside the slider (shown only while the level is away from it, so it is also the mark that
// the cue was changed here), a line that was added has a cross that takes it out and puts back
// what it set, and a clause typed down to nothing leaves the sentence.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  addClause, addLine, addSound, cueAction, expectDisarmed, line, openWord, pressAt, removeLine, sentence, typeWord,
  word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page
let root: string

/** A second of tone: a sound cue is made from a file. */
function writeWav(filePath: string): void {
  const sampleRate = 48000
  const frames = sampleRate
  const dataBytes = frames * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + dataBytes, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(dataBytes, 40)
  for (let i = 0; i < frames; i++) buffer.writeInt16LE(Math.round(Math.sin(i / 20) * 4000), 44 + i * 2)
  fs.writeFileSync(filePath, buffer)
}

test.beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-reset-'))
  const file = path.join(root, 'tone.wav')
  writeWav(file)
  ;({ app, page } = await launchApp())
  await addSound(app, page, file)
  await expect(sentence(page)).toHaveText(/^Play tone\.wav at 100%, once\. Then wait for GO\./)
})

test.afterEach(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

/** Puts an open word down again, and waits until it is. */
async function closeWord(): Promise<void> {
  await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)
}

/** The slider of an open word, what it reads beside it, and the button that takes it back to rest. */
function slide(editor: Locator, rest: string): { range: Locator; reads: Locator; back: Locator } {
  return { range: editor.locator('input[type=range]'), reads: editor.locator('.rd-slide > b'), back: editor.locator('.rd-slide button', { hasText: rest }) }
}

test('a level that is slid has the way back to where it rests beside it', async () => {
  // Speed is not said until it is asked for, and arrives resting at normal.
  await addLine(page, 'Speed')
  const speed = slide(wordEditor(page), 'Normal')
  await expect(speed.reads).toHaveText('1.00×')
  await expect(speed.back).toBeHidden()

  await speed.range.fill('2')
  await expect(speed.reads).toHaveText('2.00×')
  await expect(line(page, /^Plays at/)).toHaveText(/speed, which makes it higher too\.$/)
  await expect(speed.back).toBeVisible()

  await speed.back.click()
  await expect(speed.reads).toHaveText('1.00×')
  await expect(speed.back).toBeHidden()
  // Back at normal there is nothing to say: put down, the line leaves the cue.
  await closeWord()
  await expect(line(page, /^Plays at/)).toHaveCount(0)

  // The cue's level is a word of its sentence.
  const volume = slide(await openWord(word(sentence(page), '100%')), 'Full')
  await expect(volume.back).toBeHidden()
  await volume.range.fill('0.3')
  await expect(volume.reads).toHaveText('30%')
  await expect(volume.back).toBeVisible()
  await volume.back.click()
  await expect(volume.reads).toHaveText('100%')
  await expect(volume.back).toBeHidden()
  await closeWord()
  await expect(sentence(page)).toHaveText(/^Play tone\.wav at 100%, once\./)

  await addLine(page, 'Left or right')
  const pan = slide(wordEditor(page), 'Middle')
  await expect(pan.back).toBeHidden()
  await pan.range.fill('-0.5')
  await expect(pan.reads).toHaveText('50% to the left')
  await expect(pan.back).toBeVisible()
  await pan.back.click()
  await expect(pan.reads).toHaveText('in the middle')
  await expect(pan.back).toBeHidden()
})

test('a line that was added is taken out by its cross, which puts back what it set', async () => {
  await addLine(page, 'Speed')
  await slide(wordEditor(page), 'Normal').range.fill('1.5')
  await closeWord()
  const speed = line(page, /^Plays at/)
  await expect(speed).toHaveText(/Plays at 1\.5× speed/)

  await removeLine(speed)

  // It is offered again as something the cue does not do, and comes back resting at normal.
  await addLine(page, 'Speed')
  await expect(slide(wordEditor(page), 'Normal').reads).toHaveText('1.00×')
})

test('a clause typed down to nothing leaves the sentence, and is offered again', async () => {
  await addClause(page, 'A fade in')
  await typeWord(word(sentence(page), '0s'), 1.5)
  await expect(sentence(page)).toHaveText(/^Play tone\.wav at 100%, once, fading in over 1\.5s\. Then wait for GO\./)

  await typeWord(word(sentence(page), '1.5s'), 0)
  await expect(sentence(page)).toHaveText(/^Play tone\.wav at 100%, once\. Then wait for GO\./)
  const offered = await openWord(sentence(page).locator('.rd-tok-add'))
  await expect(offered.getByRole('button', { name: 'A fade in', exact: true })).toBeVisible()
})

test('a cue skipped tonight is put back by the same eye', async () => {
  await cueAction(page, 'Skip this cue tonight').click()
  await expectDisarmed(pressAt(page, 0))
  await expect(cueAction(page, 'Skip this cue tonight')).toHaveCount(0)

  await cueAction(page, 'Put this cue back in the show').click()
  await expectDisarmed(pressAt(page, 0), false)
  await expect(cueAction(page, 'Skip this cue tonight')).toBeVisible()
})
