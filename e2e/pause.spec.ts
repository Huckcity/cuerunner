// Pause, heard: the engine's real output is captured, and a held show is silence that picks up
// where it stopped. P and the transport's Pause hold the whole show; the card of one playing
// sound holds that sound alone; a remote's /pause does what P does.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { capturedOutputPeak, closeApp, launchApp, sendOsc } from './helpers'
import {
  chooseRoom, expectRunning, go, goToPage, logSaid, openActivity, openFromRecent, oscPortOfItsOwn, pause, pauseButton,
  playing, playingCue, playingSeconds, playingTime, press, selectPress
} from './window'

let app: ElectronApplication | undefined
let page: Page
let root: string
let capturePath: string

/** Twenty seconds of steady tone, so a gap in it is the show's doing. */
function writeWav(filePath: string, seconds = 20): void {
  const sampleRate = 48000
  const frames = sampleRate * seconds
  const dataBytes = frames * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + dataBytes, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(dataBytes, 40)
  for (let i = 0; i < frames; i++) buffer.writeInt16LE(Math.round(Math.sin(i / 20) * 8000), 44 + i * 2)
  fs.writeFileSync(filePath, buffer)
}

/** A show of two sounds, Bed and Other, open in the Build room with both files read. */
test.beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-parity-sweep-pause-'))
  const media = path.join(root, 'bed.wav')
  writeWav(media)
  const showPath = path.join(root, 'Pause.cuerunner')
  const cue = (id: string, number: string, name: string): unknown => ({
    id, number, name, type: 'audio',
    colorLabel: 'none', parentId: null, preWait: 0, postWait: 0, timelineOffset: 0,
    duration: 0, advance: 'none', isArmed: true, notes: '',
    filePath: media, startTime: 0, endTime: null, fadeInDuration: 0,
    volume: 1, pan: 0, outputs: null, loopCount: 0, playbackRate: 1, trim: 1
  })
  fs.writeFileSync(showPath, `${JSON.stringify({
    version: 1, id: 'w-pause', name: 'Pause', createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' }, midiSettings: { outputPortName: '' },
    // Two presses follow one another at once here, on purpose.
    triggerGuard: { windowMs: 0 },
    cues: [cue('a1', '1', 'Bed'), cue('a2', '2', 'Other')]
  }, null, 2)}\n`)
  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  // Beside the show, not in the suite's results folder, which every run that starts empties.
  capturePath = path.join(root, 'engine-output.wav')
  ;({ app, page } = await launchApp({ userDataDir, env: { CUERUNNER_TEST_AUDIO_CAPTURE: capturePath } }))
  await openFromRecent(page, userDataDir, showPath)
  await expect(press(page, 'Bed').locator('.rd-thing-time')).toHaveText('20s')
})

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  fs.rmSync(root, { recursive: true, force: true })
})

/** Stands on Bed in the Show room, where each thing playing has a card that says how it stands. */
async function standOnBedInTheShowRoom(): Promise<void> {
  await selectPress(press(page, 'Bed'))
  await chooseRoom(page, 'Show')
}

/** Waits until the engine has put out this much more sound, and says how loud the loudest of it was. */
async function peakOverTheNext(ms: number): Promise<number> {
  const header = fs.readFileSync(capturePath).subarray(0, 44)
  const bytes = Math.ceil((header.readUInt32LE(24) || 48000) * ms / 1000) * 4 * (header.readUInt16LE(22) || 2)
  const from = fs.statSync(capturePath).size
  await expect.poll(() => fs.statSync(capturePath).size - from, { timeout: 10_000 }).toBeGreaterThanOrEqual(bytes)
  return capturedOutputPeak(capturePath, ms)
}

test('P holds the whole show in silence and lets it go on from where it stood', async () => {
  test.setTimeout(60_000)
  await standOnBedInTheShowRoom()
  await go(page, 'key')
  const bed = playingCue(page, 'Bed')
  await expect(bed).toHaveAttribute('data-state', 'playing')
  await expect.poll(() => capturedOutputPeak(capturePath, 200), { timeout: 8000 }).toBeGreaterThan(0.05)

  await pause(page, 'key')
  await expect(bed).toHaveAttribute('data-state', 'paused')
  await expect(playingTime(bed)).toHaveText('paused')
  await expect(pauseButton(page)).toHaveText('Resume')
  // Held: the engine's output is silence, and stays it.
  await expect.poll(() => capturedOutputPeak(capturePath, 300), { timeout: 5000 }).toBe(0)
  expect(await peakOverTheNext(600)).toBe(0)

  // GO waits for the resume: nothing new starts, and the log says why.
  await go(page, 'key')
  await expect(playing(page)).toHaveCount(1)
  await chooseRoom(page, 'Build')
  await expectRunning(press(page, 'Other'), false)
  await openActivity(page)
  await expect(logSaid(page, /the show is paused/)).toHaveCount(1)

  await pause(page)
  await expect(pauseButton(page)).toHaveText('Pause')
  await expect.poll(() => capturedOutputPeak(capturePath, 200), { timeout: 5000 }).toBeGreaterThan(0.05)
  await goToPage(page, 'Order')
  await chooseRoom(page, 'Show')
  await expect(bed).toHaveAttribute('data-state', 'playing')
  // From where it stood: it was held for a good second, and has not lost that second.
  expect(await playingSeconds(bed)).toBeGreaterThan(10)
})

test('one sound is held from its own card while the other plays on', async () => {
  test.setTimeout(60_000)
  await standOnBedInTheShowRoom()
  await go(page, 'key')
  await expect(playing(page)).toHaveCount(1)
  await go(page, 'key')
  await expect(playing(page)).toHaveCount(2)
  const bed = playingCue(page, 'Bed')
  const other = playingCue(page, 'Other')

  await bed.getByRole('button', { name: 'Pause' }).click()
  await expect(bed).toHaveAttribute('data-state', 'paused')
  await expect(playingTime(bed)).toHaveText('paused')
  await expect(other).toHaveAttribute('data-state', 'playing')
  // The transport is not holding the show: one sound is held, not everything.
  await expect(pauseButton(page)).toHaveText('Pause')

  // The other goes on for three seconds of its twenty while Bed stands where it is.
  const held = await playingSeconds(other)
  await expect.poll(() => playingSeconds(other), { timeout: 10_000 }).toBeLessThanOrEqual(held - 3)

  await bed.getByRole('button', { name: 'Resume' }).click()
  await expect(bed).toHaveAttribute('data-state', 'playing')
  // Bed started first and so had less left; it has more left now, by about the time it was held.
  await expect.poll(async () => await playingSeconds(bed) - await playingSeconds(other)).toBeGreaterThanOrEqual(2)
  // And it is moving again.
  const resumed = await playingSeconds(bed)
  await expect.poll(() => playingSeconds(bed), { timeout: 10_000 }).toBeLessThan(resumed)
})

test('a remote’s /pause and /resume hold and release the show as P does', async () => {
  test.setTimeout(60_000)
  const port = await oscPortOfItsOwn(page)
  await standOnBedInTheShowRoom()
  await go(page, 'key')
  const bed = playingCue(page, 'Bed')
  await expect(bed).toHaveAttribute('data-state', 'playing')

  await sendOsc(port, '/pause')
  await expect(bed).toHaveAttribute('data-state', 'paused')
  await expect(pauseButton(page)).toHaveText('Resume')
  await sendOsc(port, '/resume')
  await expect(bed).toHaveAttribute('data-state', 'playing')
  await expect(pauseButton(page)).toHaveText('Pause')
})
