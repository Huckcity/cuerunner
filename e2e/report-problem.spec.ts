// Report a problem: the report is built by the real main process, shown in full, and leaves
// only by the operator's hand. Save writes the file they name, Email puts the report on the
// clipboard and asks the mail program for a message to the support address, and nothing is
// sent by the app itself.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { closeApp, launchApp } from './helpers'
import {
  addCue, answerSaveDialog, expectRunning, fileMenu, go, pressAt, sentence, sheet, transport, typeWord, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

const report = (): Locator => sheet(page, 'Report a problem')
/** The whole report, as it will leave. */
const reportText = (): Locator => report().getByLabel('Report text')
const whatHappened = (): Locator => report().getByRole('textbox', { name: 'What happened' })
/** What the last press of Email, Copy or Save came to. Not there until one has been pressed. */
const status = (): Locator => report().getByRole('status')

async function openReport(): Promise<void> {
  await fileMenu(page, 'report-problem')
  await expect(report()).toBeVisible()
}

test('the report shows this build, this machine and the engine before anything is pressed', async () => {
  await openReport()

  await expect(reportText()).toContainText('CUERUNNER PROBLEM REPORT')
  await expect(reportText()).toContainText('Nothing has been sent anywhere.')
  await expect(reportText()).toContainText(`${process.platform} ${process.arch}`)
  await expect(reportText()).toContainText('AUDIO ENGINE')
  await expect(status()).toHaveCount(0)
})

test('what is written under "What happened" is in the report, and the home folder is not', async () => {
  await openReport()
  const home = await app.evaluate(({ app: electronApp }) => electronApp.getPath('home'))

  await whatHappened().fill(`It stopped. My file is ${home}/Music/walk-in.wav`)

  await expect(reportText()).toContainText('It stopped.')
  await expect(reportText()).toContainText('~/Music/walk-in.wav')
  await expect(reportText()).not.toContainText(home)
})

test('a description that is markup is shown as text and runs nothing', async () => {
  await openReport()
  const hostile = '<img src=x onerror="document.title=\'pwned\'"><script>document.title=\'pwned\'</script>'

  await whatHappened().fill(hostile)

  await expect(reportText()).toContainText(hostile)
  await expect(reportText().locator('img, script')).toHaveCount(0)
  expect(await page.title()).not.toBe('pwned')
})

test('Save writes the text that was shown to the file the operator names', async () => {
  const target = path.join(mkdtempSync(path.join(tmpdir(), 'cuerunner-report-')), 'report.txt')
  await answerSaveDialog(app, target)
  await openReport()
  await whatHappened().fill('save me')
  await expect(reportText()).toContainText('save me')
  const shown = (await reportText().textContent()) ?? ''

  await report().getByRole('button', { name: 'Save as a file', exact: true }).click()

  await expect(status()).toHaveText(`Saved to ${target}`)
  expect(readFileSync(target, 'utf8')).toBe(shown)
})

test('cancelling the save dialog writes nothing and says nothing was saved', async () => {
  await answerSaveDialog(app, null)
  await openReport()
  await expect(reportText()).toContainText('CUERUNNER PROBLEM REPORT')

  // The save is asked of main, which answers "no file" for a cancel. The clipboard is the
  // witness that the answer has come back: Copy is pressed after it and says so, and the
  // only thing said is about the copy.
  await report().getByRole('button', { name: 'Save as a file', exact: true }).click()
  await report().getByRole('button', { name: 'Copy', exact: true }).click()

  await expect(status()).toHaveText('Copied.')
  await expect(status()).not.toContainText('Saved')
})

test('Copy puts the report that is shown on the clipboard', async () => {
  await openReport()
  await whatHappened().fill('copy me')
  await expect(reportText()).toContainText('copy me')
  const shown = (await reportText().textContent()) ?? ''

  await report().getByRole('button', { name: 'Copy', exact: true }).click()

  await expect(status()).toHaveText('Copied.')
  expect((await app.evaluate(({ clipboard }) => clipboard.readText())).replace(/\r\n/g, '\n')).toBe(shown)
})

test('Email puts the report on the clipboard and opens a message to the support address', async () => {
  await app.evaluate(({ shell }) => {
    const opened: string[] = []
    ;(globalThis as Record<string, unknown>).__opened = opened
    shell.openExternal = async (url: string) => { opened.push(url) }
  })
  await openReport()
  await whatHappened().fill('mail me')
  await expect(reportText()).toContainText('mail me')
  const shown = (await reportText().textContent()) ?? ''

  await report().getByRole('button', { name: 'Email it', exact: true }).click()
  await expect(status()).toHaveText('The report is copied. Paste it into the message that opened, and send it.')

  const opened = await app.evaluate(() => (globalThis as Record<string, unknown>).__opened as string[])
  expect(opened).toHaveLength(1)
  expect(opened[0].startsWith('mailto:orders@cuerunner.app?')).toBe(true)
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(shown)
})

test('while it is up the keyboard is its own, and Escape gives it back to the show', async () => {
  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), '2s'), 30)
  await openReport()

  // Space is a space in what is being written, and fires nothing.
  await whatHappened().pressSequentially('it stopped')
  await expect(whatHappened()).toHaveValue('it stopped')
  await expect(transport(page)).toHaveAttribute('data-running', '0')

  // Escape closes the sheet and stops nothing: there was nothing to stop, and the next
  // Space is GO again.
  await page.keyboard.press('Escape')
  await expect(report()).toHaveCount(0)
  await go(page, 'key')
  await expectRunning(pressAt(page, 0))
})
