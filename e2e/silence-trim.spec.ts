// Skipping silence: what a cue plays once the silence at the ends of its file has been
// measured. The file here is shaped so there is nothing to interpret — two seconds of
// digital silence, six seconds of tone, three more of silence — so what the trim drops
// is a number the test reads off the app rather than infers from a waveform. The scan
// itself is the engine's; what these tests hold to is that the surfaces agree with it.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  addLine, addSound, chooseWord, goToPage, line, openFromRecent, openSettings, press, presses, removeLine, selectPress,
  settingsRow, waveform, waveTime, word
} from './window'

let app: ElectronApplication
let page: Page
let root: string
let media: string
let showPath: string
let userDataDir: string

/** What the cue should say it skips of the shaped file: the two seconds of silence at the
    start and the three at the end, and nothing of the tone between. */
const SKIPS = 'Skips the silence at its ends: 2.0s at the start and 3.0s at the end.'

/** Eleven seconds of 16-bit mono at 48 kHz, with silence no scan can mistake: two
    seconds of zeroes, six seconds of tone, then three more seconds of zeroes. */
function writeShapedWav(filePath: string): void {
  const sampleRate = 48000
  const seconds = 11
  const toneStart = 2
  const toneEnd = 8
  const frames = sampleRate * seconds
  const dataBytes = frames * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + dataBytes, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(dataBytes, 40)
  for (let i = 0; i < frames; i++) {
    const secondsIn = i / sampleRate
    const audible = secondsIn >= toneStart && secondsIn < toneEnd
    buffer.writeInt16LE(audible ? Math.round(Math.sin(i / 40) * 8000) : 0, 44 + i * 2)
  }
  fs.writeFileSync(filePath, buffer)
}

/** An audio cue, with the trim asked for and nothing measured yet — what a show written
    on another machine and flagged for auto-trim looks like when it arrives. */
const audioCue = (
  id: string,
  number: string,
  name: string,
  filePath: string,
  patch: Record<string, unknown> = {}
): unknown => ({
  id, number, name, type: 'audio',
  colorLabel: 'none', parentId: null, preWait: 0, postWait: 0, timelineOffset: 0,
  duration: 0, advance: 'none', isArmed: true, notes: '',
  filePath,
  startTime: 0, endTime: null, fadeInDuration: 0,
  volume: 1, pan: 0, outputs: null, loopCount: 0, playbackRate: 1, trim: 1,
  ...patch
})

/** The workspace on disk as a saved show looks, so the app opens it the way it opens any
    other — the show's own settings and its cues, nothing else. */
function writeShow(cues: unknown[], audioSettings: Record<string, unknown> = {}): void {
  fs.writeFileSync(showPath, `${JSON.stringify({
    version: 1,
    id: 'w-trim',
    name: 'Trim',
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default', ...audioSettings },
    midiSettings: { outputPortName: '' },
    cues
  }, null, 2)}\n`)
}

/**
 * The file and show for one test, a launch, and the show opened from the app's own
 * recents.
 */
async function openShow(options: {
  /** The show's cues, given the file this call has just written for them. */
  cues?: (media: string) => unknown[]
  audioSettings?: Record<string, unknown>
} = {}): Promise<void> {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-trim-'))
  media = path.join(root, 'shaped.wav')
  writeShapedWav(media)
  showPath = path.join(root, 'Trim.cuerunner')
  writeShow(
    options.cues?.(media) ?? [audioCue('a1', '1', 'Reel One', media, { trimSilence: true })],
    options.audioSettings
  )
  userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  ;({ app, page } = await launchApp({ userDataDir }))
  await openFromRecent(page, userDataDir, showPath)
  await expect(presses(page).first()).toBeVisible()
}

/** The line a cue has while it skips the silence at its ends. */
const skips = () => line(page, /the silence at its ends/)

