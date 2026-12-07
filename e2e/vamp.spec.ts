// A loop and its release: a sound told to loop goes round until a Release loop cue lets it
// go, and then it plays out to the end, with the show moving on while it does.
//
// What is asserted is what the operator sees: the card of the playing sound carries the loop
// mark and says where in the loop it is instead of counting down, it is still going long after
// the file would have ended, and the release leaves the music playing while the cue that
// released it is done.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  addCue, addLine, chooseRoom, chooseWord, cueAction, cuePanel, go, lastRan, line, nameCue, openFromRecent, pickCues,
  playing, playingCue, playingTime, press, pressAt, presses, rehearseTab, selectPress, sentence,
  standby, typeWord, waitUntilNothingRuns, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page
let root: string

/** One second of tone at a quarter amplitude: short, so a loop is quick to see. */
function writeWav(filePath: string, seconds = 1): void {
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

const cue = (filePath: string): unknown => ({
  id: 'a1', number: '1', name: 'Playoff', type: 'audio',
  colorLabel: 'none', parentId: null, preWait: 0, postWait: 0, timelineOffset: 0,
  duration: 0, advance: 'none', isArmed: true, notes: '',
  filePath,
  startTime: 0, endTime: null, fadeInDuration: 0,
  volume: 1, pan: 0, outputs: null, loopCount: 0, playbackRate: 1, trim: 1
})

test.beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-vamp-'))
  const media = path.join(root, 'playoff.wav')
  writeWav(media)
  const showPath = path.join(root, 'Vamp.cuerunner')
  fs.writeFileSync(showPath, `${JSON.stringify({
    version: 1,
    id: 'w-vamp',
    name: 'Vamp',
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    // Presses follow one another at once here, on purpose.
    triggerGuard: { windowMs: 0 },
    cues: [cue(media)]
  }, null, 2)}\n`)
  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  ;({ app, page } = await launchApp({ userDataDir }))
  await openFromRecent(page, userDataDir, showPath)
  await expect(press(page, 'Playoff').locator('.rd-thing-time')).toHaveText('1s')
  await selectPress(press(page, 'Playoff'))
})

