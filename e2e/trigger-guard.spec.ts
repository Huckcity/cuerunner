// The firing window, the sentence in Settings that reads "GO ignores a second press within…":
// a doubled message is one firing, a different message in the same breath is a second
// instruction, the window is as long as the show says and over when it is over, and it is the
// show's own, written in its file.
//
// The message is a real OSC datagram through the real listener, and what is observed is a
// web request cue's HTTP request: the far end of the app, reached only if the cue actually
// ran. Through the window this would be the keyboard; a datagram is the harder half of the
// same path, so it is the one held here.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp, sendOsc, startServer, type TestServer } from './helpers'
import {
  addCue, addLine, line, logAbout, openActivity, openFromRecent, openSettings, openWord, oscPortOfItsOwn, saveShow,
  sentence, setGuardWindow, settingsRow, typeWord, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page
let server: TestServer | undefined

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
  await server?.close()
  server = undefined
})

/** A web request cue that answers to one OSC address, with the request to this path as the proof. */
async function triggeredRequestCue(address: string, to = '/fired'): Promise<void> {
  await addCue(page, 'Web request')
  await typeWord(word(sentence(page), 'a web address'), `${server!.baseUrl}${to}`)
  await addLine(page, 'A message from other gear')
  await wordEditor(page).getByRole('button', { name: 'OSC', exact: true }).click()
  const field = wordEditor(page).locator('input')
  await field.fill(address)
  await field.press('Enter')
  await expect(line(page, `Also fires when the OSC message ${address} arrives.`)).toHaveCount(1)
}

function hits(to = '/fired'): number {
  return server?.hits.filter(hit => hit.url === to).length ?? 0
}

/** What came in over OSC, as Activity writes it: every datagram, whether or not it fired anything. */
function heard(address: string): Locator {
  return logAbout(page, 'Remote control').filter({ hasText: `${address} from 127.0.0.1` })
}

/** The times the log says this message fired a cue. */
function firedBy(address: string): Locator {
  return page.locator('.rd-ac-line').filter({ hasText: `Triggered by OSC ${address}` })
}

test('two identical datagrams in one breath fire one cue', async () => {
  server = await startServer()
  const port = await oscPortOfItsOwn(page)
  await triggeredRequestCue('/eos/cue/12/fire')
  await openActivity(page)

  // A bounce, or a desk with two sends of the same message: on the wire twice, and the
  // second one lands a few milliseconds behind the first.
  await sendOsc(port, '/eos/cue/12/fire')
  await sendOsc(port, '/eos/cue/12/fire')

  // Both arrived, and the cue ran once: the second was the first again.
  await expect(heard('/eos/cue/12/fire')).toHaveCount(2)
  await expect.poll(hits).toBe(1)
  await expect(firedBy('/eos/cue/12/fire')).toHaveCount(1)
  expect(hits()).toBe(1)
})

test('the window is the show’s, and it is over when it is over', async () => {
  server = await startServer()
  const port = await oscPortOfItsOwn(page)
  await triggeredRequestCue('/eos/cue/12/fire')

  // Two seconds: far longer than any desk's double send, and a length the operator typed
  // rather than the third of a second a show starts with.
  await setGuardWindow(page, 2000)
  await openActivity(page)

  // The window opens when the first datagram is accepted, so every later send is timed from
  // that send, not from when the poll below happened to see its hit, which on a loaded
  // machine can be most of a second later.
  const firstSent = Date.now()
  await sendOsc(port, '/eos/cue/12/fire')
  await expect.poll(hits).toBe(1)
  const untilAfterFirst = (ms: number): Promise<void> =>
    page.waitForTimeout(Math.max(0, firstSent + ms - Date.now()))

  // Inside the window, and long after the cue itself has finished: it is the window that
  // has to refuse this one, not the cue still being busy.
  await untilAfterFirst(800)
  await sendOsc(port, '/eos/cue/12/fire')
  await expect(heard('/eos/cue/12/fire')).toHaveCount(2)
  await expect(firedBy('/eos/cue/12/fire')).toHaveCount(1)
  expect(hits()).toBe(1)

  // And a window is a window: once it has passed, the same datagram is heard again.
  await untilAfterFirst(3000)
  await sendOsc(port, '/eos/cue/12/fire')
  await expect.poll(hits).toBe(2)
  await expect(firedBy('/eos/cue/12/fire')).toHaveCount(2)
})

