// Lengths exist as soon as a file does.
//
// A show saved without lengths (the normal state of one that has just been written, or of one
// whose media moved) says how long each sound is as soon as it is open, with nothing selected
// and nothing pressed: the row says the file's length, a group says its children's, the bar of
// a sound on an open press's clock is as long as the sound, and a file that is not there says
// so instead of reading as a sound of no length.
//
// The show is handwritten and the media is written by the spec, so the lengths it asserts are
// its own and not the demo's.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import { audioCue, cueBase, writeSineWav } from './audioIo'
import {
  checkLamp, checkRow, closeSheet, cueName, cuePanel, openCheck, openFromRecent, press, selectPress, showName, timelineBar,
  timelineRows, waveform
} from './window'

const OVERTURE_SECONDS = 3
const HOLD_SECONDS = 6

/** A group that runs its children together, each at its own time. */
const group = (id: string, number: string, name: string): unknown => ({ ...cueBase(id, number, name), type: 'group', mode: 'timeline' })

let app: ElectronApplication
let page: Page
let root: string

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-durations-'))
  const overture = path.join(root, 'overture.wav')
  writeSineWav(overture, { seconds: OVERTURE_SECONDS, levelDb: -12 })

  // A group whose one child is a file the spec wrote, a group whose child is a file nobody
  // will find, and a group that sets both beside a wait twice as long as the file. Every sound
  // is as the show file holds one nobody has measured: `duration: 0`.
  const showPath = path.join(root, 'Lengths.cuerunner')
  fs.writeFileSync(showPath, JSON.stringify({
    version: 1,
    id: 'w-lengths',
    name: 'Lengths',
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    cues: [
      group('g1', '1', 'Act One'),
      audioCue('a1', '2', 'Overture', overture, { parentId: 'g1' }),
      group('g2', '3', 'Act Two'),
      audioCue('a2', '4', 'Sting', path.join(root, 'gone', 'sting.wav'), { parentId: 'g2' }),
      group('g3', '5', 'Act Three'),
      audioCue('a3', '6', 'Reprise', overture, { parentId: 'g3' }),
      { ...cueBase('w1', '7', 'Hold'), type: 'wait', duration: HOLD_SECONDS * 1000, parentId: 'g3' },
      audioCue('a4', '8', 'Echo', path.join(root, 'gone', 'echo.wav'), { parentId: 'g3' })
    ]
  }))

  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  ;({ app, page } = await launchApp({ userDataDir }))
  // Opened the way an operator opens it.
  await openFromRecent(page, userDataDir, showPath)
  await expect(showName(page)).toContainText('Lengths')
})

test.afterAll(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

test('the running order has every length it can have, without touching a cue', async () => {
  // The file's own length, read from the file: the show never held it. A group with one
  // sound in it is as long as that sound.
  await expect(press(page, 'Act One').locator('.rd-thing-time')).toHaveText('3s')
  // A group that runs its things together is as long as the longest of them.
  await expect(press(page, 'Act Three').locator('.rd-thing-time')).toHaveText('6s')

  // A file the show cannot find is not given a length, and the lamp says which cue lost it.
  await expect(press(page, 'Act Two').locator('.rd-thing-time')).toHaveText('')
  await expect(checkLamp(page)).toHaveText(/^\d+ to check$/)
  const check = await openCheck(page)
  await expect(checkRow(check, 'has lost its file')).toHaveCount(2)
  await expect(checkRow(check, '4 Sting has lost its file')).toHaveAttribute('data-level', 'broken')
  await expect(checkRow(check, '4 Sting has lost its file').locator('p')).toHaveText('sting.wav')
  await closeSheet(check)
})

test('a sound’s bar on an open press is the sound’s length rather than a stub', async () => {
  const act = press(page, 'Act Three')
  await selectPress(act)
  await expect(timelineRows(act).locator('.rd-tl-name')).toHaveText(['Reprise', 'Hold', 'Echo'])

  // Both bars are on one clock, so three seconds of sound is half of a six-second wait: the
  // width is the length, and not the sliver a thing of no known length is drawn as.
  const width = async (index: number): Promise<number> => (await timelineBar(act, index).boundingBox())!.width
  await expect.poll(async () => await width(0) / await width(1)).toBeCloseTo(OVERTURE_SECONDS / HOLD_SECONDS, 1)
  expect(await width(0)).toBeGreaterThan(40)
  // Both start with the press.
  const left = async (index: number): Promise<number> => (await timelineBar(act, index).boundingBox())!.x
  expect(Math.abs(await left(0) - await left(1))).toBeLessThan(1)
})

test('a sound whose file cannot be found says so instead of drawing a length', async () => {
  const act = press(page, 'Act Three')
  await selectPress(act)
  await timelineRows(act).nth(2).locator('.rd-tl-name').click()
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'audio')
  await expect(cueName(page)).toHaveValue('Echo')
  // Its panel says why there is nothing to draw, in one line, and draws nothing over it.
  await expect(cuePanel(page).locator('.rd-csd-trouble')).toHaveText('This file cannot be played: file not found')
  await expect(waveform(page)).toHaveAttribute('data-gone', 'true')
  await expect(waveform(page)).toHaveAttribute('data-drawn', 'false')
  // On the press's clock it is the sliver of a thing with no length, beside a sound that has one.
  const width = async (index: number): Promise<number> => (await timelineBar(act, index).boundingBox())!.width
  expect(await width(2)).toBeLessThan(await width(0) / 4)
})
