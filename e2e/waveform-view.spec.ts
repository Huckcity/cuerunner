// The waveform in a sound's cue panel as a place to read a track: what part of the file is in
// view, what a press reaches, and which cue the cursor belongs to. The file is a steady tone,
// so nothing here is moved onto a note: every time the waveform says is the time the pointer
// asked for.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  cuePanel, expectSelected, go, line, moveWaveEnd, openFromRecent, press, pressWaveform, selectPress, stop,
  waitUntilNothingRuns, waitUntilRunning, waveAct, waveEnd, waveform, wavePoint, waveTime, waveZoom
} from './window'

let app: ElectronApplication
let page: Page
let root: string

/** Twenty seconds of tone: long enough that a zoomed window is a different place, and
    long enough that a playing cue outlives the presses a test makes around it. */
function writeWav(filePath: string, seconds = 20): void {
  const sampleRate = 48000
  const frames = sampleRate * seconds
  const dataBytes = frames * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + dataBytes, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(dataBytes, 40)
  for (let i = 0; i < frames; i++) {
    buffer.writeInt16LE(Math.round(Math.sin(i / 40) * 8000), 44 + i * 2)
  }
  fs.writeFileSync(filePath, buffer)
}

const cue = (id: string, number: string, name: string, filePath: string): unknown => ({
  id, number, name, type: 'audio',
  colorLabel: 'none', parentId: null, preWait: 0, postWait: 0, timelineOffset: 0,
  duration: 0, advance: 'none', isArmed: true, notes: '',
  filePath,
  startTime: 0, endTime: null, fadeInDuration: 0,
  volume: 1, pan: 0, outputs: null, loopCount: 0, playbackRate: 1, trim: 1
})

test.beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-view-'))
  const media = path.join(root, 'reel.wav')
  writeWav(media)
  const showPath = path.join(root, 'View.cuerunner')
  fs.writeFileSync(showPath, `${JSON.stringify({
    version: 1,
    id: 'w-view',
    name: 'View',
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    cues: [
      cue('a1', '1', 'Reel One', media),
      cue('a2', '2', 'Reel Two', media)
    ]
  }, null, 2)}\n`)
  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  ;({ app, page } = await launchApp({ userDataDir }))

  await openFromRecent(page, userDataDir, showPath)
  await selectPress(press(page, 'Reel One'))
  await expect(waveTime(page)).toHaveText('0:20.0')
})

