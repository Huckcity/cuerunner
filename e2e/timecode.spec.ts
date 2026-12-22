// SMPTE timecode, the whole way: a clock arrives on the network as ArtTimeCode, the window
// says it is locked, and a cue fires on its frame; and the other way, a timecode cue sends
// a clock a receiver on this test's own socket reads back frame by frame. Art-Net is the wire
// because it needs no hardware and no MIDI module: the follower behind it is the one MTC and
// LTC feed too.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { createSocket, type Socket } from 'node:dgram'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import { createOutput, defaultGeometry } from '../src/shared/visual'
import {
  addCue, addLine, checkLamp, chooseWord, closeSheet, cuePanel, expectRunning, go, goToPage, line, logAbout, logLine, openActivity,
  openFromRecent, openSetup, pressAt, removeLine, saveShow, selectPress, sentence, settingsRow, showName, typeWord,
  unsavedDot, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page
let userDataDir: string
const sockets: Socket[] = []
const timers: NodeJS.Timeout[] = []

test.beforeEach(async () => {
  ;({ app, page, userDataDir } = await launchApp())
})

test.afterEach(async () => {
  for (const timer of timers.splice(0)) clearInterval(timer)
  for (const socket of sockets.splice(0)) socket.close()
  await closeApp(app)
})

/** A port of this test's own, in a range the rest of the suite does not use. */
function timecodePort(): number {
  return 47100 + Math.floor(Math.random() * 800)
}

function artTimecode(hours: number, minutes: number, seconds: number, frames: number, type = 1): Buffer {
  const packet = Buffer.alloc(19)
  packet.write('Art-Net\0', 0, 'latin1')
  packet[8] = 0x00
  packet[9] = 0x97
  packet[11] = 14
  packet[14] = frames
  packet[15] = seconds
  packet[16] = minutes
  packet[17] = hours
  packet[18] = type
  return packet
}

/** Sends a 25 fps clock from `startFrame` frames past 01:00:00:00, one datagram a frame. */
function sendClock(port: number, startFrame: number): () => void {
  const socket = createSocket('udp4')
  sockets.push(socket)
  let frame = startFrame
  const timer = setInterval(() => {
    const total = 90_000 + frame++
    const label = [Math.floor(total / 90_000), Math.floor(total / 1500) % 60, Math.floor(total / 25) % 60, total % 25]
    socket.send(artTimecode(label[0], label[1], label[2], label[3]), port, '127.0.0.1')
  }, 40)
  timers.push(timer)
  return () => clearInterval(timer)
}

/** A row of the Timecode set-up, by what it says. */
function said(sheet: Locator, text: string | RegExp): Locator {
  return sheet.locator('.rd-row').filter({ hasText: text })
}

/**
 * A 25 fps clock from 01:00:00:00 whose sender stalls: each datagram goes out 40 ms after the
 * one before it, plus `stallMs(frame)`, and still says the next frame. It is what a busy machine's
 * sender, or a network that holds datagrams up, puts on the wire.
 */
function sendStallingClock(port: number, stallMs: (frame: number) => number): void {
  const socket = createSocket('udp4')
  sockets.push(socket)
  let frame = 0
  const next = (): void => {
    const total = 90_000 + frame++
    const label = [Math.floor(total / 90_000), Math.floor(total / 1500) % 60, Math.floor(total / 25) % 60, total % 25]
    socket.send(artTimecode(label[0], label[1], label[2], label[3]), port, '127.0.0.1')
    timers.push(setTimeout(next, 40 + stallMs(frame)))
  }
  timers.push(setTimeout(next, 0))
}

/**
 * Points the receiver at ArtTimeCode on a port of this test's own, in the Timecode set-up,
 * and leaves the sheet closed. `extra` changes how the show follows the clock while it is open.
 */
async function listenOnArtnet(port: number, extra?: (sheet: Locator) => Promise<void>): Promise<void> {
  const sheet = await openSetup(page, 'Timecode')
  const arrives = said(sheet, 'The clock arrives as')
  await chooseWord(word(arrives, 'choose how'), 'Art-Net, over the network')
  await typeWord(word(arrives, /^\d+$/), port)
  await expect(arrives).toHaveText(`The clock arrives as Art-Net on port ${port}.`)
  const standing = sheet.locator('.rd-st-standing')
  await expect(standing).toHaveAttribute('data-level', 'ok')
  await expect(standing).toContainText('On. Listening for the clock.')
  // The clock itself says which wire it is waiting on.
  await expect(sheet.locator('.rd-st-clock')).toContainText(`UDP ${port}`)
  if (extra) await extra(sheet)
  await closeSheet(sheet)
  await expect(settingsRow(page, 'Timecode')).toContainText('Timecode is on')
}

/** Makes the selected cue fire at a frame of the incoming clock: the line that listens, then "or write it: Timecode". */
async function fireAtTimecode(frame: string): Promise<void> {
  await addLine(page, 'A message from other gear')
  await wordEditor(page).getByRole('button', { name: 'Timecode', exact: true }).click()
  const field = wordEditor(page).locator('input')
  await field.fill(frame)
  await field.press('Enter')
  await expect(line(page, /Also fires when the timecode reaches/)).toHaveText(`Also fires when the timecode reaches ${frame}.`)
}

/** The incoming clock as Activity shows it: the frame it reads, and whether it is being followed. */
function clock(): Locator {
  return page.locator('.rd-page[data-page="activity"] .rd-st-clock')
}

test('a cue fires on its frame of the incoming clock, and the window says the clock is locked', async () => {
  const port = timecodePort()
  await listenOnArtnet(port)

  await goToPage(page, 'Order')
  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), '2s'), 30)
  await fireAtTimecode('01:00:01:10')

  await openActivity(page)
  // Listened for and not yet heard.
  await expect(clock()).toHaveAttribute('data-state', 'waiting')
  sendClock(port, 0)

  await expect(clock()).toHaveAttribute('data-state', 'locked')
  await expect(clock().locator('.rd-st-clock-face span')).toHaveText('Locked')
  await expect(clock().locator('.rd-st-clock-face b')).toContainText('01:00:0')

  const fired = logAbout(page, '1 Wait').filter({ hasText: 'Triggered by timecode 01:00:01:10' })
  await expect(fired).toHaveCount(1, { timeout: 10_000 })
  // Once a pass: the clock runs on two seconds past the frame and does not fire it again.
  await expect(clock().locator('.rd-st-clock-face b')).toHaveText(/^01:00:0[4-9]/, { timeout: 10_000 })
  await expect(fired).toHaveCount(1)
  await expect(fired.locator('em')).toHaveCount(0)
  await expect(logAbout(page, '1 Wait').filter({ hasText: 'started' })).toHaveCount(1)
})

