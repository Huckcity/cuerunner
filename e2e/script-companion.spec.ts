// The Script page and the tablet view: the two halves of "the script reader on the music
// stand". The page reads a real file from disk and pins presses to its lines; the tablet view
// serves the same show over HTTP to anything on the network that has the code.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import path from 'path'
import os from 'os'
import fs from 'fs'
import { closeApp, launchApp } from './helpers'
import {
  addCue, answerOpenDialog, closeSheet, expectNext, go, goButton, goToPage, logLines, mainPage, openActivity, openSetup,
  pressNumbered, sentence, standby, typeWord, word
} from './window'

let app: ElectronApplication
let page: Page
const tempDirs: string[] = []

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

test.afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true })
})

function scriptFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-script-'))
  tempDirs.push(dir)
  const file = path.join(dir, 'act1.txt')
  fs.writeFileSync(file, 'ACT ONE\n\nALDonza enters downstage.\nSANCHO: I am Sancho.\n')
  return file
}

/** A line of the script, by its number. */
function scriptLine(number: number): Locator {
  return page.locator(`.rd-sc-line[data-line="${number}"]`)
}

/** The presses pinned to a line, as the chips in its margin. */
function pinsOn(number: number): Locator {
  return scriptLine(number).locator('.rd-sc-chip')
}

/** What the page says about the press being placed: where it is, or that it has no line yet. */
function placing(): Locator {
  return page.locator('.rd-sc-placing')
}

/** The Script page's own list of the presses, down its side: a press there is the one being placed. */
function pressInList(number: string): Locator {
  return page.getByRole('complementary', { name: 'Presses' }).locator('button').filter({ has: page.locator('b', { hasText: new RegExp(`^${number}$`) }) })
}

/**
 * The file dialog belongs to the OS, not the app: it cannot be driven from a test. The
 * dialog is answered in the main process and everything after it (reading the file, drawing
 * the lines, pinning a press) runs for real.
 */
async function pickScript(file: string): Promise<void> {
  await answerOpenDialog(app, file)
  if (await mainPage(page).getAttribute('data-view') !== 'script') await goToPage(page, 'Script')
  // The first choice is the page's one button; after that it is "Choose another…", wherever it is offered.
  await page.locator('.rd-main').getByRole('button', { name: /^Choose (the script|another)…$/ }).click()
}

async function chooseScript(file: string): Promise<void> {
  await pickScript(file)
  await expect(page.locator('.rd-sc-line')).toHaveCount(4)
}

test('the Script page reads the document and pins a press to a line', async () => {
  await addCue(page, 'Wait')
  await chooseScript(scriptFile())

  await expect(scriptLine(3).locator('.rd-sc-text')).toHaveText('ALDonza enters downstage.')
  await expect(page.locator('.rd-sc-head .rd-lead')).toContainText('act1.txt, with 0 of 1 presses pinned.')
  await expect(placing()).toHaveText('Click the line where 1 Wait goes.')

  // Clicking a line pins the press being placed there, and clicking it again takes it off.
  await scriptLine(3).locator('.rd-sc-text').click()
  await expect(pinsOn(3)).toHaveCount(1)
  await expect(pinsOn(3)).toContainText('1Wait')
  await expect(placing()).toContainText('1 Wait is on line 3.')
  await expect(page.locator('.rd-sc-head .rd-lead')).toContainText('act1.txt, with every press pinned.')

  await scriptLine(3).locator('.rd-sc-text').click()
  await expect(pinsOn(3)).toHaveCount(0)
  await expect(placing()).toHaveText('Click the line where 1 Wait goes.')
})

test('the script follows the press the operator would fire next', async () => {
  // The first wait is long enough to be read as running whenever the assertion gets to it.
  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), '2s'), 30)
  await addCue(page, 'Wait')
  await chooseScript(scriptFile())

  // Pinning is one click a press: the second cue was the one being placed, and the first has no
  // line yet, so it is stood on from the page's own list and pinned first.
  await pressInList('1').click()
  await scriptLine(2).locator('.rd-sc-text').click()
  await expect(pinsOn(2)).toContainText('1Wait')
  // The page moves on to the next press with no line, which is the second.
  await expect(placing()).toHaveText('Click the line where 2 Wait goes.')
  await scriptLine(4).locator('.rd-sc-text').click()
  await expect(scriptLine(4)).toHaveAttribute('data-current', 'true')
  await expect(scriptLine(2)).not.toHaveAttribute('data-current', 'true')

  // Standing on the first press again moves the current line back with it.
  await pressInList('1').click()
  await expect(scriptLine(2)).toHaveAttribute('data-current', 'true')
  await expect(scriptLine(4)).not.toHaveAttribute('data-current', 'true')
  await expect(standby(page)).toHaveText('1 Wait')

  // And GO, pressed from this page, moves it on: the line that is current is the next press's.
  await go(page)
  await expect(standby(page)).toHaveText('2 Wait')
  await expect(scriptLine(4)).toHaveAttribute('data-current', 'true')
  await expect(scriptLine(2)).not.toHaveAttribute('data-current', 'true')
  // The line of the press that is running says so while it runs.
  await expect(scriptLine(2)).toHaveAttribute('data-running', 'true')

  // The running order agrees about which press is next.
  await goToPage(page, 'Order')
  await expectNext(pressNumbered(page, '2'))
})

