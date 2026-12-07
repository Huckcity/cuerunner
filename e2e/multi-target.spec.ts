// A Fade and a Stop that name several cues: chosen in the cue's sentence, run on GO, read in
// what is playing — and a show saved when each could name one opens with its one target as a
// list of one, and is saved back with that spelling until its targets are edited.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  chooseRoom, expectRunning, fileMenu, go, nextPress, openFromRecent, openWord, pickCues, playingCue, pressNumbered,
  presses, selectPress, sentence, targetRows, typeWord, unsavedDot, word, wordEditor
} from './window'

let app: ElectronApplication | undefined
let page: Page
let root: string
let showPath: string

function writeWav(filePath: string, seconds = 20): void {
  const sampleRate = 48000
  const frames = sampleRate * seconds
  const dataBytes = frames * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + dataBytes, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(dataBytes, 40)
  for (let i = 0; i < frames; i++) buffer.writeInt16LE(Math.round(Math.sin(i / 20) * 16000), 44 + i * 2)
  fs.writeFileSync(filePath, buffer)
}

const base = {
  colorLabel: 'none', parentId: null, preWait: 0, postWait: 0, timelineOffset: 0,
  duration: 0, advance: 'none', isArmed: true, notes: ''
}

/** A show as a build before lists wrote it: a fade and a stop that each name one cue. */
function legacyShow(media: string): string {
  const tone = (id: string, number: string, name: string) => ({
    ...base, id, number, name, type: 'audio', filePath: media, startTime: 0, endTime: null,
    fadeInDuration: 0, volume: 1, pan: 0, outputs: null, loopCount: 0, playbackRate: 1, trim: 1
  })
  return `${JSON.stringify({
    version: 1, id: 'w-targets', name: 'Targets', createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' }, midiSettings: { outputPortName: '' },
    // No firing window: the spec presses GO in quick succession on purpose.
    triggerGuard: { windowMs: 0 },
    cues: [
      tone('a1', '1', 'Walk-in'),
      tone('a2', '2', 'Storm'),
      { ...base, id: 'w1', number: '3', name: 'Hold', type: 'wait', duration: 30_000 },
      { ...base, id: 'f1', number: '4', name: 'Fade walk-in', type: 'fade', duration: 800, targetCueId: 'a1', fadeProperty: 'volume', targetValue: 0, curve: 'linear', stopTargetWhenDone: true },
      { ...base, id: 's1', number: '5', name: 'Stop hold', type: 'stop', targetCueId: 'w1', fadeOut: false, fadeOutDuration: 500, waitForFade: false }
    ]
  }, null, 2)}\n`
}

async function open(): Promise<void> {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'feat-control-osc-targets-'))
  const media = path.join(root, 'tone.wav')
  writeWav(media)
  showPath = path.join(root, 'Targets.cuerunner')
  fs.writeFileSync(showPath, legacyShow(media))
  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  ;({ app, page } = await launchApp({ userDataDir }))
  await openFromRecent(page, userDataDir, showPath)
  await expect(presses(page)).toHaveCount(5)
}

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  fs.rmSync(root, { recursive: true, force: true })
})

/** The fade or stop as the file has it. */
function saved(id: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(showPath, 'utf8')).cues.find((cue: { id: string }) => cue.id === id)
}

test('a show saved with one target opens with it as a list of one, and keeps that spelling until it is edited', async () => {
  await open()
  await selectPress(pressNumbered(page, '4'))
  await expect(sentence(page)).toHaveText(/^Fade Walk-in to silence over 0\.8s, then stop it\./)
  const chosen = await openWord(word(sentence(page), 'Walk-in'))
  await expect(targetRows(chosen).and(page.locator('[data-on="true"]'))).toHaveText(['1Walk-in'])
  await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)

  // Saved without an edit: the fade and the stop keep the one field they were written with.
  // (The first save of a hand-written show also records where its media is; the cues that
  // act on cues are what this spec reads.)
  const before = fs.statSync(showPath).mtimeMs
  await fileMenu(page, 'save')
  await expect.poll(() => fs.statSync(showPath).mtimeMs).toBeGreaterThan(before)
  expect(saved('f1').targetCueId).toBe('a1')
  expect('targetCueIds' in saved('f1')).toBe(false)
  expect(saved('s1').targetCueId).toBe('w1')
  expect('targetCueIds' in saved('s1')).toBe(false)

  // An edit of the targets writes the list, and takes the single field away.
  await pickCues(word(sentence(page), 'Walk-in'), 'Storm')
  await expect(sentence(page)).toHaveText(/^Fade Walk-in and Storm to silence over 0\.8s, then stop them\./)
  await fileMenu(page, 'save')
  await expect(unsavedDot(page)).toHaveCount(0)
  await expect.poll(() => [saved('f1').targetCueIds, 'targetCueId' in saved('f1')]).toEqual([['a1', 'a2'], false])
})

test('a fade of two sounds moves both, says so where they are playing, and stops both when it is done', async () => {
  await open()
  const fade = pressNumbered(page, '4')
  await selectPress(fade)
  await pickCues(word(sentence(page), 'Walk-in'), 'Storm')
  await typeWord(word(sentence(page), '0.8s'), 3)
  // The press says what it takes away, on its row.
  await expect(fade.locator('.rd-thing-words')).toHaveText('Walk-in, Storm')

  // Run from the Show room, where what is playing has a card each.
  await selectPress(pressNumbered(page, '1'))
  await chooseRoom(page, 'Show')
  await go(page, 'key')
  await go(page, 'key')
  await expectRunning(pressNumbered(page, '1'))
  await expectRunning(pressNumbered(page, '2'))
  await expect(playingCue(page, 'Walk-in')).toHaveAttribute('data-fading', 'false')

  // The hold is pressed past, and the fade is next: it names both sounds before it goes.
  await go(page, 'key')
  await expect(nextPress(page)).toHaveAttribute('data-number', '4')
  await expect(nextPress(page).locator('.rd-willdo .rd-thing-words')).toHaveText('Walk-in, Storm')
  await go(page, 'key')
  await expect(playingCue(page, 'Fade walk-in')).toHaveCount(1)
  await expect(playingCue(page, 'Walk-in')).toHaveAttribute('data-fading', 'true')
  await expect(playingCue(page, 'Storm')).toHaveAttribute('data-fading', 'true')

  // Three seconds on, both are gone: the fade stopped them. The hold was not its business.
  await expect(playingCue(page, 'Walk-in')).toHaveCount(0, { timeout: 8000 })
  await expect(playingCue(page, 'Storm')).toHaveCount(0)
  await expect(playingCue(page, 'Hold')).toHaveCount(1)
})

test('a stop of several cues takes each away and leaves the rest', async () => {
  await open()
  await selectPress(pressNumbered(page, '5'))
  // A show saved with one target is a stop of that cue, not of everything.
  await expect(sentence(page)).toHaveText(/^Stop Hold at once\./)
  await pickCues(word(sentence(page), 'Hold'), 'Walk-in')
  await expect(sentence(page)).toHaveText(/^Stop Hold and Walk-in at once\./)

  await selectPress(pressNumbered(page, '1'))
  await go(page, 'key')
  await go(page, 'key')
  await go(page, 'key')
  await expectRunning(pressNumbered(page, '3'))

  await selectPress(pressNumbered(page, '5'))
  await go(page, 'key')
  await expectRunning(pressNumbered(page, '1'), false)
  await expectRunning(pressNumbered(page, '3'), false)
  await expectRunning(pressNumbered(page, '2'))
})
