/**
 * A show has one name, and the window says it the same way everywhere.
 *
 * The bar used to draw the file's name once there was a file, while the title bar and
 * the close prompt drew the show's own, and a first save wrote the born-with "Untitled"
 * into a file the operator had just called something else. So a show saved as Macbeth read
 * "Macbeth" in the bar and "Untitled" in the title bar, and a rename typed into the
 * bar changed the title and left the bar as it was.
 *
 * What is on trial: a first save names an untitled show after its file, in the window and
 * in the bytes; and a rename shows where it was typed, and is what the next save writes.
 */
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import { addCue, answerSaveDialog, fileMenu, renameShow, showName, unsavedDot } from './window'

let app: ElectronApplication
let page: Page
let root: string
let showPath: string

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-show-name-'))
  showPath = path.join(root, 'Macbeth.cuerunner')
  ;({ app, page } = await launchApp())
  await answerSaveDialog(app, showPath)
})

test.afterAll(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

/** The name the file on disk carries, once the save that writes it has landed. */
function nameOnDisk(): string | null {
  try {
    return (JSON.parse(fs.readFileSync(showPath, 'utf-8')) as { name: string }).name
  } catch {
    return null
  }
}

test('a first save names an untitled show after its file, in the bar, the title and the file', async () => {
  await addCue(page, 'Wait')
  await expect(showName(page)).toHaveText('Untitled')
  await expect(unsavedDot(page)).toBeVisible()
  await expect(page).toHaveTitle('Untitled ● — Cuerunner')
  // Where the file is, is on the name itself: nowhere yet.
  await expect(showName(page)).toHaveAttribute('title', 'Not saved yet')

  await fileMenu(page, 'save')

  // The file first: the window's name is only worth reading once the bytes are down.
  await expect.poll(nameOnDisk, { message: 'the save should have written the show' }).toBe('Macbeth')
  await expect(showName(page)).toHaveText('Macbeth')
  await expect(unsavedDot(page)).toHaveCount(0)
  await expect(page).toHaveTitle('Macbeth — Cuerunner')
  await expect(showName(page)).toHaveAttribute('title', showPath)
})

test('a rename shows where it was typed, and is what the next save writes', async () => {
  await renameShow(page, 'Hamlet')

  // The bar and the title move together, and the dot says the file is behind them.
  await expect(showName(page)).toHaveText('Hamlet')
  await expect(unsavedDot(page)).toBeVisible()
  await expect(page).toHaveTitle('Hamlet ● — Cuerunner')

  await fileMenu(page, 'save')

  // Same file, new name inside it: a rename is not a Save As.
  await expect.poll(nameOnDisk, { message: 'the save should have written the new name' }).toBe('Hamlet')
  await expect(showName(page)).toHaveText('Hamlet')
  await expect(unsavedDot(page)).toHaveCount(0)
  await expect(page).toHaveTitle('Hamlet — Cuerunner')
  expect(fs.readdirSync(root).filter(name => name.endsWith('.cuerunner'))).toEqual(['Macbeth.cuerunner'])
})
