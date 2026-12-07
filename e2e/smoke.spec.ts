import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import { cuePanel, expectRoom, goButton, mainPage, presses, rail, standby, transport } from './window'
import type { PlaybackDevHarness } from '../src/main/safety/devHarness'
import type { AudioEngineStatus } from '../src/main/audio/AudioEngine'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
})

test.afterAll(async () => {
  await closeApp(app)
})

test('the window opens in the Build room, with the rooms, the rail and the transport', async () => {
  await expectRoom(page, 'Build')
  await expect(page.getByRole('tablist', { name: 'Mode' }).getByRole('tab')).toHaveText(['Build', 'Rehearse', 'Show'])
  await expect(rail(page).getByRole('button')).toHaveText(['Order', 'Script', 'Mics', 'Packs', 'Lights', 'Screens', '', ''])
  await expect(rail(page).getByRole('button', { name: 'Order', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(transport(page)).toBeVisible()
})

test('GO button is visible', async () => {
  await expect(goButton(page)).toBeVisible()
  await expect(goButton(page)).toContainText('GO')
})

test('the running order starts empty, and says how a show is begun', async () => {
  await expect(presses(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Drop your sound files here' })).toBeVisible()
  // A show need not begin with a sound file: the Add menu is there from the start.
  await expect(page.locator('.rd-add').getByRole('button', { name: 'Add', exact: true })).toBeVisible()
})

test('with no cues there is no cue panel, and GO has nothing to fire', async () => {
  await expect(cuePanel(page)).toHaveCount(0)
  await expect(standby(page)).toHaveText('End of the show')
  await page.keyboard.press('Space')
  await expect(transport(page)).toHaveAttribute('data-running', '0')
  await expect(presses(page)).toHaveCount(0)
})

test('the app holds the OS off its timers', async () => {
  // Read in main rather than through the page: an app macOS has napped dispatches its
  // cues late, and the window is not the process that has to stay awake.
  const held = await app.evaluate(() => {
    const harness: PlaybackDevHarness | undefined = globalThis.__cuerunnerDevHarness
    return harness ? harness.keepAwakeHeld() : null
  })

  expect(held).toBe(true)
})

test('the audio engine is running', async () => {
  // A machine with no audio device still gets an engine — the silent backend — so this
  // holds everywhere the suite runs. When it fails, the whole status is printed: it
  // carries the engine's own last words (its stderr, kept by main), and on a Windows
  // runner that is the only place they can reach the log.
  let latest: AudioEngineStatus | null = null
  try {
    await expect
      .poll(
        async () => {
          latest = await app.evaluate(() => globalThis.__cuerunnerDevHarness?.engineStatus() ?? null)
          return latest !== null && latest.started && latest.connected
        },
        { timeout: 10_000, message: 'the audio engine should be up and connected' }
      )
      .toBe(true)
  } catch (error) {
    console.error(`[e2e] the audio engine did not come up:\n${JSON.stringify(latest, null, 2)}`)
    throw error
  }
})

test('the bar, the room and the transport fill the window, with nothing between them', async () => {
  // An empty status row used to hold 26px in the classic window for a badge that only appears
  // on a broken build. Bar, room, transport: each starts where the last one ends, and the
  // three of them are the whole height of the window.
  const bar = await page.locator('.rd-bar').boundingBox()
  const room = await page.locator('.rd-build').boundingBox()
  const desk = await transport(page).boundingBox()
  const height = await page.evaluate(() => window.innerHeight)
  expect(bar && room && desk).toBeTruthy()
  expect(Math.abs(bar!.y)).toBeLessThanOrEqual(1)
  expect(Math.abs(room!.y - (bar!.y + bar!.height))).toBeLessThanOrEqual(1)
  expect(Math.abs(desk!.y - (room!.y + room!.height))).toBeLessThanOrEqual(1)
  expect(Math.abs(height - (desk!.y + desk!.height))).toBeLessThanOrEqual(1)
  // And across: the rail, then the page, with the running order starting at the page's top.
  const railBox = await rail(page).boundingBox()
  const main = await mainPage(page).boundingBox()
  expect(railBox && main).toBeTruthy()
  expect(Math.abs(main!.x - (railBox!.x + railBox!.width))).toBeLessThanOrEqual(1)
  expect(Math.abs(main!.y - room!.y)).toBeLessThanOrEqual(1)
})

// On Linux the suite runs on virtual displays, and each worker's apps open on a server of
// that worker's own: on one shared server, a pointer drag in one app was lost when another
// worker's app dragged at the same moment (e2e/display.ts). This is the launch helper
// being held to that — the app is asked which display it was given.
test('the app opens on its worker’s own display, not the one the run is on', async () => {
  test.skip(process.env.CUERUNNER_E2E_SCREEN === undefined, 'not a run on virtual displays')
  const display = await app.evaluate(() => process.env.DISPLAY)
  expect(display).toMatch(/^:\d+$/)
  expect(display).not.toBe(process.env.DISPLAY)
})

