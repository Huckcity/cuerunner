// What the operator can see when a cue could not do what it says. A missing MIDI port
// and an OSC host that does not resolve used to fire silently; both are now reported under
// the cue's details ("Last sent at …, and it failed: …") and in the log. And because GO has
// moved the selection on by the time a cue fails, the failure is also written on the cue's own
// row, in words, and on the Activity page: the two parts of that report still on screen.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { closeApp, freePort, launchApp } from './helpers'
import {
  addCue, expectSelected, go, lastRan, logProblems, openActivity, openWord, pressAt, selectPress, sentence, setGuardWindow,
  typeWord, waitUntilNothingRuns, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

/** Sends the selected OSC cue's message somewhere else: the place is the last word of "Send … to …". */
async function sendTo(place: string): Promise<void> {
  const editor = await openWord(sentence(page).locator('.rd-tok', { hasText: /^[\w.-]+:\d+$/ }))
  const field = editor.getByRole('textbox', { name: 'Address and port' })
  await field.fill(place)
  await field.press('Enter')
  await expect(word(sentence(page), place)).toBeVisible()
  // A typed place leaves its word open for another go at it; Escape closes the word and nothing else.
  if (await wordEditor(page).count() > 0) await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)
}

/** The row's own account of a failed run: the mark, and the reason in words beside it. */
function failedMark(row: Locator): Locator {
  return row.locator('.rd-failed')
}

test('a MIDI cue that reached no port is reported as failed', async () => {
  await addCue(page, 'MIDI')
  // No port has been chosen for the show or for the cue, and the sentence says so before GO.
  await expect(word(sentence(page), 'a MIDI port to choose')).toBeVisible()

  await go(page)
  // Firing a cue moves the selection on, so the cue is selected again to read how it went.
  await selectPress(pressAt(page, 0))

  await expect(lastRan(page)).toHaveAttribute('data-failed', 'true')
  // What the machine can say differs (a missing module and a missing port are both real),
  // but the cue must fail visibly and say what it was about. The exact sentence is not
  // the contract.
  await expect(lastRan(page)).toContainText(/Last sent at [\d:]+, and it failed: .*MIDI/)
})

test('a cue that failed says so on its row and on the Activity page, with nothing reselected', async () => {
  await addCue(page, 'MIDI')
  // A second cue, so GO has somewhere to move the selection on to: the cue panel is on
  // this one by the time the MIDI cue has failed.
  await addCue(page, 'Wait')
  const midi = pressAt(page, 0)
  await selectPress(midi)
  await expect(midi).toHaveAttribute('data-failed', 'false')
  await expect(failedMark(midi)).toHaveCount(0)

  await go(page)
  await expectSelected(pressAt(page, 1))

  // The row carries the failure, and the reason is on the row itself, in words.
  await expect(midi).toHaveAttribute('data-failed', 'true')
  await expect(failedMark(midi)).toHaveText(/^Failed: .*MIDI/)
  await expect(failedMark(midi)).toHaveAttribute('title', /^Last run failed: .*MIDI/)
  // The cue panel is on the cue GO moved on to, which did not fail.
  await expect(pressAt(page, 1)).toHaveAttribute('data-failed', 'false')

  // And the Activity page, which keeps what happened, has it as a problem under the cue's name.
  await openActivity(page)
  const problem = logProblems(page).filter({ has: page.locator('b', { hasText: /^1 MIDI/ }) })
  await expect(problem.first()).toBeVisible()
  await expect(problem.first()).toContainText('MIDI')
})

test('a failure stands down while the cue runs again, and goes when a run goes well', async () => {
  // Two presses of GO close together: the show's guard against a double press would drop the second.
  await setGuardWindow(page, 0)
  const nowhere = freePort()
  await addCue(page, 'OSC')
  await sendTo(`no-such-host.invalid:${nowhere}`)
  await addCue(page, 'Wait')
  const osc = pressAt(page, 0)
  await selectPress(osc)
  await go(page)
  await expect(failedMark(osc)).toContainText('ENOTFOUND', { timeout: 10_000 })

  // The same cue, sent somewhere it can go: the row's mark is about the last run only.
  await waitUntilNothingRuns(page, { timeout: 10_000 })
  await selectPress(osc)
  await sendTo(`127.0.0.1:${nowhere}`)
  await go(page)
  await expectSelected(pressAt(page, 1))
  await expect(osc).toHaveAttribute('data-failed', 'false')
  await expect(failedMark(osc)).toHaveCount(0)
})

test('an OSC cue whose host cannot be resolved is reported as failed', async () => {
  await addCue(page, 'OSC')
  await sendTo(`no-such-host.invalid:${freePort()}`)

  await go(page)
  await selectPress(pressAt(page, 0))

  await expect(lastRan(page)).toHaveAttribute('data-failed', 'true', { timeout: 10_000 })
  await expect(lastRan(page)).toContainText('ENOTFOUND')
})

test('an OSC cue that is sent reports that it went', async () => {
  await addCue(page, 'OSC')
  // UDP to a port nothing listens on still sends: there is no delivery report, and the
  // cue must not be reported as a failure for it. (A port of its own, and not the default:
  // every app on this machine listens for OSC there.)
  await sendTo(`127.0.0.1:${freePort()}`)

  await go(page)
  await selectPress(pressAt(page, 0))

  await expect(lastRan(page)).toHaveAttribute('data-failed', 'false')
  await expect(lastRan(page)).toHaveText(/^Last sent at [\d:]+, and took [\d.]+s\.$/)
})

test('every cue type shows its last run, including a wait cue', async () => {
  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), '2s'), 0.15)
  // Nothing is said about a run until there has been one.
  await expect(lastRan(page)).toHaveCount(0)

  await go(page)
  await selectPress(pressAt(page, 0))

  await expect(lastRan(page)).toHaveAttribute('data-failed', 'false')
  await expect(lastRan(page)).toHaveText(/^Last ran at [\d:]+, and took 0\.\d\ds\.$/)
})
