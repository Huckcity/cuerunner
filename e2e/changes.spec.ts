// The showfile's own history, and the comparison against another file: the two halves
// of B6 that are read rather than written. Both open from the file menu, History as a sheet
// and the comparison as a table with two sides, so both are driven the way an operator
// drives them: real windows, real files on disk, and a real save in between.
//
// The file dialog belongs to the OS and cannot be driven, so the comparison's pick is
// answered in the main process, exactly as the missing-media spec answers its relink.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  closeSheet, cueName, fileMenu, nameCue, openFromRecent, press, saveShow, selectPress, selectedPress, sheet, unsavedDot
} from './window'

let app: ElectronApplication | undefined
let userDataDir: string
let root: string
let showPath: string
let previewPath: string

function audioCue(id: string, number: string, name: string, filePath: string): unknown {
  return {
    id,
    number,
    name,
    colorLabel: 'none',
    parentId: null,
    preWait: 0,
    postWait: 0,
    timelineOffset: 0,
    duration: 500,
    advance: 'none',
    isArmed: true,
    notes: '',
    type: 'audio',
    filePath,
    startTime: 0,
    endTime: null,
    fadeInDuration: 0,
    volume: 1,
    pan: 0,
    outputs: null,
    loopCount: 0,
    playbackRate: 1,
    trim: 0
  }
}

function waitCue(id: string, number: string, name: string, durationMs: number): unknown {
  return {
    id,
    number,
    name,
    colorLabel: 'none',
    parentId: null,
    preWait: 0,
    postWait: 0,
    timelineOffset: 0,
    duration: durationMs,
    advance: 'none',
    isArmed: true,
    notes: '',
    type: 'wait'
  }
}

function writeWav(filePath: string): void {
  const sampleRate = 48000
  const frames = sampleRate / 2
  const dataBytes = frames * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + dataBytes, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(dataBytes, 40)
  fs.writeFileSync(filePath, buffer)
}

function writeShow(file: string, cues: unknown[]): void {
  fs.writeFileSync(
    file,
    `${JSON.stringify(
      {
        version: 1,
        id: 'w-press-night',
        name: 'Press Night',
        createdAt: '2026-01-01T00:00:00.000Z',
        audioSettings: { outputDeviceId: 'default' },
        midiSettings: { outputPortName: '' },
        cues
      },
      null,
      2
    )}\n`
  )
}

async function start(): Promise<Page> {
  userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  const launched = await launchApp({ userDataDir })
  app = launched.app
  return launched.page
}

test.beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-changes-'))
  const media = path.join(root, 'walk-in.wav')
  writeWav(media)

  showPath = path.join(root, 'Press Night.cuerunner')
  writeShow(showPath, [
    audioCue('a1', '1', 'Walk-in Music', media),
    waitCue('w1', '3', 'Bows', 4000),
    waitCue('w9', '9', 'House lights', 1000)
  ])

  // The version this one is compared against: one cue renamed since, one dropped, one
  // added (a change of each kind, so the comparison has all three to report) and one that
  // nobody touched.
  previewPath = path.join(root, 'Press Night — preview.cuerunner')
  writeShow(previewPath, [
    audioCue('a1', '1', 'Walk-in', media),
    audioCue('a2', '2', 'Interval', media),
    waitCue('w9', '9', 'House lights', 1000)
  ])
})

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  fs.rmSync(root, { recursive: true, force: true })
})

async function openShow(page: Page): Promise<void> {
  await openFromRecent(page, userDataDir, showPath)
  await expect(press(page, 'Walk-in Music')).toBeVisible()
}

function historyOnDisk(): Array<{ at: string; by: string; cues: Array<{ kind: string; label: string; fields?: string[] }> }> {
  return JSON.parse(fs.readFileSync(showPath, 'utf-8')).history ?? []
}

test('the history says what a save changed, and nothing about a save that did not', async () => {
  test.setTimeout(120_000)
  const page = await start()
  await openShow(page)

  // The first save writes the file in this build's shape (the services section, the
  // per-cue triggers), which is a change to the file and not to the show. Nobody edited
  // anything, so there is nothing to read.
  await saveShow(page)
  expect(historyOnDisk()).toEqual([])

  await fileMenu(page, 'history')
  const history = sheet(page, 'History')
  await expect(history).toContainText('Press Night has no history yet.')
  await expect(history.locator('.rd-fs-moment')).toHaveCount(0)
  await closeSheet(history)

  // A real edit, and the file remembers it.
  await selectPress(press(page, 'Walk-in Music'))
  await nameCue(page, 'Walk-in (house to half)')
  await saveShow(page)
  await expect
    .poll(() => historyOnDisk().length, { message: 'one entry in the file' })
    .toBe(1)
  expect(historyOnDisk()[0].by).not.toBe('')
  expect(historyOnDisk()[0].at).toMatch(/^\d{4}-\d{2}-\d{2}T/)

  // (Standing somewhere else, so the way back to the cue below has somewhere to come from.)
  await selectPress(press(page, 'Bows'))
  await fileMenu(page, 'history')
  await expect(history).toContainText(`One save has changed Press Night, just now, by ${historyOnDisk()[0].by}.`)
  const saves = history.locator('.rd-fs-moment')
  await expect(saves).toHaveCount(1)
  await expect(saves.first().locator('.rd-fs-moment-h > span')).toHaveText('Changed 1 cue.')
  // Pressed, the save says which cue and what about it.
  await saves.first().locator('.rd-fs-moment-h').click()
  await expect(saves.first().locator('.rd-fs-lines li')).toHaveText(['1 Walk-in (house to half): name'])

  // The cue it names is a way to the cue: the sheet closes on it, selected.
  await history.getByRole('button', { name: '1 Walk-in (house to half)', exact: true }).click()
  await expect(history).toHaveCount(0)
  await expect(selectedPress(page).locator('.rd-title')).toHaveText('Walk-in (house to half)')
  await expect(cueName(page)).toHaveValue('Walk-in (house to half)')
  // Looking is not an edit.
  await expect(unsavedDot(page)).toHaveCount(0)

  // Saving again with nothing changed writes no second entry: the file is what it was.
  const settled = fs.readFileSync(showPath, 'utf-8')
  await saveShow(page)
  expect(fs.readFileSync(showPath, 'utf-8')).toBe(settled)
  expect(historyOnDisk()).toHaveLength(1)
})