test('a document that is not a script is refused without taking the window down', async () => {
  // This is the crash: a PDF opened as a script became a million-line document, the
  // page drew every line, and the window's process reached 3 GB and stopped
  // answering. Both guards are exercised here, because both were reachable.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-not-a-script-'))
  tempDirs.push(dir)

  const binary = path.join(dir, 'libretto.pdf')
  fs.writeFileSync(binary, Buffer.concat([
    Buffer.from('%PDF-1.7\n'),
    Buffer.from([0x00, 0x01, 0x02, 0x03])
  ]))

  await addCue(page, 'Wait')
  await pickScript(binary)

  const refusal = page.locator('.rd-sc-error')
  await expect(page.locator('.rd-main .rd-lead')).toHaveText('libretto.pdf could not be opened.')
  await expect(refusal).toContainText('not a text file')
  await expect(page.locator('.rd-sc-line')).toHaveCount(0)

  // The window is still a window: another page opens and the transport still answers.
  await openActivity(page)
  await expect(page.locator('.rd-ac-log')).toBeVisible()
  await expect(goButton(page)).toBeEnabled()
  await go(page)
  await expect(logLines(page).filter({ hasText: 'started' })).toHaveCount(1)

  // And the size guard, on a text file that is simply too big to be a script.
  const enormous = path.join(dir, 'endless.txt')
  fs.writeFileSync(enormous, 'line\n'.repeat(400_000))

  await pickScript(enormous)

  await expect(page.locator('.rd-main .rd-lead')).toHaveText('endless.txt could not be opened.')
  await expect(refusal).toContainText('opens documents up to')
  await expect(page.locator('.rd-sc-line')).toHaveCount(0)
})

test('the tablet view serves the show to a tablet, and only with the code', async () => {
  // Somewhere nothing else in the run is listening.
  const port = 53200 + Math.floor(Math.random() * 3000)
  const token = 'e2e-tablet-token'

  await addCue(page, 'Wait')

  // The port and the code are set before it is switched on, so it never serves on a port
  // another app in the run may hold, or under a code this test does not know.
  const tablet = await openSetup(page, 'Tablet view')
  await typeWord(word(tablet.locator('.rd-row').filter({ hasText: 'It is served on port' }), /^\d+$/), port)
  await typeWord(word(tablet.locator('.rd-row').filter({ hasText: 'The code in the address is' }), 'not set'), token)
  await tablet.getByRole('switch', { name: 'Tablet view' }).click()
  const standing = tablet.locator('.rd-st-standing')
  await expect(standing).toHaveAttribute('data-level', 'ok', { timeout: 15_000 })
  await expect(standing).toContainText('On. A tablet can follow the show.')
  // The address somebody types or scans carries the port and the code.
  await expect(tablet.locator('.rd-st-join code')).toHaveText(new RegExp(`^http://[^/]+:${port}/\\?token=${token}$`))
  await closeSheet(tablet)

  // The page a tablet opens, and the state it renders from.
  const home = await fetch(`http://127.0.0.1:${port}/?token=${token}`)
  expect(home.status).toBe(200)
  expect(await home.text()).toContain('Cuerunner')

  const state = await fetch(`http://127.0.0.1:${port}/state?token=${token}`)
  expect(state.status).toBe(200)

  // The window publishes as the show changes, so the tablet's view arrives a moment
  // after the service starts serving it.
  await expect.poll(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/state?token=${token}`)
    const body = await response.json() as { cues: unknown[] }
    return body.cues.length
  }).toBeGreaterThan(0)

  const published = await fetch(`http://127.0.0.1:${port}/state?token=${token}`)
  const body = await published.json() as { nextCue: { number: string } | null }
  expect(body.nextCue?.number).toBe('1')

  // Without the code there is no show to read, and nothing to guess.
  const refused = await fetch(`http://127.0.0.1:${port}/state`)
  expect(refused.status).toBe(403)
  const wrong = await fetch(`http://127.0.0.1:${port}/state?token=not-the-token`)
  expect(wrong.status).toBe(403)
})
