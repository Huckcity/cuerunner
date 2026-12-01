/**
 * After a crash, the next launch opens its window on a Mac, with nothing in the way.
 *
 * macOS holds the launch that follows a crash on a modal alert, "The application quit
 * unexpectedly while it was reopening windows", which runs in main before any window exists.
 * An operator relaunching mid-show would get the alert instead of the show. On the hosted Mac
 * runners nobody clicks it, so every launch after an unrelated crash sat there with no window
 * until the run ended (#2; the hung app's sample put main in
 * `promptToIgnorePersistentStateWithCrashHistory:` → `-[NSAlert runModal]`). Main turns
 * AppKit's window restoration off (src/main/safety/windowRestore.ts), so there is nothing to
 * offer and no alert.
 *
 * This makes the crash history for real: main is crashed twice, moments after its window
 * opens, which is what the runners' own crashes looked like. Then the app must come back with
 * a window. Mac only, since the alert is AppKit's; elsewhere there is nothing to hold a launch.
 */
import { test, expect, type ElectronApplication } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'

test.skip(process.platform !== 'darwin', "the reopen-windows alert is AppKit's")

/** The development Electron's bundle id: its defaults domain, where main's setting lives. */
async function bundleId(app: ElectronApplication): Promise<string> {
  const execPath = await app.evaluate(() => process.execPath)
  const plist = path.join(path.dirname(path.dirname(execPath)), 'Info.plist')
  return execFileSync('plutil', ['-extract', 'CFBundleIdentifier', 'raw', '-o', '-', plist], {
    encoding: 'utf8'
  }).trim()
}

/** What `defaults` reads back for the key, so the setting is known to be out of the process. */
function storedDefault(domain: string): string {
  try {
    return execFileSync('defaults', ['read', domain, 'ApplePersistenceIgnoreState'], {
      encoding: 'utf8'
    }).trim()
  } catch {
    return 'unset'
  }
}

/** Crashes main as a crash does, not as a quit does, and waits for the process to be gone. */
async function crashMain(app: ElectronApplication): Promise<void> {
  const proc = app.process()
  const gone = new Promise<void>((resolve) => {
    if (proc.exitCode !== null || proc.signalCode !== null) resolve()
    else proc.once('exit', () => resolve())
  })
  // The answer never comes back: the process dies inside the call.
  await app.evaluate(() => process.crash()).catch(() => {})
  await gone
  expect(proc.exitCode, 'main crashed rather than exiting').toBeNull()
}

test('a launch after main crashed opens its window, with no reopen-windows alert holding it', async () => {
  test.setTimeout(120_000)

  const first = await launchApp()
  const domain = await bundleId(first.app)
  // Red proof only: no fix on this branch, so nothing to poll for; the crashes alone.
  void domain
  await new Promise((resolve) => setTimeout(resolve, 2000))
  await crashMain(first.app)

  // A second crash moments after launch, as on the runners, where it took one or two.
  const second = await launchApp({ userDataDir: first.userDataDir })
  await crashMain(second.app)

  // launchApp fails the test with the app's state if no window comes.
  const third = await launchApp({ userDataDir: first.userDataDir })
  try {
    await expect(third.page.locator('body')).toBeVisible()
  } finally {
    await closeApp(third.app)
  }
})
