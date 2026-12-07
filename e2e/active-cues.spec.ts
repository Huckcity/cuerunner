// What is playing: a card for each thing running, each with its own Stop, and a playing
// sound's waveform, pressed, moves the playhead of the cue that is actually sounding.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  addCue, chooseRoom, expectRunning, go, nameCue, openFromRecent, playing, playingCue, playingSeconds, press,
  rehearseTab, selectPress, sentence, typeWord, wavePoint, word
} from './window'

let app: ElectronApplication
let page: Page
let root: string

/** Twenty seconds of quiet tone: long enough that a press far along it is a jump worth seeing. */
function writeWav(filePath: string, seconds = 20): void {
  const sampleRate = 48000
  const frames = sampleRate * seconds
  const dataBytes = frames * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + dataBytes, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(dataBytes, 40)
  for (let i = 0; i < frames; i++) buffer.writeInt16LE(Math.round(Math.sin(i / 30) * 4000), 44 + i * 2)
  fs.writeFileSync(filePath, buffer)
}

test.beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-parity-sweep-active-'))
  const media = path.join(root, 'bed.wav')
  writeWav(media)
  const showPath = path.join(root, 'Active.cuerunner')
  fs.writeFileSync(showPath, `${JSON.stringify({
    version: 1,
    id: 'w-active',
    name: 'Active',
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    // Two presses follow one another at once here, on purpose.
    triggerGuard: { windowMs: 0 },
    cues: [{
      id: 'a1', number: '1', name: 'Bed', type: 'audio',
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
  await expect(press(page, 'Bed').locator('.rd-thing-time')).toHaveText('20s')
})

test.afterEach(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

test('says what is playing, a press on a playing sound’s waveform moves its playhead, and each has its own Stop', async () => {
  // A wait beside the music, long enough to outlast the test, so more than one thing plays
  // and the one that is left at the end is still running.
  await selectPress(press(page, 'Bed'))
  await addCue(page, 'Wait')
  await nameCue(page, 'Hold')
  await typeWord(word(sentence(page), '2s'), 60)

  // Rehearse: the show as it runs, with what is playing beside it and the cue a tab away.
  await selectPress(press(page, 'Bed'))
  await chooseRoom(page, 'Rehearse')
  await expect(page.locator('.rd-quiet')).toHaveText('Nothing playing')

  await go(page)
  await expect(playing(page)).toHaveCount(1)
  await go(page)
  await expect(playing(page)).toHaveCount(2)
  // The tab counts them, for when the cue is in front.
  await expect(page.locator('.rd-tabs').getByRole('button', { name: 'Playing 2' })).toBeVisible()
  const bed = playingCue(page, 'Bed')
  await expect.poll(() => playingSeconds(bed)).toBeGreaterThan(15)

  // Bed's own waveform, pressed most of the way along while it plays.
  await page.locator('[data-press]', { hasText: 'Bed' }).first().click()
  await rehearseTab(page, 'Cue')
  const at = await wavePoint(page, 0.85)
  await page.mouse.click(at.x, at.y)

  // The cue plays on from about 17 s into its 20: three or so left, not fifteen.
  await rehearseTab(page, 'Playing')
  await expect.poll(() => playingSeconds(bed)).toBeLessThan(5)
  await expect(bed).toHaveAttribute('data-state', 'playing')

  // Its own Stop takes that cue away and leaves the other running.
  await bed.getByRole('button', { name: 'Stop' }).click()
  await expect(playing(page)).toHaveCount(1)
  await expect(playingCue(page, 'Hold')).toHaveCount(1)
  await chooseRoom(page, 'Build')
  await expectRunning(press(page, 'Bed'), false)
  await expectRunning(press(page, 'Hold'))
})
