// Two people, one show: the designer's file, the associate's file, and the version they
// both started from, merged into a third.
//
// The dialogs are answered in the main process; the three files, the merge and the
// merged show that comes back are real. This is the last slice of B6 and the one with the
// most to get wrong, so it is driven from the file menu the way an operator does it. What
// the merge did is read in a sheet of its own ("Merged").
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  answerOpenDialogs, answerSaveDialog, chooseWord, fileMenu, notice, openFromRecent, press, pressNames, selectPress, sheet,
  showName, unsavedDot, word
} from './window'

let app: ElectronApplication | undefined
let userDataDir: string
let root: string
let ours: string
let theirs: string
let ancestor: string
let merged: string

function audioCue(
  id: string,
  number: string,
  name: string,
  over: Record<string, unknown> = {}
): unknown {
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
    filePath: '',
    startTime: 0,
    endTime: null,
    fadeInDuration: 0,
    volume: 1,
    pan: 0,
    outputs: null,
    loopCount: 0,
    playbackRate: 1,
    trim: 0,
    ...over
  }
}

function writeShow(file: string, cues: unknown[], sections: Record<string, unknown> = {}): void {
  fs.writeFileSync(
    file,
    `${JSON.stringify(
      {
        version: 1,
        id: 'w-hamlet',
        name: 'Hamlet',
        createdAt: '2026-01-01T00:00:00.000Z',
        audioSettings: { outputDeviceId: 'default' },
        midiSettings: { outputPortName: '' },
        ...sections,
        cues
      },
      null,
      2
    )}\n`
  )
}

function cuesOnDisk(file: string): Array<{ name: string; volume?: number }> {
  return JSON.parse(fs.readFileSync(file, 'utf-8')).cues
}

async function start(): Promise<Page> {
  userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  const launched = await launchApp({ userDataDir })
  app = launched.app
  return launched.page
}

test.beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-merge-'))

  ancestor = path.join(root, 'Hamlet — base.cuerunner')
  writeShow(ancestor, [
    audioCue('a', '1', 'Walk-in'),
    audioCue('b', '2', 'Interval'),
    audioCue('c', '3', 'Bows')
  ])

  // This show: the walk-in turned down.
  ours = path.join(root, 'Hamlet.cuerunner')
  writeShow(ours, [
    audioCue('a', '1', 'Walk-in', { volume: 0.6 }),
    audioCue('b', '2', 'Interval'),
    audioCue('c', '3', 'Bows')
  ])

  // The associate's: the interval renamed, and a curtain call added.
  theirs = path.join(root, 'Hamlet — associate.cuerunner')
  writeShow(theirs, [
    audioCue('a', '1', 'Walk-in'),
    audioCue('b', '2', 'Interval (20 min)'),
    audioCue('c', '3', 'Bows'),
    audioCue('z', '4', 'Curtain call')
  ])

  merged = path.join(root, 'Hamlet (merged).cuerunner')
})

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  fs.rmSync(root, { recursive: true, force: true })
})

async function openShow(page: Page): Promise<void> {
  await openFromRecent(page, userDataDir, ours)
  await expect(press(page, 'Walk-in')).toBeVisible()
}

/** Answers the merge's three dialogs: their show, the version both started from, where to write. `null` cancels the last. */
async function answerMergeDialogs(destination: string | null): Promise<void> {
  await answerOpenDialogs(app!, [theirs, ancestor])
  await answerSaveDialog(app!, destination)
}

/** What the merge did, once it has been done: the sheet that says so. */
const mergeSheet = (page: Page) => sheet(page, 'Merged')

test('two people changing different things merge into a third file', async () => {
  test.setTimeout(120_000)
  const page = await start()
  await openShow(page)
  await answerMergeDialogs(merged)

  await fileMenu(page, 'merge')

  const report = mergeSheet(page)
  await expect(report).toBeVisible()
  await expect(report.locator('.rd-fs-lead')).toHaveText(
    'Hamlet (merged).cuerunner has 1 change from this show and 2 changes from the other show. This show has not been touched.'
  )
  // Nobody disagreed about anything, so there is no choice to read and none to make.
  await expect(report).not.toContainText('Both of you changed')
  await expect(report.locator('.rd-tok')).toHaveCount(0)

  // The merged file holds both people's work.
  const mergedCues = cuesOnDisk(merged)
  expect(mergedCues.map(cue => cue.name)).toEqual([
    'Walk-in', 'Interval (20 min)', 'Bows', 'Curtain call'
  ])
  expect(mergedCues[0].volume).toBe(0.6)
  // …and this show has not been changed by merging into a new file: not on disk, and not
  // on screen.
  expect(cuesOnDisk(ours).map(cue => cue.name)).toEqual(['Walk-in', 'Interval', 'Bows'])
  await expect(showName(page)).toHaveAttribute('title', ours)
  await expect(unsavedDot(page)).toHaveCount(0)

  // Opening it puts the operator in front of the merged show.
  await report.getByRole('button', { name: 'Open the merged show', exact: true }).click()
  await expect(report).toHaveCount(0)
  await expect(showName(page)).toHaveAttribute('title', merged)
  expect(await pressNames(page)).toEqual(['Walk-in', 'Interval (20 min)', 'Bows', 'Curtain call'])
})

