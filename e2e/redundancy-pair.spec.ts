// Redundant playback between two real instances of the app.
//
// `redundancy.spec.ts` is the same protocol seen from a scripted peer, which is how the
// wire and the takeover plan are held. This one is the arrangement itself: two copies of
// the app, one set to run the show and one to stand by for it, on ports of their own. The
// machine running the show is then killed outright — process, socket and sound together,
// the way a machine in a rack goes down — and what the survivor does about it is asserted
// on its own surfaces and on its engine's own position.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  closeSheet, go, goToPage, logLine, openActivity, openFromRecent, openSetup, pressAt, runningPresses, selectPress,
  transport
} from './window'

const TOKEN = 'pair-token'
const TRACK_SECONDS = 30
const SHOW_ID = 'w-two-machine'

function writeWav(filePath: string, seconds: number): void {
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

async function freePort(): Promise<number> {
  const server = net.createServer()
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()))
  const port = (server.address() as net.AddressInfo).port
  await new Promise<void>(resolve => server.close(() => resolve()))
  return port
}

/** What a machine's engine says about the cue: how far into it, or 0 when nothing plays it. */
async function position(page: Page): Promise<number> {
  const progress = await page.evaluate(async () => {
    const bridge = (window as unknown as {
      cuerunner: { audio: { progress: (id: string) => Promise<{ elapsedMs: number } | null> } }
    }).cuerunner
    return bridge.audio.progress('a1')
  })
  return Math.round(progress?.elapsedMs ?? 0)
}

let liveApp: ElectronApplication
let live: Page
let backupApp: ElectronApplication
let backup: Page
let liveDir: string

test.beforeAll(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-two-'))
  const overture = path.join(root, 'overture.wav')
  writeWav(overture, TRACK_SECONDS)

  const showPath = path.join(root, 'Two Machine.cuerunner')
  fs.writeFileSync(showPath, JSON.stringify({
    version: 1,
    id: SHOW_ID,
    name: 'Two Machine',
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    cues: [{
      id: 'a1', number: '1', name: 'Overture', type: 'audio', colorLabel: 'none', parentId: null,
      preWait: 0, postWait: 0, timelineOffset: 0, duration: TRACK_SECONDS * 1000, advance: 'none',
      isArmed: true, notes: '', filePath: overture, startTime: 0, endTime: null, fadeInDuration: 0,
      volume: 1, pan: 0, outputs: null, loopCount: 0, playbackRate: 1, trim: 1
    }]
  }))

  const livePort = await freePort()
  const backupPort = await freePort()
  liveDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-two-live-'))
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-two-backup-'))
  fs.writeFileSync(path.join(liveDir, 'redundancy.json'), JSON.stringify({
    enabled: true, name: 'desk-live', id: 'id-live', role: 'live', port: livePort,
    peerHost: '127.0.0.1', peerPort: backupPort, token: TOKEN, timeoutMs: 1500, takeover: 'manual'
  }))
  fs.writeFileSync(path.join(backupDir, 'redundancy.json'), JSON.stringify({
    enabled: true, name: 'desk-backup', id: 'id-backup', role: 'standby', port: backupPort,
    peerHost: '127.0.0.1', peerPort: livePort, token: TOKEN, timeoutMs: 1500, takeover: 'auto'
  }))

  ;({ app: liveApp, page: live } = await launchApp({ userDataDir: liveDir }))
  await openFromRecent(live, liveDir, showPath)
  ;({ app: backupApp, page: backup } = await launchApp({ userDataDir: backupDir }))
  await openFromRecent(backup, backupDir, showPath)
})

test.afterAll(async () => {
  await closeApp(backupApp)
  await closeApp(liveApp)
})

test('two apps pair, and the backup picks the show up when the live one dies', async () => {
  test.setTimeout(90_000)

  // They find each other: the live machine's own set-up says the standby has the same show.
  const liveSetup = await openSetup(live, 'Backup machine')
  const livePair = liveSetup.locator('.rd-st-pair p')
  await expect(livePair.nth(0)).toHaveText('desk-live (this computer) is running the show.')
  await expect(livePair.nth(1)).toContainText('desk-backup, the standby, is answering', { timeout: 15_000 })
  await expect(livePair.nth(2)).toContainText('Both have the same show open.')
  await closeSheet(liveSetup)
  await goToPage(live, 'Order')

  // Fire the cue from the live machine and let it run. The standby mirrors it as it goes:
  // that mirror is what a takeover starts from.
  await selectPress(pressAt(live, 0))
  await go(live)
  await expect.poll(() => position(live), { timeout: 15_000 }).toBeGreaterThan(1500)

  const backupSetup = await openSetup(backup, 'Backup machine')
  const backupPair = backupSetup.locator('.rd-st-pair p')
  await expect(backupPair.nth(0)).toHaveText('desk-backup (this computer) is standing by.')
  await expect(backupPair.nth(1)).toHaveText('desk-live, the live one, is answering and running 1 cue.', { timeout: 15_000 })
  await closeSheet(backupSetup)
  // Nothing is playing here yet: the standby follows the show, it does not double it.
  await expect(transport(backup)).toHaveAttribute('data-running', '0')
  await expect.poll(() => position(live), { timeout: 15_000 }).toBeGreaterThan(4000)

  // The live machine dies outright: process and socket together.
  await closeApp(liveApp)

  await openActivity(backup)
  await expect(logLine(backup, 'took the show over')).not.toHaveCount(0, { timeout: 20_000 })
  await expect(logLine(backup, '1 cue picked up at its position')).toHaveCount(1)
  await expect(transport(backup)).toHaveAttribute('data-running', '1')
  await goToPage(backup, 'Order')
  await expect(runningPresses(backup)).toHaveCount(1)

  // Picked up, not started again: the survivor's engine is where the dead machine's had got to.
  expect(await position(backup)).toBeGreaterThan(3000)

  // And the survivor says which machine has the show, and that its partner is gone.
  const after = await openSetup(backup, 'Backup machine')
  await expect(after.locator('.rd-st-pair p').nth(0)).toHaveText('desk-backup (this computer) is running the show.')
  await expect(after.locator('.rd-st-pair p').nth(1)).toContainText('desk-live, the live one, has gone quiet.')
  await closeSheet(after)
})
