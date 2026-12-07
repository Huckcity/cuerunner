/**
 * A show that is gone is said to be gone.
 *
 * The file menu goes on naming a show after it has been moved, renamed or deleted, and
 * picking it answered "that file is not a show … could not be read (ENOENT)": the wrong
 * fact, with an error code for a sentence. A file that is not there is told apart from one
 * that is there and is not a show.
 */
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import { addCue, answerPrompts, notice, noticeAct, openFromRecent, press, promptsAsked, showName, unsavedDot } from './window'

let app: ElectronApplication
let page: Page
let userDataDir: string

test.beforeEach(async () => {
  ;({ app, page, userDataDir } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

function goneShow(): string {
  return path.join(os.tmpdir(), `cuerunner-gone-${Date.now()}`, 'Moved Away.cuerunner')
}

test('a recent show that has been moved away is reported as no longer there', async () => {
  const gone = goneShow()

  await openFromRecent(page, userDataDir, gone)

  const failure = notice(page, 'failure')
  await expect(failure).toContainText('that file is no longer there')
  await expect(failure).toContainText(gone)
  // Once: the sentence names the file, so the note does not open with the path as well.
  expect((await failure.innerText()).split(gone)).toHaveLength(2)
  await expect(failure).not.toContainText('is not a show')
  await expect(failure).not.toContainText('ENOENT')
  // The window says "show" where the engine's sentence says "workspace".
  await expect(failure).toContainText('Could not open the show')
  // Nothing replaced the session it was asked from.
  await expect(showName(page)).toHaveText('Untitled')

  // OK puts it away.
  await noticeAct(page, 'OK').click()
  await expect(notice(page)).toHaveCount(0)
})

test('asked from a show with unsaved changes, it is reported once the changes are answered for', async () => {
  // Opening another show over unsaved work asks about that work first, in the system's own
  // prompt (Save, Don't Save, Cancel). The prompt belongs to the OS, so it is answered in the
  // main process; until it is answered nothing is opened and so nothing can be reported.
  await addCue(page, 'Wait')
  await expect(unsavedDot(page)).toBeVisible()
  await answerPrompts(app, 1)   // Don't Save
  const gone = goneShow()

  await openFromRecent(page, userDataDir, gone)

  const failure = notice(page, 'failure')
  await expect(failure).toContainText('that file is no longer there')
  await expect(failure).toContainText(gone)
  // The work was asked about exactly once before the open was tried.
  const prompts = await promptsAsked(app)
  expect(prompts).toHaveLength(1)
  expect(prompts[0].buttons).toEqual(['Save', "Don't Save", 'Cancel'])
  // The open failed, so the show that was on screen is still the one on screen, still unsaved.
  await expect(press(page, 'Wait')).toBeVisible()
  await expect(unsavedDot(page)).toBeVisible()
})
