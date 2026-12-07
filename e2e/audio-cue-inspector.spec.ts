// A sound cue as its sentence says it: the file, how many times it plays, a fade in and a fade
// out at its end (the engine lands the fade out on the cue's end, see audio-fade-out.spec.ts).
// A sound with no file says so before the press and after it, and a file chosen for a cue
// names the cue only when nobody has.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import { audioCue } from './audioIo'
import {
  addClause, addSound, answerOpenDialog, chooseWord, cueName, cuePanel, go, line, logAbout, logLines, logProblems,
  nameCue, openActivity, openFromRecent, openWord, press, pressAt, selectPress, sentence, stopEverything, typeWord,
  waitUntilRunning, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page
let root: string | undefined

const walkIn = path.join(process.cwd(), 'resources/demo/walk-in.wav')

test.afterEach(async () => {
  await closeApp(app)
  if (root) fs.rmSync(root, { recursive: true, force: true })
  root = undefined
})

/** A show with one sound that has not been given its file, opened the way an operator opens one. */
async function openShowWithFilelessSound(): Promise<void> {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-nofile-'))
  const showPath = path.join(root, 'NoFile.cuerunner')
  fs.writeFileSync(showPath, `${JSON.stringify({
    version: 1, id: 'w-nofile', name: 'NoFile', createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' }, midiSettings: { outputPortName: '' },
    cues: [audioCue('a1', '1', 'Audio Cue', '')]
  }, null, 2)}\n`)
  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  ;({ app, page } = await launchApp({ userDataDir }))
  await openFromRecent(page, userDataDir, showPath)
  await expect(press(page, 'Audio Cue')).toBeVisible()
}

test('a sound takes a fade in and a fade out at its end, and says how many times it plays', async () => {
  ;({ app, page } = await launchApp())
  await addSound(app, page, walkIn)
  await expect(sentence(page)).toHaveText('Play walk-in.wav at 100%, once. Then wait for GO.')

  // Both fades are clauses of the one sentence, side by side.
  await addClause(page, 'A fade in')
  await typeWord(word(sentence(page), '0s'), 1.5)
  await addClause(page, 'A fade out at its end')
  await typeWord(word(sentence(page), '0s'), 2)
  await expect(sentence(page)).toHaveText('Play walk-in.wav at 100%, once, fading in over 1.5s and out over 2s. Then wait for GO.')

  // How many times is said in words, with no code to learn: once, a number, or until stopped.
  const editor = await openWord(word(sentence(page), 'once'))
  await expect(editor.getByRole('button')).toHaveText(['once', 'a number of times', 'looping until stopped'])
  await editor.getByRole('button', { name: 'a number of times' }).click()
  await expect(word(sentence(page), /^2.times$/)).toBeVisible()
  await editor.locator('input').fill('4')
  await editor.locator('input').press('Enter')
  await expect(wordEditor(page)).toHaveCount(0)
  await expect(sentence(page)).toContainText('at 100%, 4 times,')

  // A sound that never ends has no end to fade into, and the cue says so where the fade is.
  await chooseWord(word(sentence(page), /4.times/), 'looping until stopped')
  await expect(sentence(page)).toContainText('at 100%, looping,')
  await expect(line(page, 'It loops until it is stopped, so it never reaches its fade out.')).toBeVisible()
  await chooseWord(word(sentence(page), 'looping'), 'once')
  await expect(line(page, /never reaches its fade out/)).toHaveCount(0)
})

// A sound with no file read as a cue like any other, and a GO on it logged "completed in
// 0ms": nothing on screen said the cue could not make a sound, before the press or after it.
test('a sound with no file says so on its row, and says it played nothing when fired', async () => {
  await openShowWithFilelessSound()
  const row = press(page, 'Audio Cue')
  await expect(row.locator('.rd-thing-nofile')).toHaveText('no file')
  await selectPress(row)
  await expect(sentence(page)).toContainText('Play choose a file at 100%')

  await go(page)

  await expect(row).toHaveAttribute('data-failed', 'true')
  await expect(row.locator('.rd-failed')).toContainText(/no file selected — nothing played/)
  await openActivity(page)
  await expect(logProblems(page).filter({ hasText: 'no file selected' })).toHaveCount(1)
  await expect(logAbout(page, '1 Audio Cue')).not.toHaveCount(0)
  await expect(logLines(page).filter({ hasText: 'completed in 0ms' })).toHaveCount(0)
})

// A dropped file names its cue; a file chosen for a cue that had none did not, so a show
// built that way was a column of "Audio Cue".
test('a file chosen for a cue names a cue nobody has named, and leaves a typed name alone', async () => {
  await openShowWithFilelessSound()
  const row = pressAt(page, 0)
  await selectPress(row)
  await answerOpenDialog(app, walkIn)
  await word(sentence(page), 'choose a file').click()

  await expect(cueName(page)).toHaveValue('walk-in')
  await expect(row.locator('.rd-title')).toHaveText('walk-in')
  // And the row has the file's length rather than the words for having no file.
  await expect(row.locator('.rd-thing-nofile')).toHaveCount(0)
  await expect(row.locator('.rd-thing-time')).toHaveText('4s')

  // A name somebody typed is theirs: another file under it changes the file and not the name.
  await nameCue(page, 'Curtain up')
  const other = path.join(root!, 'thunder.flac')
  fs.copyFileSync(path.join(process.cwd(), 'resources/demo/thunder.flac'), other)
  await answerOpenDialog(app, other)
  await word(sentence(page), 'walk-in.wav').click()

  await expect(word(sentence(page), 'thunder.flac')).toBeVisible()
  await expect(cueName(page)).toHaveValue('Curtain up')
  await expect(row.locator('.rd-title')).toHaveText('Curtain up')
})

// A path reaches the engine as UTF-8, and on Windows the engine's C runtime read it in the
// machine's ANSI code page: any character outside ASCII named a file that was not there.
// That is a show kept under "Théâtre", and the demo's own audio, which is copied into the
// profile, for anybody whose Windows user name has an accent in it. This runs on every
// lane; the Windows one is where it was broken.
test('a file whose folder and name are not ASCII is read and played like any other', async () => {
  ;({ app, page } = await launchApp())
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-Théâtre — séance 音-'))
  root = dir
  const accented = path.join(dir, 'Entrée café.wav')
  fs.copyFileSync(walkIn, accented)

  await addSound(app, page, accented)

  const row = pressAt(page, 0)
  await expect(row.locator('.rd-title')).toHaveText('Entrée café')
  // Measured by the engine: a file it could not open has no length here, and the cue says
  // why under its waveform.
  await expect(row.locator('.rd-thing-time')).toHaveText('4s')
  await expect(cuePanel(page).locator('.rd-csd-trouble')).toHaveCount(0)
  await expect(cuePanel(page).locator('.rd-sw-stage')).toHaveAttribute('data-drawn', 'true')

  // And it plays: the run is the engine's, not a cue that failed.
  await selectPress(row)
  await go(page)
  await waitUntilRunning(row)
  await expect(row).toHaveAttribute('data-failed', 'false')
  await stopEverything(page)
})
