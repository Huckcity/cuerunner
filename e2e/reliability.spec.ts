// Failure surfaces: a crashed renderer comes back with an explanation, and errors the
// operator cannot see in a packaged build reach the log on the Activity page.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { closeApp, launchApp, readRecovered } from './helpers'
import { addCue, expectRunning, go, goToPage, logLine, openActivity, pressAt, stopEverything } from './window'

let app: ElectronApplication
let page: Page
let userDataDir: string

test.beforeEach(async () => {
  ;({ app, page, userDataDir } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

test('recovers from a renderer crash with an explanation', async () => {
  // Recovery plus a React boot is quick alone, but the suite runs eight Electron
  // instances at once, so this test waits rather than assumes.
  test.setTimeout(90_000)

  // Everything the main process says about the crash, so a failure here is readable
  // rather than a bare timeout.
  const mainLog: string[] = []
  app.process().stdout?.on('data', chunk => mainLog.push(String(chunk)))
  app.process().stderr?.on('data', chunk => mainLog.push(String(chunk)))

  // Unsaved work, written where the autosave leaves it. The session that is about to die
  // has already booted, so this is its snapshot as the next window will find it — and the
  // window has to explain the crash without telling the operator this is gone.
  fs.writeFileSync(
    path.join(userDataDir, 'recovery.cuerunner'),
    JSON.stringify({
      savedAt: Date.now(),
      sourcePath: null,
      selectedCueId: 'c1',
      workspace: {
        version: 1,
        id: 'w1',
        name: 'Crashed Show',
        createdAt: '2026-01-01T00:00:00.000Z',
        audioSettings: { outputDeviceId: 'default' },
        midiSettings: { outputPortName: '' },
        cues: [{
          id: 'c1', number: '1', name: 'Where I Was', type: 'wait', colorLabel: 'none',
          parentId: null, preWait: 0, postWait: 0, timelineOffset: 0, duration: 1000,
          advance: 'none', isArmed: true, notes: ''
        }]
      }
    })
  )

  // A real crash: the renderer process is killed outright. Electron's
  // forcefullyCrashRenderer() goes through Chromium's hung-process path instead, which
  // on a GPU-less runner leaves the window with no renderer and nothing reloading it.
  const rendererPid = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.getOSProcessId())
  process.kill(rendererPid, 'SIGKILL')

  // Playwright's page handle stays marked as crashed after the renderer is replaced, so the
  // recovered window is inspected through its own webContents instead (`readRecovered`).
  try {
    // A crash, a reload and a React boot on a shared runner: generous on purpose, and
    // the failure path below says what was happening if it still runs out.
    //
    // The window must be served by a renderer that is not the one just killed. SIGKILL lands
    // when the OS gets to it, and until Chromium notices, the dying renderer still answers
    // with its window and no note: on a loaded Mac runner that read passed the poll and
    // failed the note's check below, attempt and retry alike (#2's repeat runs).
    await expect.poll(
      async () => {
        const pid = await app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0]?.webContents.getOSProcessId() ?? 0).catch(() => 0)
        if (pid === 0 || pid === rendererPid) return false
        return readRecovered(app, "!!document.querySelector('.rd .rd-desk')")
      },
      { timeout: 60_000 }
    ).toBe(true)
  } catch (error) {
    const state = await app.evaluate(({ BrowserWindow }) => {
      const wc = BrowserWindow.getAllWindows()[0]?.webContents
      if (!wc) return 'no window'
      return `crashed=${wc.isCrashed()} destroyed=${wc.isDestroyed()} loading=${wc.isLoading()} url=${wc.getURL()} pid=${wc.getOSProcessId()}`
    }).catch(e => `window state unavailable: ${String(e)}`)
    // Linux names what became of the killed process: gone, a zombie nobody reaped, or alive.
    const killed = process.platform !== 'linux' ? '' : (() => {
      try {
        return fs.readFileSync(`/proc/${rendererPid}/status`, 'utf8').split('\n').filter(line => /^(State|PPid)/.test(line)).join(', ')
      } catch {
        return 'gone'
      }
    })()
    throw new Error(`${String(error)}\nkilled renderer pid=${rendererPid} ${killed}\nwindow: ${state}\nmain process said:\n${mainLog.join('')}`)
  }

  /** What a notice of this kind says, in the window main started again; null while there is none. */
  const noteSays = (kind: string): Promise<unknown> =>
    readRecovered(app, `document.querySelector('.rd-nt-card[data-note="${kind}"]')?.textContent ?? null`)
  /** Presses a button of the notice that is up, by its words. */
  const pressOnNote = (label: string): Promise<unknown> =>
    readRecovered(app, `(() => {
      const button = [...document.querySelectorAll('.rd-nt-card button')].find(each => each.textContent === ${JSON.stringify(label)})
      button?.click()
      return button !== undefined
    })()`)

  // One note at a time, the decision first: the work the autosave caught is offered back with
  // the cue the session was standing on, rather than being written off, and the note says
  // there is another behind it. Both are the reloaded window's own: it asks main as it boots.
  await expect.poll(() => noteSays('recovery'), { timeout: 30_000 }).toContain('Unsaved work on “Crashed Show” was kept')
  const kept = await noteSays('recovery')
  expect(kept).toContain('It was standing on 1 Where I Was')
  expect(kept).toContain('1 more after this')

  // The interface answers input again, not just renders: the work is brought back, and the
  // show stands where the session did.
  expect(await pressOnNote('Bring it back')).toBe(true)
  await expect.poll(
    () => readRecovered(app, "document.querySelector('[data-press][data-sel=\"true\"] .rd-title')?.textContent ?? null"),
    { timeout: 10_000 }
  ).toBe('Where I Was')
  await expect.poll(() => readRecovered(app, "document.querySelector('.rd-showname')?.textContent ?? null")).toContain('Crashed Show')

  // With the decision answered, the crash is explained, and agrees with what was just done:
  // the show was closed, and the file on disk was not touched.
  await expect.poll(() => noteSays('crash'), { timeout: 10_000 }).toContain('window stopped at')
  const crash = await noteSays('crash')
  expect(crash).toContain('and started again')
  expect(crash).toContain('The saved file is untouched')
  // Which reason Electron reports depends on the platform ('killed' on macOS, 'crashed'
  // on Linux), so the contract is that the note says why, not which word it picks.
  expect(crash).toMatch(/\((crashed|killed|oom|launch-failed|integrity-failure)\)/)

  // And it is put away like any other note.
  expect(await pressOnNote('OK')).toBe(true)
  await expect.poll(() => readRecovered(app, "document.querySelectorAll('.rd-nt-card').length")).toBe(0)
})

test('an unhandled rejection in the renderer reaches the log', async () => {
  await page.evaluate(() => { void Promise.reject(new Error('e2e unhandled rejection')) })

  await openActivity(page)
  await expect(logLine(page, 'Unhandled rejection: e2e unhandled rejection')).toHaveAttribute('data-problem', 'true')
})

test('a main-process exception reaches the log and leaves the app running', async () => {
  await app.evaluate(() => {
    setTimeout(() => { throw new Error('e2e main boom') }, 0)
  })

  await openActivity(page)
  await expect(logLine(page, 'e2e main boom')).toBeVisible()

  // Still usable: a cue is added, and the transport answers a GO.
  await goToPage(page, 'Order')
  await addCue(page, 'Wait')
  await go(page)
  await expectRunning(pressAt(page, 0))
  await stopEverything(page)
})
