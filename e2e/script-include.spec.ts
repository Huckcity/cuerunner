// include() is a module system now: a file is read and run once, an include inside it
// resolves against that file rather than the workspace, and a cycle is reported. Every
// one of those crosses the worker, the script host, the preload bridge and the main
// process, so they are tested through the app rather than at the seams.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { closeApp, launchApp } from './helpers'
import {
  addCue, cuePanel, go, goToPage, lastRan, logLine, openActivity, openFromRecent, pressAt, selectPress, sentence,
  showName, typeWord, word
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

/** Writes a workspace with the given files beside it, then opens it the way a user would. */
async function openWorkspaceWith(files: Record<string, string>): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-include-'))
  for (const [name, content] of Object.entries(files)) {
    const full = path.join(dir, name)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, content)
  }

  const workspace = path.join(dir, 'Include Show.cuerunner')
  fs.writeFileSync(workspace, JSON.stringify({
    version: 1,
    id: 'w1',
    name: 'Include Show',
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    cues: []
  }))

  await openFromRecent(page, userDataDir, workspace)
  await expect(showName(page)).toContainText('Include Show')

  return workspace
}

/** Adds a script cue with this code, opens Activity where its output is read, and fires it. */
async function runScript(script: string, limitSeconds = 120): Promise<void> {
  await addCue(page, 'Script')
  await cuePanel(page).getByRole('textbox', { name: 'The script' }).fill(script)
  await typeWord(word(sentence(page), /^for /), limitSeconds)
  await openActivity(page)
  await go(page)
}

test('an included file runs once and hands back what it returned', async () => {
  await openWorkspaceWith({ 'lib.js': "console.log('lib ran')\nreturn 7" })
  await runScript("console.log('first', await include('./lib.js'))\nconsole.log('second', await include('./lib.js'))")

  await expect(logLine(page, 'first 7')).toHaveCount(1)
  await expect(logLine(page, 'second 7')).toHaveCount(1)
  // Running it twice would log twice: two lines, or one with a count on it.
  await expect(logLine(page, 'lib ran')).toHaveCount(1)
  await expect(logLine(page, 'lib ran').locator('em')).toHaveCount(0)
})

test('an include inside an included file resolves against that file', async () => {
  await openWorkspaceWith({
    'cues/kit.js': "return (await include('./lamp.js')) + ' and kit'",
    'cues/lamp.js': "return 'lamp'"
  })
  await runScript("console.log(await include('./cues/kit.js'))")

  // './lamp.js' only exists next to kit.js, so resolving it against the workspace fails.
  await expect(logLine(page, 'lamp and kit')).toHaveCount(1)
})

test('a cycle between two files is reported, not run until the timeout', async () => {
  await openWorkspaceWith({
    'a.js': "return await include('./b.js')",
    'b.js': "return await include('./a.js')"
  })
  await runScript("await include('./a.js')")

  // Said at once, long before the two minutes the cue was given to run.
  await goToPage(page, 'Order')
  await expect(pressAt(page, 0)).toHaveAttribute('data-failed', 'true')
  await selectPress(pressAt(page, 0))
  await expect(lastRan(page)).toHaveAttribute('data-failed', 'true')
  await expect(lastRan(page)).toContainText('include() cycle')
})

test("shell() runs where the script says it should, not where the app was launched", async () => {
  const workspace = await openWorkspaceWith({})
  // The workspace *file* as the working directory: main resolves a file path to the
  // directory holding it, so the file lands beside the show — and would land in the app's
  // own launch directory if shell()'s options never reached exec().
  // `echo x>file` writes just the x in both cmd.exe and a POSIX shell; the newline each
  // adds is trimmed, and the command has to succeed — a failed one still leaves the
  // redirect's empty file behind, which is what a Windows run of `printf` did.
  const command = process.platform === 'win32' ? 'echo x> rel.txt' : 'printf x > rel.txt'
  await runScript(`await shell(${JSON.stringify(command)}, { cwd: ${JSON.stringify(workspace)} })`)

  const written = path.join(path.dirname(workspace), 'rel.txt')
  await expect.poll(() => fs.existsSync(written)).toBe(true)
  expect(fs.readFileSync(written, 'utf8').trim()).toBe('x')
})

test('shell() runs in the folder it is given, even one with a dot in its name', async () => {
  const workspace = await openWorkspaceWith({})
  // "cues.v2" has an extension as far as a path parser can tell, and main used to read
  // any path with one as a file: the command ran in the folder above, beside the show.
  const dotted = path.join(path.dirname(workspace), 'cues.v2')
  fs.mkdirSync(dotted)
  const command = process.platform === 'win32' ? 'echo x> here.txt' : 'printf x > here.txt'
  await runScript(`await shell(${JSON.stringify(command)}, { cwd: ${JSON.stringify(dotted)} })`)

  const written = path.join(dotted, 'here.txt')
  await expect.poll(() => fs.existsSync(written)).toBe(true)
  expect(fs.readFileSync(written, 'utf8').trim()).toBe('x')
  expect(fs.existsSync(path.join(path.dirname(workspace), 'here.txt'))).toBe(false)
})
