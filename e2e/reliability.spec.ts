// Failure surfaces: a crashed renderer comes back with an explanation, and errors the
// operator cannot see in a packaged build reach the session log.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { closeApp, launchApp, readRecovered } from './helpers'

// DIAG (#47, never merged): every non-Electron process holding a Mojo pipe, by handle64.
function holders(label: string): void {
  const exe = process.env.DIAG_HANDLE
  if (!exe) return
  let out = ''
  try { out = execFileSync(exe, ['-accepteula', '-nobanner', '-a', 'mojo'], { encoding: 'utf8', timeout: 120_000 }) } catch (e) { out = String(e) }
  const lines = out.split(/\r?\n/).filter(l => l.trim() !== '' && !/^electron\.exe/i.test(l.trim()))
  const engine = out.split(/\r?\n/).filter(l => /cuerunner-audio/i.test(l))
  console.log(`[diag] ${label}: ${engine.length} Mojo handles in cuerunner-audio; non-Electron holders:\n` + lines.slice(0, 40).join('\n'))
}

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
  // crash bar has to explain the crash without telling the operator this is gone.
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
  holders(`before kill (renderer ${rendererPid})`)
  process.kill(rendererPid, 'SIGKILL')

  // Playwright's page handle stays marked as crashed after the renderer is replaced, so the
  // recovered window is inspected through its own webContents instead (`readRecovered`).
  try {
    // A crash, a reload and a React boot on a shared runner: generous on purpose, and
    // the failure path below says what was happening if it still runs out.
    //
    // The window must be served by a renderer that is not the one just killed. SIGKILL lands
    // when the OS gets to it, and until Chromium notices, the dying renderer still answers
    // with its toolbar and no banner: on a loaded Mac runner that read passed the poll and
    // failed the banner check below, attempt and retry alike (#2's repeat runs).
    await expect.poll(
      async () => {
        const pid = await app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0]?.webContents.getOSProcessId() ?? 0).catch(() => 0)
        if (pid === 0 || pid === rendererPid) return false
        return readRecovered(app, "!!document.querySelector('.toolbar')")
      },
      { timeout: 60_000 }
    ).toBe(true)
  } catch (error) {
    holders(`after a missed kill (renderer ${rendererPid})`)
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

  // The banner is the reloaded renderer's own: it reads the crash from main as it boots.
  await expect.poll(
    () => readRecovered(app, "document.querySelector('[data-kind=\"crash\"]')?.textContent ?? null"),
    { timeout: 10_000 }
  ).toContain('The interface stopped unexpectedly')
  const banner = await readRecovered(app, "document.querySelector('[data-kind=\"crash\"]')?.textContent ?? null")
  expect(banner).toContain('The workspace file on disk is untouched')
  expect(banner).toContain('was reloaded')
  // Which reason Electron reports depends on the platform ('killed' on macOS, 'crashed'
  // on Linux), so the contract is that the banner says why, not which word it picks.
  expect(banner).toMatch(/\((crashed|killed|oom|launch-failed|integrity-failure)\)/)

  // And the two bars agree with each other: the crash is explained, and the work the
  // autosave caught is offered back with the cue the session was standing on, rather than
  // being written off by the banner above it.
  await expect.poll(
    () => readRecovered(app, "document.querySelector('[data-kind=\"recovery\"]')?.textContent ?? null"),
    { timeout: 30_000 }
  ).toContain('1 · Where I Was')

  // The interface answers input again, not just renders: the LOG toggle works.
  const logOpened = await app.evaluate(async ({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows()[0].webContents
    await wc.executeJavaScript("document.querySelector('.btn-log').click()")
    return wc.executeJavaScript("!!document.querySelector('.log-panel')")
  })
  expect(logOpened).toBe(true)
})

test('an unhandled rejection in the renderer reaches the session log', async () => {
  await page.evaluate(() => { void Promise.reject(new Error('e2e unhandled rejection')) })

  await page.locator('.btn-log').click()
  await expect(page.locator('.log-panel')).toContainText('Unhandled rejection: e2e unhandled rejection')
})

test('a main-process exception reaches the session log and leaves the app running', async () => {
  await app.evaluate(() => {
    setTimeout(() => { throw new Error('e2e main boom') }, 0)
  })

  await page.locator('.btn-log').click()
  await expect(page.locator('.log-panel')).toContainText('e2e main boom')

  // Still usable: the log toggles and the transport bar answers a GO.
  await page.locator('.btn-log').click()
  await expect(page.locator('.log-panel')).toHaveCount(0)
  await expect(page.locator('.btn-go')).toBeEnabled()
})
