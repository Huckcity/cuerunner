// The transport's meter and volume, against the engine's real output: the meter moves with
// what is playing, and the volume takes what leaves the engine down — all the way to silence —
// and back.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import { capturedOutputPeak, closeApp } from './helpers'
import { audioCue, openShow, writeSineWav } from './audioIo'
import { go, meterReading, openSound, press, selectPress, soundMeter, volume } from './window'

let app: ElectronApplication | undefined
let page: Page
let root: string

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  if (root) fs.rmSync(root, { recursive: true, force: true })
})

test('the meter reads the tone, and the volume takes it to silence and back', async ({}, testInfo) => {
  test.setTimeout(60_000)
  fs.mkdirSync(testInfo.outputDir, { recursive: true })
  const media = testInfo.outputPath('tone.wav')
  writeSineWav(media, { seconds: 20, levelDb: -6 })
  let capturePath: string
  ;({ app, page, root, capturePath } = await openShow(testInfo, 'Level', { cues: [audioCue('a1', '1', 'Tone', media)] }))
  const tone = press(page, 'Tone')
  await expect(tone.locator('.rd-thing-time')).toHaveText('20s')

  // Nothing is playing, and the meter says so.
  expect(await meterReading(soundMeter(page))).toBe(0)

  await selectPress(tone)
  await go(page)
  await expect.poll(() => capturedOutputPeak(capturePath, 200), { timeout: 8000 }).toBeGreaterThan(0.3)
  // The meter has uncovered most of its scale: a half-scale sine is about −6 dB.
  await expect.poll(() => meterReading(soundMeter(page))).toBeGreaterThan(0.7)

  // The volume at its foot is silence: nothing leaves the engine, and the meter falls with it.
  await volume(page).fill('-60')
  await expect.poll(() => capturedOutputPeak(capturePath, 300), { timeout: 5000 }).toBe(0)
  await expect.poll(() => meterReading(soundMeter(page))).toBeLessThan(0.05)

  // The sheet behind the meter has the same volume, says where it stands, and puts it back.
  const sound = await openSound(page)
  const row = sound.locator('.rd-so-volrow')
  await expect(row.getByRole('slider', { name: 'Volume' })).toHaveValue('-60')
  await expect(row.locator('b')).toHaveText('−∞')
  await sound.getByRole('button', { name: 'Back to normal' }).click()
  await expect(row.locator('b')).toHaveText('normal')
  await expect(sound.getByRole('button', { name: 'Back to normal' })).toHaveCount(0)
  await expect(volume(page)).toHaveValue('0')
  await expect.poll(() => capturedOutputPeak(capturePath, 200), { timeout: 5000 }).toBeGreaterThan(0.3)
  await expect.poll(() => meterReading(soundMeter(page))).toBeGreaterThan(0.7)
})
