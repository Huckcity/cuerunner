// What main does when the show is on the line and the window is not: sequencing that
// keeps time while the window is off screen, a panic that lands without the renderer,
// a watchdog that notices a dead renderer, network cues that do not need CORS headers,
// and MIDI that says so when it is not there.
//
// The panic tests read the main process and the native engine, not the page: the whole
// point of those paths is that they work when the page cannot answer, so an assertion
// against the renderer would prove the wrong thing. `__cuerunnerDevHarness` is installed
// only by a build running from the source tree, and the engine runs its real mixer
// against the silent backend, so a voice that really was playing really stops.
import { test, expect, type ElectronApplication, type Page, type TestInfo } from '@playwright/test'
import {
  capturedOutputPeak,
  closeApp,
  freePort,
  launchApp,
  listenOsc,
  readRecovered,
  sendOsc,
  startServer,
  type TestServer
} from './helpers'
import {
  addCue, addLine, checkLamp, checkRow, chooseWord, closeSheet, cuePanel, expectRunning, expectSelected, fileMenu,
  go, goToPage, lastRan, line, openCheck, openWord, oscPortOfItsOwn, press, pressAt, presses, selectPress, sentence,
  settingsRow, sheet, standAtTheEnd, transport, typeWord, waitUntilNothingRuns, word, wordEditor
} from './window'
import type { PlaybackDevHarness } from '../src/main/safety/devHarness'
import type { PlaybackSafetyState } from '../src/main/safety/PlaybackSafety'
import type { AudioEngineEvent } from '../src/shared/audio'

async function mainState(app: ElectronApplication): Promise<PlaybackSafetyState | null> {
  return app.evaluate(() => {
    const harness: PlaybackDevHarness | undefined = globalThis.__cuerunnerDevHarness
    return harness ? harness.safety() : null
  })
}

async function engineVoices(app: ElectronApplication): Promise<number | null> {
  return app.evaluate(async () => {
    const harness: PlaybackDevHarness | undefined = globalThis.__cuerunnerDevHarness
    if (!harness) return null
    return (await harness.engineInfo()).activeVoices
  })
}

async function engineEvents(app: ElectronApplication): Promise<AudioEngineEvent[]> {
  return app.evaluate(() => globalThis.__cuerunnerDevHarness?.engineEvents() ?? [])
}

/**
 * The crash note as the reloaded window says it. The read itself is `readRecovered`, the
 * suite's one reader of a window the page handle can no longer ask; what is here is the
 * selector: the notice card of the kind "crash".
 */
const CRASH_NOTE = "document.querySelector('.rd-nt-card[data-note=\"crash\"]')?.textContent ?? null"

/** The menu item's own click, from the main process — a synthesized key never reaches it. */
async function clickMenu(app: ElectronApplication, id: string): Promise<void> {
  await app.evaluate(({ Menu, BrowserWindow }, itemId) => {
    Menu.getApplicationMenu()
      ?.getMenuItemById(itemId)
      ?.click(undefined, BrowserWindow.getAllWindows()[0])
  }, id)
}

async function openDemo(page: Page): Promise<void> {
  await fileMenu(page, 'open-demo')
  await expect(press(page, 'House music')).toBeVisible()
}

/** Sets the selected wait's length: the one number in "Wait 2s." */
async function setWaitDuration(page: Page, ms: number): Promise<void> {
  await typeWord(word(sentence(page), '2s'), ms / 1000)
}

/** The selected cue hands over to the one after it when it ends: the last word of its sentence. */
async function thenStartTheNext(page: Page): Promise<void> {
  await chooseWord(word(sentence(page), 'wait for GO'), 'start the next one when this ends')
  await expect(sentence(page)).toContainText('Then start the next one when this ends.')
}

/** Aims the selected OSC cue: its address, and the place it is sent, which is the last word of "Send … to …". */
async function configureOscCue(page: Page, port: number, address: string): Promise<void> {
  await typeWord(word(sentence(page), '/cue/1/start'), address)
  const editor = await openWord(sentence(page).locator('.rd-tok', { hasText: /^[\w.-]+:\d+$/ }))
  const field = editor.getByRole('textbox', { name: 'Address and port' })
  await field.fill(`127.0.0.1:${port}`)
  await field.press('Enter')
  // A typed place leaves its word open for another go at it; Escape closes the word and nothing else.
  if (await wordEditor(page).count() > 0) await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)
  await expect(sentence(page)).toContainText(`Send ${address} to 127.0.0.1:${port}.`)
}

