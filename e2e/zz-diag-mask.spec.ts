// Round two of the pictures, read where the audience reads them: the output window's own pixels.
//
// Blend modes — every one of the fourteen, over the same backdrop, at three quarters' opacity —
// on the GPU and on the 2D fallback, each pixel held to the formula in src/shared/visualBlend.ts.
// A fade cue moving a picture and a cue's own keyframes carrying it. The next GO taking down what
// is set to go. One output mirroring another, and a mask. And the Camera cue: Chromium's fake
// capture device (switched on for these launches only, by a development build's test switch)
// playing a clip of one colour as if it were a webcam, a device that is not connected said
// across the output, and a network stream — MJPEG and progressive video — served from a port of
// this run's own.
//
// The pictures are written by the spec itself (pictureFiles.ts), so the colours a case reads
// back are the colours in the case.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { createServer, type Server } from 'http'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import type { AddressInfo } from 'net'
import path from 'path'
import { addCueFromMoreMenu, closeApp, launchApp, openFromRecent } from './helpers'
import { writePng, writeSolidPng, writeSolidY4m } from './pictureFiles'
import { defaultShowSettings } from '../src/shared/show'
import { createOutput, defaultGeometry, type VideoOutput } from '../src/shared/visual'
import { BLEND_MODES, blendPixel } from '../src/shared/visualBlend'
import type { OutputProbe } from '../src/shared/ipc/output'

declare global {
  interface Window {
    __cuerunnerOutput?: OutputProbe
  }
}

const RED_GREEN = path.join(process.cwd(), 'e2e', 'fixtures', 'visual', 'red-green.mp4')
/** The same clip cut into an HLS playlist of two one-second segments (FFmpeg, `-f hls`). */
const HLS = path.join(process.cwd(), 'e2e', 'fixtures', 'visual', 'hls')
/** Everything this spec writes, under a directory named for the branch it was written on. */
const ROOT = path.join(process.cwd(), 'test-results', 'visual-2')

const BACKDROP = [200, 100, 50]
const SOURCE = [60, 160, 230]
const RED = [255, 0, 0]
const MAGENTA = [255, 0, 255]
const BLACK = [0, 0, 0]

function near(rgb: readonly number[], target: readonly number[], margin: number): boolean {
  return target.every((value, i) => Math.abs((rgb[i] ?? -1000) - value) <= margin)
}

async function until(check: () => Promise<boolean>, timeoutMs = 10_000, everyMs = 50): Promise<void> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    if (await check()) return
    if (Date.now() > deadline) throw new Error(`not seen within ${timeoutMs} ms: ${check.toString()}`)
    await new Promise(resolve => setTimeout(resolve, everyMs))
  }
}

// ─── Shows ────────────────────────────────────────────────────────────────────

const cueBase = {
  colorLabel: 'none', parentId: null, preWait: 0, postWait: 0, timelineOffset: 0, duration: 0,
  advance: 'none', isArmed: true, notes: ''
}
const pictureBase = { outputId: '', layer: 1, opacity: 1, fadeInDuration: 0, fadeOutDuration: 0, crossfade: false, geometry: defaultGeometry() }

function imageCue(id: string, filePath: string, patch: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...cueBase, ...pictureBase, id, number: id, name: id, type: 'image', filePath, ...patch }
}

function textCue(id: string, patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...cueBase, ...pictureBase, id, number: id, name: id, type: 'text', text: id.toUpperCase(), fontFamily: 'IBM Plex Sans',
    fontSize: 60, color: '#ffffff', bold: true, italic: false, position: 'center', ...patch
  }
}

function waitCue(id: string): Record<string, unknown> {
  return { ...cueBase, id, number: id, name: id, type: 'wait', duration: 100 }
}

function output(id: string, name: string, width: number, height: number, patch: Partial<VideoOutput> = {}): VideoOutput {
  return { ...createOutput(id, name), width, height, ...patch }
}

function writeShow(dir: string, name: string, outputs: VideoOutput[], cues: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}): string {
  const file = path.join(dir, `${name}.cuerunner`)
  writeFileSync(file, `${JSON.stringify({
    version: 1,
    id: `w-${name}`,
    name,
    createdAt: '2026-10-08T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    showSettings: defaultShowSettings(),
    videoOutputs: outputs,
    ...extra,
    cues
  }, null, 2)}\n`)
  return file
}

function isOutput(url: string): boolean {
  return url.includes('output.html') && url.includes('role=output')
}