/** The part of the file the waveform draws on lit ground, which is the part that plays: [from, to], ms. */
async function plays(): Promise<[number, number]> {
  const stage = waveform(page)
  return [Number(await stage.getAttribute('data-plays-from')), Number(await stage.getAttribute('data-plays-to'))]
}

/** The show's answer for new sounds, on the Settings page: "New sounds keep (or lose) the silence at their start and end." */
async function newSounds(from: 'keep' | 'lose', to: 'Keep' | 'Lose'): Promise<void> {
  await openSettings(page)
  const row = settingsRow(page, /^New sounds/)
  await expect(row).toHaveText(`New sounds ${from} the silence at their start and end.`)
  await chooseWord(word(row, from), to)
  await expect(row).toHaveText(`New sounds ${to.toLowerCase()} the silence at their start and end.`)
  await goToPage(page, 'Order')
}

test.afterEach(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

test('a flagged cue is measured, and the cue and its waveform agree on what it skips', async () => {
  await openShow()
  await selectPress(press(page, 'Reel One'))

  // The waveform knows the file before it knows the sound: the length arrives from the
  // engine's own probe, and the scan is the separate question asked on the way in.
  await expect(waveTime(page)).toHaveText('0:11.0')

  // The measurement lands and the skip becomes a number the operator can check: two
  // seconds off the start, three off the end, every silent sample in the file. The part of
  // the drawing that stands lit is the six seconds between.
  await expect(skips()).toHaveText(SKIPS)
  await expect.poll(plays).toEqual([2000, 8000])
})

test('skipping silence is a way of playing the cue, not an edit to it, and it keeps its answer', async () => {
  await openShow()
  await selectPress(press(page, 'Reel One'))
  await expect(skips()).toHaveText(SKIPS)
  await expect.poll(plays).toEqual([2000, 8000])

  // Off: the cue plays the whole file it names, which is the part exactly as the operator
  // set it. Nothing was rewritten, so nothing has to be restored, and the measurement is
  // still held: the offer to skip it again says how much there is.
  await chooseWord(word(skips(), 'Skips'), 'plays the silence too')
  await expect(skips()).toHaveCount(0)
  await expect.poll(plays).toEqual([0, 11_000])
  await expect(waveTime(page)).toHaveText('0:11.0')
  await expect(line(page, /^Starts/)).toHaveCount(0)

  // On again: the measurement is a fact about the file, so it is still held and the line
  // is back in the same breath as the press, with no second pass to wait for. The line is
  // read, not waited on: what it says as it arrives is the settled answer.
  await addLine(page, 'Skip 5.0s of silence')
  expect((await skips().innerText()).trim()).toBe(SKIPS)
  await expect.poll(plays).toEqual([2000, 8000])

  // And the cross at the end of the line is the same way off.
  await removeLine(skips())
  await expect.poll(plays).toEqual([0, 11_000])
})

test('the show setting seeds the cues added after it, not the show it was set in', async () => {
  await openShow({
    cues: file => [audioCue('a1', '1', 'Reel One', file)],
    audioSettings: { autoTrimSilence: false }
  })

  // The setting is the show's, and new sounds keep their silence until someone asks otherwise.
  await newSounds('keep', 'Lose')

  // The cue that was already in the show is the operator's, not the setting's: turning
  // the default on does not go back and rewrite a show that was built without it.
  await selectPress(press(page, 'Reel One'))
  await expect(waveTime(page)).toHaveText('0:11.0')
  await expect(skips()).toHaveCount(0)

  // A cue added now is born with it, which is the whole of what the setting promises.
  await addSound(app, page, media)
  await expect(presses(page)).toHaveCount(2)
  await expect(skips()).toHaveText(SKIPS)

  // It is the show's own, so it is still there, and still settable, next time Settings is
  // up, and a cue added after it is turned off is born playing its silence.
  await newSounds('lose', 'Keep')

  await addSound(app, page, media)
  await expect(presses(page)).toHaveCount(3)
  await expect(waveTime(page)).toHaveText('0:11.0')
  await expect(skips()).toHaveCount(0)
})