// The window carries the clock on between datagrams, so a datagram that arrives late reads the
// clock back a little: here 24 goes out 130 ms after 23, when the window has already carried the
// clock past 01:00:01:00 and fired the cue, and 30 a quarter of a second after 29. Neither is the
// clock going back, and the cue fires once (#66). Before the fix, each fired it again.
test('a clock whose datagrams arrive late fires each cue once', async () => {
  const port = timecodePort()
  await listenOnArtnet(port)

  await goToPage(page, 'Order')
  await addCue(page, 'Wait')
  await fireAtTimecode('01:00:01:00')

  sendStallingClock(port, frame => (frame === 24 ? 90 : frame === 30 ? 210 : 0))

  await openActivity(page)
  const fired = logAbout(page, '1 Wait').filter({ hasText: 'Triggered by timecode 01:00:01:00' })
  await expect(fired).toHaveCount(1, { timeout: 10_000 })
  // Both stalls are well behind the clock by 01:00:02:00.
  await expect(clock().locator('.rd-st-clock-face b')).toContainText('01:00:02', { timeout: 10_000 })
  await page.waitForTimeout(300)
  await expect(fired).toHaveCount(1)
  await expect(fired.locator('em')).toHaveCount(0)
})

test('Activity reads the clock back, and the window says when it is lost', async () => {
  const port = timecodePort()
  await listenOnArtnet(port, async sheet => {
    const carried = said(sheet, 'A clock that drops out is carried on for')
    await typeWord(word(carried, /s$/), 0.3)
    await expect(carried).toHaveText('A clock that drops out is carried on for 0.3s.')
  })
  const stop = sendClock(port, 0)
  await openActivity(page)
  await expect(clock().locator('.rd-st-clock-face span')).toHaveText('Locked')
  await expect(clock()).toContainText('ArtTimeCode on UDP')
  await expect(clock()).toContainText('25 fps')

  stop()
  await expect(clock().locator('.rd-st-clock-face span')).toHaveText('Lost', { timeout: 5_000 })
  await expect(clock()).toHaveAttribute('data-state', 'lost')
  // A clock that was there and went is something to look at, wherever the operator is: the
  // lamp counts it, and Activity says it at the top.
  await expect(page.locator('.rd-page[data-page="activity"] .rd-row').filter({ hasText: /^Timecode lost/ })).toHaveCount(1)
  await expect(page.locator('.rd-page[data-page="activity"] .rd-row').filter({ hasText: 'Timecode is having trouble.' })).toHaveCount(1)
  await expect(checkLamp(page)).toHaveText(/\d+ to check/)
})

