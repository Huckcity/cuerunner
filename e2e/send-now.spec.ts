// Send it now: an OSC cue's message checked against the console from the cue panel, before
// the show, without running the cue.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, freePort, launchApp, listenOsc } from './helpers'
import {
  addCue, cuePanel, expectRunning, lastRan, logAbout, logLine, openActivity, openWord, pressAt, sentence,
  transport, typeWord, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

/** The button under a sending cue's sentence, and what it says happened. */
const sendNow = () => cuePanel(page).getByRole('button', { name: 'Send it now', exact: true })
const sendSaid = () => cuePanel(page).locator('.rd-sends-now [role="status"]')

test('Send it now puts the OSC cue’s message on the wire and says so, without running the cue', async () => {
  const listener = await listenOsc(freePort())
  try {
    await addCue(page, 'OSC')
    // A new one is written with a message already, to be typed over.
    await expect(sentence(page)).toHaveText(/^Send \/cue\/1\/start to 127\.0\.0\.1:53000\. Then wait for GO\./)
    await typeWord(word(sentence(page), '/cue/1/start'), '/eos/key/go')
    // Where it goes is the last word of the sentence's first half: this machine, the listener's port.
    const place = await openWord(sentence(page).locator('.rd-tok', { hasText: /^[\d.]+:\d+$/ }))
    await place.getByRole('textbox', { name: 'Address and port' }).fill(`127.0.0.1:${listener.port}`)
    await place.getByRole('textbox', { name: 'Address and port' }).press('Enter')
    await expect(wordEditor(page)).toHaveCount(0)
    await expect(sentence(page)).toHaveText(new RegExp(`^Send /eos/key/go to 127\\.0\\.0\\.1:${listener.port}\\. Then wait for GO\\.`))

    await expect(sendNow()).toBeEnabled()
    await sendNow().click()
    await expect(sendSaid()).toHaveText('Sent')
    await expect.poll(() => listener.received.map(message => message.address)).toEqual(['/eos/key/go'])

    // Checked, not run: the press never lit, the cue has no last run, and the log has no line of its.
    await expectRunning(pressAt(page, 0), false)
    await expect(transport(page)).toHaveAttribute('data-running', '0')
    await expect(lastRan(page)).toHaveCount(0)
    await openActivity(page)
    await expect(logAbout(page, /^1 /)).toHaveCount(0)
    await expect(logLine(page, 'completed')).toHaveCount(0)
  } finally {
    await listener.close()
  }
})

test('Send it now on a MIDI cue with nothing in it is not offered', async () => {
  await addCue(page, 'MIDI')
  await expect(sentence(page)).toContainText('a message to choose')
  await expect(sendNow()).toBeDisabled()
})
