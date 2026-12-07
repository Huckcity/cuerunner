// Splitting a sound cue: a place chosen on the waveform where the operator can see it, two
// ordinary cues afterwards, and a pair of ends that can move the join — because the point
// chosen at the moment of splitting is rarely where it should have been.
//
// The file is a real one this spec writes, so the waveform is a real drawing: the rows and
// the cue panel read the lengths the engine measured, not numbers the test put there.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  moveWaveEnd, openFromRecent, press, pressAt, presses, pressNames, pressWaveform, selectPress, undo, waveAct, waveEnd,
  waveform, waveTime
} from './window'

let app: ElectronApplication
let page: Page
let root: string

/** Four seconds of a 48 kHz mono tone at a quarter amplitude: enough to measure. */
function writeWav(filePath: string, seconds = 4): void {
  const sampleRate = 48000
  const frames = sampleRate * seconds
  const dataBytes = frames * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + dataBytes, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(dataBytes, 40)
  for (let i = 0; i < frames; i++) {
    buffer.writeInt16LE(Math.round(Math.sin(i / 40) * 8000), 44 + i * 2)
  }
  fs.writeFileSync(filePath, buffer)
}

function audioCue(filePath: string): unknown {
  return {
    id: 'a1', number: '1', name: 'Walk-in Music', type: 'audio',
    colorLabel: 'none', parentId: null, preWait: 0, postWait: 0, timelineOffset: 0,
    duration: 0, advance: 'none', isArmed: true, notes: '',
    filePath,
    startTime: 0, endTime: null, fadeInDuration: 0,
    volume: 1, pan: 0, outputs: null, loopCount: 0, playbackRate: 1, trim: 1
  }
}

test.beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-split-'))
  const media = path.join(root, 'walk-in.wav')
  writeWav(media)
  const showPath = path.join(root, 'Split.cuerunner')
  fs.writeFileSync(showPath, `${JSON.stringify({
    version: 1,
    id: 'w-split',
    name: 'Split',
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    cues: [audioCue(media)]
  }, null, 2)}\n`)
  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  ;({ app, page } = await launchApp({ userDataDir }))

  await openFromRecent(page, userDataDir, showPath)
  await selectPress(press(page, 'Walk-in Music'))
  // The engine has answered with the file: the waveform says how long it is.
  await expect(waveTime(page)).toHaveText('0:04.0')
})

test.afterEach(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

/** The part of the file the selected cue plays, in ms, as its waveform lights it. */
async function plays(): Promise<{ from: number; to: number }> {
  await expect(waveform(page)).toHaveAttribute('data-drawn', 'true')
  return {
    from: Number(await waveform(page).getAttribute('data-plays-from')),
    to: Number(await waveform(page).getAttribute('data-plays-to'))
  }
}

/** Puts the cursor half way along the file and makes two cues there. */
async function splitInTheMiddle(): Promise<void> {
  // Shift is the free hand: the cursor goes exactly where the press is.
  expect(await pressWaveform(page, 0.5, { shift: true })).toBe(2000)
  await waveAct(page, 'split').click()
  await expect(presses(page)).toHaveCount(2)
}

test('splitting at the cursor leaves two cues that play what the one did', async () => {
  // Nothing is offered until there is a place to make the split.
  await expect(waveAct(page, 'split')).toHaveCount(0)
  await splitInTheMiddle()

  // The pair keeps the name the cue had: a track cut in two is still that track, and the
  // two halves read as one thing split.
  expect(await pressNames(page)).toEqual(['Walk-in Music', 'Walk-in Music 2'])

  // The head plays the first half of the file and the tail the rest: together, the file.
  await selectPress(pressAt(page, 0))
  await expect.poll(plays).toEqual({ from: 0, to: 2000 })
  await expect(waveEnd(page, 'end')).toHaveAttribute('aria-valuetext', '0:02.0')
  await expect(pressAt(page, 0).locator('.rd-thing-time')).toHaveText('2s')

  await selectPress(pressAt(page, 1))
  await expect.poll(plays).toEqual({ from: 2000, to: 4000 })
  await expect(waveEnd(page, 'start')).toHaveAttribute('aria-valuetext', '0:02.0')
  await expect(pressAt(page, 1).locator('.rd-thing-time')).toHaveText('2s')
})

test('no split is offered when the cursor is not in the part of the file the cue plays', async () => {
  // Start the cue three quarters of the way in, so there is a part the cursor can be outside of.
  await moveWaveEnd(page, 'start', 0.75, { shift: true })
  await expect.poll(async () => (await plays()).from).toBeGreaterThan(2500)

  // The drawing is the whole file, so nine tenths of the way across it is a point inside
  // the part that plays, where the split is offered…
  await pressWaveform(page, 0.9, { shift: true })
  await expect(waveAct(page, 'split')).toBeVisible()

  // …and a quarter of the way across is a point outside it, which is not this cue's business.
  await pressWaveform(page, 0.25, { shift: true })
  await expect(waveAct(page, 'split')).toHaveCount(0)
})

test('the join can be moved, and moves both halves together', async () => {
  await splitInTheMiddle()

  // The head's end is the join with the second half, half way across a four second file.
  await selectPress(pressAt(page, 0))
  await expect.poll(plays).toEqual({ from: 0, to: 2000 })
  await moveWaveEnd(page, 'end', 0.25, { shift: true })

  // The head now ends where the hand left it…
  const head = await plays()
  expect(head.to).toBeGreaterThan(800)
  expect(head.to).toBeLessThan(1200)

  // …and the tail starts exactly there: a pair that no longer meets is two cues.
  await selectPress(pressAt(page, 1))
  await expect.poll(async () => (await plays()).from).toBe(head.to)
  expect((await plays()).to).toBe(4000)
})

test('one undo puts the original cue back', async () => {
  await splitInTheMiddle()

  await undo(page)

  await expect(presses(page)).toHaveCount(1)
  expect(await pressNames(page)).toEqual(['Walk-in Music'])
  await selectPress(pressAt(page, 0))
  await expect.poll(plays).toEqual({ from: 0, to: 4000 })
})
