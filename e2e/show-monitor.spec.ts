// What a show is connected to, and what reaches it: the Activity page says which connections
// are up, which need a look and what came in, and a quit that is cancelled takes none of it
// down. Everything here is the part of a show that is not the cue stack.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { createSocket } from 'dgram'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { closeApp, launchApp, sendOsc } from './helpers'
import {
  addCue, closeSheet, connectionSwitch, currentPage, go, logAbout, logLine, logLines, notice, openActivity, openFromRecent,
  openSettings, openSetup, oscPortOfItsOwn, settingsRow, sheet, showName, typeWord, unsavedDot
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

/** The Activity page: what needs a look, what is connected, and under them what happened. */
function activity(page: Page): Locator {
  return page.locator('.rd-page[data-page="activity"]')
}

/**
 * A connection's row on the Activity page, by the name the page gives it. One that is up reads
 * its name and how it stands ("Remote control (OSC)" over "Listening on port 53000."); one that
 * is not says so in a sentence ("Remote control (OSC) is having trouble.") with why under it.
 */
function connection(page: Page, name: string): Locator {
  return activity(page).locator('.rd-row')
    // An alarm raised by a connection is a row of its own, with a Dismiss, and is not how it stands.
    .filter({ hasText: new RegExp(`^${name.replace(/[()]/g, '\\$&')}`), hasNot: page.getByTitle('Dismiss') })
}

/** Whether a connection's row says it is up, or says it needs a look: the two a connection that was asked for can be. */
async function upOrSaysWhy(row: Locator, name: string): Promise<'up' | 'trouble'> {
  await expect(row).toHaveCount(1)
  const said = (await row.innerText()).trim()
  if (/is having trouble\.|has stopped working\./.test(said)) {
    // A connection that could not come up says why under its name, and offers to try again.
    await expect(row.locator('small')).not.toHaveText('')
    await expect(row.getByRole('button', { name: 'Try again' })).toBeVisible()
    return 'trouble'
  }
  expect(said.startsWith(name), `${name} is neither up nor in trouble: ${said}`).toBe(true)
  return 'up'
}

test('Activity is one page: the connections that are up, and under them what happened', async () => {
  await openActivity(page)

  // Remote control comes up on its default port with no show loaded at all. The port is the
  // show's alone, so on a machine where something else already holds 53000 (another app in a
  // parallel run, a QLab) it is refused and says so, on that same port; either way it is said.
  const osc = connection(page, 'Remote control (OSC)')
  await expect(osc).toContainText('53000')
  if (await upOrSaysWhy(osc, 'Remote control (OSC)') === 'up') await expect(osc.locator('small')).toHaveText('Listening on port 53000.')
  else await expect(osc.locator('small')).toContainText('Port 53000 is in use by another program')

  // The session's history is the foot of the same page: there is nothing to open over it and
  // nothing it closes.
  await expect(activity(page).locator('.rd-ac-log')).toBeVisible()
  await expect(activity(page).getByRole('textbox', { name: 'Find in what happened' })).toBeVisible()

  // What is switched off is counted, not listed, and the count goes to where it is switched on.
  await expect(connection(page, 'MIDI in')).toHaveCount(0)
  await activity(page).getByRole('button', { name: /^\d+ (more|connections?) (is|are) switched off$/ }).click()
  expect(await currentPage(page)).toBe('Settings')
  await expect(connectionSwitch(page, 'MIDI')).toHaveAttribute('aria-checked', 'false')
})

test('OSC sent to the app reaches the log, beside what the cues did', async () => {
  const port = await oscPortOfItsOwn(page)
  await addCue(page, 'Wait')
  await go(page)
  await sendOsc(port, '/show/go', 1, 'walk-in')

  // What came in is history, and the log is the session's one history: the address, who sent
  // it and what it carried, under the name of the connection it came in on.
  await openActivity(page)
  const event = logAbout(page, 'Remote control').filter({ hasText: '/show/go' })
  await expect(event).toHaveCount(1)
  await expect(event).toContainText('127.0.0.1')
  await expect(event).toContainText('walk-in')
  // The cue that ran is in the same list.
  await expect(logAbout(page, /Wait/).first()).toBeVisible()
})

test('moving the OSC port rebinds the listener in place', async () => {
  // Somewhere nothing else in the run is listening, so this does not race the default. The
  // set-up reports the connection's own state, so the rebind is said on the sheet that asked
  // for it (`oscPortOfItsOwn` waits for exactly that) and on the row it was opened from.
  const port = await oscPortOfItsOwn(page)
  await openSettings(page)
  await expect(settingsRow(page, 'Remote control')).toContainText(`Remote control is on, listening on port ${port}`)

  await sendOsc(port, '/show/port-check')
  await openActivity(page)
  await expect(connection(page, 'Remote control (OSC)').locator('small')).toHaveText(`Listening on port ${port}.`)
  await expect(logAbout(page, 'Remote control').filter({ hasText: '/show/port-check' })).toHaveCount(1)
})

test('switching MIDI on starts the connection and reports what it found', async () => {
  await openSettings(page)
  const midi = connectionSwitch(page, 'MIDI')
  await expect(midi).toHaveAttribute('aria-checked', 'false')
  await midi.click()
  // Switching it on opens its set-up, which is where the port to listen on is chosen, and the
  // first line there is how the connection stands.
  const setup = sheet(page, 'MIDI')
  await expect(setup).toBeVisible()
  await expect(setup.locator('.rd-st-standing')).toHaveAttribute('data-level', /^(ok|look|broken)$/)
  await closeSheet(setup)
  await expect(midi).toHaveAttribute('aria-checked', 'true')

  // A test machine with no MIDI inputs has a connection that says so rather than one that
  // pretends to listen; a machine that has them reports listening. Either way it is no longer
  // off, which is what the switch asked for, and the row it is on says which.
  await expect(settingsRow(page, /^MIDI is /)).toContainText('MIDI is on')

  await openActivity(page)
  await upOrSaysWhy(connection(page, 'MIDI in'), 'MIDI in')
})

test('a port another program holds is reported instead of swallowed', async () => {
  // Hold the port the way another app on the machine would: without SO_REUSEADDR, so the
  // app's bind is the one that fails.
  const squatter = createSocket('udp4')
  const port = 48000 + Math.floor(Math.random() * 5000)
  await new Promise<void>(resolve => squatter.bind(port, '0.0.0.0', resolve))

  try {
    const remote = await openSetup(page, 'Remote control')
    await typeWord(remote.locator('.rd-row').filter({ hasText: 'Other gear sends OSC to' }).locator('.rd-tok').last(), port)
    const standing = remote.locator('.rd-st-standing')
    await expect(standing).toHaveAttribute('data-level', 'look')
    await expect(standing).toContainText(`Port ${port} is in use by another program`)
    await closeSheet(remote)

    // A port that is refused is the connection's status, said where the connections are and
    // once in the log, and not an alarm: another show holding a port is not the stage going
    // wrong, and several shows started on one machine at once must not each raise one.
    await openActivity(page)
    const osc = connection(page, 'Remote control (OSC)')
    await expect(osc).toContainText('Remote control (OSC) is having trouble.')
    await expect(osc).toContainText(`Port ${port} is in use by another program`)
    // (The move itself is noted, "port changed: 53000 → …", which is not the refusal.)
    const alarms = activity(page).locator('.rd-row').filter({ has: page.getByTitle('Dismiss') })
    await expect(alarms.filter({ hasText: /in use|EADDRINUSE|EACCES/ })).toHaveCount(0)
    await expect(logLine(page, new RegExp(`port ${port} is in use .*\\((EADDRINUSE|EACCES)\\)`))).toHaveCount(1)
    await expect(notice(page)).toHaveCount(0)
  } finally {
    squatter.close()
  }
})

test('switching the network watch on starts it and reports what it found', async () => {
  await openSettings(page)
  const watch = connectionSwitch(page, 'Network watch')
  await expect(watch).toHaveAttribute('aria-checked', 'false')
  await watch.click()
  await expect(watch).toHaveAttribute('aria-checked', 'true')

  // A runner with no mDNS responder and a runner with one both end up somewhere useful:
  // browsing, or saying why it cannot. Off is the only wrong answer.
  await openActivity(page)
  await upOrSaysWhy(connection(page, 'Network watch'), 'Network watch')
})

test('connections coming and going are said where they stand, and are not lines of the log', async () => {
  // A port of its own: 53000 is refused where another app in the run holds it, and a refusal
  // is written down once. Moving the port is a connection going and coming.
  const port = await oscPortOfItsOwn(page)
  await openActivity(page)
  await expect(connection(page, 'Remote control (OSC)').locator('small')).toHaveText(`Listening on port ${port}.`)

  // Something arrives, so the log is known to be showing what comes in from outside; the
  // listener that stopped and started to hear it is not in it.
  await sendOsc(port, '/show/heard')
  await expect(logAbout(page, 'Remote control').filter({ hasText: '/show/heard' })).toHaveCount(1)
  await expect(logLines(page).filter({ hasText: /(OSC input|Remote control) (stopped|starting|running)|listening on port|binding / })).toHaveCount(0)
})

test('a cancelled quit leaves the show’s connections listening', async () => {
  const port = await oscPortOfItsOwn(page)

  // Something to lose, so the quit has to ask before it goes: the prompt is the OS's own, and
  // the answer here is Cancel.
  await addCue(page, 'Wait')
  await expect(unsavedDot(page)).toBeVisible()
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 2, checkboxChecked: false })) as typeof dialog.showMessageBox
  })

  // File → Exit is `app.quit()`: `before-quit` fires, then the window is asked to close, and
  // the operator's Cancel aborts the quit from there.
  await app.evaluate(({ app }) => app.quit())
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length))
    .toBe(1)

  // The listener is really bound and really heard: a datagram sent now reaches the log, which
  // it cannot do if the cancelled quit took the show's connections with it.
  await sendOsc(port, '/show/after-cancel')
  await openActivity(page)
  await expect(logAbout(page, 'Remote control').filter({ hasText: '/show/after-cancel' })).toHaveCount(1)
  await expect(connection(page, 'Remote control (OSC)').locator('small')).toHaveText(`Listening on port ${port}.`)
})

