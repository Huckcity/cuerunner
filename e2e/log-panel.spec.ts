// The run log, at the foot of the Activity page: cue lifecycle lines, script console output,
// and shell output, all readable in the app rather than only in DevTools.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp, startServer, type TestServer } from './helpers'
import {
  addCue, chooseWord, clearLog, cuePanel, go, goToPage, logAbout, logLine, logLines, logProblems, openActivity,
  presses, rail, sentence, typeWord, word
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

/** A web request cue aimed at this address, left selected so GO fires it. */
async function addRequestTo(url: string): Promise<void> {
  await addCue(page, 'Web request')
  await typeWord(word(sentence(page), 'a web address'), url)
  await expect(sentence(page)).toContainText(`Send a GET to ${url}`)
}

/** A script cue with this code, left selected so GO fires it. */
async function addScript(code: string): Promise<void> {
  await addCue(page, 'Script')
  await cuePanel(page).getByRole('textbox', { name: 'The script' }).fill(code)
}

test('the log is a page of its own: Activity holds it, GO still fires from there, and Order comes back', async () => {
  await addCue(page, 'Wait')
  // No log over the running order, and no toggle for one.
  await expect(logLines(page)).toHaveCount(0)

  await openActivity(page)
  await expect(rail(page).getByRole('button', { name: /^Activity/ })).toHaveAttribute('aria-current', 'page')
  await expect(presses(page)).toHaveCount(0)
  // The connections may have said something as they started; the cue has done nothing yet.
  await expect(page.locator('.rd-ac-log')).toBeVisible()
  await expect(logAbout(page, '1 Wait')).toHaveCount(0)

  // The transport is on every page, so the show is run from here and read as it runs.
  await go(page)
  await expect(logAbout(page, '1 Wait').filter({ hasText: 'started' })).toHaveCount(1)
  // And the log can be narrowed to what went wrong, which so far is nothing of this cue's.
  await chooseWord(word(page.locator('.rd-ac-bar'), 'everything'), 'problems')
  await expect(logAbout(page, '1 Wait')).toHaveCount(0)

  await goToPage(page, 'Order')
  await expect(presses(page)).toHaveCount(1)
  await expect(logLines(page)).toHaveCount(0)
})

test('a fired cue is logged with its request and response', async () => {
  server = await startServer()
  await addRequestTo(`${server.baseUrl}/hit`)
  await openActivity(page)

  await go(page)

  await expect(logLine(page, 'started')).toHaveCount(1)
  // This cue's own line, wherever it sits among anything else the session has logged: a
  // total count would be a count of the whole log, not of this run.
  const answered = logLine(page, `GET ${server.baseUrl}/hit → 200 OK`)
  await expect(answered).toHaveCount(1)
  // Cue identity is captured with the entry: its number and its name, in front of what it did.
  await expect(answered.locator('b')).toHaveText('1 Web request')
  await expect(logProblems(page)).toHaveCount(0)
})

test('a failing request is logged as a problem', async () => {
  server = await startServer()
  await addRequestTo(`${server.baseUrl}/fail`)
  await openActivity(page)

  await go(page)

  // The failing request's own line: an unrelated problem elsewhere in the session (the
  // engine saying something, say) must not make this assertion ambiguous.
  const failed = logProblems(page).filter({ hasText: 'HTTP 500 Internal Server Error' })
  await expect(failed).toHaveCount(1)
  await expect(failed.locator('b')).toHaveText('1 Web request')
})

test('script console output reaches the log', async () => {
  await addScript("console.log('show is running', 3)")
  await openActivity(page)

  await go(page)

  const output = logLine(page, 'show is running 3')
  await expect(output).toHaveCount(1)
  await expect(output.locator('b')).toHaveText('1 Script')
  await expect(output).toHaveAttribute('data-problem', 'false')
})

test('shell output reaches the log without the script logging it', async () => {
  test.skip(process.platform === 'win32', 'uses a POSIX shell command')

  await addScript("await shell('echo from-the-shell')")
  await openActivity(page)

  await go(page)

  await expect(logLine(page, '$ echo from-the-shell')).toHaveCount(1)
  // The command and what it printed are one entry of this cue's: the echo, then the output.
  await expect(logAbout(page, '1 Script').filter({ hasText: /\$ echo from-the-shell\s*from-the-shell/ })).toHaveCount(1)
})

test('Clear empties the log from the screen', async () => {
  await addScript("console.log('before the clear')")
  await openActivity(page)
  await go(page)
  await expect(logLine(page, 'before the clear')).toHaveCount(1)

  await clearLog(page)

  await expect(logLines(page)).toHaveCount(0)
  await expect(page.locator('.rd-ac-none')).toHaveText('Cleared from the screen. The log file keeps everything.')
})
