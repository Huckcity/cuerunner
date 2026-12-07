#!/usr/bin/env node
// Regenerates the walkthrough for redundant playback (website/redundancy.html): the
// figures, and the clip of the pair itself.
//
//   npm run build && npm run screenshots:redundancy
//
//   CUERUNNER_E2E_OUT=<dir>  the electron-vite build to run (default: out), the same choice
//                            `e2e/helpers.ts` gives the suite, so a session that must not
//                            disturb the build in `out` shoots one of its own:
//                            `npx electron-vite build --outDir /tmp/x`, then CUERUNNER_E2E_OUT=/tmp/x.
//   CUERUNNER_AUDIO_BACKEND=auto  play through this computer's sound device. Left unset, both
//                            copies run the engine's silent backend, as the e2e suite's do, and
//                            the window says so ("Running silent" beside GO, and on the Check
//                            lamp). The published figures are of a rig, so they are taken with
//                            the device, sent to a sink that goes nowhere:
//                            `pactl load-module module-null-sink sink_name=x`, then PULSE_SINK=x.
//
// Two machines are what this feature is, so two copies of the built app are launched
// here — one set to run the show and one to stand by for it — against a workspace and a
// track this script writes, each with its own user-data directory (the role and the
// partner's address are kept with the machine, not with the show). The show is fired, the
// machine running it is closed the way a machine in a rack goes down, and what the backup
// does about it is captured as it happens: the alarm, the takeover, the run log, and the
// cue that comes back where it left off rather than at the top.
//
// Images come from the real app in the state being described, so neither the page nor the
// product can drift from the other; re-run after any UI change. The clip is recorded from
// both windows at once and stacked side by side, so what the page claims about the pair
// can be watched happening on both machines.
//
// The capture is pinned to the window's own size, and runs on a display of its own (see
// scripts/virtual-display.mjs), so the figures are the same whichever desk it was started
// from and no window appears on that desk while it runs. Figures come out at the size the
// app draws them — a sheet as wide as the window gives it, the window 1280 — and the page
// shows each one at that size rather than blowing it up.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { closeApp, launchApp } from '../e2e/helpers.ts'
import { closeSheet, go, goToPage, logLine, openActivity, openFromRecent, openSetup, press, sheet, waitUntilRunning } from '../e2e/window.ts'
import { defaultShowSettings } from '../src/shared/show.ts'
import { underVirtualDisplay } from './virtual-display.mjs'

// Before anything is launched: on Linux this re-runs the script under Xvfb, so the windows
// this capture drives are on a display nobody is looking at rather than on the desk of
// whoever started it.
await underVirtualDisplay()

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// The build the two copies are launched from: `e2e/helpers.ts` reads the same variable when it
// launches them, so the check here and the launch there cannot name two different builds.
const build = path.resolve(root, process.env.CUERUNNER_E2E_OUT ?? 'out')
const appEntry = path.join(build, 'main/index.js')
const outDir = path.join(root, 'website/assets/redundancy')

if (!fs.existsSync(appEntry)) {
  console.error(`No build at ${appEntry}. Run: npm run build (or point CUERUNNER_E2E_OUT at one)`)
  process.exit(1)
}
fs.mkdirSync(outDir, { recursive: true })

/* ── The show both machines will have open ───────────────────────────────── */

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-redundancy-shots-'))
const track = path.join(work, 'overture.wav')
const showPath = path.join(work, 'Redundancy Demo.cuerunner')
const SHOW_ID = 'w-redundancy-demo'

/** A WAV of an exact length: what the cue plays, written here rather than shipped. */
function writeWav(filePath, seconds) {
  const sampleRate = 48000
  const frames = seconds * sampleRate
  const dataBytes = frames * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + dataBytes, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24)
  buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(dataBytes, 40)
  for (let frame = 0; frame < frames; frame++) {
    buffer.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * frame) / sampleRate) * 12000), 44 + frame * 2)
  }
  fs.writeFileSync(filePath, buffer)
}