/**
 * Every output window that is up, by the name its title carries. An output that is made again
 * (a mirror chosen, a display found) closes a window and opens another: what is read is the set
 * that has settled, all of them loaded.
 */
async function outputWindows(app: ElectronApplication, count: number): Promise<Map<string, Page>> {
  let windows = new Map<string, Page>()
  await expect.poll(async () => {
    const open = app.windows().filter(win => !win.isClosed() && isOutput(win.url()))
    if (open.length !== count) return false
    const found = new Map<string, Page>()
    for (const win of open) {
      const ready = await win.evaluate(() => window.__cuerunnerOutput !== undefined && document.title.endsWith('— Cuerunner')).catch(() => false)
      if (!ready) return false
      found.set((await win.title()).replace(' — Cuerunner', ''), win)
    }
    windows = found
    return found.size === count
  }, { timeout: 20_000 }).toBe(true)
  return windows
}

function pixel(output: Page, x: number, y: number): Promise<number[]> {
  return output.evaluate(([px, py]) => window.__cuerunnerOutput!.pixel(px, py), [x, y] as const)
}

async function fire(page: Page, row: number): Promise<void> {
  await page.locator('.cue-row').nth(row).click()
  // A press the firing guard could read as the last one bounced.
  await page.waitForTimeout(350)
  await page.locator('.btn-go').click()
}

async function showing(output: Page): Promise<string[]> {
  return output.evaluate(() => window.__cuerunnerOutput!.showing().map(entry => entry.cueId))
}

async function tab(page: Page, name: string): Promise<void> {
  await page.locator('.inspector-tab', { hasText: name }).click()
}

async function openOutputsPanel(page: Page): Promise<void> {
  const outputsTab = page.locator('.dock-tab.btn-outputs')
  if ((await outputsTab.getAttribute('aria-selected')) !== 'true') await outputsTab.click()
  await expect(page.locator('.outputs-panel')).toBeVisible()
}

/**
 * The numbers of every cue the list on screen holds, read by scrolling it end to end. The list
 * is virtualized: the rows in the DOM are the ones the window has room for (and a few either
 * side), so a count of `.cue-row` is a count of how tall the window is — a Windows desk at
 * 150% scaling has room for fewer of a fifteen-cue show than an Xvfb screen does. Scrolled
 * through, every cue the list holds is seen once.
 */
async function listedCueNumbers(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const scroller = document.querySelector<HTMLElement>('.cue-list-scroll')
    if (scroller === null) return []
    const seen = new Set<string>()
    const frame = (): Promise<void> => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    const step = Math.max(1, Math.floor(scroller.clientHeight / 2))
    for (let top = 0; ; top += step) {
      scroller.scrollTop = top
      await frame()
      for (const cell of document.querySelectorAll('.cue-row .cue-number')) seen.add(cell.textContent ?? '')
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight) break
    }
    scroller.scrollTop = 0
    await frame()
    return [...seen]
  })
}

/** A launch with a show of its own open: the app, its window, and where it keeps its files. */
async function launchShow(
  name: string,
  outputs: VideoOutput[],
  cues: (dir: string) => Array<Record<string, unknown>>,
  options: { env?: Record<string, string>; extra?: Record<string, unknown> } = {}
): Promise<{ app: ElectronApplication; page: Page; dir: string; userDataDir: string }> {
  mkdirSync(ROOT, { recursive: true })
  const dir = mkdtempSync(path.join(ROOT, `${name}-`))
  const list = cues(dir)
  const show = writeShow(dir, name, outputs, list, options.extra)
  const userDataDir = mkdtempSync(path.join(ROOT, 'userdata-'))
  const { app, page } = await launchApp({ userDataDir, args: ['--enable-unsafe-swiftshader'], env: options.env })
  await openFromRecent(page, userDataDir, show)
  // The show is open with every cue the first list holds — a show of several lists shows one at
  // a time, the main list first — counted by scrolling, not by the rows the window has room for.
  const firstList = list.filter(cue => cue.listId === undefined || cue.listId === 'main').map(cue => String(cue.number))
  await expect(page.locator('.cue-row').first()).toBeVisible()
  await expect.poll(async () => (await listedCueNumbers(page)).sort(), { timeout: 10_000 }).toEqual([...firstList].sort())
  return { app, page, dir, userDataDir }
}

// ─── Blend modes ──────────────────────────────────────────────────────────────


