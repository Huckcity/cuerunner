// A cue whose file is not at the rig's rate. The engine resamples, so the audio is
// right — but "right" and "stated" are different things, and an operator comparing two
// cues should not have to work out why one was resampled. The demo's own walk-in is
// 44.1 kHz on a 48 kHz engine, so this is the common case, not an exotic one.
//
// The show here is handwritten and opened the way an operator opens one, so the spec
// does not depend on the demo's contents.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import { cuePanel, openFromRecent, press, selectPress, sentence, word } from './window'

let app: ElectronApplication
let page: Page
let root: string
let userDataDir: string
let cuerunner: string

/** A half-second PCM WAV at the given rate: enough for the engine to measure. */
function writeWav(filePath: string, sampleRate: number): void {
  const frames = Math.round(sampleRate / 2)
  const dataBytes = frames * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + dataBytes, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20) // PCM
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24)
  buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(dataBytes, 40)
  for (let frame = 0; frame < frames; frame++) {
    buffer.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * frame) / sampleRate) * 12000), 44 + frame * 2)
  }
  fs.writeFileSync(filePath, buffer)
}

function audioCue(id: string, number: string, name: string, filePath: string): unknown {
  return {
    id,
    number,
    name,
    colorLabel: 'none',
    parentId: null,
    preWait: 0,
    postWait: 0,
    timelineOffset: 0,
    duration: 500,
    advance: 'none',
    isArmed: true,
    notes: '',
    type: 'audio',
    filePath,
    startTime: 0,
    endTime: null,
    fadeInDuration: 0,
    volume: 1,
    pan: 0,
    outputs: null,
    loopCount: 0,
    playbackRate: 1,
    trim: 1
  }
}

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-sample-rates-'))
  const fortyFour = path.join(root, 'acetrack-44k.wav')
  const fortyEight = path.join(root, 'sting-48k.wav')
  writeWav(fortyFour, 44100)
  writeWav(fortyEight, 48000)

  cuerunner = path.join(root, 'Rate Show.cuerunner')
  fs.writeFileSync(
    cuerunner,
    JSON.stringify({
      version: 1,
      id: 'w-rates',
      name: 'Rate Show',
      createdAt: '2026-01-01T00:00:00.000Z',
      audioSettings: { outputDeviceId: 'default' },
      midiSettings: { outputPortName: '' },
      cues: [
        audioCue('a1', '1', 'Acetrack', fortyFour),
        audioCue('a2', '2', 'Sting', fortyEight)
      ]
    })
  )

  // Its own user-data directory, so the recent list this spec writes cannot leak into
  // the instances the rest of the suite is running.
  userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  ;({ app, page } = await launchApp({ userDataDir }))
})

test.afterAll(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

/** What is said about the file under its waveform: the note behind the time, read by pointing at it. */
const rateNote = () => cuePanel(page).locator('.rd-sw-time')

test('a cue at another rate says so on the cue, and only on that cue', async () => {
  await openFromRecent(page, userDataDir, cuerunner)
  await expect(press(page, 'Acetrack')).toBeVisible()

  // The note is with the file it describes, under its waveform. The file's own word in the
  // sentence is asserted first, so a panel on another cue cannot pass this by saying nothing.
  await selectPress(press(page, 'Acetrack'))
  await expect(word(sentence(page), 'acetrack-44k.wav')).toBeVisible()
  await expect(rateNote()).toHaveAttribute('title', '44.1 kHz file, played at 48 kHz.')

  // The 48 kHz file is at the rig's rate, so there is nothing to say about it. It is waited
  // for by its drawing, so the note is not looked for before the file has been read.
  await selectPress(press(page, 'Sting'))
  await expect(word(sentence(page), 'sting-48k.wav')).toBeVisible()
  await expect(cuePanel(page).locator('.rd-sw-stage')).toHaveAttribute('data-drawn', 'true')
  await expect(rateNote()).toHaveText(/0:00\.5/)
  await expect(rateNote()).not.toHaveAttribute('title')

  // And back: the note follows the cue, not the panel.
  await selectPress(press(page, 'Acetrack'))
  await expect(rateNote()).toHaveAttribute('title', '44.1 kHz file, played at 48 kHz.')
})