test.afterEach(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

/** Tells the selected sound to loop until it is stopped, in its sentence. */
async function makeItLoop(): Promise<void> {
  await chooseWord(word(sentence(page), 'once'), 'looping until stopped')
  await expect(sentence(page)).toHaveText(/at 100%, looping\./)
}

/** The cue the selected sound offers once it loops: a release, made after it and aimed at it. */
async function releaseItLater(): Promise<void> {
  await cuePanel(page).getByRole('button', { name: 'Release it later' }).click()
  await expect(sentence(page)).toHaveText(/^Release .+ from its loop and let it play on\./)
}

/** Round and round: no end to count down to, so the card says where in the loop it is, and carries the loop mark. */
async function expectLooping(card: Locator): Promise<void> {
  await expect(card).toHaveAttribute('data-state', 'playing')
  await expect(playingTime(card)).toHaveText(/^\d+:\d\d$/)
  await expect(playingTime(card).locator('svg')).toBeVisible()
}

/**
 * A three-second wait called Count, added after the selected cue: the show's own measure of
 * three seconds, three times the length of the file. When it has run out, a sound that is
 * still playing is one that went round.
 */
async function addCount(): Promise<void> {
  await addCue(page, 'Wait')
  await nameCue(page, 'Count')
  await typeWord(word(sentence(page), '2s'), 3)
}

/** Fires Count and waits until it has run out. */
async function countThreeSeconds(): Promise<void> {
  await expect(standby(page)).toHaveText(/Count$/)
  await go(page)
  const count = playingCue(page, 'Count')
  await expect(count).toHaveCount(1)
  await expect(count).toHaveCount(0, { timeout: 10_000 })
}

test('a sound told to loop goes round until a release lets it go, and then plays out', async () => {
  test.setTimeout(60_000)

  await makeItLoop()
  await releaseItLater()
  await expect(sentence(page)).toHaveText(/^Release Playoff from its loop/)
  // One release for a sound is enough: it is not offered again.
  await selectPress(press(page, 'Playoff'))
  await expect(cuePanel(page).getByRole('button', { name: 'Release it later' })).toHaveCount(0)
  await addCount()
  await selectPress(press(page, 'Playoff'))

  await chooseRoom(page, 'Rehearse')
  await go(page)
  const playoff = playingCue(page, 'Playoff')
  await expectLooping(playoff)

  // The file is one second long. Three seconds on the cue is still going, which a cue that
  // played once could not be.
  await countThreeSeconds()
  await expectLooping(playoff)
  await expect(playing(page)).toHaveCount(1)

  await expect(standby(page)).toHaveText(/Release Playoff$/)
  await go(page)

  // The music it released plays on to the end of the file and stops, rather than going round
  // for the rest of the night.
  await waitUntilNothingRuns(page, { timeout: 5000 })
  await expect(playing(page)).toHaveCount(0)

  // And the release was done the moment it had asked, and says so.
  await page.locator('[data-press]', { hasText: 'Release Playoff' }).first().click()
  await rehearseTab(page, 'Cue')
  await expect(lastRan(page)).toHaveAttribute('data-failed', 'false')
  await expect(lastRan(page)).toContainText('Last ran at')
})

test('a track can carry more than one looping section, each with its own release', async () => {
  test.setTimeout(90_000)

  // A section is a cue, and the operator's way of making a second one is to take a copy of
  // the cue and move where it starts: the copy is the same music over a different part of
  // the file, and it holds nothing that fires it, so one cue cannot fire the other.
  await nameCue(page, 'Verse')
  await cueAction(page, 'Duplicate').click()
  await expect(presses(page)).toHaveCount(2)

  // The copy is the second section: the back half of the file, looping, with its release.
  await selectPress(pressAt(page, 1))
  await nameCue(page, 'Chorus')
  await addLine(page, 'Play only part of it')
  const from = wordEditor(page).getByLabel('Minutes and seconds')
  await from.fill('0.5')
  await from.press('Enter')
  await expect(wordEditor(page)).toHaveCount(0)
  await expect(line(page, /^Starts/)).toHaveText(/Starts 0:00\.5 in and ends at the end\./)
  await makeItLoop()
  await releaseItLater()
  await expect(sentence(page)).toHaveText(/^Release Chorus from its loop/)
  await selectPress(press(page, 'Chorus'))
  await addCount()

  // And the cue it was cut from is the opening section.
  await selectPress(press(page, 'Verse'))
  await makeItLoop()

  // Fire both: two sections of one file, going round at once.
  await chooseRoom(page, 'Rehearse')
  await go(page)
  await expect(playing(page)).toHaveCount(1)
  await go(page)
  const verse = playingCue(page, 'Verse')
  const chorus = playingCue(page, 'Chorus')
  await expectLooping(verse)
  await expectLooping(chorus)

  // Still both, well past the length of the file: they are looping, not playing out.
  await countThreeSeconds()
  await expectLooping(verse)
  await expectLooping(chorus)
  await expect(playing(page)).toHaveCount(2)

  // The sections are released one at a time: the release aimed at the chorus plays that
  // section out and it stops, and the verse keeps going round underneath.
  await expect(standby(page)).toHaveText(/Release Chorus$/)
  await go(page)
  await expect(chorus).toHaveCount(0, { timeout: 5000 })
  await expect(verse).toHaveAttribute('data-state', 'playing')
  await expect(playing(page)).toHaveCount(1)
})

test('a release aimed at a sound that is not looping says so, before it is fired and after', async () => {
  // The cue plays once, so there is nothing to release, and that is reported rather than
  // passed off as a release.
  await addCue(page, 'Release loop')
  await nameCue(page, 'Let go')
  await pickCues(sentence(page).locator('.rd-tok').first(), 'Playoff')
  await expect(sentence(page)).toHaveText(/^Release Playoff from its loop and let it play on\./)
  await expect(line(page, /does not loop/)).toHaveText(/Playoff does not loop, so there is nothing to release yet\./)

  await go(page)

  const letGo = press(page, 'Let go')
  await expect(letGo).toHaveAttribute('data-failed', 'true')
  await expect(letGo.locator('.rd-failed')).toContainText('not looping')
  await selectPress(letGo)
  await expect(lastRan(page)).toHaveAttribute('data-failed', 'true')
  await expect(lastRan(page)).toContainText('not looping')
})