test('a second message in the same breath is a second instruction', async () => {
  // The window is kept per message, not per cue that happened to run: two different
  // addresses from one desk in the same breath are two cues, however close together.
  server = await startServer()
  const port = await oscPortOfItsOwn(page)
  await triggeredRequestCue('/eos/cue/12/fire')
  await triggeredRequestCue('/eos/cue/13/fire', '/second')

  await sendOsc(port, '/eos/cue/12/fire')
  await sendOsc(port, '/eos/cue/13/fire')

  await expect.poll(() => hits()).toBe(1)
  await expect.poll(() => hits('/second')).toBe(1)
})

// A tablet's button sends 1 when it is pressed and 0 when it is let go. The window is long over
// by the time a held one comes up, so it is the release itself that has to be recognised.
test('a button held past the window and let go is one press', async () => {
  server = await startServer()
  const port = await oscPortOfItsOwn(page)
  await triggeredRequestCue('/fx/1')
  await setGuardWindow(page, 100)
  await openActivity(page)

  await sendOsc(port, '/fx/1', 1)
  await expect.poll(hits).toBe(1)
  await page.waitForTimeout(600)
  await sendOsc(port, '/fx/1', 0)
  await expect(heard('/fx/1')).toHaveCount(2)
  await expect(firedBy('/fx/1')).toHaveCount(1)

  // The next press is a press: the one request it adds is the only one since the first.
  await sendOsc(port, '/fx/1', 1)
  await expect.poll(hits).toBe(2)
  await expect(firedBy('/fx/1')).toHaveCount(2)
})

// A show carries its window: it is answered to the desk that is in the room, so it is written
// in the file rather than kept as this machine's preference.
test('the window travels with the show and comes back with it', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-guard-'))
  const showPath = path.join(root, 'Guard.cuerunner')
  fs.writeFileSync(showPath, `${JSON.stringify({
    version: 1,
    id: 'w-guard',
    name: 'Guard',
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    cues: []
  }, null, 2)}\n`)
  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })

  await closeApp(app)
  ;({ app, page } = await launchApp({ userDataDir }))
  await openFromRecent(page, userDataDir, showPath)
  await openSettings(page)
  // The sentence, in whichever window is up: the app is closed and opened again below.
  const said = (): Locator => settingsRow(page, /^GO (ignores a second press|takes every press)/)
  // A show written before the window existed opens on the usual one: a third of a second.
  await expect(said()).toHaveText('GO ignores a second press within 0.3s.')

  await setGuardWindow(page, 450)
  await expect(said()).toHaveText('GO ignores a second press within 0.45s.')
  await saveShow(page)

  const written = JSON.parse(fs.readFileSync(showPath, 'utf-8'))
  expect(written.triggerGuard).toEqual({ windowMs: 450 })

  // And the show it comes back as says the same thing, which is what an operator sees when
  // they open the file on another machine.
  await closeApp(app)
  ;({ app, page } = await launchApp({ userDataDir }))
  await openFromRecent(page, userDataDir, showPath)
  await openSettings(page)
  await expect(said()).toHaveText('GO ignores a second press within 0.45s.')
  const editor = await openWord(said().locator('.rd-tok'))
  await expect(editor.locator('input')).toHaveValue('0.45')

  // The show's own directory goes after the app holding it: on Windows the temp tree is
  // still locked while the window is up, and the remove is what fails.
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})
