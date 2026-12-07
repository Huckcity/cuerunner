// A web request cue and a script cue in the cue panel: what each says and keeps, and proof
// that what they keep actually reaches the engine when the cue is fired.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { closeApp, launchApp, startServer, type TestServer } from './helpers'
import {
  addClause, addCue, addLine, chooseWord, cuePanel, go, goToPage, lastRan, line, pressAt, selectPress, sentence,
  typeWord, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page
let server: TestServer | undefined
const tempFiles: string[] = []

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
  await server?.close()
  server = undefined
})

test.afterAll(() => {
  for (const f of tempFiles) fs.rmSync(f, { force: true })
})

function tempPath(name: string): string {
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-e2e-')), name)
  tempFiles.push(p)
  return p
}

/** Adds a header to the selected web request: its name, then its value, each typed into its word. */
async function addHeader(name: string, value: string): Promise<void> {
  await addLine(page, 'A header')
  // It arrives with a name of its own and that word open.
  const field = wordEditor(page).locator('input')
  await field.fill(name)
  await field.press('Enter')
  const said = line(page, `With the header ${name} set to a value to type.`)
  await typeWord(word(said, 'a value to type'), value)
  await expect(line(page, `With the header ${name} set to ${value}.`)).toHaveCount(1)
}

/** The body a request sends, which is written rather than said. */
function body() {
  return cuePanel(page).getByRole('textbox', { name: 'The body it sends' })
}

/** The script of a script cue. */
function script() {
  return cuePanel(page).getByRole('textbox', { name: 'The script' })
}

/** Leaves the running order and comes back, so the cue panel is drawn afresh from the show. */
async function awayAndBack(): Promise<void> {
  await goToPage(page, 'Activity')
  await goToPage(page, 'Order')
  await selectPress(pressAt(page, 0))
}

test('a web request keeps what it is told to send', async () => {
  await addCue(page, 'Web request')
  await expect(sentence(page)).toHaveText('Send a GET to a web address. Then wait for GO.')

  // A GET carries no body, so one is not offered until the method allows it.
  await expect(cuePanel(page).getByRole('button', { name: 'A header', exact: true })).toBeVisible()
  await expect(cuePanel(page).getByRole('button', { name: 'A body', exact: true })).toHaveCount(0)

  await chooseWord(word(sentence(page), 'GET'), 'POST')
  await typeWord(word(sentence(page), 'a web address'), 'https://example.com/hook')
  // It gives up after 5s unless told otherwise, and says how long only once that is not the usual.
  const limit = await addClause(page, 'How long to wait for an answer')
  await expect(limit.locator('input')).toHaveValue('5')
  await limit.locator('input').fill('2.5')
  await limit.locator('input').press('Enter')
  await expect(sentence(page)).toHaveText('Send a POST to https://example.com/hook, giving up after 2.5s. Then wait for GO.')

  await addLine(page, 'A body')
  await body().fill('{"scene":3}')
  await addHeader('X-Show', 'demo')

  // Left and come back to: the values are the show's, not the panel's.
  await awayAndBack()
  await expect(sentence(page)).toHaveText('Send a POST to https://example.com/hook, giving up after 2.5s. Then wait for GO.')
  await expect(body()).toHaveValue('{"scene":3}')
  await expect(line(page, /With the header/)).toHaveText('With the header X-Show set to demo.')

  // Not fired yet, so there is no run to speak of.
  await expect(lastRan(page)).toHaveCount(0)

  // Back to a GET, the body is kept and said to be unsent rather than thrown away.
  await chooseWord(word(sentence(page), 'POST'), 'GET')
  await expect(body()).toHaveCount(0)
  await expect(line(page, /A GET carries no body/)).toHaveCount(1)
  await chooseWord(word(sentence(page), 'GET'), 'POST')
  await expect(body()).toHaveValue('{"scene":3}')
})

test('a web request sends the method, headers and body it was given', async () => {
  server = await startServer()

  await addCue(page, 'Web request')
  await chooseWord(word(sentence(page), 'GET'), 'POST')
  await typeWord(word(sentence(page), 'a web address'), `${server.baseUrl}/hit`)
  await addHeader('X-Show', 'demo')
  await addLine(page, 'A body')
  await body().fill('{"scene":3}')

  await go(page)

  await expect.poll(() => server!.hits.length, { timeout: 10_000 }).toBe(1)
  const hit = server.hits[0]
  expect(hit.method).toBe('POST')
  expect(hit.url).toBe('/hit')
  expect(hit.headers['x-show']).toBe('demo')
  expect(hit.body).toBe('{"scene":3}')

  // GO moves the selection past the cue (to nothing: it was the only one), so the panel is
  // empty afterwards. Picked up again, the result is there: it is kept apart from what the
  // cue is told to send, and outlives the selection.
  await selectPress(pressAt(page, 0))
  await expect(lastRan(page)).toHaveAttribute('data-failed', 'false')
  await expect(lastRan(page)).toContainText('with the answer 200 OK')
  await expect(cuePanel(page).getByRole('group', { name: 'What came back' })).toHaveText('{"ok":true}')
})

test('a web request that is answered with a failure says so under the cue', async () => {
  server = await startServer()

  await addCue(page, 'Web request')
  await typeWord(word(sentence(page), 'a web address'), `${server.baseUrl}/fail`)

  await go(page)

  await expect(pressAt(page, 0)).toHaveAttribute('data-failed', 'true')
  await selectPress(pressAt(page, 0))
  await expect(lastRan(page)).toHaveAttribute('data-failed', 'true')
  await expect(lastRan(page)).toContainText('and it failed: HTTP 500 Internal Server Error.')
})

test('a script cue keeps its script, and shell() runs it on GO', async () => {
  test.skip(process.platform === 'win32', 'uses a POSIX shell command')

  const marker = tempPath('shell.txt')
  await addCue(page, 'Script')

  const code = `await shell('printf fired > "${marker}"')`
  await script().fill(code)

  // Left and come back to, it is still what was written.
  await awayAndBack()
  await expect(script()).toHaveValue(code)

  await go(page)

  await expect.poll(() => fs.existsSync(marker), { timeout: 10_000 }).toBe(true)
  expect(fs.readFileSync(marker, 'utf-8')).toBe('fired')

  await selectPress(pressAt(page, 0))
  await expect(lastRan(page)).toHaveAttribute('data-failed', 'false')
})

test('a script cue runs another file through include(), which can include its own', async () => {
  test.skip(process.platform === 'win32', 'uses a POSIX shell command')

  const marker = tempPath('include.txt')
  const included = tempPath('included.js')
  const nested = tempPath('nested.js')
  // Two levels deep: the helper has to be handed down to the included file.
  fs.writeFileSync(nested, `await shell('printf included > "${marker}"')`)
  fs.writeFileSync(included, `await include(${JSON.stringify(nested)})`)

  await addCue(page, 'Script')
  await script().fill(`await include(${JSON.stringify(included)})`)

  await go(page)

  await expect.poll(() => fs.existsSync(marker), { timeout: 10_000 }).toBe(true)
  expect(fs.readFileSync(marker, 'utf-8')).toBe('included')
})