test('a cue both people changed is named, and the other side can have it with one press', async () => {
  test.setTimeout(120_000)
  // Both sides turn the walk-in down, to different levels.
  writeShow(theirs, [
    audioCue('a', '1', 'Walk-in', { volume: 0.9 }),
    audioCue('b', '2', 'Interval (20 min)'),
    audioCue('c', '3', 'Bows'),
    audioCue('z', '4', 'Curtain call')
  ])

  const page = await start()
  await openShow(page)
  await answerMergeDialogs(merged)

  await fileMenu(page, 'merge')

  const report = mergeSheet(page)
  await expect(report).toContainText('Both of you changed 1 thing in different ways. The merged file keeps this show’s version of each.')
  // The cue both sides changed is named, with what was kept and what it was kept against,
  // in the cue's own word for the field.
  const decided = report.locator('.rd-fs-notes li').first()
  await expect(decided.locator('b')).toHaveText('1 Walk-in')
  await expect(decided).toContainText('level was changed on both sides: kept this show (0.6 against 0.9)')
  expect(cuesOnDisk(merged)[0].volume).toBe(0.6)

  // Whose version is kept is a word of the sentence. Changed, the merge runs again over the
  // same two files with the other side's choices: neither file is asked for again, only
  // where to write.
  await app!.evaluate(({ dialog }) => {
    dialog.showOpenDialog = async () => { throw new Error('the second merge asked for a file again') }
  })
  await chooseWord(word(report, 'this show’s'), 'The other show’s version')
  await expect(report).toContainText('The merged file keeps the other show’s version of each.')
  await expect(decided).toContainText('kept the other show')
  await expect.poll(() => cuesOnDisk(merged)[0].volume).toBe(0.9)
  expect(await notice(page).allTextContents(), 'the second merge was refused').toEqual([])
})

test('cancelling the save dialog merges nothing and leaves the show where it was', async () => {
  test.setTimeout(120_000)
  const page = await start()
  await openShow(page)

  // The two files answer; the one that decides all three (where to write) is cancelled, and
  // says when it was: the merge has run its course by then.
  await answerOpenDialogs(app!, [theirs, ancestor])
  await app!.evaluate(({ dialog }) => {
    const kept = globalThis as unknown as { __mergeCancelled: boolean }
    kept.__mergeCancelled = false
    dialog.showSaveDialog = async () => { kept.__mergeCancelled = true; return { canceled: true, filePath: '' } }
  })

  await fileMenu(page, 'merge')
  await expect.poll(() => app!.evaluate(() => (globalThis as unknown as { __mergeCancelled: boolean }).__mergeCancelled)).toBe(true)

  // No report to look at, nothing written, and the session is untouched: the answer to
  // a cancelled merge is no merge, not a report with no file in it.
  await expect(mergeSheet(page)).toHaveCount(0)
  await expect(page.locator('.rd-crash')).toHaveCount(0)
  expect(await notice(page).allTextContents()).toEqual([])
  await expect(press(page, 'Walk-in')).toBeVisible()
  expect(fs.existsSync(merged)).toBe(false)

  // And the window still takes input afterwards.
  await selectPress(press(page, 'Bows'))
})

test('a rig one side took out is left out of the merged show, which opens', async () => {
  test.setTimeout(120_000)
  // The version both started from had a rig, and the associate left it as it was; this show
  // took it out. The rig's removal is this show's change, so the merged show has none — and it
  // has to be a show that opens, not one carrying a section that says nothing.
  const rig = {
    fixtures: [], groups: [], types: [], outputs: [], inputs: [], sync: false, syncUniverse: 63999, panic: 'blackout'
  }
  const base = JSON.parse(fs.readFileSync(ancestor, 'utf-8')).cues
  writeShow(ancestor, base, { lighting: rig })
  writeShow(theirs, JSON.parse(fs.readFileSync(theirs, 'utf-8')).cues, { lighting: rig })

  const page = await start()
  await openShow(page)
  await answerMergeDialogs(merged)
  await fileMenu(page, 'merge')

  const report = mergeSheet(page)
  await expect(report).toBeVisible()
  const onDisk = JSON.parse(fs.readFileSync(merged, 'utf-8')) as Record<string, unknown>
  expect(Object.keys(onDisk)).not.toContain('lighting')
  expect((onDisk.cues as Array<{ name: string }>).map(cue => cue.name)).toEqual([
    'Walk-in', 'Interval (20 min)', 'Bows', 'Curtain call'
  ])

  await report.getByRole('button', { name: 'Open the merged show', exact: true }).click()
  await expect(press(page, 'Curtain call')).toBeVisible()
  await expect(showName(page)).toHaveAttribute('title', merged)
  expect(await notice(page).allTextContents(), 'the merged show was refused').toEqual([])
})