writeWav(track, 30)
fs.writeFileSync(showPath, JSON.stringify({
  version: 1,
  id: SHOW_ID,
  name: 'Redundancy Demo',
  createdAt: '2026-01-01T00:00:00.000Z',
  audioSettings: { outputDeviceId: 'default' },
  midiSettings: { outputPortName: '' },
  // The show's own settings, as this build writes them, with remote control off: the two
  // machines here are two copies on one computer, and only one of them could hold the OSC
  // port — the other would say so on every figure, about a rig no pair is.
  showSettings: { ...defaultShowSettings(), oscIn: { ...defaultShowSettings().oscIn, enabled: false } },
  cues: [
    {
      id: 'a1', number: '1', name: 'Walk-in Music', type: 'audio', colorLabel: 'blue',
      parentId: null, preWait: 0, postWait: 0, timelineOffset: 0, duration: 30_000,
      advance: 'none', isArmed: true, notes: '', filePath: track, startTime: 0, endTime: null,
      fadeInDuration: 0, volume: 1, pan: 0, outputs: null, loopCount: -1, playbackRate: 1, trim: 1
    },
    {
      id: 'a2', number: '2', name: 'Entrance', type: 'audio', colorLabel: 'amber',
      parentId: null, preWait: 0, postWait: 0, timelineOffset: 0, duration: 30_000,
      advance: 'none', isArmed: true, notes: '', filePath: track, startTime: 0, endTime: 12_000,
      fadeInDuration: 0, volume: 1, pan: 0, outputs: null, loopCount: 0, playbackRate: 1, trim: 1
    }
  ]
}))

/* ── The two machines ────────────────────────────────────────────────────── */

const liveDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-redundancy-live-'))
const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-redundancy-backup-'))
const livePort = 53110
const backupPort = 53111
const TOKEN = 'stage-left'

for (const [dir, settings] of [
  [liveDir, {
    enabled: true, name: 'desk-live', id: 'id-live', role: 'live', port: livePort,
    peerHost: '127.0.0.1', peerPort: backupPort, token: TOKEN, timeoutMs: 3000, takeover: 'manual'
  }],
  [backupDir, {
    enabled: true, name: 'desk-backup', id: 'id-backup', role: 'standby', port: backupPort,
    peerHost: '127.0.0.1', peerPort: livePort, token: TOKEN, timeoutMs: 3000, takeover: 'auto'
  }]
]) {
  fs.writeFileSync(path.join(dir, 'redundancy.json'), JSON.stringify(settings, null, 2))
}

/* ── Capture ─────────────────────────────────────────────────────────────── */

// The apps are launched and closed the way the e2e suite launches and closes them, from
// e2e/helpers.ts, and worked the way the suite works them, through e2e/window.ts, so standing
// a pair up and finding a thing in the window each have one implementation rather than two;
// the capture adds only what is its own — the workspace, the machines' settings, and the
// frames. Both are shut down through one path, because a capture that fails half way must
// not leave two windows behind for whoever started it to find.
let liveApp = null
let live = null
let backupApp = null
let backup = null

/** The name the window gives the pair's set-up: its row on the Settings page, and its sheet. */
const BACKUP = 'Backup machine'
/** The window's own size, which every figure is taken at unless it says otherwise. */
const WINDOW = { width: 1280, height: 800 }