test('the comparison says how this show differs from another file', async () => {
  test.setTimeout(120_000)
  const page = await start()
  await openShow(page)

  // The pick is answered in the main process, and counted; everything after it (reading the
  // file, comparing it with the show on screen, drawing the answer) runs for real.
  await app!.evaluate(async ({ dialog }, picked) => {
    const kept = globalThis as unknown as { __comparePicks: number }
    kept.__comparePicks = 0
    dialog.showOpenDialog = async () => { kept.__comparePicks++; return { canceled: false, filePaths: [picked] } }
  }, previewPath)
  const picks = (): Promise<number> => app!.evaluate(() => (globalThis as unknown as { __comparePicks: number }).__comparePicks)

  // Which file is the first thing asked: the comparison opens on the system's own picker.
  await fileMenu(page, 'compare')
  const compare = page.getByRole('dialog', { name: 'Compare' })
  await expect(compare.getByRole('heading', { level: 2 })).toHaveText('This show and Press Night — preview differ in 3 cues.')
  await expect(compare).toContainText('1 cue is the same in both.')

  // One row for each cue that differs, read down the show in its own order, the file's side
  // first and this show's second. The preview had cue 2 and this show does not; this show
  // has a cue 3 and the preview did not; and cue 1 has been renamed since.
  const rows = compare.locator('.rd-fs-diff')
  await expect(rows.locator('.rd-fs-diff-name')).toHaveText(['1 Walk-in Music', '2 Interval', '3 Bows'])
  const sides = (row: number) => rows.nth(row).locator('.rd-fs-diff-line > *')
  await expect(sides(0)).toHaveText(['name', 'Walk-in', 'Walk-in Music'])
  await expect(sides(1)).toHaveText(['', 'Only here', 'Not here'])
  await expect(sides(2)).toHaveText(['', 'Not here', 'Only here'])
  await expect(compare.locator('.rd-fs-cols span')).toHaveText(['', '', 'Press Night — preview', 'This show'])

  // A cue this show has is a way to that cue; one it does not have is not.
  await expect(rows.nth(1)).not.toHaveRole('button')
  await rows.nth(2).click()
  await expect(compare).toHaveCount(0)
  await expect(selectedPress(page).locator('.rd-title')).toHaveText('Bows')

  // Having looked, the answer is still there to come back to, without choosing the file again.
  await fileMenu(page, 'compare')
  await expect(compare.getByRole('heading', { level: 2 })).toHaveText('This show and Press Night — preview differ in 3 cues.')
  expect(await picks()).toBe(1)

  // An edit makes it a different question: the next time, the file is asked for again and
  // the answer is about the show as it now stands, unsaved edit included.
  await compare.getByRole('button', { name: 'Close', exact: true }).click()
  await nameCue(page, 'Curtain call')
  await fileMenu(page, 'compare')
  await expect(rows.locator('.rd-fs-diff-name')).toHaveText(['1 Walk-in Music', '2 Interval', '3 Curtain call'])
  expect(await picks()).toBe(2)
})

test('a file that is not a show is refused in the comparison, which offers another', async () => {
  test.setTimeout(120_000)
  const page = await start()
  await openShow(page)
  const notAShow = path.join(root, 'notes.cuerunner')
  fs.writeFileSync(notAShow, 'call the designer about cue 12\n')
  await app!.evaluate(async ({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] })
  }, notAShow)

  await fileMenu(page, 'compare')
  const compare = page.getByRole('dialog', { name: 'Compare' })
  await expect(compare.getByRole('heading', { level: 2 })).toHaveText('That file could not be compared.')
  await expect(compare.getByRole('alert')).toContainText('notes.cuerunner')
  await expect(compare.locator('.rd-fs-diff')).toHaveCount(0)

  // The way out is another file, from the same place.
  await app!.evaluate(async ({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] })
  }, previewPath)
  await compare.getByRole('button', { name: 'Choose another file', exact: true }).click()
  await expect(compare.getByRole('heading', { level: 2 })).toHaveText('This show and Press Night — preview differ in 3 cues.')
})
