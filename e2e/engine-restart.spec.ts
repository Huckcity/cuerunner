// The engine dying mid-show. The native engine is a separate process and the renderer's
// show clock is projected from it, so a replacement engine — counting from zero again —
// used to leave every command carrying a time from before the restart ("start at
// 5,400,000") refused with "beyond the engine horizon", while the app reported itself
// perfectly healthy and nothing would fire for the rest of the night.
//
// The engine runs its real mixer on the silent backend, and `__cuerunnerDevHarness` —
// installed only by a build running from the source tree — kills the child outright, the
// way a crash would. What is asserted is the show after it: the engine comes back under
// a new session, the cue chain keeps its time across the change, the next cue's audio
// really reaches the replacement engine, and the operator is told.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp } from './helpers'
import { audioCue, cueBase, openShow, writeSineWav } from './audioIo'
import {
  closeSheet, expectRunning, go, goToPage, logAbout, logLine, logProblems, openActivity, openSound, press, presses, selectPress,
  soundWarning, stopEverything
} from './window'
import type { PlaybackDevHarness } from '../src/main/safety/devHarness'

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

// Between lives there is no engine to ask, so a read that cannot be served is "not yet"
// rather than a failure — the poll is what waits for the replacement to answer.
async function engineSession(): Promise<string | null> {
  return app!.evaluate(async () => {
    const harness: PlaybackDevHarness | undefined = globalThis.__cuerunnerDevHarness
    if (!harness) return null
    try {
      return (await harness.engineInfo()).sessionId
    } catch {
      return null
    }
  })
}

async function engineVoices(): Promise<number | null> {
  return app!.evaluate(async () => {
    const harness: PlaybackDevHarness | undefined = globalThis.__cuerunnerDevHarness
    if (!harness) return null
    try {
      return (await harness.engineInfo()).activeVoices
    } catch {
      return null
    }
  })
}

test('a cue fires after the engine is killed mid-sequence, and the show says so', async ({}, testInfo) => {
  test.setTimeout(120_000)
  mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-engine-restart-'))
  const media = path.join(mediaDir, 'walk-out.wav')
  writeSineWav(media, { seconds: 60 })
  // The interval wait hands over on its own to a sound with real media. The handover with
  // the engine replaced under it is what puts a voice back into the new engine.
  ;({ app, page, root } = await openShow(testInfo, 'Restart', {
    cues: [
      { ...cueBase('w1', '10', 'Interval'), type: 'wait', duration: 6000, advance: 'on-end' },
      audioCue('a1', '11', 'Walk-out', media)
    ]
  }))
  // One press of GO: the wait, and the sound it starts when it is done.
  await expect(presses(page)).toHaveCount(1)
  const interval = press(page, 'Interval')

  const before = await engineSession()
  expect(before).toMatch(/^[0-9a-f]{16}$/)

  await selectPress(interval)
  await go(page)
  // Mid-count: the engine is killed outright, as a crash would.
  await expectRunning(interval)
  await app.evaluate(() => globalThis.__cuerunnerDevHarness?.killEngine())

  // The replacement is a different engine, and the app reconnects to it on its own.
  await expect.poll(async () => {
    const session = await engineSession()
    return session !== null && session !== before ? session : null
  }, { timeout: 30_000, message: 'the engine never came back under a new session' }).not.toBeNull()

  // The wait kept its own time across the restart: 6000 ms from its start, not 6000 ms
  // plus however long the engine was away.
  await openActivity(page)
  await expect(logAbout(page, '10 Interval').filter({ hasText: 'started' })).toHaveCount(1)
  await expect(logAbout(page, '10 Interval').filter({ hasText: 'completed in 6000ms' })).toHaveCount(1, { timeout: 15_000 })

  // The handover then fired the next cue's audio into the replacement engine: the
  // absolute time it carried was translated onto the new session's clock, not refused.
  await expect.poll(engineVoices, { timeout: 15_000 }).toBeGreaterThanOrEqual(1)
  await expect(logAbout(page, '11 Walk-out').filter({ hasText: 'started' })).toHaveCount(1)
  await expect(logProblems(page).filter({ hasText: /Walk-out|playback failed/i })).toHaveCount(0)

  // And the operator is told, on both surfaces: the log line that explains it, and the
  // Sound sheet, which keeps it on screen for the rest of the show.
  await expect(logLine(page, /audio engine restarted .+ the show clock carried on/)).toHaveCount(1)
  const sound = await openSound(page)
  await expect(soundWarning(sound, 'The sound engine stopped and started again once.'))
    .toContainText("The show's clock carried on, and what was playing went quiet.")
  await closeSheet(sound)

  await goToPage(page, 'Order')
  await stopEverything(page)
  await expect.poll(engineVoices, { timeout: 10_000 }).toBe(0)
})
