// A file the engine cannot read says so, once.
//
// The engine refuses a file it cannot open with a code — `decode` — and the window
// branches on that code: a file that cannot be read is an answer, and an engine that is
// not there is a question to ask again. The code is set in the preload and read in the
// window, and between the two is the context bridge, which copies a thrown Error by its
// message and nothing else. So the code never arrived: a cue pointed at a file that is
// not audio read "measuring" for as long as the show was open, and the pass that measures
// a show's files asked the engine about it again on every write to the store.
//
// Only a real window has a context bridge — the unit suite's `window.cuerunner` is a mock
// that hands a rejection over untouched — so this is the spec that holds it: the refusal
// is read through the bridge itself, and then off what an operator would be looking at: the
// cue's own panel, and the pre-show check, which is where the row's "missing" went.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import { addCue, addSound, checkRow, cueName, cuePanel, openCheck, press, sentence, word } from './window'

test.describe('A file the engine cannot read', () => {
  let app: ElectronApplication
  let page: Page
  let dir: string
  /** Named like audio, and not audio: what a renamed download or a truncated copy is. */
  let notAudio: string

  test.beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-unreadable-'))
    notAudio = path.join(dir, 'notes.wav')
    fs.writeFileSync(notAudio, 'these are the notes from the production meeting\n'.repeat(40))
    ;({ app, page } = await launchApp())
  })

  test.afterEach(async () => {
    await closeApp(app)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  test('the engine’s refusal reaches the window with its code', async () => {
    const caught = await page.evaluate(async filePath => {
      // The page's own bridge, which the spec's tsconfig has no declaration for.
      const { audio } = (window as unknown as {
        cuerunner: { audio: { probe(filePath: string): Promise<unknown> } }
      }).cuerunner
      try {
        await audio.probe(filePath)
        return null
      } catch (thrown) {
        // Whatever arrived, as plain data: the bridge is what is being read here.
        const refusal = thrown as { ok?: unknown; code?: unknown; message?: unknown }
        return { ok: refusal.ok, code: refusal.code, message: refusal.message }
      }
    }, notAudio)

    expect(caught).not.toBeNull()
    expect(caught?.ok).toBe(false)
    expect(caught?.code).toBe('decode')
    expect(String(caught?.message)).toContain('unrecognised media format')
  })

  test('its cue says the file cannot be played, and the check goes on saying so', async () => {
    // The file dialog belongs to the OS; it is answered in the main process, and the pick, the
    // measurement and what the window says of them are the app's own. The pick is taken, and
    // the cue took its file's name.
    await addSound(app, page, notAudio)
    await expect(word(sentence(page), 'notes.wav')).toBeVisible()

    // Under the file, in the engine's words: the cue says what is wrong with it rather than
    // leaving the operator to find out on GO.
    const fault = cuePanel(page).locator('.rd-csd-trouble')
    await expect(fault).toContainText('This file cannot be played')
    await expect(fault).toContainText('unrecognised media format')
    // It has no length to show, on its row or anywhere.
    const row = press(page, 'notes')
    await expect(row.locator('.rd-thing-time')).toHaveText('')

    // The settled answer is on the lamp: found, and no use, so it is not counted as lost.
    let check = await openCheck(page)
    const line = checkRow(check, '1 notes has a file that cannot be played')
    await expect(line).toHaveAttribute('data-level', 'broken')
    await expect(line.locator('p')).toHaveText('notes.wav')
    await expect(checkRow(check, 'has lost its file')).toHaveCount(0)
    await check.getByRole('button', { name: 'Close' }).click()

    // An edit that has nothing to do with the file does not put the question back: the
    // answer is the session's, and the check keeps it. Its press goes to the cue.
    await addCue(page, 'Wait')
    await expect(cuePanel(page)).toHaveAttribute('data-type', 'wait')
    check = await openCheck(page)
    await expect(checkRow(check, '1 notes has a file that cannot be played')).toHaveAttribute('data-level', 'broken')
    await checkRow(check, '1 notes has a file that cannot be played').getByRole('button', { name: 'Show' }).click()
    await expect(check).toHaveCount(0)
    await expect(cuePanel(page)).toHaveAttribute('data-type', 'audio')
    await expect(cueName(page)).toHaveValue('notes')
    await expect(fault).toContainText('unrecognised media format')
  })
})