// DIAGNOSIS ONLY (branch diag/nuc-mask, never merged): the GPU mask case, which once saw no
// magenta on the NUC within 10 s. On that failure, read the windows' state and keep watching.
async function windowState(win: Page): Promise<unknown> {
  return win.evaluate(async () => {
    const raf = await new Promise<string>(resolve => {
      const timer = setTimeout(() => resolve('no frame in 1 s'), 1000)
      requestAnimationFrame(() => { clearTimeout(timer); resolve('frame') })
    })
    const resources = performance.getEntriesByType('resource')
      .filter(entry => /\.png/.test(entry.name))
      .map(entry => ({ name: entry.name.split('/').pop(), start: Math.round(entry.startTime), end: Math.round((entry as PerformanceResourceTiming).responseEnd) }))
    return {
      visibility: document.visibilityState, focus: document.hasFocus(), raf, resources,
      renderer: window.__cuerunnerOutput?.renderer(), showing: window.__cuerunnerOutput?.showing(),
      banner: window.__cuerunnerOutput?.banner(), now: Math.round(performance.now())
    }
  })
}

test('DIAG masks on the GPU', async () => {
  test.setTimeout(90_000)
  const { app, page, dir } = await launchShow('mask-diag', [], scratch => {
    const magenta = path.join(scratch, 'magenta.png')
    writeSolidPng(magenta, MAGENTA)
    return [imageCue('wash', magenta, { geometry: { ...defaultGeometry(), fit: 'stretch' } })]
  })
  try {
    const mask = path.join(dir, 'half.png')
    writePng(mask, 20, 10, x => (x < 10 ? [255, 255, 255, 255] : [0, 0, 0, 255]))
    await openOutputsPanel(page)
    await page.locator('.outputs-add').click()
    await page.locator('.outputs-add').click()
    await expect(page.locator('.output-card')).toHaveCount(2)
    await page.locator('.output-card').nth(0).locator('.output-name').fill('Stage')
    await page.locator('.output-card').nth(0).locator('.output-name').press('Tab')
    await page.locator('.output-card').nth(1).locator('.output-name').fill('Desk')
    await page.locator('.output-card').nth(1).locator('.output-name').press('Tab')
    await app.evaluate(async ({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] })
    }, mask)
    await page.locator('.output-card').nth(0).locator('.output-mask-browse').click()
    await expect(page.locator('.output-card').nth(0).locator('.output-mask-file')).toHaveValue('half.png')
    await page.locator('.output-card').nth(1).locator('.output-mirror').selectOption({ label: 'The same as Stage' })
    const windows = await outputWindows(app, 2)
    const stage = windows.get('Stage')!
    const desk = windows.get('Desk')!
    const size = await stage.evaluate(() => window.__cuerunnerOutput!.size())
    await fire(page, 0)
    const left = { x: Math.floor(size.width * 0.25), y: Math.floor(size.height / 2) }
    const started = Date.now()
    try {
      await until(async () => near(await pixel(stage, left.x, left.y), MAGENTA, 6))
    } catch (error) {
      const bounds = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => ({
        title: w.getTitle(), bounds: w.getBounds(), visible: w.isVisible(), minimized: w.isMinimized(), focused: w.isFocused(), alwaysOnTop: w.isAlwaysOnTop()
      })))
      console.log('[diag] windows', JSON.stringify(bounds))
      console.log('[diag] stage', JSON.stringify(await windowState(stage)), 'pixel', await pixel(stage, left.x, left.y))
      console.log('[diag] desk', JSON.stringify(await windowState(desk)), 'pixel', await pixel(desk, left.x, left.y))
      let seenAt = -1
      for (let i = 0; i < 40 && seenAt < 0; i++) {
        await new Promise(resolve => setTimeout(resolve, 500))
        if (near(await pixel(stage, left.x, left.y), MAGENTA, 6)) seenAt = Date.now() - started
      }
      console.log('[diag] magenta after', seenAt < 0 ? 'never (30 s)' : `${seenAt} ms`)
      if (seenAt < 0) {
        await stage.bringToFront().catch(() => {})
        await new Promise(resolve => setTimeout(resolve, 1500))
        console.log('[diag] after bringToFront', JSON.stringify(await windowState(stage)), 'pixel', await pixel(stage, left.x, left.y))
      }
      throw error
    }
    console.log('[diag] magenta in', Date.now() - started, 'ms')
  } finally {
    await closeApp(app)
  }
})