test('with the cue list following the clock, a cue the clock starts inside of is put where the clock is', async () => {
  const port = timecodePort()
  await listenOnArtnet(port, async sheet => {
    const follows = said(sheet, /^The cue list/)
    await chooseWord(word(follows, 'does not follow'), 'Follows the clock')
    await expect(follows).toContainText('The cue list follows the clock.')
    // Only a list that follows the clock has to be told what to do when it stops.
    await expect(said(sheet, 'When the clock stops, the cues')).toHaveCount(1)
  })
  await goToPage(page, 'Order')
  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), '2s'), 20)
  await fireAtTimecode('01:00:00:00')

  // The clock is first heard five seconds after the cue's frame.
  sendClock(port, 125)
  await expectRunning(pressAt(page, 0), true)
  await openActivity(page)
  await expect(logLine(page, /Chased timecode to 5\.\d s in/)).toHaveCount(1, { timeout: 10_000 })
})

/** Seconds of a quiet tone, mono 48 kHz, for a cue long enough to hold to a clock. */
function writeTone(filePath: string, seconds: number): void {
  const frames = 48_000 * seconds
  const buffer = Buffer.alloc(44 + frames * 2)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + frames * 2, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(48_000, 24); buffer.writeUInt32LE(96_000, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(frames * 2, 40)
  for (let i = 0; i < frames; i++) buffer.writeInt16LE(Math.round(Math.sin(i / 20) * 2000), 44 + i * 2)
  writeFileSync(filePath, buffer)
}

/**
 * A 25 fps clock from 01:00:00:00 that keeps to this machine's clock: the frame is read from
 * the time elapsed, not counted per timer tick, so a late tick never slows it. `speed` makes it
 * run that much faster from then on, as a source on a crystal far from this one's would.
 */
function sendTrueClock(port: number): { speed: (factor: number) => void; stop: () => void } {
  const socket = createSocket('udp4')
  sockets.push(socket)
  let baseAt = performance.now()
  let baseFrames = 0
  let factor = 1
  let last = -1
  const frameNow = (): number => baseFrames + ((performance.now() - baseAt) * factor) / 40
  const ticking = setInterval(() => {
    const frame = Math.floor(frameNow())
    if (frame === last) return
    last = frame
    const total = 90_000 + frame
    socket.send(artTimecode(Math.floor(total / 90_000), Math.floor(total / 1500) % 60, Math.floor(total / 25) % 60, total % 25), port, '127.0.0.1')
  }, 5)
  timers.push(ticking)
  return {
    speed: next => {
      baseFrames = frameNow()
      baseAt = performance.now()
      factor = next
    },
    stop: () => clearInterval(ticking)
  }
}

test('sound the clock started is held to it, and a clock the nudge cannot keep up with puts it back and says so', async () => {
  test.setTimeout(90_000)
  const root = mkdtempSync(path.join(tmpdir(), 'cuerunner-timecode-hold-'))
  try {
    const media = path.join(root, 'tone.wav')
    writeTone(media, 40)
    const showPath = path.join(root, 'Held Show.cuerunner')
    writeFileSync(showPath, JSON.stringify({
      version: 1,
      id: 'w-timecode-hold',
      name: 'Held Show',
      createdAt: '2026-12-18T00:00:00.000Z',
      audioSettings: { outputDeviceId: 'default' },
      midiSettings: { outputPortName: '' },
      timecode: { rate: '25', holdMs: 1000, chase: true, offsetFrames: 0, onStop: 'hold', toleranceFrames: 10 },
      cues: [{
        id: 'a1', number: '1', name: 'Film', type: 'audio',
        colorLabel: 'none', parentId: null, preWait: 0, postWait: 0, timelineOffset: 0,
        duration: 0, advance: 'none', isArmed: true, notes: '',
        triggers: [{ id: 't1', kind: 'timecode', timecode: '01:00:00:00' }],
        filePath: media,
        startTime: 0, endTime: null, fadeInDuration: 0,
        volume: 1, pan: 0, outputs: null, loopCount: 0, playbackRate: 1, trim: 1
      }]
    }, null, 2))
    await openFromRecent(page, userDataDir, showPath)
    await expect(showName(page)).toContainText('Held Show')

    const port = timecodePort()
    await listenOnArtnet(port)
    const clockSource = sendTrueClock(port)
    await openActivity(page)
    await expect(logLine(page, /Triggered by timecode 01:00:00:00/)).toHaveCount(1, { timeout: 10_000 })

    // A clock and a sound card that keep the same time: held, and nothing to put back. The
    // clock readout says the sound is held, and within a frame of the clock.
    const holding = page.locator('.rd-st-held')
    await expect(holding).toHaveCount(1, { timeout: 5_000 })
    await page.waitForTimeout(6000)
    await expect(logLine(page, /Put back on the clock/)).toHaveCount(0)
    await expect(holding).toHaveText(/^Holding 1 · Film to the clock: (on it|\d+ ms (ahead|behind))/)
    const near = /: (\d+) ms/.exec(await holding.innerText())
    expect(Number(near?.[1] ?? 0)).toBeLessThan(40)

    // The source runs 1% fast, far more than the tenth of a percent the hold may nudge the
    // sound by: the sound falls behind until it is two frames out, and is put back.
    clockSource.speed(1.01)
    // Behind, and pulled as hard as the hold may pull: the line says both before it gives up.
    await expect(holding).toHaveText(/ms behind, playing 0\.10% fast\.$/, { timeout: 10_000 })
    const putBack = logLine(page, /Put back on the clock: it was \d+ ms \([\d.]+ frames\) behind it/)
    await expect(putBack.first()).toBeVisible({ timeout: 25_000 })
    await expect(putBack.first()).toContainText('Film')
    const ms = Number(/it was (\d+) ms/.exec(await putBack.first().innerText())?.[1])
    // More than two frames, which is when it acts, and not much more: it caught it.
    expect(ms).toBeGreaterThan(80)
    expect(ms).toBeLessThan(160)

    // The clock goes: nothing is held to it, and the line goes with it.
    clockSource.stop()
    await expect(holding).toHaveCount(0, { timeout: 5_000 })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

/** The show's output window, once it is up and its probe is there. */
async function outputWindow(): Promise<Page> {
  const isOutput = (url: string): boolean => url.includes('output.html') && url.includes('role=output')
  await expect.poll(() => app.windows().some(win => isOutput(win.url())), { timeout: 15_000 }).toBe(true)
  const output = app.windows().find(win => isOutput(win.url()))!
  await expect.poll(() => output.evaluate(() => window.__cuerunnerOutput !== undefined), { timeout: 15_000 }).toBe(true)
  return output
}

test('a film the clock started is held to it with its picture, and put back with it when the nudge cannot keep up', async () => {
  test.setTimeout(90_000)
  const root = mkdtempSync(path.join(tmpdir(), 'cuerunner-timecode-hold-video-'))
  try {
    // 40 s of grey with a tone under it (e2e/fixtures/visual/held.mp4, made with FFmpeg's
    // test sources): long enough for the clock to run away from it.
    const media = path.join(process.cwd(), 'e2e', 'fixtures', 'visual', 'held.mp4')
    const showPath = path.join(root, 'Held Film.cuerunner')
    writeFileSync(showPath, JSON.stringify({
      version: 1,
      id: 'w-timecode-hold-video',
      name: 'Held Film',
      createdAt: '2026-12-21T00:00:00.000Z',
      audioSettings: { outputDeviceId: 'default' },
      midiSettings: { outputPortName: '' },
      videoOutputs: [{ ...createOutput('o1', 'Screen'), width: 320, height: 180 }],
      timecode: { rate: '25', holdMs: 1000, chase: true, offsetFrames: 0, onStop: 'hold', toleranceFrames: 10 },
      cues: [{
        id: 'v1', number: '1', name: 'Film', type: 'video',
        colorLabel: 'none', parentId: null, preWait: 0, postWait: 0, timelineOffset: 0,
        duration: 0, advance: 'none', isArmed: true, notes: '',
        triggers: [{ id: 't1', kind: 'timecode', timecode: '01:00:00:00' }],
        filePath: media,
        outputId: '', layer: 1, opacity: 1, fadeInDuration: 0, fadeOutDuration: 0, crossfade: false, geometry: defaultGeometry(),
        startTime: 0, endTime: null, loopCount: 0, holdLastFrame: false,
        volume: 1, pan: 0, outputs: null
      }]
    }, null, 2))
    await openFromRecent(page, userDataDir, showPath)
    await expect(showName(page)).toContainText('Held Film')
    const output = await outputWindow()

    const port = timecodePort()
    await listenOnArtnet(port)
    const clockSource = sendTrueClock(port)
    await openActivity(page)
    await expect(logLine(page, /Triggered by timecode 01:00:00:00/)).toHaveCount(1, { timeout: 10_000 })
    await expect.poll(() => output.evaluate(() => window.__cuerunnerOutput!.videos().length), { timeout: 10_000 }).toBe(1)

    // The source runs 1% fast. The hold nudges the film as far as it may, picture and sound
    // together: the output's plan for the picture runs fast with the sound.
    await page.waitForTimeout(4000)
    clockSource.speed(1.01)
    await expect.poll(
      () => output.evaluate(() => window.__cuerunnerOutput!.videos()[0]?.anchorRate ?? 1),
      { timeout: 10_000 }
    ).toBeGreaterThan(1.0005)

    // Still not enough: the film falls two frames behind, and is put back, and says so.
    const putBack = logLine(page, /Put back on the clock: it was \d+ ms \([\d.]+ frames\) behind it/)
    await expect(putBack.first()).toBeVisible({ timeout: 25_000 })
    await expect(putBack.first()).toContainText('Film')
    const ms = Number(/it was (\d+) ms/.exec(await putBack.first().innerText())?.[1])
    expect(ms).toBeGreaterThan(80)
    expect(ms).toBeLessThan(160)

    // Put back together: where the output plans the picture and where the engine has the
    // sound, read back to back, are inside two frames of each other.
    const apart = async (): Promise<number> => {
      const picture = await output.evaluate(() => window.__cuerunnerOutput!.videos()[0]?.plannedMs ?? null)
      const sound = await page.evaluate(() => window.cuerunner.audio.progress('v1'))
      return picture === null || sound === null ? Infinity : Math.abs(picture - sound.elapsedMs)
    }
    await expect.poll(apart, { timeout: 5_000 }).toBeLessThan(80)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a timecode cue sends a clock a receiver reads back frame by frame', async () => {
  const port = timecodePort()
  const receiver = createSocket('udp4')
  sockets.push(receiver)
  const heard: string[] = []
  receiver.on('message', packet => {
    if (packet.length < 19 || packet.readUInt16LE(8) !== 0x9700) return
    heard.push([packet[17], packet[16], packet[15], packet[14]].map(v => String(v).padStart(2, '0')).join(':'))
  })
  await new Promise<void>(resolve => receiver.bind(port, '127.0.0.1', resolve))

  await addCue(page, 'Timecode')
  await expect(sentence(page)).toHaveText('Send 25 fps timecode from 01:00:00:00. Then wait for GO.')
  // Off MIDI, which this machine may not have, and onto the network, at this test's socket.
  await removeLine(line(page, /^MTC goes to/))
  await expect(line(page, 'It is not sent anywhere yet.')).toHaveCount(1)
  await addLine(page, 'Art-Net')
  const address = wordEditor(page).locator('input')
  await address.fill(`127.0.0.1:${port}`)
  await address.press('Enter')
  await expect(line(page, /^Art-Net timecode goes to/)).toHaveText(`Art-Net timecode goes to 127.0.0.1:${port}.`)
  await typeWord(word(sentence(page), '01:00:00:00'), '02:00:00:00')
  await expect(sentence(page)).toHaveText('Send 25 fps timecode from 02:00:00:00. Then wait for GO.')

  await go(page)
  await expect.poll(() => heard.length, { timeout: 10_000 }).toBeGreaterThan(30)
  expect(heard[0]).toBe('02:00:00:00')
  // Consecutive frames, a frame a datagram.
  expect(heard.slice(0, 26)).toContain('02:00:01:00')

  // The cue shows the clock it is running, and pausing it stops the datagrams. GO moved
  // the selection on, so the cue is picked again to read it.
  await selectPress(pressAt(page, 0))
  const running = cuePanel(page).getByRole('group', { name: 'The running clock' })
  await expect(running.locator('b')).toContainText('02:00:0')
  await running.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(running.locator('.rd-sends-clock')).toHaveAttribute('data-held', 'true')
  await expect(running.getByRole('button', { name: 'Resume', exact: true })).toBeVisible()
  // The length of the silence is the thing held here: ten frames' worth of time, and at most
  // the one datagram that was already on its way.
  const paused = heard.length
  await page.waitForTimeout(400)
  expect(heard.length - paused).toBeLessThanOrEqual(1)

  // Resumed, the frames come again from where it was held.
  await running.getByRole('button', { name: 'Resume', exact: true }).click()
  await expect.poll(() => heard.length - paused, { timeout: 5_000 }).toBeGreaterThan(10)
})

test('how the show follows timecode travels in the show file, and a show that never set it saves without it', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'cuerunner-feat-timecode-e2e-'))
  try {
    const showPath = path.join(root, 'Chase Show.cuerunner')
    const base = {
      version: 1,
      id: 'w-timecode-e2e',
      name: 'Chase Show',
      createdAt: '2026-10-01T00:00:00.000Z',
      audioSettings: { outputDeviceId: 'default' },
      midiSettings: { outputPortName: '' },
      cues: []
    }
    writeFileSync(showPath, JSON.stringify({
      ...base,
      timecode: { rate: '25', holdMs: 1500, chase: true, offsetFrames: 0, onStop: 'continue', toleranceFrames: 10 }
    }, null, 2))
    await openFromRecent(page, userDataDir, showPath)
    await expect(showName(page)).toContainText('Chase Show')
    await expect(unsavedDot(page)).toHaveCount(0)

    // The file's own settings are in the set-up, under the part that is the show's.
    const sheet = await openSetup(page, 'Timecode')
    const follows = said(sheet, /^The cue list/)
    await expect(follows).toContainText('The cue list follows the clock.')
    await expect(said(sheet, 'When the clock stops, the cues')).toHaveText('When the clock stops, the cues run on.')
    await expect(said(sheet, 'It is read at')).toHaveText('It is read at 25 fps.')
    await expect(said(sheet, 'A skip of up to')).toContainText('A skip of up to 10 frames still fires what it skipped.')
    // Not following the clock is an edit to the show: the sentence takes it at once, what a
    // stopped clock does is no longer asked, and the show has changes to save.
    await chooseWord(word(follows, 'follows'), 'Does not follow the clock')
    await expect(follows).toContainText('The cue list does not follow the clock.')
    await expect(said(sheet, 'When the clock stops, the cues')).toHaveCount(0)
    await closeSheet(sheet)
    await expect(unsavedDot(page)).toHaveCount(1)

    await saveShow(page)
    await expect.poll(() => JSON.parse(readFileSync(showPath, 'utf8')).timecode?.chase).toBe(false)
    expect(JSON.parse(readFileSync(showPath, 'utf8')).timecode).toMatchObject({ rate: '25', onStop: 'continue', holdMs: 1500 })

    // A show that never said how it follows a clock is saved without the section: opening
    // and saving it does not write this build's defaults into somebody's file.
    const plainPath = path.join(root, 'Plain Show.cuerunner')
    writeFileSync(plainPath, JSON.stringify({ ...base, id: 'w-timecode-plain', name: 'Plain Show' }, null, 2))
    await openFromRecent(page, userDataDir, plainPath)
    await expect(showName(page)).toContainText('Plain Show')
    await goToPage(page, 'Order')
    await addCue(page, 'Wait')
    await saveShow(page)
    await expect.poll(() => JSON.parse(readFileSync(plainPath, 'utf8')).cues.length).toBe(1)
    expect(JSON.parse(readFileSync(plainPath, 'utf8'))).not.toHaveProperty('timecode')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
