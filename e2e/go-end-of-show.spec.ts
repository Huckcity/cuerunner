// GO fires nothing when nothing is selected.
//
// The selection is empty exactly once in every performance: after the last cue. GO used to
// fire the first cue of the show from there, and the window said so — it named cue 1 as the
// next — so one more press at the end, a hand resting on Space as the house lights came up,
// started the walk-in again over the bows. The show's own state is what is read here: what
// is running, what GO says it will do, and what the log saw.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addCue, expectRunning, go, goButton, goToPage, logLine, openActivity, pressAt, selectedPress, selectPress,
  setGuardWindow, standby, waitUntilNothingRuns
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

test('after the last cue GO fires nothing, and says so until a cue is selected', async () => {
  // Presses in this test are deliberate and close together: the repeat guard is for a
  // hand that shook, and is not what is on trial.
  await setGuardWindow(page, 0)
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')

  // Standing on the first cue: two presses run the show to its end.
  await selectPress(pressAt(page, 0))
  await expect(standby(page)).toHaveText('1 Wait')
  await go(page)
  await expect(standby(page)).toHaveText('2 Wait')
  await go(page)

  // The end of the show: nothing is selected, and GO no longer names cue 1.
  await expect(selectedPress(page)).toHaveCount(0)
  await expect(standby(page)).toHaveText('End of the show')
  await expect(goButton(page)).toBeDisabled()

  await openActivity(page)
  const started = logLine(page, 'started')
  await expect(started).toHaveCount(2)

  // The press that used to restart the show: the key, since the button will not be pressed.
  // Both waits are let finish first, so that a press which did start the show again would
  // not be passed over as a second press on a cue that is still running.
  await waitUntilNothingRuns(page)
  await go(page, 'key')
  await go(page, 'key')
  await expect(standby(page)).toHaveText('End of the show')
  await expect(started).toHaveCount(2)
  await waitUntilNothingRuns(page)

  // The top of the show is one deliberate click away.
  await goToPage(page, 'Order')
  await selectPress(pressAt(page, 0))
  await expect(standby(page)).toHaveText('1 Wait')
  // GO starts the show again.
  await expectRunning(pressAt(page, 0), false)
  await go(page)
  await openActivity(page)
  await expect(started).toHaveCount(3)
})
