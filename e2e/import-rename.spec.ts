// Smart track renaming on multi-file import and in the several-cues panel: pulling in a batch
// of files with a repeated show prefix and track numbers offers to strip them in one click or
// through a review sheet, as one undoable edit.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  cuePanel, holdPresses, notice, openAddMenu, pressAt, pressNames, presses, sheet, undo
} from './window'

let app: ElectronApplication
let page: Page
let dir: string

function writeWav(filePath: string): void {
  const samples = 4800
  const buf = Buffer.alloc(44 + samples * 2)
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples * 2, 4); buf.write('WAVEfmt ', 8)
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(48000, 24); buf.writeUInt32LE(96000, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34)
  buf.write('data', 36); buf.writeUInt32LE(samples * 2, 40)
  fs.writeFileSync(filePath, buf)
}

test.beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-import-rename-'))
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('importing tracks with a shared prefix offers to rename them, supports review and one undo, and is also offered on several held cues', async () => {
  const files = [
    'Dear Evan Hansen - 01 - Anybody Have a Map.wav',
    'Dear Evan Hansen - 02 - Waving Through a Window.wav',
    'Dear Evan Hansen - 03 - For Forever.wav'
  ].map(name => {
    const file = path.join(dir, name)
    writeWav(file)
    return file
  })

  // Multi-select from Add -> Sound adds all three files in one step.
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: picked })
  }, files)
  const menu = await openAddMenu(page)
  await menu.getByRole('button', { name: 'Sound', exact: true }).click()

  await expect(presses(page)).toHaveCount(3)
  const note = notice(page, 'rename')
  await expect(note).toContainText('3 tracks share “Dear Evan Hansen” and track numbers.')
  await expect(note).toContainText('“Dear Evan Hansen - 01 - Anybody Have a Map” → “Anybody Have a Map”')

  // Open Review, tweak the first track, keep the second as-is, and apply.
  await note.getByRole('button', { name: 'Review…' }).click()
  const review = sheet(page, 'Rename tracks')
  await expect(review).toBeVisible()
  const firstInput = review.getByRole('textbox', { name: 'New name for Dear Evan Hansen - 01 - Anybody Have a Map' })
  await firstInput.fill('Anybody Have a Map?')
  await review.locator('.rd-rn-row').nth(1).getByRole('button', { name: 'Keep' }).click()
  await review.getByRole('button', { name: 'Rename 2 tracks' }).click()
  await expect(review).toHaveCount(0)
  await expect(note).toHaveCount(0)

  await expect.poll(() => pressNames(page)).toEqual([
    'Anybody Have a Map?',
    'Dear Evan Hansen - 02 - Waving Through a Window',
    'For Forever'
  ])

  // One undo restores every original imported name.
  await undo(page)
  await expect.poll(() => pressNames(page)).toEqual([
    'Dear Evan Hansen - 01 - Anybody Have a Map',
    'Dear Evan Hansen - 02 - Waving Through a Window',
    'Dear Evan Hansen - 03 - For Forever'
  ])

  // Already-imported tracks held together also offer "Tidy their names" in the several-cues panel.
  await holdPresses(pressAt(page, 0), pressAt(page, 2))
  await cuePanel(page).getByRole('button', { name: 'Tidy their names' }).click()
  const tidy = sheet(page, 'Rename tracks')
  await tidy.getByRole('button', { name: 'Rename 3 tracks' }).click()
  await expect(tidy).toHaveCount(0)

  await expect.poll(() => pressNames(page)).toEqual([
    'Anybody Have a Map',
    'Waving Through a Window',
    'For Forever'
  ])
  await expect(cuePanel(page).getByRole('button', { name: 'Tidy their names' })).toHaveCount(0)
})