async function capture() {
  // Silent unless the device was asked for by name: a capture started with nothing said plays
  // nothing on the desk it was started from.
  const audio = { backend: process.env.CUERUNNER_AUDIO_BACKEND === 'auto' ? 'auto' : 'silent' }
  ;({ app: liveApp, page: live } = await launchApp({ userDataDir: liveDir, audio }))
  ;({ app: backupApp, page: backup } = await launchApp({ userDataDir: backupDir, audio }))

  // And the show is opened the way a user opens it — through the recents list the file
  // menu shows — rather than by a script reaching into the store.
  await openFromRecent(live, liveDir, showPath)
  await openFromRecent(backup, backupDir, showPath)
  await press(live, 'Walk-in Music').waitFor({ timeout: 15_000 })
  await press(backup, 'Walk-in Music').waitFor({ timeout: 15_000 })

  const shot = async (target, file) => {
    await target.waitFor({ timeout: 15_000 })
    await target.page().waitForTimeout(250)
    await target.screenshot({ path: path.join(outDir, file) })
    console.log(`  ${file}`)
  }

  /** A figure of several things that sit one under another: from the top of the first to the foot of the last. */
  const shotSpan = async (first, last, file) => {
    await first.waitFor({ timeout: 15_000 })
    await last.waitFor({ timeout: 15_000 })
    const page = first.page()
    await page.waitForTimeout(250)
    const [from, to] = [await first.boundingBox(), await last.boundingBox()]
    const left = Math.min(from.x, to.x)
    const right = Math.max(from.x + from.width, to.x + to.width)
    const pad = 14
    await page.screenshot({
      path: path.join(outDir, file),
      clip: { x: left - pad, y: from.y - pad, width: right - left + pad * 2, height: to.y + to.height - from.y + pad * 2 }
    })
    console.log(`  ${file}`)
  }

  /**
   * Settings → Backup machine: this machine's half of the pair, and how the pair stands. The
   * sheet is as tall as the window and scrolls inside it, and a figure that scrolls would
   * leave either the standing or the set-up below the fold, so the window is made tall enough
   * to show the whole of it, and no taller: the sheet's last line sits a little above its foot.
   */
  async function openBackupSheet(page, { tall = 840 } = {}) {
    await page.setViewportSize({ width: WINDOW.width, height: tall })
    const opened = await openSetup(page, BACKUP)
    await page.waitForTimeout(300)
    return opened
  }

  const closeBackupSheet = async page => {
    await closeSheet(sheet(page, BACKUP))
    await page.setViewportSize(WINDOW)
    await page.waitForTimeout(150)
  }

  /** The part of the sheet that says how the pair stands: both halves, the show, and the last thing that happened. */
  const standing = page => sheet(page, BACKUP).locator('.rd-part', { hasText: 'Where the pair stands' })

  // A desk that already has a copy of the app running (the one this was written on does)
  // holds the port remote control listens on, and each of these two says so once as it
  // starts: a line in the log and an alarm that are about that desk and not about a pair.
  // Where that happened, the alarm is dismissed and the log cleared from the screen, both
  // with the window's own buttons, before anything the figures are about has begun. A desk
  // with the port free keeps its log from the first line.
  for (const page of [live, backup]) {
    await openActivity(page)
    const activity = page.locator('.rd-page[data-page="activity"]')
    if (await logLine(page, /port \d+ is in use/).count() > 0) {
      const stale = activity.locator('.rd-row', { hasText: 'OSC input turned off' })
      await stale.first().waitFor({ timeout: 5_000 }).catch(() => {})
      while (await stale.count() > 0) await stale.first().locator('button[title="Dismiss"]').click()
      await activity.locator('button[title^="Clear the screen"]').click()
    }
    await goToPage(page, 'Order')
  }

  /* ── 1. What the machine that runs the show is set to ────────────────────── */

  await openBackupSheet(live)
  await standing(live).locator('.rd-st-pair', { hasText: 'is answering' }).waitFor({ timeout: 15_000 })
  await shot(sheet(live, BACKUP), '01-settings-live.png')
  await closeBackupSheet(live)

  /* ── 2. The same sheet on the machine standing by, once the two have met ─── */

  // The pair finds each other while the show stands still, and the two halves say which
  // one each is. The backup's sheet is the one that matters: it is the machine nobody is
  // looking at until it is needed.
  await openBackupSheet(backup)
  await standing(backup).locator('.rd-st-pair', { hasText: 'Both have the same show open' }).waitFor({ timeout: 15_000 })
  await shot(sheet(backup, BACKUP), '02-settings-standby.png')
  await shot(standing(backup), '03-status.png')

  /* ── 3. The show, running on the machine that drives it ──────────────────── */

  await closeBackupSheet(backup)
  await goToPage(live, 'Order')
  await press(live, 'Walk-in Music').click()
  await go(live)
  await waitUntilRunning(press(live, 'Walk-in Music'))
  await live.waitForTimeout(2500)
  // The running order of a two-cue show is a short thing in a tall window, so the figure is
  // the list — from its head to its last press — and not the room under it.
  await shotSpan(live.locator('.rd-main .rd-order-head'), press(live, 'Entrance'), '04-running-live.png')

  // The backup mirrors it: a cue running on the machine at the other end of the wire, and
  // the media for it ready in this machine's own engine. This is what the sheet says while
  // nothing is wrong — and it is opened again for it, because the sheet that showed the
  // same machine a moment ago was closed.
  await openBackupSheet(backup)
  await standing(backup).locator('.rd-st-pair', { hasText: 'running 1 cue' }).waitFor({ timeout: 15_000 })
  await backup.waitForTimeout(500)
  await shot(standing(backup), '05-mirror.png')
  await shot(sheet(backup, BACKUP), '06-settings-mirror.png')
  await closeBackupSheet(backup)

  /* ── 4. The act itself, photographed frame by frame ──────────────────────── */

  // Playwright's own video recording does not survive an Electron launch — with it on, the
  // window never finishes loading — so the clip is built here instead: the two windows are
  // photographed as fast as the machine will take it, and stacked side by side at the end.
  // That is also the honest way to do it: these are the frames the app actually drew, at
  // real speed, and the speed is measured rather than assumed when they are encoded.
  const framesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-redundancy-frames-'))
  const FRAME_MS = 200
  let frames = 0
  let lastLiveFrame = null
  let liveStopped = false
  let shooting = false

  const captureFrame = async () => {
    if (shooting) return
    shooting = true
    try {
      frames += 1
      const index = String(frames).padStart(4, '0')
      if (!liveStopped) {
        lastLiveFrame = await live.screenshot({ animations: 'disabled' })
      }
      if (lastLiveFrame !== null) fs.writeFileSync(path.join(framesDir, `live-${index}.png`), lastLiveFrame)
      const backupShot = await backup.screenshot({ animations: 'disabled' })
      fs.writeFileSync(path.join(framesDir, `backup-${index}.png`), backupShot)
    } catch {
      // A window that is going away mid-frame is not a reason to lose the ones already shot.
    } finally {
      shooting = false
    }
  }

  const frameTimer = setInterval(() => void captureFrame(), FRAME_MS)
  const clipStartedAt = Date.now()

  // The show is already running on the machine that drives it (the figure above was taken of
  // it, and its cue loops), and the machine standing by is looking at how the pair stands:
  // which half it is, who it has heard from, and whether the two have the same show open.
  await live.waitForTimeout(3000)

  await openBackupSheet(backup, { tall: WINDOW.height })
  await standing(backup).waitFor()
  await backup.waitForTimeout(3000)

  // The machine running the show goes away the way a machine in a rack goes down: process,
  // socket and sound together, while its cue is playing. Nothing else is touched — no cue is
  // fired by hand, and the show is never reloaded.
  liveStopped = true
  await liveApp.evaluate(({ app }) => app.exit(0)).catch(() => {})

  // The silence, and then the takeover, both of which are said in the sheet on screen.
  await standing(backup).locator('.rd-st-pair', { hasText: '(this computer) is running the show' }).waitFor({ timeout: 20_000 })
  await backup.waitForTimeout(2500)

  // And the show, carried on: the sheet is put away and the cue is playing on the machine
  // that was standing by, at the position the mirror had rather than from the top.
  await closeBackupSheet(backup)
  await goToPage(backup, 'Order')
  await backup.waitForTimeout(3500)
  clearInterval(frameTimer)
  await captureFrame()
  const clipSeconds = (Date.now() - clipStartedAt) / 1000

  /* ── 5. The clip ─────────────────────────────────────────────────────────── */

  console.log(`  ${frames} frames over ${clipSeconds.toFixed(1)} s`)

  try {
    const out = path.join(outDir, 'pair.mp4')
    // The frame rate is measured rather than assumed, so the clip plays at the speed the
    // capture actually managed: a slow machine makes a slower capture, not a clip that lies
    // about how long the takeover took.
    const fps = Math.max(1, Math.min(10, frames / clipSeconds)).toFixed(2)
    // H.264 either way, which is what every browser plays from an MP4. Not every ffmpeg is
    // built with x264 (Fedora's is not), so the encoder is the one this machine's ffmpeg has:
    // x264 by quality, or OpenH264 by a bit rate that is generous for two still windows.
    const encoders = execFileSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    const h264 = /\blibx264\b/.test(encoders)
      ? ['-c:v', 'libx264', '-preset', 'slow', '-crf', '30']
      : ['-c:v', 'libopenh264', '-b:v', '600k']
    execFileSync('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-framerate', fps, '-i', path.join(framesDir, 'live-%04d.png'),
      '-framerate', fps, '-i', path.join(framesDir, 'backup-%04d.png'),
      '-filter_complex',
      '[0:v]scale=1280:800[a];[1:v]scale=1280:800[b];[a][b]hstack=inputs=2,scale=1600:-2[out]',
      '-map', '[out]',
      ...h264, '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      out
    ])
    console.log(`  pair.mp4 (${(fs.statSync(out).size / 1024 / 1024).toFixed(2)} MB at ${fps} fps)`)

    // A poster frame from the middle of the act, so the page shows the pair before anyone
    // presses play.
    execFileSync('ffmpeg', [
      '-y', '-loglevel', 'error', '-ss', String(Math.round(frames / fps / 2)), '-i', out,
      '-frames:v', '1', path.join(outDir, 'pair-poster.png')
    ])
    console.log('  pair-poster.png')
  } catch (error) {
    console.error(`  the clip was not produced: ${error.message}`)
  } finally {
    fs.rmSync(framesDir, { recursive: true, force: true })
  }

  /* ── 6. What the takeover did, and what it could not ─────────────────────── */

  // The Activity page, whose top is what needs a look: the pair's own row, which says what
  // this machine is doing about the silence, and the alarms the silence raised, which stay
  // until they are dismissed.
  await openActivity(backup)
  const activity = backup.locator('.rd-page[data-page="activity"]')
  const needsALook = activity.locator('.rd-part').first()
  await needsALook.locator('.rd-row', { hasText: BACKUP }).first().waitFor({ timeout: 15_000 })
  await shotSpan(activity.locator('.rd-lead'), needsALook, '07-alarm.png')

  // What the takeover did, named line by line at the foot of the same page: what was picked
  // up, what could not be, and how much of the show went by unheard.
  await logLine(backup, /took the show over/).first().waitFor({ timeout: 15_000 })
  await backup.setViewportSize({ width: WINDOW.width, height: 1000 })
  const history = activity.locator('.rd-part', { has: backup.locator('.rd-ac-log') })
  await history.scrollIntoViewIfNeeded()
  await shot(history, '09-run-log.png')
  await backup.setViewportSize(WINDOW)

  await openBackupSheet(backup)
  await standing(backup).locator('.rd-st-pair', { hasText: '(this computer) is running the show' }).waitFor()
  await shot(sheet(backup, BACKUP), '08-took-over.png')
  await closeBackupSheet(backup)

  // And the show itself, carried on: the cue the live machine was playing is playing on
  // this machine's engine, part-way in rather than from the top of the file — which is what
  // the line across the waveform and the clock under it say. The press is asserted running
  // first, so the figure can only be of a cue that really is playing; choosing it opens its
  // panel, and the waveform in that panel is the figure.
  await goToPage(backup, 'Order')
  await waitUntilRunning(press(backup, 'Walk-in Music'))
  await press(backup, 'Walk-in Music').click()
  await backup.locator('.rd-sw-canvas').waitFor()
  await backup.waitForTimeout(1200)
  await shot(backup.locator('.rd-sw'), '10-still-running.png')

  await backupApp.close()
}

try {
  await capture()
} finally {
  if (backupApp) await closeApp(backupApp)
  if (liveApp) await closeApp(liveApp)
  fs.rmSync(work, { recursive: true, force: true })
  fs.rmSync(liveDir, { recursive: true, force: true })
  fs.rmSync(backupDir, { recursive: true, force: true })
  console.log('Done.')
}
