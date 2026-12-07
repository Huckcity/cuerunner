// A show on two output devices at once, against the engine's real output: the show's own
// device (the silent backend's, teed to a WAV) and one of the engine's test output devices
// (teed to a WAV of its own beside it). Two named outputs, one on each; a cue on each plays on
// its device and nowhere else, the Sound sheet meters both, and pulling the test device takes
// only its own cue with it — the other plays on, the window says where the pulled device's
// output plays now and why, and the Sound sheet reconnects it. A show opened on a machine that
// has not got a device its outputs name says which fell back, and where to.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp } from './helpers'
import { audioCue, capturedChannelPeaks, openShow, writeSineWav } from './audioIo'
import {
  checkRow, chooseWord, closeSheet, go, goToPage, logLine, meterReading, namedOutput, notice, noticeAct, openActivity,
  openCheck, openSound, openWord, press, selectPress, setGuardWindow, sheet, soundMeter, soundWarning, word
} from './window'
import type { PlaybackDevHarness } from '../src/main/safety/devHarness'
import type { AudioEngineEvent } from '../src/shared/audio'

let app: ElectronApplication | undefined
let page: Page
let root: string
let mediaDir: string

test.beforeEach(() => {
  mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-multi-device-'))
})

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  if (root) fs.rmSync(root, { recursive: true, force: true })
  fs.rmSync(mediaDir, { recursive: true, force: true })
})

/** Where the test device tees what it plays: beside the engine's own tee, named for it. */
const teeOf = (capturePath: string, device: string): string =>
  capturePath.replace(/\.wav$/, `.${device.replace(/[^A-Za-z0-9]/g, '-')}.wav`)

async function engineEvents(): Promise<AudioEngineEvent[]> {
  return app!.evaluate(() => globalThis.__cuerunnerDevHarness?.engineEvents() ?? [])
}

/** Half a second of a stereo tee, in bytes: how far it grows while its device plays that long. */
const HALF_A_SECOND = 48000 * 2 * 4 / 2

/** Waits until a tee has been written for half a second more: its device has played on that long. */
async function playsOnHalfASecond(file: string): Promise<void> {
  const from = fs.statSync(file).size
  await expect.poll(() => fs.statSync(file).size - from, { timeout: 10_000 }).toBeGreaterThanOrEqual(HALF_A_SECOND)
}

