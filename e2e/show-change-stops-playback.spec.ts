/**
 * A show that is replaced stops playing.
 *
 * Loading a show only swapped the cue list: the store forgot what was running, the engine
 * went on playing it, and the sound carried on under a transport that said nothing was
 * running, over a list the cue was no longer in. The first-show guide walks straight into it —
 * open the demo, press GO, then File → New.
 *
 * The demo's house music loops until it is faded out, so it has no end of its own to reach:
 * what silences the engine here is the show being replaced, and nothing else can.
 */
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  expectRunning, fileMenu, go, logLine, openActivity, press, presses, runningOrder, selectPress, transport,
  waitUntilNothingRuns
} from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
})

test.afterAll(async () => {
  await closeApp(app)
})

/** The engine's own count of the voices it is playing, read in the main process. */
function activeVoices(): Promise<number> {
  return app.evaluate(async () => (await globalThis.__cuerunnerDevHarness?.engineInfo())?.activeVoices ?? 0)
}

test('File → New silences the show that was playing', async () => {
  await fileMenu(page, 'open-demo')
  const houseMusic = press(page, 'House music')
  await selectPress(houseMusic)
  await go(page)
  await expectRunning(houseMusic)
  await expect(transport(page)).toHaveAttribute('data-running', '1')
  await expect
    .poll(activeVoices, { timeout: 5000, message: 'the engine should have a voice playing' })
    .toBeGreaterThan(0)

  // The demo opens clean and nothing has edited it, so New does not ask.
  await fileMenu(page, 'new')

  // An empty show, and a transport that says nothing is running.
  await expect(runningOrder(page)).toHaveAttribute('data-empty', 'true')
  await expect(presses(page)).toHaveCount(0)
  await waitUntilNothingRuns(page)
  // And the engine agrees with the transport: the voice is gone, not just forgotten.
  await expect
    .poll(activeVoices, { timeout: 5000, message: 'the engine should have stopped the old show' })
    .toBe(0)

  // The silence nobody pressed for is explained where the operator looks for explanations.
  await openActivity(page)
  await expect(logLine(page, 'stopped what was running: another show was opened')).toBeVisible()
})
