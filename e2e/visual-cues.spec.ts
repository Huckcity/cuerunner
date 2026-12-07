// Video, picture and text cues on a screen, read where the audience reads them: the
// output window's own pixels.
//
// The output is a window main opens for the show's output — floating here, on this worker's
// Xvfb — drawing on the GPU path (Chromium's SwiftShader stands in for the GPU a venue
// machine has, switched on for this launch only) and, in its own launch below, on the 2D
// fallback a machine without WebGL gets. What is asserted is the composited frame: the
// video's own colours as it plays, an image over it, the exact mix half way through a
// crossfade, a fade cue taking a picture down — and, for the video, that its sound is an
// engine voice like any audio cue's, which the engine's own record says.
//
// The media are tiny files under e2e/fixtures/visual, made with FFmpeg's test sources:
// red-green.mp4 (64×36 H.264, 1 s red then 1 s green, AAC 440 Hz), red-green.mov (the same in a
// QuickTime container), blue.webm (VP8 + Opus), silent.mp4 (yellow, no sound) and magenta.png.
//
// An H.264/AAC video's sound is asserted as an engine voice on every lane: Windows decodes the
// AAC with Media Foundation, macOS with AudioToolbox, Linux with the packaged FFmpeg helper the
// CI lane builds. A WebM's Opus is the helper's on Linux alone, so its voice is checked there
// and said to be unchecked elsewhere.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import os from 'os'
import path from 'path'
import { closeApp, launchApp } from './helpers'
import {
  addClause, addCue, addWindowScreen, answerOpenDialog, chooseWord, cueAction, cueName, cuePanel, expectRunning, go, goToPage, line,
  openFromRecent, openWord, pause, pauseButton, pressAt, presses, screenCard, screensPage, selectPress, sentence, setGuardWindow,
  standAtTheEnd, stopEverything, typeWord, word, wordEditor
} from './window'
import type { PlaybackDevHarness } from '../src/main/safety/devHarness'
import { defaultShowSettings } from '../src/shared/show'
import { createOutput } from '../src/shared/visual'
import type { OutputProbe } from '../src/shared/ipc/output'
import type { CuerunnerBridge } from '../src/shared/ipc'

declare global {
  interface Window {
    /** The output page's read-only probe (src/renderer/src/output/main.ts). */
    __cuerunnerOutput?: OutputProbe
    /** The control window's bridge, as the renderer reads it. */
    cuerunner: CuerunnerBridge
  }
}

const FIXTURES = path.join(process.cwd(), 'e2e', 'fixtures', 'visual')
const RED_GREEN = path.join(FIXTURES, 'red-green.mp4')
const RED_GREEN_MOV = path.join(FIXTURES, 'red-green.mov')
const SILENT = path.join(FIXTURES, 'silent.mp4')
const BLUE = path.join(FIXTURES, 'blue.webm')
const MAGENTA = path.join(FIXTURES, 'magenta.png')

const BLACK: [number, number, number] = [0, 0, 0]

/**
 * How often a picture is read while waiting for a colour. The fixtures change colour once a
 * second, and Playwright's own poll backs off to a second between reads: it can step over the
 * whole green second of a file and see only the red before it and the black after.
 */
/**
 * Waits for a frame to say yes, asking every 50 ms. The fixtures are a second of each colour,
 * so a wait has to look more often than Playwright's poll does.
 */
async function until(check: () => Promise<boolean>, timeoutMs = 10_000, everyMs = 50): Promise<void> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    if (await check()) return
    if (Date.now() > deadline) throw new Error(`not seen within ${timeoutMs} ms: ${check.toString()}`)
    await new Promise(resolve => setTimeout(resolve, everyMs))
  }
}
const RED: [number, number, number] = [255, 0, 0]
const GREEN: [number, number, number] = [0, 255, 0]
const YELLOW: [number, number, number] = [255, 255, 0]
const BLUE_RGB: [number, number, number] = [0, 0, 255]
const MAGENTA_RGB: [number, number, number] = [255, 0, 255]

function isOutput(url: string, role: 'output' | 'timer'): boolean {
  return url.includes('output.html') && url.includes(`role=${role}`)
}

