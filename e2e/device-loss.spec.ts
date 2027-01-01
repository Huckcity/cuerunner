// The device going away mid-show. On a real backend this is the USB interface being
// unplugged, the Dante subscription dropping, another application taking exclusive
// access — and what the operator needs from it is definite: the sound stops rather than
// pouring into a device that is no longer there, the reason is on screen in the engine's
// own words, and the show can go on when the rig comes back.
//
// The engine runs its real classification (the same function its backend callback uses)
// and only accepts the test hook on the silent backend, so this cannot mask or imitate
// a genuine event. The engine is the real one either way.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp } from './helpers'
import { audioCue, openShow, writeSineWav } from './audioIo'
import {
  checkLamp, checkRow, closeSheet, go, goToPage, lastRan, logAbout, logLine, mainPage, openCheck, openSound,
  press, selectPress, stopEverything, waitUntilNothingRuns, waitUntilRunning
} from './window'
import type { PlaybackDevHarness } from '../src/main/safety/devHarness'
import type { AudioEndedEvent, AudioEngineEvent, AudioErrorEvent } from '../src/shared/audio'
import type { ShowAlert } from '../src/shared/show'

let app: ElectronApplication | undefined
let page: Page
let root: string
let mediaDir: string

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  if (root) fs.rmSync(root, { recursive: true, force: true })
  if (mediaDir) fs.rmSync(mediaDir, { recursive: true, force: true })
})

async function engineVoices(): Promise<number | null> {
  return app!.evaluate(async () => {
    const harness: PlaybackDevHarness | undefined = globalThis.__cuerunnerDevHarness
    if (!harness) return null
    return (await harness.engineInfo()).activeVoices
  })
}

async function engineEvents(): Promise<AudioEngineEvent[]> {
  return app!.evaluate(() => globalThis.__cuerunnerDevHarness?.engineEvents() ?? [])
}

