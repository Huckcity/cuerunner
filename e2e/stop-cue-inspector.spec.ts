// A Stop cue says in its sentence what it stops and how: everything or the cues it names, at
// once or fading, and whether it waits for that fade. These are the words the runner's stop
// reads, so what is on trial is that they can be set, that they stay set, and that a stop
// whose cue has gone says so instead of quietly becoming a stop of everything.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  addCue, addSound, chooseWord, go, nameCue, openWord, press, presses, runningOrder, selectPress, sentence, word,
  wordEditor
} from './window'

let app: ElectronApplication
let page: Page
let root: string

/** A second of tone: a sound cue is made from a file, so the show needs one. */
function writeWav(filePath: string, seconds = 1): void {
  const sampleRate = 48000
  const frames = sampleRate * seconds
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
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-stop-cue-'))
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

/** A sound called Rain, a wait called Hold after it, and a Stop added with the wait selected. */
async function rainHoldAndAStop(): Promise<void> {
  const file = path.join(root, 'rain.wav')
  writeWav(file)
  await addSound(app, page, file)
  await nameCue(page, 'Rain')
  await addCue(page, 'Wait')
  await nameCue(page, 'Hold')
  await addCue(page, 'Stop')
  await nameCue(page, 'Out')
  await expect(presses(page)).toHaveCount(3)
}

/** Aims the selected Stop at one cue, by its row in the list its target word opens. */
async function aimAt(name: string): Promise<void> {
  const editor = await openWord(sentence(page).locator('.rd-tok').first())
  await editor.locator('.rd-pick-list button').filter({ has: page.locator('span', { hasText: new RegExp(`^${name}$`) }) }).click()
  await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)
}

test('a Stop says what it stops and how, and keeps saying it', async () => {
  await rainHoldAndAStop()

  // Made on a cue with nothing to take away, it stops everything, at once.
  await expect(sentence(page)).toHaveText(/^Stop everything at once\. Then wait for GO\./)

  // The length of a fade is not there to be set until a fade is asked for.
  const how = await openWord(word(sentence(page), 'at once'))
  await expect(how.locator('input')).toHaveCount(0)
  await how.getByRole('button', { name: 'fading over' }).click()
  await how.locator('input').fill('2.5')
  await how.locator('input').press('Enter')
  await expect(wordEditor(page)).toHaveCount(0)
  await expect(sentence(page)).toHaveText(/^Stop everything, fading over 2\.5s\. Then wait for GO\./)

  // These cues, and then the one to stop.
  await aimAt('Rain')
  await expect(sentence(page)).toHaveText(/^Stop Rain, fading over 2\.5s\. Then wait for GO\./)
  // The row says it too: what the press takes away.
  await expect(press(page, 'Out').locator('.rd-thing-words')).toHaveText('Rain')

  // It is all still so after looking at another cue and coming back.
  await selectPress(press(page, 'Hold'))
  await selectPress(press(page, 'Out'))
  await expect(sentence(page)).toHaveText(/^Stop Rain, fading over 2\.5s\. Then wait for GO\./)
  const target = await openWord(word(sentence(page), 'Rain'))
  await expect(target.getByRole('button', { name: 'everything' })).toHaveAttribute('data-on', 'false')
  await expect(target.locator('.rd-pick-list button[data-on="true"]')).toHaveText('1Rain')
})

test('waiting for the fade is offered only once there is a fade, and stays chosen', async () => {
  await rainHoldAndAStop()

  // There is no fade to wait for until one is asked for: the sentence does not offer it.
  const offered = await openWord(sentence(page).locator('.rd-tok-add'))
  await expect(offered.getByRole('button')).toHaveText(['A delay first'])
  await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)

  await chooseWord(word(sentence(page), 'at once'), 'fading over')
  const more = await openWord(sentence(page).locator('.rd-tok-add'))
  await expect(more.getByRole('button')).toHaveText(['A delay first', 'A wait for the fade to finish'])
  await more.getByRole('button', { name: 'A wait for the fade to finish' }).click()
  // The clause arrives with its word open, to be chosen.
  await chooseWord(word(sentence(page), 'do not wait for the fade'), 'wait for the fade to finish')
  await expect(sentence(page)).toHaveText(/^Stop everything, fading over 0\.5s, and wait for the fade to finish\. Then wait for GO\./)

  // It is still so after selecting another cue and coming back.
  await selectPress(press(page, 'Rain'))
  await selectPress(press(page, 'Out'))
  await expect(sentence(page)).toHaveText(/^Stop everything, fading over 0\.5s, and wait for the fade to finish\. Then wait for GO\./)
})

test('a Stop whose cue was deleted says so, in its sentence and when it runs', async () => {
  await rainHoldAndAStop()
  await aimAt('Rain')
  await expect(sentence(page)).toHaveText(/^Stop Rain at once\./)

  // The cue it stops is taken out of the show.
  await selectPress(press(page, 'Rain'))
  await runningOrder(page).press('Delete')
  await expect(presses(page)).toHaveCount(2)

  // The sentence must not read this as "everything", which is a stop-everything nobody asked
  // for and the cue does not do: the target stays in its list, said as gone, to be taken off.
  const out = press(page, 'Out')
  await selectPress(out)
  await expect(sentence(page)).toHaveText(/^Stop a cue that is gone at once\./)
  const target = await openWord(word(sentence(page), 'a cue that is gone'))
  await expect(target.getByRole('button', { name: 'everything' })).toHaveAttribute('data-on', 'false')
  await expect(target.locator('.rd-pick-list button[data-on="true"]')).toHaveText('a cue that is gone')
  await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)

  // And fired, it reports what it reached: nothing.
  await go(page)
  await expect(out).toHaveAttribute('data-failed', 'true')
  await expect(out.locator('.rd-failed')).toHaveText(/the cue it stops is not in the show/)
})

test('a Fade is aimed at cues with a level only, and the list names them in full', async () => {
  // A sound with a name longer than the twenty characters a list once cut it at.
  const file = path.join(root, 'underscore.wav')
  writeWav(file)
  await addSound(app, page, file)
  await nameCue(page, 'Act 2 Scene 3 underscore (long)')
  await addCue(page, 'Wait')
  // Made on the wait, the fade is aimed at nothing yet.
  await addCue(page, 'Fade')
  const target = await openWord(word(sentence(page), 'a cue to choose'))

  // The wait is in the show and not in the list: a fade moves a level, and it has none.
  const offered = target.locator('.rd-pick-list button')
  await expect(offered).toHaveCount(1)
  await expect(offered.locator('b')).toHaveText('1')
  await expect(offered.locator('span')).toHaveText('Act 2 Scene 3 underscore (long)')
})
