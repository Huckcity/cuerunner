/**
 * A machine whose audio engine never starts can still run a show, and is told.
 *
 * The engine is a process of its own, and a build whose engine is missing — or was
 * quarantined, or will not launch — used to fail in two silent ways. The show clock stood
 * at zero until an engine gave it a reading, so every wait, pre-wait and advance hung for
 * ever, though none of them needs a device to count. And nothing on screen said the engine
 * was not there: the only sign was a line in a log nobody had open.
 *
 * The app is pointed at an engine binary that does not exist, which is the state itself
 * rather than a simulation of it.
 */
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  addCue, checkLamp, checkRow, expectRunning, go, lastRan, openCheck, pressAt, selectPress, sentence, sheet, soundMeter,
  soundWarning, typeWord, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp({
    audio: { binPath: path.join(os.tmpdir(), 'cuerunner-no-such-engine') }
  }))
})

test.afterAll(async () => {
  await closeApp(app)
})

test('a wait still counts and completes with no engine to tell it the time', async () => {
  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), /^\d+(\.\d+)?s$/), 0.3)
  await expect(sentence(page)).toHaveText('Wait 0.3s. Then wait for GO.')
  const row = pressAt(page, 0)
  await selectPress(row)

  await go(page)

  await expectRunning(row)
  // It ends, which is the whole of the claim: on a clock that never moved it never did.
  await expectRunning(row, false)
  await selectPress(row)
  await expect(lastRan(page)).toHaveAttribute('data-failed', 'false')
  await expect(lastRan(page)).toContainText(/took 0\.3\d?s/)
})

test('the transport says sound needs a look, and leads to the sheet that says why and can try again', async () => {
  // Past a grace, so an engine that is merely still starting is not announced.
  const meter = soundMeter(page)
  await expect(meter).toHaveAttribute('data-trouble', 'true', { timeout: 20_000 })
  await expect(meter).toHaveAttribute('title', 'Sound needs a look')

  // The lamp counts it, and the check says what it is.
  await expect(checkLamp(page)).toHaveAttribute('data-trouble', 'true')
  const check = await openCheck(page)
  await expect(checkRow(check, 'The sound engine is not answering')).toHaveAttribute('data-level', 'broken')
  await check.getByRole('button', { name: 'Close' }).click()

  await meter.click()

  const sound = sheet(page, 'Sound')
  await expect(sound).toBeVisible()
  const warning = soundWarning(sound, 'The sound engine is not answering.')
  await expect(warning).toBeVisible()
  const again = warning.getByRole('button', { name: 'Try again' })
  await expect(again).toBeEnabled()

  // Another try on a machine with no engine does not start one, and says so where the press
  // was made: the button comes back, and the reason is under the sentence.
  await again.click()
  await expect(again).toBeEnabled()
  await expect(warning.locator('small')).not.toBeEmpty()
  await expect(meter).toHaveAttribute('data-trouble', 'true')
})