/** An output window — or the floating timer — once it is up. */
async function outputWindow(app: ElectronApplication, role: 'output' | 'timer' = 'output'): Promise<Page> {
  await expect.poll(() => app.windows().some(win => isOutput(win.url(), role)), { timeout: 15_000 }).toBe(true)
  const output = app.windows().find(win => isOutput(win.url(), role))!
  if (role === 'output') {
    await expect.poll(() => output.evaluate(() => window.__cuerunnerOutput !== undefined), { timeout: 15_000 }).toBe(true)
  }
  return output
}

/** One pixel of the composed frame, in the output's own pixels. */
function pixel(output: Page, x: number, y: number): Promise<number[]> {
  return output.evaluate(([px, py]) => window.__cuerunnerOutput!.pixel(px, py), [x, y] as const)
}

async function size(output: Page): Promise<{ width: number; height: number }> {
  return output.evaluate(() => window.__cuerunnerOutput!.size())
}

/** The middle of the output's frame. */
async function centre(output: Page): Promise<number[]> {
  const { width, height } = await size(output)
  return pixel(output, Math.floor(width / 2), Math.floor(height / 2))
}

/** The brightest pixel in the middle third of the frame: text, wherever its strokes fall. */
async function brightestInMiddle(output: Page): Promise<number> {
  return output.evaluate(() => {
    const canvas = document.querySelector('canvas.output-canvas') as HTMLCanvasElement
    const probe = document.createElement('canvas')
    const w = Math.floor(canvas.width / 3)
    const h = Math.floor(canvas.height / 3)
    probe.width = w
    probe.height = h
    const context = probe.getContext('2d')!
    context.drawImage(canvas, w, h, w, h, 0, 0, w, h)
    const data = context.getImageData(0, 0, w, h).data
    let brightest = 0
    for (let i = 0; i < data.length; i += 4) brightest = Math.max(brightest, Math.min(data[i], data[i + 1], data[i + 2]))
    return brightest
  })
}

/** Where each video on the output is in its file, ms. */
async function videoPositions(output: Page): Promise<number[]> {
  return output.evaluate(() => window.__cuerunnerOutput!.videos().map(video => video.positionMs))
}

/** Whether a pixel is close to a colour: video is YUV and rounds, so a margin is allowed. */
function near(rgb: number[], target: readonly number[], margin = 60): boolean {
  return target.every((value, i) => Math.abs((rgb[i] ?? -1000) - value) <= margin)
}

/**
 * A screen for the show, in a window: the Screens page's own press. The running order is back
 * on screen afterwards.
 */
async function addScreen(page: Page): Promise<void> {
  await addWindowScreen(page)
  await goToPage(page, 'Order')
}

/** Selects a press and presses GO. */
async function fire(page: Page, row: Locator): Promise<void> {
  await selectPress(row)
  await go(page)
}

/**
 * Adds a video or a picture after the last press, and gives it its file the way an operator
 * does: the word of its sentence that asks for one opens the file dialog. The cue takes the
 * file's name.
 */
async function addPicture(app: ElectronApplication, page: Page, kind: 'Video' | 'Picture', file: string): Promise<void> {
  if (await presses(page).count() > 0) await standAtTheEnd(page)
  await addCue(page, kind)
  await answerOpenDialog(app, file)
  await word(sentence(page), kind === 'Video' ? 'a video to choose' : 'a picture to choose').click()
  await expect(cueName(page)).toHaveValue(path.basename(file, path.extname(file)))
  await expect(word(sentence(page), path.basename(file))).toBeVisible()
}

/** The line that says how the selected picture sits on its screen: "It fits inside the screen, at 50% size." */
function placeLine(page: Page): Locator {
  return line(page, /^It (fits inside|fills|is stretched over|keeps its own size on) the screen/)
}

/** Sets the selected picture's size, in percent: a word of its place line, there once it is not 100%. */
async function setSize(page: Page, percent: number): Promise<void> {
  const size = placeLine(page).locator('.rd-tok', { hasText: /^\d+%$/ })
  if (await size.count() > 0) {
    await typeWord(size, percent)
  } else {
    const more = await openWord(placeLine(page).locator('.rd-tok-add'))
    await more.getByRole('button', { name: 'A size', exact: true }).click()
    const field = wordEditor(page).locator('input')
    await field.fill(String(percent))
    await field.press('Enter')
    await expect(wordEditor(page)).toHaveCount(0)
  }
  if (percent === 100) await expect(size).toHaveCount(0)
  else await expect(placeLine(page)).toContainText(`at ${percent}% size`)
}

