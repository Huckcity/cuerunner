// Placing a cut or a split well: the engine finds where the notes begin, and the waveform
// makes those places easy to hit. The file here is four short bursts with silence
// between them, so both halves of the feature are observable — the onsets the engine
// reports and the boundary that lands on one.
//
// The tolerances are a frame: an onset is the middle of a 1024-sample analysis window,
// so it lands within a hop (5.3 ms at 48 kHz) of the attack. A boundary that missed by
// more than that would be a boundary beside the note rather than on it.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  line, openFromRecent, press, pressAt, presses, pressWaveform, selectPress, waveAct, waveEnd, waveform, waveTime
} from './window'

let app: ElectronApplication
let page: Page
let root: string

/**
 * Four 60 ms bursts of tone at 0.5 s, 1.0 s, 1.5 s and 2.0 s in a three-second file, with
 * silence everywhere else: four attacks the engine has to find and nothing to find
 * between them.
 */
function writeBursts(filePath: string): void {
  const sampleRate = 48000
  const frames = sampleRate * 3
  const dataBytes = frames * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + dataBytes, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(dataBytes, 40)
  const bursts = [0.5, 1.0, 1.5, 2.0].map(at => Math.round(at * sampleRate))
  for (let frame = 0; frame < frames; frame++) {
    const inBurst = bursts.some(at => frame >= at && frame < at + sampleRate * 0.06)
    const value = inBurst ? Math.round(Math.sin(frame / 12) * 12000) : 0
    buffer.writeInt16LE(value, 44 + frame * 2)
  }
  fs.writeFileSync(filePath, buffer)
}

test.beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-onsets-'))
  const media = path.join(root, 'bursts.wav')
  writeBursts(media)
  const showPath = path.join(root, 'Bursts.cuerunner')
  fs.writeFileSync(showPath, `${JSON.stringify({
    version: 1,
    id: 'w-bursts',
    name: 'Bursts',
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    cues: [{
      id: 'a1', number: '1', name: 'Four hits', type: 'audio',
      colorLabel: 'none', parentId: null, preWait: 0, postWait: 0, timelineOffset: 0,
      duration: 0, advance: 'none', isArmed: true, notes: '',
      filePath: media,
      startTime: 0, endTime: null, fadeInDuration: 0,
      volume: 1, pan: 0, outputs: null, loopCount: 0, playbackRate: 1, trim: 1
    }]
  }, null, 2)}\n`)
  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  ;({ app, page } = await launchApp({ userDataDir }))

  await openFromRecent(page, userDataDir, showPath)
  await selectPress(press(page, 'Four hits'))
  await expect(waveTime(page)).toHaveText('0:03.0')
  // Four bursts, so four attacks: the waveform says so once it has them, which is the
  // signal that a press will land on a hit rather than where the mouse was.
  await expect(waveform(page)).toHaveAttribute('data-onsets', '4')
})

test.afterEach(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

/** Where an end of the selected cue's part of the file is, ms: the end's own line on the waveform says it. */
async function endMs(which: 'start' | 'end'): Promise<number> {
  return Number(await waveEnd(page, which).getAttribute('aria-valuenow'))
}

test('a press lands on the note rather than beside it', async () => {
  // The second burst starts at 1.0 s. A press at 0.32 of the file is 960 ms: forty
  // milliseconds away, and inside the reach of a hand that cannot hit an attack.
  const cursor = await pressWaveform(page, 0.32)

  // The cursor is on the attack, and the time said under the waveform is the attack's:
  // what is cut or split there is placed where the note is, not where the mouse was.
  expect(Math.abs(cursor - 1000)).toBeLessThanOrEqual(16)
  await expect(waveTime(page)).toHaveText('0:01.0 of 0:03.0')
})

test('Shift is the free hand: the same press lands where the mouse is', async () => {
  const cursor = await pressWaveform(page, 0.32, { shift: true })
  expect(Math.abs(cursor - 960)).toBeLessThanOrEqual(12)
})

test('the cue made by a split ends within a frame of the attack', async () => {
  // What "on the note" means, measured: the split writes the time the cursor stands on,
  // and the end of the first of the two cues is that time.
  await pressWaveform(page, 0.32)
  await waveAct(page, 'split').click()
  await expect(presses(page)).toHaveCount(2)

  await selectPress(pressAt(page, 0))
  await expect(line(page, /^Starts/)).toHaveText('Starts at the beginning and ends at 0:01.0.')
  expect(Math.abs(await endMs('end') - 1000)).toBeLessThanOrEqual(16)
})

test('every hit in the file is a place a press can land on', async () => {
  // Four bursts at 0.5 s, 1.0 s, 1.5 s and 2.0 s. Presses near each of them land on the
  // hit rather than on the mouse: a file where only the first attack is found is a file
  // where the operator is placing cuts by hand after all.
  for (const [fraction, expected, said] of [[0.17, 500, '0:00.5'], [0.32, 1000, '0:01.0'],
    [0.49, 1500, '0:01.5'], [0.65, 2000, '0:02.0']] as const) {
    expect(Math.abs(await pressWaveform(page, fraction) - expected), `the hit at ${said}`).toBeLessThanOrEqual(16)
    await expect(waveTime(page)).toHaveText(`${said} of 0:03.0`)
  }
})

test('splitting on a hit gives two cues that meet at the note', async () => {
  const cursor = await pressWaveform(page, 0.32)
  await waveAct(page, 'split').click()

  await expect(presses(page)).toHaveCount(2)
  // The second burst is at 1.0 s: the pair meet there, and the second plays what is left.
  await selectPress(pressAt(page, 0))
  await expect(line(page, /^Starts/)).toHaveText('Starts at the beginning and ends at 0:01.0.')
  expect(await endMs('end')).toBe(cursor)
  await selectPress(pressAt(page, 1))
  await expect(line(page, /^Starts/)).toHaveText('Starts 0:01.0 in and ends at the end.')
  expect(await endMs('start')).toBe(cursor)
})