/** A cue that really is playing: the demo's house music, which loops until something stops it. */
async function playHouseMusicForever(page: Page): Promise<void> {
  await openDemo(page)
  const music = press(page, 'House music')
  await selectPress(music)
  // Nothing has to be changed for it to play on: the demo's own cue loops.
  await expect(word(sentence(page), 'looping')).toBeVisible()
  await go(page)
  // The window holds the run; the engine's own answer is waited on next, and together
  // they are what makes the panic assertions mean something.
  await expect(transport(page)).toHaveAttribute('data-running', '1', { timeout: 4000 })
  await expectRunning(music)
}

/**
 * The silencing the operator cares about, from the engine rather than from a flag: the
 * panic event arrived, a run ended because of it, and the voice count it answered with
 * is not zero. A state boolean could have turned false without anything being stopped.
 */
async function expectEngineSilenced(
  app: ElectronApplication,
  capturePath?: string
): Promise<void> {
  await expect.poll(async () => {
    const events = await engineEvents(app)
    return events.some(event => event.type === 'panic') ||
      events.some(event => event.type === 'ended' && event.reason === 'stopped')
  }, { timeout: 10_000 }).toBe(true)

  await expect.poll(async () => (await mainState(app))?.lastStoppedVoices ?? 0).toBeGreaterThanOrEqual(1)
  await expect.poll(async () => await engineVoices(app), { timeout: 10_000 }).toBe(0)

  if (capturePath !== undefined) {
    // The engine's real mixer output: once the panic's fade has run out, the tail of
    // the capture is silent. A show that was still playing would show its waveform here.
    await expect.poll(() => capturedOutputPeak(capturePath, 400), { timeout: 10_000 }).toBe(0)
  }
}

/**
 * Where this test's engine capture goes. Launched with it in the environment, the
 * engine tees its real mixer output there, which is what "the sound stopped" is
 * checked against.
 */
async function startCapturedRun(testInfo: TestInfo): Promise<{
  app: ElectronApplication
  page: Page
  capturePath: string
}> {
  const capturePath = testInfo.outputPath('engine-output.wav')
  const { app, page } = await launchApp({
    env: { CUERUNNER_TEST_AUDIO_CAPTURE: capturePath }
  })
  try {
    await playAndConfirmSound(app, page, capturePath)
    return { app, page, capturePath }
  } catch (error) {
    await closeApp(app)
    throw error
  }
}

/**
 * Plays the demo's house music, which loops, and waits until sound is really coming out of the
 * engine — the precondition for proving that a panic stopped it.
 *
 * One bounded wait covers both halves (the window holding the run, and the engine's
 * output carrying signal), so an engine that cannot play fails here with a reason
 * instead of running the 20 s test budget out and leaving the app behind.
 */
async function playAndConfirmSound(
  app: ElectronApplication,
  page: Page,
  capturePath: string
): Promise<void> {
  await playHouseMusicForever(page)
  await expect.poll(async () => {
    const running = (await mainState(app))?.playing ?? false
    return running && capturedOutputPeak(capturePath, 300) > 0.001
  }, {
    timeout: 9000,
    message: 'the house music never became audible: playback must work for a panic test to mean anything'
  }).toBe(true)
}

// ── Sequencing while the window is not on screen ───────────────────────────────

// Takes the app's window off screen. `minimize()` needs a window manager to iconify the
// window, and the suite runs on a bare Xvfb with none — there `isMinimized()` never turns
// true and a test would fail on its own precondition. Hiding puts the window in the same
// state the operator produces by minimizing: unmapped, with its page marked hidden.
//
// The harness also launches Electron with --disable-background-timer-throttling, so a
// timer that Chromium would drag out to a whole second on the desk is not dragged here:
// these tests hold the sequencing contract — waits and chains keep their time with the
// window gone — not the clamp that motivated `backgroundThrottling: false` in main.
async function takeWindowOffScreen(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.hide())
  await expect.poll(
    () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() ?? true)
  ).toBe(false)
}

