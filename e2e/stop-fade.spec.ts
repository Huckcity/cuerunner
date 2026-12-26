// The show's Stop fade, heard: with Settings saying "Stop fades everything out over…", Escape
// fades the output out rather than cutting it, and a second Escape during the fade cuts what
// is left. A key held down is one press, so holding Escape is not the second.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { capturedOutputPeak, closeApp, launchApp } from './helpers'
import {
  chooseWord, expectRunning, go, goToPage, openFromRecent, openSettings, press, selectPress, settingsRow, stop,
  typeWord, word
} from './window'

let app: ElectronApplication | undefined
let page: Page
let root: string

function writeWav(filePath: string, seconds = 20): void {
  const sampleRate = 48000
  const frames = sampleRate * seconds
  const dataBytes = frames * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + dataBytes, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(dataBytes, 40)
  for (let i = 0; i < frames; i++) buffer.writeInt16LE(Math.round(Math.sin(i / 20) * 16000), 44 + i * 2)
  fs.writeFileSync(filePath, buffer)
}

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  fs.rmSync(root, { recursive: true, force: true })
})

test('Escape fades the show out over the Stop fade, and a second Escape cuts it', async () => {
  test.setTimeout(60_000)
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-parity-sweep-stop-fade-'))
  const media = path.join(root, 'tone.wav')
  writeWav(media)
  const showPath = path.join(root, 'Stop.cuerunner')
  fs.writeFileSync(showPath, `${JSON.stringify({
    version: 1, id: 'w-stop', name: 'Stop', createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' }, midiSettings: { outputPortName: '' },
    cues: [{
      id: 'a1', number: '1', name: 'Tone', type: 'audio',
      colorLabel: 'none', parentId: null, preWait: 0, postWait: 0, timelineOffset: 0,
      duration: 0, advance: 'none', isArmed: true, notes: '',
      filePath: media, startTime: 0, endTime: null, fadeInDuration: 0,
      volume: 1, pan: 0, outputs: null, loopCount: 0, playbackRate: 1, trim: 1
    }]
  }, null, 2)}\n`)
  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  // Beside the show, not in the suite's results folder, which every run that starts empties.
  const capturePath = path.join(root, 'engine-output.wav')
  ;({ app, page } = await launchApp({ userDataDir, env: { CUERUNNER_TEST_AUDIO_CAPTURE: capturePath } }))
  await openFromRecent(page, userDataDir, showPath)
  const tone = press(page, 'Tone')
  // The file has been read: the row says how long it is.
  await expect(tone.locator('.rd-thing-time')).toHaveText('20s')

  // Out of the box Stop is a cut. The show is told to fade instead, over four seconds.
  await openSettings(page)
  const row = settingsRow(page, /^Stop /)
  await expect(row).toContainText('Stop cuts everything at once.')
  await chooseWord(word(row, 'cuts everything at once'), 'Fades everything out')
  await typeWord(word(row, '2s'), 4)
  await expect(row).toContainText('Stop fades everything out over 4s.')
  await expect(row).toContainText('A second Stop during the fade cuts what is left.')
  await goToPage(page, 'Order')

  await selectPress(tone)
  await go(page, 'key')
  await expect.poll(() => capturedOutputPeak(capturePath, 200), { timeout: 8000 }).toBeGreaterThan(0.3)
  const full = capturedOutputPeak(capturePath, 200)

  // Held, as a hand in a hurry holds it: the repeats are not the second press.
  for (let i = 0; i < 6; i++) await page.keyboard.down('Escape')
  await page.keyboard.up('Escape')
  // The row lets go at once; the sound is on its way down, not gone.
  await expectRunning(tone, false)
  await page.waitForTimeout(600)
  const fading = capturedOutputPeak(capturePath, 150)
  expect(fading).toBeGreaterThan(0.05)
  expect(fading).toBeLessThan(full)

  // The second press is the hard stop.
  await stop(page, 'key')
  await expect.poll(() => capturedOutputPeak(capturePath, 200), { timeout: 3000 }).toBe(0)
})