test.afterEach(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

/** Takes the pointer off the drawing, so what is said under it is the cursor's time and not the hand's. */
async function handOff(): Promise<void> {
  const box = (await waveform(page).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y - 30)
}

test('the waveform looks closer into the file, and the same presses reach less of it', async () => {
  // What two presses across the drawing are worth in file time: three fifths of whatever
  // is in view. Read to the tenth of a second the drawing says its times in.
  const span = async (): Promise<number> => {
    const far = await pressWaveform(page, 0.85)
    const near = await pressWaveform(page, 0.25)
    return Math.round((far - near) / 100) * 100
  }

  // The whole file: the two presses are twelve seconds apart, and there is no further out.
  await expect(waveZoom(page, 'out')).toBeDisabled()
  expect(await span()).toBe(12_000)

  // Two steps in, and the window is five seconds wide: the same presses are three
  // seconds apart, which is the whole point of looking closer: less of the track in view.
  await waveZoom(page, 'in').click()
  await waveZoom(page, 'in').click()
  await expect(waveform(page)).toHaveAttribute('data-zoom', '4')
  expect(await span()).toBe(3000)
  // Looking closer, the whole file is a thin line under the drawing, with the window marked on it.
  await expect(cuePanel(page).getByRole('scrollbar', { name: 'The part of the file in view' })).toBeVisible()

  // And all the way back out: the window is the file again, and the presses with it.
  await waveZoom(page, 'out').click()
  await waveZoom(page, 'out').click()
  await expect(waveform(page)).toHaveAttribute('data-zoom', '1')
  await expect(cuePanel(page).getByRole('scrollbar', { name: 'The part of the file in view' })).toHaveCount(0)
  expect(await span()).toBe(12_000)
})

test('a wheel turned sideways moves a closer window along the file, and a plain one looks closer', async () => {
  await waveZoom(page, 'in').click()
  await waveZoom(page, 'in').click()
  await expect(waveform(page)).toHaveAttribute('data-zoom', '4')

  const before = await pressWaveform(page, 0.25)
  const from = Number(await waveform(page).getAttribute('data-from'))
  const middle = await wavePoint(page, 0.5)
  await page.mouse.move(middle.x, middle.y)
  await page.mouse.wheel(200, 0)
  await expect.poll(async () => Number(await waveform(page).getAttribute('data-from'))).toBeGreaterThan(from)
  const after = await pressWaveform(page, 0.25)

  // The same press reaches further into the track: the window moved rather than the file.
  expect(after).toBeGreaterThan(before)
  await expect(waveform(page)).toHaveAttribute('data-zoom', '4')

  // The wheel's own turn is the looking glass: one step closer, about the pointer.
  await page.mouse.wheel(0, -120)
  await expect(waveform(page)).toHaveAttribute('data-zoom', '8')
})

test('a cursor belongs to the cue it was placed on', async () => {
  // Placed on the first reel: it is a time in that file, so it is that cue's, and what can
  // be done there is offered under it.
  expect(await pressWaveform(page, 0.5)).toBe(10_000)
  await expect(waveTime(page)).toHaveText('0:10.0 of 0:20.0')
  await expect(waveAct(page, 'split')).toHaveText('Make two cues here')
  await expect(waveAct(page, 'cut')).toHaveText('Cut here')

  // The second reel has no cursor of its own, and nothing to cut or split at one, however
  // close the first reel's time happens to be to this file's middle.
  await selectPress(press(page, 'Reel Two'))
  await handOff()
  await expect(waveTime(page)).toHaveText('0:20.0')
  await expect(waveform(page)).not.toHaveAttribute('data-cursor')
  await expect(waveAct(page, 'split')).toHaveCount(0)
  await expect(waveAct(page, 'cut')).toHaveCount(0)

  // Coming back to the first reel is coming back to where the operator was.
  await selectPress(press(page, 'Reel One'))
  await handOff()
  await expect(waveTime(page)).toHaveText('0:10.0 of 0:20.0')
  await expect(waveAct(page, 'split')).toBeVisible()
})

test('looking closer is a reading of the reel it was done on', async () => {
  await waveZoom(page, 'in').click()
  await expect(waveform(page)).toHaveAttribute('data-zoom', '2')

  await selectPress(press(page, 'Reel Two'))
  await expect(waveform(page)).toHaveAttribute('data-zoom', '1')
  await expect(waveZoom(page, 'out')).toBeDisabled()
})

test('Escape stops a playing track without taking its waveform away', async () => {
  // The waveform is drawn from the selection, so an Escape that dropped the selection would
  // take it away at exactly the moment the operator is watching it.
  const reel = press(page, 'Reel One')
  await selectPress(reel)
  await go(page)
  await waitUntilRunning(reel)

  // GO moves the selection on; the operator puts their hand back on the track that is
  // making the sound, and its waveform says where the music is.
  await selectPress(reel)
  await expect(waveTime(page)).toHaveText(/^0:\d\d\.\d of 0:20\.0$/)

  await stop(page, 'key')
  await waitUntilNothingRuns(page)

  // The show stopped and the waveform stayed: the press belongs to the transport.
  await expect(waveTime(page)).toHaveText('0:20.0')
  await expect(waveform(page)).toBeVisible()
  await expectSelected(reel)
})

test('the two ends of the file can be aimed at: their tabs are inside the drawing, and take hold', async () => {
  // The tabs are drawn on the file's own ends, which are the drawing's edges: one that hung
  // over the edge would be a handle nobody could aim at.
  const stage = (await waveform(page).boundingBox())!
  for (const which of ['start', 'end'] as const) {
    const tab = (await waveEnd(page, which).locator('i').boundingBox())!
    expect(tab.x, `the ${which} tab's left edge`).toBeGreaterThanOrEqual(stage.x)
    expect(tab.x + tab.width, `the ${which} tab's right edge`).toBeLessThanOrEqual(stage.x + stage.width)
    expect(tab.width).toBeGreaterThanOrEqual(8)
  }

  // And each takes hold where it is: the end pulled in to three quarters, the start to a quarter.
  await moveWaveEnd(page, 'end', 0.75)
  await expect(line(page, /^Starts/)).toHaveText('Starts at the beginning and ends at 0:15.0.')
  await moveWaveEnd(page, 'start', 0.25)
  await expect(line(page, /^Starts/)).toHaveText('Starts 0:05.0 in and ends at 0:15.0.')
  await expect(waveEnd(page, 'start')).toHaveAttribute('aria-valuetext', '0:05.0')
  await expect(waveEnd(page, 'end')).toHaveAttribute('aria-valuetext', '0:15.0')
})

test('the drawing keeps its width under the hand when moving an end adds a line and the panel has to scroll', async () => {
  // The panel made just tall enough for the cue as it is: the line the first move of an end
  // adds ("Starts … and ends …") is what makes it scroll.
  const body = cuePanel(page).locator('.rd-cue-body')
  const room = (): Promise<{ client: number; scroll: number; content: number }> => body.evaluate(el => {
    const kids = [...el.children]
    const last = kids.at(-1)
    const content = last === undefined ? 0 : Math.ceil(
      last.getBoundingClientRect().bottom - el.getBoundingClientRect().top + el.scrollTop + parseFloat(getComputedStyle(el).paddingBottom)
    )
    return { client: el.clientHeight, scroll: el.scrollHeight, content }
  })
  // On a short virtual display (such as a 1024×768 macOS runner), the OS caps the window height
  // before the unexpanded cue panel fits without scrolling; zooming out slightly restores enough
  // vertical room to test the exact same non-scrolling → scrolling scrollbar-gutter transition.
  let before = await room()
  if (before.scroll > before.client) {
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(0.8) })
    await expect.poll(async () => { const now = await room(); return now.scroll - now.client }).toBeLessThanOrEqual(0)
    before = await room()
  }
  const shrinkBy = Math.max(0, before.client - before.content - 12)
  if (shrinkBy > 0) {
    await app.evaluate(({ BrowserWindow }, by) => {
      const win = BrowserWindow.getAllWindows()[0]
      const [width, height] = win.getSize()
      const factor = win.webContents.getZoomFactor()
      win.setMinimumSize(200, 200)
      win.setSize(width, height - Math.round(by * factor))
    }, shrinkBy)
    await expect.poll(async () => { const now = await room(); return now.client - now.content }).toBeLessThan(40)
  }
  expect((await room()).scroll).toBeLessThanOrEqual((await room()).client)
  const wide = (await waveform(page).boundingBox())!.width

  // Held and moved, and still held: the line is there, the panel scrolls, the drawing is as wide.
  const end = waveEnd(page, 'end')
  const tab = (await end.locator('i').boundingBox())!
  await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2)
  await page.mouse.down()
  await page.mouse.move(tab.x - wide / 4, tab.y + tab.height / 2, { steps: 10 })
  await expect(line(page, /^Starts/)).toBeVisible()
  await expect.poll(async () => { const now = await room(); return now.scroll - now.client }).toBeGreaterThan(0)
  expect((await waveform(page).boundingBox())!.width).toBe(wide)
  await page.mouse.up()
  await expect(end).toHaveAttribute('data-held', 'false')
})
