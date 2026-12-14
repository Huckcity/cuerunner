// Durability of the show's file: a save that cannot be completed must say so and
// must leave the previous file alone, unsaved work is asked about before another show
// takes its place, and it must survive a session that ended without saving.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { closeApp, launchApp } from './helpers'
import {
  addCue, answerPrompts, closeSheet, fileMenu, logProblems, notice, noticeAct, openActivity, openFromRecent, pressAt,
  pressNames, presses, promptsAsked, selectPress, selectedPress, sentence, sheet, showName, typeWord, unsavedDot, word
} from './window'

let app: ElectronApplication
let page: Page
let userDataDir: string

test.beforeEach(async () => {
  ;({ app, page, userDataDir } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

function workspaceFile(cues: unknown[] = [], name = 'Read Only Show'): string {
  return JSON.stringify({
    version: 1,
    id: 'w1',
    name,
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    cues
  })
}

test('a save that cannot be written is reported and leaves the file untouched', async () => {
  test.skip(process.platform === 'win32', 'needs POSIX directory permissions to make a save fail')

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-readonly-'))
  const file = path.join(dir, 'Read Only Show.cuerunner')
  const original = workspaceFile()
  fs.writeFileSync(file, original)

  // Opened the way an operator would: from the recent shows in the file menu.
  await openFromRecent(page, userDataDir, file)
  await expect(showName(page)).toHaveText('Read Only Show')

  // Dirty the session, then take the directory away from the app.
  await addCue(page, 'Wait')
  await expect(unsavedDot(page)).toBeVisible()
  fs.chmodSync(dir, 0o500)

  await fileMenu(page, 'save')

  const failure = notice(page, 'failure')
  await expect(failure).toBeVisible()
  await expect(failure).toContainText('Could not save the show')
  // The dot stays: the session really is still unsaved.
  await expect(unsavedDot(page)).toBeVisible()

  fs.chmodSync(dir, 0o700)
  expect(fs.readFileSync(file, 'utf-8')).toBe(original)
  // No half-written file and no leftover temporary next to it.
  expect(fs.readdirSync(dir)).toEqual(['Read Only Show.cuerunner'])

  fs.rmSync(dir, { recursive: true, force: true })
})

test('unsaved work is asked about before another show replaces it: Cancel keeps it, Save writes it first', async () => {
  const kept = { id: 'k1', number: '1', name: 'Kept', type: 'wait', colorLabel: 'none', parentId: null, preWait: 0,
    postWait: 0, timelineOffset: 0, duration: 1000, advance: 'none', isArmed: true, notes: '' }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-asked-'))
  const file = path.join(dir, 'Asked Show.cuerunner')
  fs.writeFileSync(file, workspaceFile([kept], 'Asked Show'))
  const namesOnDisk = (): string[] =>
    (JSON.parse(fs.readFileSync(file, 'utf-8')) as { cues: Array<{ name: string }> }).cues.map(cue => cue.name)

  await openFromRecent(page, userDataDir, file)
  await expect(showName(page)).toHaveText('Asked Show')
  await addCue(page, 'Wait')
  await expect(unsavedDot(page)).toBeVisible()

  // The question is the system's own (Save, Don't Save, Cancel), so it is answered in main.
  // Cancel: the new show is not made, and the work is where it was, still unsaved.
  await answerPrompts(app, 2)
  await fileMenu(page, 'new')
  await expect.poll(async () => (await promptsAsked(app)).length).toBe(1)
  expect((await promptsAsked(app))[0].message).toBe('Do you want to save changes to "Asked Show"?')
  expect(await pressNames(page)).toEqual(['Kept', 'Wait'])
  await expect(showName(page)).toHaveText('Asked Show')
  await expect(unsavedDot(page)).toBeVisible()
  expect(namesOnDisk()).toEqual(['Kept'])

  // Save: the work is in the file before the new show takes its place.
  await answerPrompts(app, 0)
  await fileMenu(page, 'new')
  await expect(showName(page)).toHaveText('Untitled')
  await expect(presses(page)).toHaveCount(0)
  await expect(unsavedDot(page)).toHaveCount(0)
  expect(namesOnDisk()).toEqual(['Kept', 'Wait'])
  expect(await promptsAsked(app)).toHaveLength(1)

  // A show with nothing unsaved is replaced without a question. The menu closes before the
  // show has loaded, so its presses are read once its name is up, and polled.
  await openFromRecent(page, userDataDir, file)
  await expect(showName(page)).toHaveText('Asked Show')
  await expect.poll(() => pressNames(page)).toEqual(['Kept', 'Wait'])
  await fileMenu(page, 'new')
  await expect(presses(page)).toHaveCount(0)
  expect(await promptsAsked(app)).toHaveLength(1)

  fs.rmSync(dir, { recursive: true, force: true })
})

test('unsaved work is offered back after a session that ended without saving', async () => {
  // One autosave interval is thirty seconds, and the interval is the point of the test.
  test.setTimeout(120_000)

  const firstCue = {
    id: 'c1', number: '1', name: 'Recovered Wait', type: 'wait',
    colorLabel: 'none', parentId: null, preWait: 0, postWait: 0, timelineOffset: 0,
    duration: 1000, advance: 'none', isArmed: true, notes: ''
  }
  const secondCue = { ...firstCue, id: 'c2', number: '2', name: 'Where I Was' }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-recovery-'))
  const file = path.join(dir, 'Lost Show.cuerunner')
  fs.writeFileSync(file, workspaceFile([firstCue, secondCue], 'Lost Show'))

  await openFromRecent(page, userDataDir, file)
  await expect(showName(page)).toHaveText('Lost Show')

  // An operator's edit, then the cue GO would fire next: what a snapshot is for.
  await selectPress(pressAt(page, 0))
  await typeWord(word(sentence(page), '1s'), 4.5)
  await expect(sentence(page)).toContainText('Wait 4.5s')
  await selectPress(pressAt(page, 1))

  // The app's own autosave writes the snapshot — no fabricated file — so what the
  // recovery path reads is what the session actually left behind.
  const snapshotPath = path.join(userDataDir, 'recovery.cuerunner')
  await expect.poll(() => fs.existsSync(snapshotPath), { timeout: 60_000 }).toBe(true)
  const snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf-8'))
  expect(snapshot.workspace.name).toBe('Lost Show')
  expect(snapshot.workspace.cues.map((c: { name: string }) => c.name))
    .toEqual(['Recovered Wait', 'Where I Was'])
  expect(snapshot.selectedCueId).toBe(snapshot.workspace.cues[1].id)
  // The snapshot carries the identity main holds for the file this session was built from
  // — the show it opened from the recent list — so a save after this crash can tell that
  // the file changed while the app was dead.
  expect(snapshot.sourceFingerprint).toEqual({
    size: fs.statSync(file).size,
    hash: createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  })

  const kept = fs.readFileSync(snapshotPath)

  // A session that never saved, then one that offers the work back.
  await closeApp(app)
  ;({ app, page } = await launchApp({ userDataDir }))

  const offer = notice(page, 'recovery')
  await expect(offer).toBeVisible()
  await expect(offer).toContainText('Unsaved work on “Lost Show” was kept')
  await expect(offer).toContainText('It is newer than the saved file.')
  await expect(offer).toContainText('It was standing on 2 Where I Was.')
  // Nothing has been opened unasked: the room behind the question is still empty.
  await expect(presses(page)).toHaveCount(0)

  // What is in it can be read before deciding, and reading it decides nothing.
  await offer.getByRole('button', { name: 'What is in it', exact: true }).click()
  const inIt = sheet(page, 'Kept work')
  await expect(inIt.locator('.rd-row', { hasText: 'Saved file' })).toContainText(file)
  await expect(inIt.locator('.rd-row', { hasText: 'In it' })).toContainText('2 cues')
  await closeSheet(inIt)
  await expect(offer).toBeVisible()
  await expect(presses(page)).toHaveCount(0)

  await noticeAct(page, 'Bring it back').click()

  await expect(presses(page)).toHaveCount(2)
  expect(await pressNames(page)).toEqual(['Recovered Wait', 'Where I Was'])
  // The place came back with the cues: the second row is where the session stood, so the
  // next GO fires what it would have fired.
  await expect(selectedPress(page)).toHaveCount(1)
  await expect(selectedPress(page).locator('.rd-title')).toHaveText('Where I Was')
  await expect(showName(page)).toHaveText('Lost Show')
  // The edit the session never saved is in what came back, and not in the file.
  await selectPress(pressAt(page, 0))
  await expect(sentence(page)).toContainText('Wait 4.5s')
  expect(JSON.parse(fs.readFileSync(file, 'utf-8')).cues[0].duration).toBe(1000)
  // Recovered work is unsaved work: the file on disk is older than the session.
  await expect(unsavedDot(page)).toBeVisible()
  await expect(notice(page, 'recovery')).toHaveCount(0)
  // The snapshot is consumed, so the next launch does not offer it again.
  await expect.poll(() => fs.existsSync(snapshotPath)).toBe(false)

  // The same kept work, turned down instead. Throwing it away takes two presses, the second
  // on another button, and only the second deletes anything.
  await closeApp(app)
  fs.writeFileSync(snapshotPath, kept)
  ;({ app, page } = await launchApp({ userDataDir }))
  await expect(notice(page, 'recovery')).toBeVisible()
  await noticeAct(page, 'Throw it away').click()
  await expect(notice(page, 'recovery')).toContainText('Delete the kept work for good?')
  expect(fs.existsSync(snapshotPath)).toBe(true)
  await noticeAct(page, 'Go back').click()
  await expect(noticeAct(page, 'Yes, throw it away')).toHaveCount(0)
  expect(fs.existsSync(snapshotPath)).toBe(true)

  await noticeAct(page, 'Throw it away').click()
  // The press that deletes is not live at once, so a double click on the first cannot reach it.
  await expect(noticeAct(page, 'Yes, throw it away')).toBeEnabled()
  await noticeAct(page, 'Yes, throw it away').click()
  await expect(notice(page, 'recovery')).toHaveCount(0)
  await expect.poll(() => fs.existsSync(snapshotPath)).toBe(false)
  // Nothing was opened, and the saved file is as it was.
  await expect(presses(page)).toHaveCount(0)
  await expect(showName(page)).toHaveText('Untitled')
  expect(JSON.parse(fs.readFileSync(file, 'utf-8')).cues[0].duration).toBe(1000)

  fs.rmSync(dir, { recursive: true, force: true })
})

test('a snapshot this build cannot read is said rather than swallowed', async () => {
  // The session before this one ended without saving, so there is work to offer back — and
  // the snapshot on disk is not one this build can bring forward. The operator's only sight
  // of it is the note, which has to say so: silently offering nothing reads as a session that
  // never autosaved.
  await closeApp(app)
  fs.writeFileSync(path.join(userDataDir, 'recovery.cuerunner'), '{"workspace":{"cues":[')
  ;({ app, page } = await launchApp({ userDataDir }))

  const said = notice(page, 'recovery-refused')
  await expect(said).toBeVisible()
  await expect(said).toContainText('Could not bring the unsaved work back')
  // The file it could not read is named, and V8's parse text is not what the operator reads.
  await expect(said).toContainText('recovery.cuerunner')
  await expect(said).not.toContainText('Unexpected token')
  // Nothing to decide about a snapshot that is not offerable: nothing to bring back or
  // throw away, only the note to put away.
  await expect(said.getByRole('button', { name: /Bring it back|Throw it away/ })).toHaveCount(0)
  await noticeAct(page, 'OK').click()
  await expect(notice(page)).toHaveCount(0)

  // Put away, it is still in the log.
  await openActivity(page)
  await expect(logProblems(page).filter({ hasText: 'Could not bring the unsaved work back' })).toHaveCount(1)
})
