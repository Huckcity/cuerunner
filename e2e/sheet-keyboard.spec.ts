// A sheet and the keyboard. A sheet slides over the right of the window with the page still
// drawn under its veil: the keyboard goes into the sheet as it opens, Tab stays in it, and
// closing it puts the keyboard back on what opened it, so nobody is left tabbing through a
// page they cannot see or hunting for where they were.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import { addCue, sheet, transport } from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
  await addCue(page, 'Wait')
})

test.afterAll(async () => {
  await closeApp(app)
})

const inSheet = (): Promise<boolean> => page.evaluate(() => document.querySelector('.rd-sheet')?.contains(document.activeElement) ?? false)

test('the keyboard goes into a sheet as it opens and back to its opener as it closes', async () => {
  const opener = transport(page).locator('.rd-so-open')
  await opener.focus()
  await page.keyboard.press('Enter')
  const sound = sheet(page, 'Sound')
  await expect(sound).toBeVisible()
  expect(await inSheet()).toBe(true)

  await page.keyboard.press('Escape')
  await expect(sound).toHaveCount(0)
  await expect(opener).toBeFocused()
})

test('Tab goes round the sheet and never out onto the page under it', async () => {
  await transport(page).locator('.rd-so-open').click()
  const sound = sheet(page, 'Sound')
  await expect(sound).toBeVisible()
  // More presses than the sheet has stops: wherever Tab is, it is still in the sheet.
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    expect(await inSheet(), `after ${i + 1} presses of Tab`).toBe(true)
  }
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Shift+Tab')
    expect(await inSheet(), `after ${i + 1} presses of Shift+Tab`).toBe(true)
  }
  await sound.getByTitle('Close').click()
  await expect(sound).toHaveCount(0)
})