/** The running video's own Hold, under its picture in the cue panel: it reads "Carry on" while held. */
function hold(page: Page): Locator {
  return cuePanel(page).locator('.rd-pc-live .rd-pc-chip')
}

/**
 * Holds that this machine's engine reads a fixture's sound, with the engine's own reason when
 * it does not — on Linux that is the packaged FFmpeg helper missing (`npm run build:ffmpeg`).
 */
async function expectDecodes(page: Page, file: string): Promise<void> {
  const answer = await page.evaluate(
    path => window.cuerunner.audio.probe(path).then(() => 'ok', (error: unknown) => String(error instanceof Error ? error.message : error)),
    file
  )
  expect(answer, `the engine could not read the sound of ${path.basename(file)}`).toBe('ok')
}

async function engineCues(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(async () => {
    const harness: PlaybackDevHarness | undefined = globalThis.__cuerunnerDevHarness
    if (!harness) return []
    return (await harness.engineInfo()).activeCues.map(cue => cue.cueId)
  })
}

test.describe('on the GPU', () => {
  // One app for the whole block, and the cases build on each other's presses: a case that fails
  // leaves the next ones nothing to press. In order, then, and a retry runs the block again
  // from its first case rather than the rest of it against a fresh app with no presses (#55).
  test.describe.configure({ mode: 'serial' })

  let app: ElectronApplication
  let page: Page
  let output: Page

  test.beforeAll(async () => {
    ;({ app, page } = await launchApp({ args: ['--enable-unsafe-swiftshader'] }))
    // The cases press GO one after another: the firing window would read some as a bounce.
    await setGuardWindow(page, 0)
    await addScreen(page)
    output = await outputWindow(app)
  })

  test.afterAll(async () => {
    await closeApp(app)
  })

  test('opens the screen as a window that draws on the GPU, black until something is up', async () => {
    expect(await output.evaluate(() => window.__cuerunnerOutput!.renderer())).toBe('webgl')
    expect(near(await centre(output), BLACK, 8)).toBe(true)
    await goToPage(page, 'Screens')
    // The page says where the screen is, and its card what is on it. (A screen drawing on the
    // graphics card is not said to be: the card speaks up when one is not, where it matters.)
    await expect(screensPage(page).locator('.rd-lead p')).toHaveText('Screen 1 is in a window.')
    const card = screenCard(page, 'Screen 1')
    await expect(card.locator('.rd-sn-main')).toContainText('Screen 1 shows in a window on this screen at 1920 × 1080.')
    await expect(card.locator('.rd-say-soft')).toHaveText('Nothing up.')
    await expect(card.locator('.rd-sn-warn')).toHaveCount(0)
    // The screen's own preview reaches the card.
    await expect(card.getByRole('img', { name: 'What Screen 1 is showing' })).toHaveCount(1, { timeout: 10_000 })
    await goToPage(page, 'Order')
  })

  test('plays a video on the screen, its picture moving and its sound an engine voice', async () => {
    test.setTimeout(40_000)
    await addPicture(app, page, 'Video', RED_GREEN)
    await expect(pressAt(page, 0).locator('.rd-title')).toHaveText('red-green')
    await expect(sentence(page)).toHaveText(/^Play red-green\.mp4 on Screen 1 at 100% volume, once\./)

    await fire(page, pressAt(page, 0))
    // The first second of the file is red, the second green: the picture is up, and it moves.
    await until(async () => near(await centre(output), RED), 10_000)
    // The sound is the engine's: a voice, like any audio cue's — and the show has no other.
    await expectDecodes(page, RED_GREEN)
    await expect.poll(async () => (await engineCues(app)).length, { timeout: 5_000 }).toBe(1)
    await until(async () => near(await centre(output), GREEN), 10_000)
    // And it goes when the video does, the cue with it.
    await until(async () => near(await centre(output), BLACK, 8), 10_000)
    await expectRunning(pressAt(page, 0), false)
    expect(await engineCues(app)).toEqual([])
  })

  test('holds a video on the frame it is on, its voice held in the engine, and carries both on from there', async () => {
    test.setTimeout(40_000)
    await fire(page, pressAt(page, 0))
    await until(async () => near(await centre(output), RED), 10_000)
    // GO moved the selection on; back to the cue, whose panel has the running video's own Hold.
    await selectPress(pressAt(page, 0))
    await expect(hold(page)).toHaveText('Hold')
    await hold(page).click()
    await expect(hold(page)).toHaveText('Carry on')
    await expect(hold(page)).toHaveAttribute('data-on', 'true')
    // Held: the frame on the screen and the element's place in its file stand still, and the
    // voice is held in the engine rather than taken away.
    // A frame already on its way to the screen as the hold landed is let arrive first.
    await page.waitForTimeout(250)
    const frame = await centre(output)
    const heldAt = (await videoPositions(output))[0]
    await page.waitForTimeout(1500)
    expect(near(await centre(output), frame, 8)).toBe(true)
    expect(Math.abs((await videoPositions(output))[0] - heldAt)).toBeLessThan(60)
    expect((await engineCues(app)).length).toBe(1)
    // Held is still running: the press says so.
    await expectRunning(pressAt(page, 0))

    await hold(page).click()
    await expect(hold(page)).toHaveText('Hold')
    // On from where it stood: the rest of the file, then the end of the cue.
    await until(async () => ((await videoPositions(output))[0] ?? Infinity) > heldAt + 300, 5_000)
    await until(async () => near(await centre(output), BLACK, 8), 10_000)
    await expectRunning(pressAt(page, 0), false)
  })

  test('holds the picture with the show on Pause, and lets both go on together', async () => {
    test.setTimeout(40_000)
    await fire(page, pressAt(page, 0))
    await until(async () => near(await centre(output), RED), 10_000)
    await pause(page)
    await expect(pauseButton(page)).toHaveText(/Resume/)
    // A frame already on its way to the screen as the hold landed is let arrive first.
    await page.waitForTimeout(250)
    const frame = await centre(output)
    const heldAt = (await videoPositions(output))[0]
    // Held: the picture stands still with the show.
    await page.waitForTimeout(1500)
    expect(near(await centre(output), frame, 8)).toBe(true)
    expect(Math.abs((await videoPositions(output))[0] - heldAt)).toBeLessThan(60)
    await pause(page)
    await until(async () => ((await videoPositions(output))[0] ?? Infinity) > heldAt + 300, 5_000)
    await until(async () => near(await centre(output), BLACK, 8), 10_000)
    await expectRunning(pressAt(page, 0), false)
  })

  test('plays a QuickTime movie\'s picture, and its AAC sound as an engine voice', async () => {
    test.setTimeout(40_000)
    await addPicture(app, page, 'Video', RED_GREEN_MOV)
    const row = presses(page).last()
    await expect(row.locator('.rd-title')).toHaveText('red-green')
    await fire(page, row)
    await until(async () => near(await centre(output), RED), 10_000)
    // The sound is a voice while the picture plays; the probe after it ends names the reason
    // if the engine could not read it. Asked every 50 ms from the first red frame, and not
    // waited on before the green second, which a slow answer could step over. One answer read
    // at the first red frame found no voice on a loaded Mac runner (#55), so how long the voice
    // took to be seen is recorded with the result.
    const voiceSeenAfter = (async (): Promise<number | null> => {
      const from = Date.now()
      while (Date.now() - from < 5_000) {
        if ((await engineCues(app).catch(() => [])).length === 1) return Date.now() - from
        await new Promise(resolve => setTimeout(resolve, 50))
      }
      return null
    })()
    await until(async () => near(await centre(output), GREEN), 10_000)
    await expectDecodes(page, RED_GREEN_MOV)
    const seenAfter = await voiceSeenAfter
    expect(seenAfter, 'the movie played without its sound ever being an engine voice').not.toBeNull()
    test.info().annotations.push({ type: 'voice', description: `an engine voice ${seenAfter} ms after the first red frame` })
    await until(async () => near(await centre(output), BLACK, 8), 10_000)
    // Out of the way of the presses the cases after this one count on.
    await selectPress(row)
    await cueAction(page, 'Delete').click()
    await expect(presses(page)).toHaveCount(1)
  })

  test('takes GO from the keyboard while the floating screen has the focus', async () => {
    await selectPress(pressAt(page, 0))
    // A key pressed on the screen's window, through the window's own input path — the one a
    // keyboard drives, and the one Playwright's synthetic keys go round.
    await app.evaluate(({ BrowserWindow }) => {
      const output = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().includes('role=output'))!
      output.focus()
      output.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Space' })
      output.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Space' })
    })
    await until(async () => near(await centre(output), RED), 10_000)
    await stopEverything(page)
  })

  test('plays a video with no sound as a picture alone, and ends with it', async () => {
    test.setTimeout(40_000)
    await addPicture(app, page, 'Video', SILENT)
    await expect(pressAt(page, 1).locator('.rd-title')).toHaveText('silent')
    await fire(page, pressAt(page, 1))
    await until(async () => near(await centre(output), YELLOW), 10_000)
    expect(await engineCues(app)).toEqual([])
    await until(async () => near(await centre(output), BLACK, 8), 10_000)
    await expectRunning(pressAt(page, 1), false)
    await expect(pressAt(page, 1)).toHaveAttribute('data-failed', 'false')
  })

  test('puts a picture up, at the size its cue says, and resizes it while it is up', async () => {
    await addPicture(app, page, 'Picture', MAGENTA)
    await setSize(page, 50)
    await fire(page, pressAt(page, 2))
    await until(async () => near(await centre(output), MAGENTA_RGB, 8), 10_000)
    // Half the size: the corner of the screen is still black.
    const { width, height } = await size(output)
    expect(near(await pixel(output, Math.floor(width * 0.1), Math.floor(height * 0.1)), BLACK, 8)).toBe(true)
    // An edit while it is up lands on the next frame: full size, and the corner is covered.
    await selectPress(pressAt(page, 2))
    await setSize(page, 100)
    await expect.poll(async () => near(await pixel(output, Math.floor(width * 0.1), Math.floor(height * 0.1)), MAGENTA_RGB, 8), {
      timeout: 5_000
    }).toBe(true)
    // It holds until it is stopped: no time to stay up was given. The Screens page names it.
    await expectRunning(pressAt(page, 2))
    await goToPage(page, 'Screens')
    await expect(screenCard(page, 'Screen 1').locator('.rd-say-soft')).toContainText(/^Showing \S+ magenta\./)
    await goToPage(page, 'Order')
    await stopEverything(page)
    await expect.poll(async () => near(await centre(output), BLACK, 8), { timeout: 5_000 }).toBe(true)
  })

  test('dissolves into a video exactly: the old frame and the new mixed, never a dip through black', async () => {
    test.setTimeout(40_000)
    // The red-green video dissolves in over two seconds from the magenta picture under it.
    await selectPress(pressAt(page, 0))
    await addClause(page, 'A fade in')
    await typeWord(word(sentence(page), '0s'), 2)
    await chooseWord(word(sentence(page), 'fading in'), 'dissolving in from what is up')
    await expect(sentence(page)).toHaveText(/^Play red-green\.mp4 on Screen 1 at 100% volume, once, dissolving in over 2s\./)

    await fire(page, pressAt(page, 2))
    await until(async () => near(await centre(output), MAGENTA_RGB, 8), 10_000)
    await fire(page, pressAt(page, 0))

    // Magenta (255, 0, 255) to red (255, 0, 0) while the video is in its red second: blue
    // falls as the dissolve goes, and red — which both pictures have — stays where it is.
    // Two layers fading against each other would dip it to three quarters half way through.
    const samples: number[][] = []
    const started = Date.now()
    while (Date.now() - started < 2600) {
      samples.push(await centre(output))
      await page.waitForTimeout(40)
    }
    const midway = samples.filter(rgb => rgb[2] > 40 && rgb[2] < 215 && rgb[1] < 40)
    expect(midway.length, `samples: ${JSON.stringify(samples)}`).toBeGreaterThan(0)
    for (const rgb of midway) expect(rgb[0], `a dip in red at ${JSON.stringify(rgb)}`).toBeGreaterThan(215)
    // Once it has landed the picture is down and its cue stopped: the dissolve took it.
    await expectRunning(pressAt(page, 2), false)
    await stopEverything(page)
    await selectPress(pressAt(page, 0))
    await chooseWord(word(sentence(page), 'dissolving in'), 'fading in over what is up')
    await typeWord(word(sentence(page), '2s'), 0)
    await expect(sentence(page)).toHaveText(/^Play red-green\.mp4 on Screen 1 at 100% volume, once\./)
  })

  test('draws words, and a fade cue takes them to nothing', async () => {
    // A new cue goes last, so the presses before it stay put.
    await standAtTheEnd(page)
    await addCue(page, 'Text')
    await cuePanel(page).getByRole('textbox', { name: 'The words to show' }).fill('CUERUNNER')
    await typeWord(word(line(page, /^Set in/), '96'), 200)
    await expect(line(page, /^Set in/)).toContainText('at size 200')
    // A fade cue aimed at the words, taking them to nothing over half a second: made with the
    // text selected, it is born aimed at it, and a picture with no sound is faded as a picture.
    await addCue(page, 'Fade')
    await expect(sentence(page)).toHaveText(/^Fade Text to invisible over \S+, then /)
    const time = sentence(page).locator('.rd-tok', { hasText: /^[\d.]+s$/ })
    await typeWord(time, 0.5)
    await expect(sentence(page)).toHaveText(/^Fade Text to invisible over 0\.5s, then /)

    await fire(page, pressAt(page, 3))
    await expect.poll(() => brightestInMiddle(output), { timeout: 5_000 }).toBeGreaterThan(200)
    await fire(page, pressAt(page, 4))
    await expect.poll(() => brightestInMiddle(output), { timeout: 5_000 }).toBeLessThan(10)
    await stopEverything(page)
  })

  test('opens the floating clock, always on top, counting the cue that is playing', async () => {
    test.setTimeout(30_000)
    await goToPage(page, 'Screens')
    const clock = screensPage(page).locator('.rd-say', { hasText: /^A floating clock on this screen shows/ })
    await chooseWord(word(clock, 'nothing'), 'time left in the cue')
    await expect(clock).toHaveText('A floating clock on this screen shows time left in the cue.')
    const timer = await outputWindow(app, 'timer')
    expect(await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().some(win => win.webContents.getURL().includes('role=timer') && win.isAlwaysOnTop()))).toBe(true)
    await goToPage(page, 'Order')
    await fire(page, pressAt(page, 0))
    await expect.poll(() => timer.locator('.timer-digits').textContent(), { timeout: 10_000 }).toMatch(/−00:0[12]/)
    await stopEverything(page)
  })
})