test('two named outputs on two devices: a cue on each, both metered, and a pulled device takes only its own cue', async ({}, testInfo) => {
  test.setTimeout(120_000)
  const media = path.join(mediaDir, 'tone.wav')
  writeSineWav(media, { seconds: 60, levelDb: -6 })
  let capturePath: string
  ;({ app, page, root, capturePath } = await openShow(testInfo, 'TwoDevices', {
    audioSettings: {
      outputPatches: [
        { id: 'mains', name: 'Mains', deviceId: '', channels: [0, 1], gainDb: 0, muted: false },
        { id: 'fold', name: 'Foldback', deviceId: 'test:out-b', channels: [0, 1], gainDb: 0, muted: false }
      ]
    },
    cues: [
      audioCue('a1', '1', 'Walk-in', media, { outputPatchId: 'mains' }),
      audioCue('a2', '2', 'Click track', media, { outputPatchId: 'fold', volume: 0.5 })
    ]
  }, { CUERUNNER_TEST_OUTPUTS: '1', CUERUNNER_AUDIO_CHANNELS: '2' }))
  const device = teeOf(capturePath, 'test:out-b')
  // Two cues are fired one after the other, sooner than the firing window lets a hand.
  await setGuardWindow(page, 0)

  // The output says which device it is on, and its device word offers the other test device.
  let sound = await openSound(page)
  let fold = namedOutput(sound, 'Foldback')
  await expect(fold.locator('p')).toHaveText('Foldback is outputs 1–2 of Test output B')
  const choices = await openWord(word(fold, 'Test output B'))
  await expect(choices.getByRole('button', { name: 'Test output A', exact: true })).toBeVisible()
  await expect(choices.getByRole('button', { name: 'The main output', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(choices).toHaveCount(0)
  // The device is open and playing as soon as the show is: its first cue starts on a running
  // stream. The engine's own figures say so, with how it keeps step with the main device.
  await sound.getByRole('button', { name: 'Chasing a crackle or a delay?' }).click()
  const extra = sound.locator('.rd-so-line').filter({ hasText: 'Test output B' })
  await expect(extra).toContainText(/Test output B is playing at 48,000 Hz on 2 outputs, \d+\.\d ms behind the main output/)
  await expect(extra).toContainText(/Its clock runs at [+−±]\d+\.\d ppm against the main one/)
  await sound.getByRole('button', { name: 'Sound', exact: true }).click()
  await expect(soundWarning(sound, /./)).toHaveCount(0)
  await closeSheet(sound)
  await expect(notice(page, 'fallback')).toHaveCount(0)

  // A cue on each device, the second once the first is heard.
  await selectPress(press(page, 'Walk-in'))
  await go(page)
  await expect.poll(() => capturedChannelPeaks(capturePath, 200)[0] ?? 0, { timeout: 10_000 }).toBeGreaterThan(0.45)
  await selectPress(press(page, 'Click track'))
  await go(page)

  // The show's device carries the walk-in at its level; the test device the click at half.
  await expect.poll(() => capturedChannelPeaks(device, 200)[0] ?? 0, { timeout: 10_000 }).toBeGreaterThan(0.2)
  expect(capturedChannelPeaks(capturePath, 200)[0]).toBeLessThan(0.55)
  expect(capturedChannelPeaks(device, 200)[0]).toBeLessThan(0.3)

  // The sheet meters both outputs, each on its own device.
  sound = await openSound(page)
  await expect.poll(() => meterReading(namedOutput(sound, 'Mains')), { timeout: 5000 }).toBeGreaterThan(0.5)
  await expect.poll(() => meterReading(namedOutput(sound, 'Foldback')), { timeout: 5000 }).toBeGreaterThan(0.3)
  await closeSheet(sound)
  await expect(soundMeter(page)).toHaveAttribute('data-trouble', 'false')

  // The test device is pulled.
  await app!.evaluate(async () => {
    const harness: PlaybackDevHarness | undefined = globalThis.__cuerunnerDevHarness
    await harness?.simulateOutputLoss('test:out-b')
  })

  // Its cue ends as a lost device's cues do; the walk-in does not.
  await expect.poll(async () => (await engineEvents()).some(event =>
    event.type === 'ended' && event.cueId === 'a2' && event.reason === 'device-lost'), { timeout: 10_000 }).toBe(true)
  expect((await engineEvents()).some(event => event.type === 'ended' && event.cueId === 'a1')).toBe(false)
  expect((await engineEvents()).some(event => event.type === 'panic')).toBe(false)
  // The show's device plays on, and the test device has stopped.
  await playsOnHalfASecond(capturePath)
  expect(capturedChannelPeaks(capturePath, 300)[0]).toBeGreaterThan(0.45)
  const pulledAt = fs.statSync(device).size
  await playsOnHalfASecond(capturePath)
  expect(fs.statSync(device).size).toBe(pulledAt)

  // The window says where its output plays now, and why; the transport's meter asks for a look.
  const note = notice(page, 'fallback')
  await expect(note).toBeVisible({ timeout: 5000 })
  await expect(note.locator('.rd-nt-say')).toHaveText(/^Foldback is playing through .+ instead\.$/)
  await expect(note.locator('.rd-nt-more')).toHaveText(/^Test output B was lost \(.+\)\.$/)
  await expect(soundMeter(page)).toHaveAttribute('data-trouble', 'true')
  // The pre-show check counts it.
  const check = await openCheck(page)
  await expect(checkRow(check, /^Foldback is playing through .+ instead/)).toHaveAttribute('data-level', 'look')
  await check.getByRole('button', { name: 'Close' }).click()
  // And the log has it once, with the sockets it plays on: where the night is read back.
  await openActivity(page)
  await expect(logLine(page, /Foldback plays on outputs 1–2 of .+: Test output B was lost/)).toHaveCount(1)
  await goToPage(page, 'Order')

  // The note leads to the Sound sheet, which says it beside the output and reconnects the device.
  await noticeAct(page, 'Open Sound').click()
  sound = sheet(page, 'Sound')
  fold = namedOutput(sound, 'Foldback')
  await expect(fold.locator('small')).toHaveText('On the main output for now.')
  const lost = soundWarning(sound, 'Test output B was lost')
  await expect(lost).toContainText('Until it is back, Foldback plays on the main output.')
  await lost.getByRole('button', { name: 'Reconnect' }).click()
  await expect(lost).toHaveCount(0, { timeout: 10_000 })
  await expect(fold.locator('small')).toHaveCount(0)
  await expect(note).toHaveCount(0, { timeout: 5000 })
  await closeSheet(sound)
  await expect(soundMeter(page)).toHaveAttribute('data-trouble', 'false')

  // It is a device again: the click, fired once more, is heard on it.
  await selectPress(press(page, 'Click track'))
  await go(page)
  await expect.poll(() => capturedChannelPeaks(device, 200)[0] ?? 0, { timeout: 10_000 }).toBeGreaterThan(0.2)
  expect(fs.statSync(device).size).toBeGreaterThan(pulledAt)
})

test('a show whose output names a device this machine has not got says which fell back, and where to', async ({}, testInfo) => {
  test.setTimeout(90_000)
  const media = path.join(mediaDir, 'tone.wav')
  writeSineWav(media, { seconds: 30, levelDb: -6 })
  let capturePath: string
  ;({ app, page, root, capturePath } = await openShow(testInfo, 'Travelled', {
    audioSettings: {
      outputPatches: [
        { id: 'fold', name: 'Foldback', deviceId: 'usb-interface-on-the-other-desk', channels: [2, 3], gainDb: 0, muted: false }
      ]
    },
    cues: [audioCue('a1', '1', 'Monitor mix', media, { outputPatchId: 'fold' })]
  }, { CUERUNNER_TEST_OUTPUTS: '1', CUERUNNER_AUDIO_CHANNELS: '4' }))

  const note = notice(page, 'fallback')
  await expect(note).toBeVisible({ timeout: 10_000 })
  await expect(note.locator('.rd-nt-say')).toHaveText(/^Foldback is playing through .+ instead\.$/)
  await expect(note.locator('.rd-nt-more')).toHaveText('usb-interface-on-the-other-desk is not connected to this machine.')

  // And so it does: outputs 3 and 4 of the show's device.
  await selectPress(press(page, 'Monitor mix'))
  await go(page)
  await expect.poll(() => capturedChannelPeaks(capturePath, 200), { timeout: 10_000 })
    .toEqual([0, 0, expect.any(Number), expect.any(Number)])
  await expect.poll(() => capturedChannelPeaks(capturePath, 200)[2], { timeout: 5000 }).toBeGreaterThan(0.4)

  // The Sound sheet says it beside the output, and keeps the device the show names.
  await noticeAct(page, 'Open Sound').click()
  const sound = sheet(page, 'Sound')
  const fold = namedOutput(sound, 'Foldback')
  await expect(fold.locator('p')).toContainText('Foldback is outputs 3–4 of usb-interface-on-the-other-desk')
  await expect(fold.locator('small')).toHaveText('On the main output for now.')
  const missing = soundWarning(sound, 'usb-interface-on-the-other-desk is not connected to this machine')
  await expect(missing).toContainText('Until it is back, Foldback plays on the main output.')
  // Looking again on a machine that still has not got it changes nothing.
  await missing.getByRole('button', { name: 'Look again' }).click()
  await expect(missing.getByRole('button', { name: 'Look again' })).toBeEnabled()
  await expect(missing).toBeVisible()
  const choices = await openWord(word(fold, 'usb-interface-on-the-other-desk'))
  await expect(choices.getByRole('button', { name: 'usb-interface-on-the-other-desk (not connected)' })).toBeVisible()

  // Put on the main output for good, there is nothing left to say, and it plays where it did.
  await chooseWord(word(fold, 'usb-interface-on-the-other-desk'), 'The main output')
  await expect(fold.locator('p')).toHaveText('Foldback is outputs 3–4')
  await expect(missing).toHaveCount(0)
  await expect(note).toHaveCount(0)
  await expect.poll(() => capturedChannelPeaks(capturePath, 200)[2], { timeout: 5000 }).toBeGreaterThan(0.4)
})