/**
 * What a quit's answer left behind: the platform's own outcome, and the only one.
 *
 * These are not two ways of saying "closed". Off darwin the last window closed *is* the
 * quit running — `window-all-closed` calls `app.quit()` — so the process goes. On macOS the
 * guard at `window-all-closed` keeps the application running with no window: a quit the
 * unsaved-changes prompt interrupts closes the window and is never resumed, which is that
 * platform's convention and a decision recorded at the guard, not a defect. An oracle that
 * accepted either arm as one outcome could not tell a quit that worked from one that was
 * never resumed, and it was exactly that ambiguity the divergence hid behind.
 */
interface QuitOutcome {
  /** The process is gone. */
  exited: boolean
  /** How many windows main still reported, or null before it could be asked. */
  windows: number | null
}

/** The window list's own poll interval, and the settle that follows it on macOS. */
const QUIT_POLL_MS = 100
/**
 * How long the macOS arm keeps watching the process once the window has gone. There the
 * application staying up *is* the outcome, and a value read a millisecond after the window
 * closed cannot tell that from a quit that resumes a beat later: a resumed quit exits inside
 * this window, and the watch is what catches it.
 */
const QUIT_SETTLE_MS = 2000

/**
 * The quit's outcome, watched from before the quit is asked for and read from main, which is
 * the only place it can be read: `app.evaluate` cannot be called once the process is going.
 * The watch ends when this platform's own outcome has arrived — the process going, or, on
 * macOS, the window list emptying and then staying that way past `QUIT_SETTLE_MS` — and
 * reports the last thing it saw at the deadline, because a window that never closes is a
 * failed close rather than a test that hangs.
 */