test.describe('on the 2D fallback', () => {
  test('draws the same picture where the machine gives the screen no WebGL, a WebM video included', async () => {
    test.setTimeout(60_000)
    // The fallback, held on whatever GPU the runner has — WebGL is switched on for this launch
    // too, so the switch is what decides — through a development build's test-only switch.
    const { app, page } = await launchApp({
      args: ['--enable-unsafe-swiftshader'],
      env: { CUERUNNER_TEST_OUTPUT_RENDERER: 'canvas' }
    })
    try {
      await setGuardWindow(page, 0)
      await addScreen(page)
      const output = await outputWindow(app)
      expect(await output.evaluate(() => window.__cuerunnerOutput!.renderer())).toBe('canvas')
      await addPicture(app, page, 'Picture', MAGENTA)
      await fire(page, pressAt(page, 0))
      await until(async () => near(await centre(output), MAGENTA_RGB, 8), 10_000)
      await stopEverything(page)

      // A WebM — VP8 picture, Opus sound — on the same screen, its sound through the engine
      // where the machine can decode it.
      await addPicture(app, page, 'Video', BLUE)
      await fire(page, pressAt(page, 1))
      await until(async () => near(await centre(output), BLUE_RGB), 10_000)
      if (process.platform === 'linux') {
        await expectDecodes(page, BLUE)
        await expect.poll(async () => (await engineCues(app)).length, { timeout: 5_000 }).toBe(1)
      } else {
        test.info().annotations.push({ type: 'unchecked', description: `a WebM's Opus sound is not decoded by ${process.platform}'s own codecs; its voice is checked on Linux` })
      }
      await stopEverything(page)

      // The window says it is on the fallback where that costs something: a screen without its
      // graphics card cannot pin its picture's corners, and lining one up says so.
      await goToPage(page, 'Screens')
      const card = screenCard(page, 0)
      await card.getByRole('button', { name: 'Line it up', exact: true }).click()
      await expect(card).toHaveAttribute('data-lining', 'true')
      const noGpu = card.locator('.rd-sn-warn', { hasText: 'This computer is drawing this screen without its graphics card' })
      await expect(noGpu).toHaveCount(0)
      const corner = card.getByRole('button', { name: 'The top left corner' })
      await corner.focus()
      await corner.press('ArrowRight')
      await expect(noGpu).toHaveText('This computer is drawing this screen without its graphics card, so its picture is not pinned to the corners.')
      await card.getByRole('button', { name: 'Start again', exact: true }).click()
      await expect(noGpu).toHaveCount(0)
      await card.getByRole('button', { name: 'Done', exact: true }).click()
      await expect(card).not.toHaveAttribute('data-lining', 'true')

      // A screen whose window is closed by hand is still the show's: its card says so and opens it again.
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows().find(win => win.webContents.getURL().includes('role=output'))?.close()
      })
      await expect(card.locator('.rd-sn-warn')).toContainText('Its window was closed.')
      await card.getByRole('button', { name: 'Open it again', exact: true }).click()
      const reopened = await outputWindow(app)
      expect(await reopened.evaluate(() => window.__cuerunnerOutput!.renderer())).toBe('canvas')
      await expect(card.locator('.rd-sn-warn')).toHaveCount(0)
    } finally {
      await closeApp(app)
    }
  })
})

