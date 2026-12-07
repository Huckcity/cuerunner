/**
 * Opening a name field and leaving it as it was is not an edit.
 *
 * A double click on a press opens its name for editing, and so does one on the show's name
 * beside the mark. Leaving either without typing used to write the same name back: the
 * unsaved dot appeared on a show nobody had changed, and closing it asked to save nothing.
 * The demo is the show on trial because it opens clean.
 */
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import { fileMenu, press, renameField, showName, showNameField, unsavedDot } from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
  await fileMenu(page, 'open-demo')
  await expect(press(page, 'House music')).toBeVisible()
  await expect(showName(page)).toHaveText('Demo Show')
  await expect(unsavedDot(page)).toHaveCount(0)
})

test.afterAll(async () => {
  await closeApp(app)
})

test('a cue name opened and left alone leaves the show clean', async () => {
  const row = press(page, 'House music')
  await row.locator('.rd-title').dblclick()
  await expect(renameField(page)).toBeVisible()
  await expect(renameField(page)).toHaveValue('House music')
  await renameField(page).press('Enter')

  await expect(renameField(page)).toHaveCount(0)
  await expect(row).toBeVisible()
  await expect(unsavedDot(page)).toHaveCount(0)
  await expect(page).toHaveTitle('Demo Show — Cuerunner')
})

test('the show name opened and left alone leaves the show clean', async () => {
  await showName(page).dblclick()
  await expect(showNameField(page)).toBeVisible()
  await expect(showNameField(page)).toHaveValue('Demo Show')
  await showNameField(page).press('Enter')

  await expect(showNameField(page)).toHaveCount(0)
  await expect(showName(page)).toHaveText('Demo Show')
  await expect(unsavedDot(page)).toHaveCount(0)
  // The two presses that opened the field did not leave the file menu open behind it.
  await expect(page.locator('.rd-file-menu')).toHaveCount(0)
})

test('a name that is changed is still an edit', async () => {
  const row = press(page, 'House music')
  await row.locator('.rd-title').dblclick()
  await renameField(page).fill('Walk-in')
  await renameField(page).press('Enter')

  await expect(press(page, 'Walk-in')).toBeVisible()
  await expect(unsavedDot(page)).toBeVisible()
  await expect(page).toHaveTitle('Demo Show ● — Cuerunner')
})