async function whenWindowClosed(): Promise<QuitOutcome> {
  const proc = app.process()
  const gone = (): boolean => proc.exitCode !== null || proc.signalCode !== null
  const deadline = Date.now() + 15_000
  let windows: number | null = null
  // When the settle ends, taken from the first reading of an empty window list: until then
  // the platform's outcome is still undecided on macOS.
  let settledAt: number | null = null
  for (;;) {
    // Checked on every turn, the settle's included: a process that goes inside it is a
    // failure there, and the outcome the lane asserts on carries it.
    if (gone()) return { exited: true, windows }
    try {
      windows = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
    } catch {
      // The app is on its way out: the exit flags above are the answer, read on the next
      // turn of this loop.
    }
    // Off darwin the empty window list is the beginning of the quit rather than its end: the
    // process going is the outcome, so the loop keeps to the exit flags above.
    if (windows === 0 && process.platform === 'darwin') {
      // On macOS it is the other way round. The window going is what a quit looks like there,
      // and what the lane has to rule out is the quit being resumed behind it — so the
      // process is watched until the settle is out, and only then is staying up the answer.
      // The settle is the loop's own bound here, so the deadline below cannot cut it short.
      settledAt ??= Date.now() + QUIT_SETTLE_MS
      if (Date.now() >= settledAt) return { exited: false, windows }
    } else if (Date.now() > deadline) {
      return { exited: gone(), windows }
    }
    const { promise: tick, resolve: tock } = Promise.withResolvers<void>()
    setTimeout(tock, QUIT_POLL_MS)
    await tick
  }
}

