/**
 * The window stays on the app.
 *
 * A file dropped on a page that does not take the drop is, to Chromium, a request to open
 * that file in place of the page. Only the running order takes drops, so a file let go over
 * the cue panel — a few pixels from the list, and where the sound's own file word is —
 * replaced the whole window with the file: the show gone with the renderer that was drawing
 * it, and a window that could not be closed, because closing asks a page that is no longer
 * there.
 *
 * Both halves are on trial. The page refuses a file dropped where nothing takes it, and the
 * main process refuses to let the window go anywhere else whatever the page does — which is
 * the half asked directly here, because a scripted drop never reaches Chromium's own
 * handling of one.
 */
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { closeApp, launchApp, readRecovered } from './helpers'
import { addCue, cuePanel, goToPage, presses } from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
  // A show with something in it, so there is something to lose.
  await addCue(page, 'Wait')
  await expect(presses(page)).toHaveCount(1)
})

test.afterAll(async () => {
  await closeApp(app)
})

/**
 * Lets a sound file go over the first element that matches, the way a drag from the file
 * manager does, and says whether each half of the drop was taken away from the browser.
 * Prevented is refused: the browser's own handling of the drop — opening the file in place of
 * the page — is what a prevented default takes away.
 */
async function dropAFileOn(selector: string): Promise<{ over: boolean; drop: boolean }> {
  return page.evaluate(target => {
    const surface = document.querySelector(target)
    if (surface === null) throw new Error(`nothing on screen matches ${target}`)
    const data = new DataTransfer()
    data.items.add(new File(['RIFF'], 'walk-in.wav', { type: 'audio/wav' }))
    const over = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data })
    const drop = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })
    surface.dispatchEvent(over)
    surface.dispatchEvent(drop)
    return { over: over.defaultPrevented, drop: drop.defaultPrevented }
  }, selector)
}

test('a file dropped on the cue panel is refused, and adds nothing', async () => {
  await expect(cuePanel(page)).toBeVisible()
  expect(await dropAFileOn('.rd-cue')).toEqual({ over: true, drop: true })
  await expect(presses(page)).toHaveCount(1)
})

test('so is one dropped on the bar, the rail, the transport, or a page that is not the running order', async () => {
  for (const surface of ['.rd-bar', '.rd-rail', '.rd-desk']) {
    expect(await dropAFileOn(surface), `dropped on ${surface}`).toEqual({ over: true, drop: true })
  }
  await goToPage(page, 'Settings')
  expect(await dropAFileOn('.rd-main'), 'dropped on the Settings page').toEqual({ over: true, drop: true })
  await goToPage(page, 'Order')
  await expect(presses(page)).toHaveCount(1)
})

test('the window cannot be sent to a file in place of the app', async () => {
  const before = page.url()
  const elsewhere = pathToFileURL(path.join(process.cwd(), 'package.json')).href

  // The attempt has an end either way — refused, or carried out — and the window says when:
  // loading stops. That is the artifact to wait on; a fixed pause would pass a slow machine
  // that had not got round to leaving yet.
  await app.evaluate(({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows()[0].webContents
    const seen = globalThis as unknown as { __navigationAttemptOver?: boolean }
    seen.__navigationAttemptOver = false
    contents.once('did-start-navigation', () => {
      contents.once('did-stop-loading', () => { seen.__navigationAttemptOver = true })
    })
  })

  await page.evaluate(url => { window.location.href = url }, elsewhere)
  await expect
    .poll(
      () => app.evaluate(() => (globalThis as unknown as { __navigationAttemptOver?: boolean }).__navigationAttemptOver),
      { message: 'the navigation attempt should have ended, one way or the other' }
    )
    .toBe(true)

  // The window is asked through its own webContents from here on. Playwright saw a
  // navigation begin and is still waiting for it to finish — it never will, it was refused —
  // so every locator on `page` would wait with it. That is the harness's picture of the
  // page, not the page: this is the last case in the file for that reason.
  const shown = await readRecovered(app, `({
    href: location.href,
    mark: document.querySelector('.rd-mark') !== null,
    presses: document.querySelectorAll('[data-press]').length
  })`)
  // Still the app, and the show that was on screen: nothing was reloaded to get back here.
  expect(shown).toEqual({ href: before, mark: true, presses: 1 })
})