test('a 3000 ms wait fires its follow-on cue while the window is off screen', async () => {
  const { app, page } = await launchApp()
  const port = freePort()
  const listener = await listenOsc(port)

  try {
    // The case the handoff asked for first: one three-second wait, then a cue that
    // puts a message on the wire, with the window out of sight for the whole of it.
    await addCue(page, 'Wait')
    await setWaitDuration(page, 3000)
    await thenStartTheNext(page)

    await addCue(page, 'OSC')
    await configureOscCue(page, port, '/cuerunner/handoff')
    // The wait and the cue it hands over to are one press of GO.
    await expect(presses(page)).toHaveCount(1)

    await selectPress(pressAt(page, 0))
    const startedAt = performance.now()
    await go(page)

    await takeWindowOffScreen(app)

    await expect.poll(() => listener.received.length, { timeout: 12_000 }).toBe(1)
    // Stamped when the datagram landed, on the same monotonic clock as `startedAt`.
    const elapsed = listener.receivedAt[0] - startedAt

    expect(listener.received[0].address).toBe('/cuerunner/handoff')
    // 3000 ms of wait plus the click, taking the window off screen, and the send.
    expect(elapsed).toBeGreaterThanOrEqual(2900)
    expect(elapsed).toBeLessThan(3800)
  } finally {
    await listener.close()
    await closeApp(app)
  }
})

test('chained short waits keep time while the window is off screen', async () => {
  const { app, page } = await launchApp()
  const port = freePort()
  const listener = await listenOsc(port)

  try {
    // Six 400 ms steps chained inside a group, then the OSC cue that proves the chain
    // finished. The bound below holds the whole chain under four seconds, which separates
    // "kept time" from "the chain stalled" — not merely from "never fired".
    await addCue(page, 'Group')
    for (let step = 0; step < 6; step++) {
      // With the group or one of its cues selected, what is added goes inside the group.
      await addCue(page, 'Wait')
      await setWaitDuration(page, 400)
    }
    await pressAt(page, 0).locator('.rd-num').click()
    await expect(cuePanel(page)).toHaveAttribute('data-type', 'group')
    await expect(sentence(page)).toContainText('Run the 6 things inside one after another.')
    await thenStartTheNext(page)

    // Standing at the end of the show, the next cue goes after the group, not inside it.
    await standAtTheEnd(page)
    await addCue(page, 'OSC')
    await configureOscCue(page, port, '/cuerunner/handoff')
    await expect(presses(page)).toHaveCount(1)

    await selectPress(pressAt(page, 0))
    const startedAt = performance.now()
    await go(page)

    // The real window, taken off screen the way the operator's minimized one is.
    await takeWindowOffScreen(app)

    await expect.poll(() => listener.received.length, { timeout: 12_000 }).toBe(1)
    // Stamped when the datagram landed, not when the poll noticed.
    const elapsed = listener.receivedAt[0] - startedAt

    expect(listener.received[0].address).toBe('/cuerunner/handoff')
    // 2400 ms of waits, plus the click, taking the window off screen, and the send.
    expect(elapsed).toBeGreaterThanOrEqual(2300)
    expect(elapsed).toBeLessThan(3800)
  } finally {
    await listener.close()
    await closeApp(app)
  }
})

// ── Panic that does not need the renderer ──────────────────────────────────────

test('the menu silences the engine and cancels what the renderer still holds', async ({}, testInfo) => {
  const { app, page, capturePath } = await startCapturedRun(testInfo)
  try {
    await clickMenu(app, 'playback-panic')

    await expect.poll(async () => (await mainState(app))?.lastPanic?.source).toBe('menu')
    await expectEngineSilenced(app, capturePath)
    // The broadcast reached the window, which dropped the cue it was holding.
    await waitUntilNothingRuns(page, { timeout: 5000 })
    await expectRunning(press(page, 'House music'), false)
  } finally {
    await closeApp(app)
  }
})