/**
 * The platform's own outcome, held to as that outcome rather than as either arm of it: off
 * darwin the process exits, and on darwin no window remains while the application runs on.
 */
function expectQuitOutcome(outcome: QuitOutcome, what: string): void {
  if (process.platform === 'darwin') {
    // First, because it decides whether the window count means anything: an application that
    // quit cannot be asked what it has open, and on macOS quitting here is the failure. The
    // flag is read after the settle the watch applies, so a quit resumed behind the closed
    // window — the divergence this platform's convention is recorded against — fails here.
    expect(outcome.exited, `${what}: the application must still be running on macOS`).toBe(false)
    expect(outcome.windows, `${what}: no window may be left open`).toBe(0)
    return
  }
  expect(outcome.exited, `${what}: the process did not exit`).toBe(true)
}

/** A show on disk, opened the way an operator opens one: from the File menu's recent list. */
async function openSavedShow(dir: string, name: string): Promise<string> {
  const file = path.join(dir, `${name}.cuerunner`)
  fs.writeFileSync(file, `${JSON.stringify({
    version: 1,
    id: 'w-quit',
    name,
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    cues: []
  }, null, 2)}\n`)
  await openFromRecent(page, userDataDir, file)
  await expect(showName(page)).toContainText(name)
  return file
}

test('a quit answered Don’t Save closes the window and leaves the file alone', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-quit-discard-'))
  try {
    const file = await openSavedShow(dir, 'Unsaved Show')
    const onDisk = fs.readFileSync(file, 'utf-8')

    // An edit, so the close has something to ask about, and the answer is Don't Save.
    await addCue(page, 'Wait')
    await expect(unsavedDot(page)).toBeVisible()
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as typeof dialog.showMessageBox
    })

    const closed = whenWindowClosed()
    await app.evaluate(({ app }) => app.quit())

    // The close is allowed through the pair's accept path (`app:confirm-close`), which is
    // what actually takes the window down; the answer was not Cancel, so nothing may wait.
    // What the quit then leaves is this platform's own outcome, not either arm of it.
    expectQuitOutcome(await closed, 'the window did not close when the close was answered')
    // And discarding the session is not writing it.
    expect(fs.readFileSync(file, 'utf-8')).toBe(onDisk)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('a quit answered Save writes the show through the dialog and then closes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-quit-save-'))
  try {
    // A session nobody has saved yet, so the Save the operator answers with has to ask
    // where to put the show: the dialog is stubbed to answer with a file in this test's
    // own directory, which is where the app then writes it.
    await addCue(page, 'Wait')
    await expect(unsavedDot(page)).toBeVisible()

    const file = path.join(dir, 'Quitting Show.cuerunner')
    await app.evaluate(({ dialog }, target) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath: target })) as typeof dialog.showSaveDialog
      dialog.showMessageBox = (async () => ({ response: 0, checkboxChecked: false })) as typeof dialog.showMessageBox
    }, file)

    const closed = whenWindowClosed()
    await app.evaluate(({ app }) => app.quit())
    expectQuitOutcome(await closed, 'the window did not close after the save was answered')

    // The show was really written before the window went: the cue the operator added is in
    // the file, which is what the close prompt's Save promised.
    const saved = JSON.parse(fs.readFileSync(file, 'utf-8')) as { name: string; cues: Array<{ type: string }> }
    // And it is the show the operator named in the dialog: a session nobody had named
    // takes its file's name on the save that first puts it in one.
    expect(saved.name).toBe('Quitting Show')
    expect(saved.cues.map(cue => cue.type)).toEqual(['wait'])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
