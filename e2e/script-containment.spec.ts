// Script cues run on a worker thread, so the window survives a script that never yields,
// and the cue's time limit, Stop, or a stop cue can take the script away from it.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addCue, chooseWord, cuePanel, expectRunning, go, goToPage, lastRan, logAbout, nameCue, openActivity, press,
  pressAt, presses, selectPress, sentence, setGuardWindow, standAtTheEnd, stop, transport, typeWord, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
  // These tests press GO again within a breath of the last press, and mean it.
  await setGuardWindow(page, 0)
})

test.afterEach(async () => {
  await closeApp(app)
})

/** A script cue with this code and this long to run, in seconds. It is left selected. */
async function addScriptCue(script: string, limitSeconds: number, name?: string): Promise<void> {
  await addCue(page, 'Script')
  await cuePanel(page).getByRole('textbox', { name: 'The script' }).fill(script)
  await typeWord(word(sentence(page), /^for /), limitSeconds)
  await expect(sentence(page)).toContainText(`Run this cue's JavaScript for up to ${limitSeconds}s.`)
  if (name !== undefined) await nameCue(page, name)
}

/** A stop cue aimed at one cue of the show, by name, rather than at everything. */
async function addStopFor(name: string): Promise<void> {
  await addCue(page, 'Stop')
  await expect(sentence(page)).toHaveText('Stop everything at once. Then wait for GO.')
  await chooseWord(word(sentence(page), 'everything'), new RegExp(`${name}$`))
  await expect(sentence(page)).toHaveText(`Stop ${name} at once. Then wait for GO.`)
}

/** How many cues are running, as the transport counts them. */
async function expectRunningCount(count: number, options: { timeout?: number } = {}): Promise<void> {
  await expect(transport(page)).toHaveAttribute('data-running', String(count), options)
}

test('a script that never yields is stopped by its time limit, not by the app hanging', async () => {
  await addScriptCue('while (true) {}', 1.5)

  await go(page)

  // The window answers while the script spins: this call hangs if the script is
  // running on the window's own thread.
  await expect.poll(() => page.evaluate(() => 1 + 1)).toBe(2)

  // The run is reported as a failure and releases the show.
  await expect(pressAt(page, 0)).toHaveAttribute('data-failed', 'true', { timeout: 10_000 })
  await selectPress(pressAt(page, 0))
  await expect(lastRan(page)).toHaveAttribute('data-failed', 'true')
  await expect(lastRan(page)).toContainText('timed out after 1500 ms')
  await expectRunningCount(0)
})

test('Stop takes a running script away with it', async () => {
  // Long enough that the limit cannot be what ends this run.
  await addScriptCue('while (true) {}', 120)
  await go(page)
  await expectRunningCount(1)

  await stop(page)

  await expectRunningCount(0)
  // Stopped is not failed: nothing was wrong with it, and it records nothing.
  await expect(pressAt(page, 0)).toHaveAttribute('data-failed', 'false')
  await selectPress(pressAt(page, 0))
  await expect(lastRan(page)).toHaveCount(0)

  // The app is still a working show: a following cue fires normally.
  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), '2s'), 30)
  await go(page)
  await expectRunning(press(page, 'Wait'))
  await expectRunningCount(1)
})

test('a stop cue aimed at a script takes that run away too', async () => {
  await addScriptCue('while (true) {}', 120)
  await go(page)
  await expectRunningCount(1)

  // A stop cue for the script alone, not for everything. GO left nothing selected, so it
  // is added at the end and is the cue GO fires next.
  await addStopFor('Script')
  await go(page)

  // The script is gone, and it records nothing: nothing was wrong with it.
  await expectRunningCount(0)
  await selectPress(pressAt(page, 0))
  await expect(lastRan(page)).toHaveCount(0)

  // The window answered throughout, and the show still runs: a fresh script cue
  // fires and stays running. A wait cue would do the same job only if the runner were
  // quick enough to see it; this one cannot finish before the assertion.
  await expect.poll(() => page.evaluate(() => 1 + 1)).toBe(2)
  await standAtTheEnd(page)
  await addScriptCue('while (true) {}', 120)
  await go(page)
  await expectRunningCount(1)
  await expectRunning(pressAt(page, 2))
})

test('a stop cue aimed at a group reaches the scripts inside it', async () => {
  // A group whose children both never yield: stopping the group has to stop the one
  // that is running and keep the sequence from firing the next one.
  await addCue(page, 'Group')
  await addScriptCue('while (true) {}', 120, 'First spin')
  await addScriptCue('while (true) {}', 120, 'Second spin')
  // Both went inside the group: it is still one press, with two things in it.
  await expect(presses(page)).toHaveCount(1)
  await selectPress(pressAt(page, 0))
  await expect(cuePanel(page).locator('.rd-para-item')).toHaveCount(2)

  await go(page)
  await expectRunning(pressAt(page, 0))

  // The stop cue lands outside the group, aimed at the group itself.
  await standAtTheEnd(page)
  await addStopFor('Group')
  await expect(presses(page)).toHaveCount(2)
  await go(page)

  // Both children are gone, and the group does not carry on to the second: its start
  // would be written down in Activity, and only the first one's is.
  await expectRunningCount(0)
  await openActivity(page)
  await expect(logAbout(page, /Stop$/).filter({ hasText: 'completed' })).toHaveCount(1)
  await expect(logAbout(page, /First spin$/).filter({ hasText: 'started' })).toHaveCount(1)
  await expect(logAbout(page, /Second spin$/)).toHaveCount(0)
  await expectRunningCount(0)

  // The child that was stopped records nothing: nothing was wrong with it.
  await goToPage(page, 'Order')
  await selectPress(pressAt(page, 0))
  await cuePanel(page).locator('.rd-para-name', { hasText: 'First spin' }).click()
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'script')
  await expect(lastRan(page)).toHaveCount(0)
  await expect(pressAt(page, 0)).toHaveAttribute('data-failed', 'false')
})