test.describe('a display that is not there', () => {
  test('opens the screen as a window with a banner saying which display it was meant for', async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'cuerunner-visual-cues-'))
    try {
      // Where `launchApp` keeps an app's own files: beside the build under test when a session runs one of its own.
      const ownBuild = process.env['CUERUNNER_E2E_OUT']
      const scratch = ownBuild ? `${path.resolve(ownBuild)}-userdata` : 'test-results'
      mkdirSync(scratch, { recursive: true })
      const userDataDir = mkdtempSync(path.join(scratch, 'userdata-'))
      // This machine once put the screen fullscreen on a projector that is not plugged in now.
      writeFileSync(path.join(userDataDir, 'video-outputs.json'), JSON.stringify({
        outputs: { 'out-stage': { displayId: 424242, displayLabel: 'Stage projector', fullscreen: true, bounds: null } },
        timerWindow: { open: false, mode: 'remaining' }
      }))
      const show = path.join(root, 'Projected.cuerunner')
      writeFileSync(show, `${JSON.stringify({
        version: 1,
        id: 'w-visual-missing',
        name: 'Projected',
        createdAt: '2026-10-01T00:00:00.000Z',
        audioSettings: { outputDeviceId: 'default' },
        midiSettings: { outputPortName: '' },
        showSettings: defaultShowSettings(),
        videoOutputs: [createOutput('out-stage', 'Stage')],
        cues: []
      }, null, 2)}\n`)
      const { app, page } = await launchApp({ userDataDir })
      try {
        await openFromRecent(page, userDataDir, show)
        const output = await outputWindow(app)
        await expect(output.locator('.output-banner')).toContainText('Stage projector is not connected')
        await goToPage(page, 'Screens')
        const card = screenCard(page, 'Stage')
        await expect(card.locator('.rd-sn-warn')).toContainText('Stage projector is not connected, so it is in a window for now')
        await expect(card).toHaveAttribute('data-trouble', 'true')
        // The page's first sentence counts it as a screen to look at, on the display it was given.
        await expect(screensPage(page).locator('.rd-lead p')).toHaveText('Stage is on Stage projector.')
      } finally {
        await closeApp(app)
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