test('a device that goes away mid-show silences the show, says why, and the show goes on', async ({}, testInfo) => {
  test.setTimeout(120_000)
  mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-device-loss-'))
  const media = path.join(mediaDir, 'walk-in.wav')
  // Long enough that nothing but the loss ends it.
  writeSineWav(media, { seconds: 120 })
  ;({ app, page, root } = await openShow(testInfo, 'Loss', { cues: [audioCue('a1', '1', 'Walk-in', media)] }))
  const walkIn = press(page, 'Walk-in')

  await selectPress(walkIn)
  await go(page)
  await waitUntilRunning(walkIn)
  await expect.poll(engineVoices, { timeout: 15_000 }).toBeGreaterThanOrEqual(1)

  // What the engine had said before the loss, so the lines below are read against the
  // loss's own report rather than against everything main has kept: this device is not
  // the only thing that can end a voice, and it is not the only thing that can alarm.
  const endsBeforeLoss = (await engineEvents()).filter((event) => event.type === 'ended').length

  // The device is gone.
  await app!.evaluate(async () => {
    await globalThis.__cuerunnerDevHarness?.simulateDeviceLoss()
  })

  // The engine stops what it was playing rather than playing into a dead device.
  await expect.poll(engineVoices, { timeout: 15_000, message: 'the show kept playing into a lost device' }).toBe(0)

  // And it says what happened, engine-wide, in its own words.
  await expect
    .poll(
      async () => (await engineEvents()).some((event) => event.type === 'error' && event.code === 'device'),
      { timeout: 10_000, message: 'no device error was reported' }
    )
    .toBe(true)
  const deviceError = (await engineEvents()).find(
    (event): event is AudioErrorEvent => event.type === 'error' && event.code === 'device'
  )
  expect(deviceError?.message).toMatch(/stopped unexpectedly/)
  // The fault belongs to the engine, not to a cue: the operator reads it as a device
  // problem rather than as something the cue did wrong.
  expect(deviceError?.cueId).toBeNull()

  // The voice the device took ended with a reason of its own, and that is what releases
  // the row: `device-lost`, with the cue's end recorded against the loss rather than a
  // stop nobody asked for.
  const lossEnds = async (): Promise<string[]> =>
    (await engineEvents())
      .filter((event): event is AudioEndedEvent => event.type === 'ended')
      .slice(endsBeforeLoss)
      .map((event) => event.reason)
  await expect
    .poll(lossEnds, { timeout: 10_000, message: 'no device-lost end for the cue the device took' })
    .toContain('device-lost')
  expect(await lossEnds()).not.toContain('stopped')

  // Nothing reads as playing once the loss is reported, and the cue's own record carries the
  // fault: on its row, and in its panel.
  await waitUntilNothingRuns(page)
  await expect(walkIn).toHaveAttribute('data-failed', 'true')
  await expect(walkIn.locator('.rd-failed')).toHaveText('Failed: audio device lost')
  await selectPress(walkIn)
  await expect(lastRan(page)).toHaveAttribute('data-failed', 'true')
  await expect(lastRan(page)).toContainText('it failed: audio device lost')

  // The loss raises an alarm, raised in main where the engine events are consumed rather than
  // invented by the window. Standing alarms are shared with every other service, so this asks
  // that the loss's is among them.
  const alertSnapshot = await page.evaluate<ShowAlert[]>(
    'window.cuerunner.show.snapshot().then(snapshot => snapshot.alerts)'
  )
  expect(alertSnapshot).toContainEqual(
    expect.objectContaining({ level: 'critical', source: 'audio', message: expect.stringMatching(/stopped unexpectedly/) })
  )
  // It is on the lamp, which is on screen in every room, and the check leads to where it stands.
  await expect(checkLamp(page)).toHaveAttribute('data-trouble', 'true')
  const check = await openCheck(page)
  const row = checkRow(check, 'Audio device stopped unexpectedly')
  await expect(row).toHaveAttribute('data-level', 'broken')
  await row.getByRole('button', { name: 'Activity' }).click()
  await expect(mainPage(page)).toHaveAttribute('data-view', 'activity')
  const alarm = page.locator('.rd-page[data-page="activity"] .rd-row').filter({ hasText: 'Audio device stopped unexpectedly' })
  await expect(alarm).toBeVisible()

  // The log carries it too, phrased as the engine speaking — and as the cue's own failure,
  // which is the line the release is recorded from.
  await expect(logLine(page, 'audio engine: audio device stopped unexpectedly')).toHaveCount(1)
  await expect(logAbout(page, '1 Walk-in').filter({ hasText: 'audio device lost' })).toHaveAttribute('data-problem', 'true')

  // And it is dismissed the way every other alarm is: from Activity, and from the check with it.
  await alarm.getByRole('button', { name: 'Dismiss' }).click()
  await expect(alarm).toHaveCount(0)
  const after = await openCheck(page)
  await expect(checkRow(after, 'Audio device stopped unexpectedly')).toHaveCount(0)
  await after.getByRole('button', { name: 'Close' }).click()

  // What the device last said stays where a rig is checked, in the Sound sheet's own figures,
  // for as long as the engine has it to say.
  const sound = await openSound(page)
  await sound.getByRole('button', { name: 'Chasing a crackle or a delay?' }).click()
  // Found by its words: a busy machine crackles, and the sheet then warns of that as well.
  await expect(sound.locator('.rd-so-line[data-level="warn"]').filter({ hasText: 'The last thing' }))
    .toHaveText('The last thing the device reported: audio device stopped unexpectedly', { timeout: 15_000 })
  await closeSheet(sound)

  // The show is not over: the same cue plays again on the same engine, which is what the
  // release bought — a GO on the row the device took is a new firing, not a refused
  // repeat of a cue that is still somehow making a sound.
  await goToPage(page, 'Order')
  await selectPress(walkIn)
  await go(page)
  try {
    await expect.poll(engineVoices, { timeout: 15_000 }).toBeGreaterThanOrEqual(1)
  } catch (error) {
    // Saying only "it did not play" costs a CI round trip; say what the engine had to say about it.
    const info = await app!.evaluate(async () => {
      const harness = globalThis.__cuerunnerDevHarness
      return harness ? await harness.engineInfo() : null
    })
    // What the engine actually did with the second start, which is the difference between
    // "the cue never reached it" and "it played and ended on its own".
    const events = (await engineEvents()).slice(-12).map(event => {
      if (event.type === 'ended') return `ended ${event.cueId} ${event.reason} loops=${event.loopsCompleted}`
      if (event.type === 'error') return `error ${event.code}: ${event.message}`
      if (event.type === 'panic') return 'panic'
      return `state ${event.cueId ?? '-'} ${event.state ?? '-'} playing=${event.playing}`
    })
    throw new Error(
      `nothing played after the device came back (${String(error)})\n` +
        `engine warnings: ${JSON.stringify(info?.warnings ?? [])}\n` +
        `engine lastError: ${String(info?.lastError)}\n` +
        `engine events: ${events.join(' | ')}`
    )
  }
  await waitUntilRunning(walkIn)
  // The row no longer says it failed: this run is the one it speaks for.
  await expect(walkIn).toHaveAttribute('data-failed', 'false')
  await stopEverything(page)
  await expect.poll(engineVoices, { timeout: 10_000 }).toBe(0)
})