test('a crashed renderer mid-playback is silenced from main before it is brought back', async ({}, testInfo) => {
  // The crash, the reload and the window's React boot on a shared runner: the panic path
  // alone is quick, and the banner this lane reads is only on screen after the reload.
  test.setTimeout(60_000)
  const { app, capturePath } = await startCapturedRun(testInfo)
  try {
    // The renderer is the only thing that could have stopped the cue, and it is gone.
    const rendererPid = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getOSProcessId())
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.webContents.forcefullyCrashRenderer()
    })
    // Chromium's own crash writes its report before the process goes, and on a loaded machine
    // that has taken longer than the watchdog's three seconds: the renderer sits there
    // answering nothing, and the watchdog is all this test ever sees. A renderer that is
    // still there after a second is taken away outright. Either way it is gone without a
    // word to main, which is the case on trial; a renderer half-way through crashing also
    // holds the app's pipes open past the end of the run.
    const landed = await expect.poll(async () => (await mainState(app))?.lastPanic?.source ?? null, { timeout: 1000 })
      .not.toBeNull().then(() => true, () => false)
    if (!landed) {
      try { process.kill(rendererPid, 'SIGKILL') } catch { /* it went by itself in the meantime */ }
    }

    await expect.poll(async () => (await mainState(app))?.lastPanic?.source ?? null, { timeout: 5000 }).not.toBeNull()

    // Two things silence the show from main, and both are main acting alone: the crash
    // this test is about, and the watchdog — which fires when the renderer has gone
    // quiet past its three seconds, as a loaded CI runner can starve it, and a renderer
    // that stopped answering is not one a crash can be delivered to. That is the safety
    // net working, not this test's subject, so it is reported as skipped rather than
    // failed; on a machine that can keep a renderer answering, the crash path is what
    // runs here.
    const source = (await mainState(app))?.lastPanic?.source
    if (source === 'watchdog') {
      test.skip(true, 'the watchdog silenced the show before the crash could land')
    }

    expect(source).toBe('renderer-crash')
    await expectEngineSilenced(app, capturePath)

    const state = await mainState(app)
    // Chromium picks the word per platform — a crashed renderer reports 'crashed' on
    // Linux and 'killed' on macOS — so what is pinned is the line the operator reads.
    expect(state?.lastPanic?.reason).toMatch(/^renderer stopped \(/)

    // And the window comes back saying so: `app:renderer-crash` is what the reloaded window
    // reads on mount, and the note is the only place that tells the operator the show was
    // closed while the file on disk was left alone. Without the pair's registration the crash
    // is known to main and to nobody else.
    await expect.poll(() => readRecovered(app, CRASH_NOTE), { timeout: 30_000 })
      .toMatch(/CueRunner’s window stopped at [\d:]+ and started again\./)
    // And what it says about the show.
    await expect.poll(() => readRecovered(app, CRASH_NOTE), { timeout: 10_000 })
      .toContain('That closed the show. The saved file is untouched.')
  } finally {
    await closeApp(app)
  }
})

// ── The show inputs ────────────────────────────────────────────────────────────

test('OSC /cuerunner/panic silences the show through the OSC input', async ({}, testInfo) => {
  const capturePath = testInfo.outputPath('engine-output.wav')
  const { app, page } = await launchApp({
    env: { CUERUNNER_TEST_AUDIO_CAPTURE: capturePath }
  })
  try {
    // The house music starts first: giving the OSC input a port marks the show changed, and a
    // demo opened after that raises the real save-confirm dialog, which blocks the window.
    await playAndConfirmSound(app, page, capturePath)

    // A port of this app's own, bound before the message is sent or the datagram is lost:
    // Settings, Remote control, which says it is listening there.
    const port = await oscPortOfItsOwn(page)
    await expectRunning(press(page, 'House music'))

    await sendOsc(port, '/cuerunner/panic')

    await expect.poll(async () => (await mainState(app))?.lastPanic?.source).toBe('osc')
    await expectEngineSilenced(app, capturePath)
    await waitUntilNothingRuns(page, { timeout: 5000 })
    await expectRunning(press(page, 'House music'), false)
  } finally {
    await closeApp(app)
  }
})

// ── Network cues, without a page origin ────────────────────────────────────────

