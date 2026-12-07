// A show lives on a share, and a save replaces whatever is at the path it is given. When
// the bytes on disk are no longer the ones this session opened or last wrote, the operator
// is asked — Overwrite or Abandon — before anything is replaced; Abandon is a save that
// did not happen, so the file keeps the other person's edit and the dot stays up.
//
// The prompt is main's own dialog and belongs to the OS, so it is answered in the main
// process the way the bundle and merge specs answer theirs. Everything else runs for real:
// a real showfile, edited behind the app's back by the spec process.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  addCue, answerPrompts, fileMenu, notice, openFromRecent, promptsAsked, saveShow, showName, unsavedDot
} from './window'

let app: ElectronApplication
let page: Page
let userDataDir: string
let root: string
let showPath: string

/** A wait cue, as a showfile carries one. */
function waitCue(id: string, name: string): Record<string, unknown> {
  return {
    id,
    number: id,
    name,
    type: 'wait',
    colorLabel: 'none',
    parentId: null,
    preWait: 0,
    postWait: 0,
    timelineOffset: 0,
    duration: 1000,
    advance: 'none',
    isArmed: true,
    notes: ''
  }
}

function showFile(cues: unknown[] = []): string {
  return `${JSON.stringify({
    version: 1,
    id: 'w-conflict',
    name: 'Conflict Show',
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    cues
  }, null, 2)}\n`
}

test.beforeEach(async () => {
  ;({ app, page, userDataDir } = await launchApp())
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-conflict-'))
  showPath = path.join(root, 'Conflict Show.cuerunner')
  fs.writeFileSync(showPath, showFile())
})

test.afterEach(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

/** Opens the show the way an operator does: the entry in the app's own recent list. */
async function openShow(): Promise<void> {
  await openFromRecent(page, userDataDir, showPath)
  await expect(showName(page)).toHaveText('Conflict Show')
}

/** Answers the save's own prompt without showing it, and keeps what it was asked: 0 overwrites, 1 abandons. */
const answerSavePrompt = (response: 0 | 1): Promise<void> => answerPrompts(app, response)

/** What the save's prompt has been asked so far. */
const savePrompts = (): ReturnType<typeof promptsAsked> => promptsAsked(app)

/** Whether the file on disk is still the version the spec wrote behind the app's back. */
function cuesOnDisk(): string[] {
  return (JSON.parse(fs.readFileSync(showPath, 'utf-8')) as { cues: Array<{ name: string }> })
    .cues.map(cue => cue.name)
}

test('an edit on disk is offered Overwrite or Abandon, and Abandon leaves it alone', async () => {
  await openShow()
  // An edit in the session, so there is something to save and the dot says so.
  await addCue(page, 'Wait')
  await expect(unsavedDot(page)).toBeVisible()

  // Somebody else saves over the file while this session holds the show.
  const theirs = showFile([waitCue('t1', 'Their Encore')])
  fs.writeFileSync(showPath, theirs)

  await answerSavePrompt(1)
  await fileMenu(page, 'save')
  await expect.poll(async () => (await savePrompts()).length).toBe(1)

  const prompts = await savePrompts()
  // The prompt names the file, and asks the two questions the save can act on.
  expect(prompts[0].message).toContain('Conflict Show.cuerunner')
  expect(prompts[0].buttons).toEqual(['Overwrite', 'Abandon'])
  // Abandon is a save that did not happen: their bytes are untouched and the session is
  // still unsaved, with the dot as the standing signal rather than a note that something failed.
  expect(fs.readFileSync(showPath, 'utf-8')).toBe(theirs)
  expect(cuesOnDisk()).toEqual(['Their Encore'])
  await expect(unsavedDot(page)).toBeVisible()
  await expect(notice(page)).toHaveCount(0)
})

test('Overwrite writes the show, and the next save asks nothing', async () => {
  await openShow()
  await addCue(page, 'Wait')
  await expect(unsavedDot(page)).toBeVisible()

  fs.writeFileSync(showPath, showFile([waitCue('t1', 'Their Encore')]))

  await answerSavePrompt(0)
  await saveShow(page)

  expect(await savePrompts()).toHaveLength(1)
  expect(cuesOnDisk()).toEqual(['Wait'])

  // The bytes this save wrote are the file this session is built from now: saving again
  // replaces nothing anybody else wrote.
  await addCue(page, 'Wait')
  await expect(unsavedDot(page)).toBeVisible()
  await saveShow(page)
  expect(await savePrompts()).toHaveLength(1)
})

test('a save that is not replacing somebody else’s edit asks nothing', async () => {
  await openShow()
  await addCue(page, 'Wait')
  await expect(unsavedDot(page)).toBeVisible()

  await answerSavePrompt(1)
  await saveShow(page)

  // Nothing was asked, so an answer of Abandon never came up: the save went through.
  expect(await savePrompts()).toHaveLength(0)
  expect(cuesOnDisk()).toEqual(['Wait'])
})