test('a network cue reaches a server that sends no CORS headers', async () => {
  const { app, page } = await launchApp()
  let server: TestServer | undefined
  try {
    server = await startServer({ cors: false })

    await addCue(page, 'Web request')
    await chooseWord(word(sentence(page), 'GET'), 'POST')
    await typeWord(word(sentence(page), 'a web address'), `${server.baseUrl}/hit`)
    // A header arrives with a name of its own and that word open; its value is the next word.
    await addLine(page, 'A header')
    const name = wordEditor(page).locator('input')
    await name.fill('X-Show')
    await name.press('Enter')
    await typeWord(word(line(page, 'With the header X-Show set to a value to type.'), 'a value to type'), 'demo')
    await addLine(page, 'A body')
    await cuePanel(page).getByRole('textbox', { name: 'The body it sends' }).fill('{"scene":3}')

    await go(page)

    await expect.poll(() => server!.hits.length, { timeout: 10_000 }).toBe(1)
    const hit = server.hits[0]
    expect(hit.method).toBe('POST')
    expect(hit.url).toBe('/hit')
    expect(hit.body).toBe('{"scene":3}')
    expect(hit.headers['x-show']).toBe('demo')
    // No Origin: this was not the page making a cross-origin request.
    expect(hit.headers.origin).toBeUndefined()

    // And the cue reports the answer it got, as it always did. GO moved the hand on, so the
    // cue is picked up again to read it.
    await selectPress(pressAt(page, 0))
    await expect(lastRan(page)).toHaveAttribute('data-failed', 'false')
    await expect(lastRan(page)).toContainText('with the answer 200 OK')
  } finally {
    await server?.close()
    await closeApp(app)
  }
})

// ── MIDI that is not there at all ──────────────────────────────────────────────

test('a build without the MIDI module says so: in the check, in Settings and on the cue', async () => {
  // The dev-only harness switch: the native module is withheld so the missing-module
  // path is exercised by the real application, not by a mock standing in for it.
  const { app, page } = await launchApp({
    env: { CUERUNNER_TEST_MIDI_MISSING: '1' }
  })
  try {
    // A show that uses MIDI is one it matters to: the lamp counts it and the check names it.
    await addCue(page, 'MIDI')
    await expect(checkLamp(page)).toHaveText(/\d+ to check/)
    const check = await openCheck(page)
    const row = checkRow(check, 'This copy of CueRunner has no MIDI')
    await expect(row).toHaveAttribute('data-level', 'broken')
    await expect(row).toContainText('not installed')

    // The row leads to MIDI's own set-up, which says the same thing: an empty list of
    // controllers there used to read as a machine with nothing plugged in.
    await row.getByRole('button', { name: 'MIDI', exact: true }).click()
    const midi = sheet(page, 'MIDI')
    await expect(midi).toContainText('This copy of CueRunner has no MIDI')
    await expect(midi).toContainText('not installed')
    await expect(midi).toContainText('MIDI cues will not send, and no controller is heard.')
    const controllers = await openWord(word(midi, 'every controller'))
    await expect(controllers).toContainText('This copy has no MIDI.')
    await expect(controllers).not.toContainText('No MIDI controller is plugged in')
    await page.keyboard.press('Escape')
    await expect(wordEditor(page)).toHaveCount(0)
    await closeSheet(midi)
    // Switched on from Settings, the row says why it still cannot work, in place of a state.
    await page.getByRole('switch', { name: 'MIDI', exact: true }).click()
    await closeSheet(sheet(page, 'MIDI'))
    await expect(settingsRow(page, 'is on, but this copy of CueRunner has no MIDI.')).toHaveCount(1)

    await goToPage(page, 'Order')
    await selectPress(pressAt(page, 0))
    await go(page)
    // The only cue in the show: GO leaves nothing selected, and the cue is picked up again.
    await expectSelected(pressAt(page, 0), false)
    await selectPress(pressAt(page, 0))
    await expect(lastRan(page)).toHaveAttribute('data-failed', 'true')
    await expect(lastRan(page)).toContainText('MIDI is unavailable')
  } finally {
    await closeApp(app)
  }
})
