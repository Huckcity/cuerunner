// The mic plot as a tool rather than a read-out: who wears which pack is said on the pack, a
// pack changes hands mid-show, and the night's report says who was wearing what.
//
// The plot is the Packs page: a card a pack, and behind each card a sentence whose words are
// the pack's name, its wearer and the receiver channel it is heard on. Who the people are is
// the cast's, which is on the Mics page.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp, liveRack } from './helpers'
import { openCast } from './mics'
import {
  chooseWord, closeSheet, goToPage, logLine, openActivity, openPack, openWord, packCard, packCards, packsPage, sheet,
  typeWord, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
  // The pretend rack gives the plot a live rack to patch against: twelve packs reporting,
  // each already on one of the cast.
  await liveRack(page)
})

test.afterEach(async () => {
  await closeApp(app)
})

test('an operator enters the plot, and the page follows it', async () => {
  const pack = await openPack(page, 'Pack 1')
  await expect(pack.locator('.rd-pk-sentence')).toContainText('Pack 1 is worn by Aldonza')

  // A channel is picked from what is reporting rather than typed from memory: every channel
  // the rack reports is offered (eleven: one of its twelve packs is never heard from), the
  // one this pack is heard on is marked, and one another pack has says so.
  const heardOn = pack.locator('.rd-pk-sentence .rd-tok').nth(2)
  const editor = await openWord(heardOn)
  const offered = editor.locator('.rd-pick-list button')
  await expect(offered).toHaveCount(12)
  const channel = (await heardOn.innerText()).trim()
  await expect(offered.first()).toHaveText('No receiver yet')
  await expect(editor.locator('.rd-pick-list button[data-on="true"]')).toHaveText(channel)
  await expect(offered.filter({ hasText: 'taken' })).toHaveCount(10)
  // One that is switched off today can still be typed.
  await expect(editor.getByPlaceholder('A channel that is off today')).toBeVisible()
  await page.keyboard.press('Escape')
  await closeSheet(pack)

  // Renaming a performer is the cast's, not the plot's: the plot only says who is currently
  // wearing what, and follows the name.
  const cast = await openCast(page)
  const first = cast.locator('.rd-row').first()
  await expect(first).toContainText('Aldonza plays lead and wears mic 1.')
  await typeWord(first.locator('.rd-tok').first(), 'Aldonza Test')
  await closeSheet(cast)

  await goToPage(page, 'Packs')
  await expect(packCard(page, 'Pack 1').locator('.rd-pk-who')).toHaveText('Aldonza Test')
  const renamed = await openPack(page, 'Pack 1')
  await expect(renamed.getByRole('heading', { name: 'Aldonza Test' })).toBeVisible()
  await expect(renamed.locator('.rd-pk-sentence')).toContainText('Pack 1 is worn by Aldonza Test')
})

test('a pack changing hands is recorded, logged and reported', async () => {
  // The pretend rack's first pack belongs to Aldonza; hand it to the second performer, who
  // the list says already has a pack.
  const pack = await openPack(page, 'Pack 1')
  await expect(pack.locator('.rd-pk-events')).toHaveCount(0)
  const editor = await openWord(word(pack, 'Aldonza'))
  await expect(editor.getByRole('button', { name: /^Sancho/ })).toHaveText('Sancho has Pack 2')
  await chooseWord(word(pack, 'Aldonza'), /^Sancho/)

  // The record is visible where it was made: the sheet is now Sancho's pack, and says when
  // it came to him and from whom.
  const handed = sheet(page)
  await expect(handed.locator('.rd-pk-sentence')).toContainText('Pack 1 is worn by Sancho')
  await expect(handed.locator('.rd-pk-events li')).toHaveText(/^\d\d:\d\dWent from Aldonza to Sancho$/)
  await closeSheet(handed)

  // The card carries it in the few words there is room for, and only the pack that moved does.
  const card = packCards(page).filter({ has: page.locator('.rd-pk-label', { hasText: /^Pack 1$/ }) })
  await expect(card.locator('.rd-pk-who')).toHaveText('Sancho')
  await expect(card.locator('.rd-pk-past')).toHaveText('1 swap')
  await expect(packCards(page).locator('.rd-pk-past', { hasText: 'swap' })).toHaveCount(1)

  // The report that is copied for whoever is on the deck says who has the pack now, what its
  // battery has been down to, and the swap with the time it was made.
  await packsPage(page).getByRole('button', { name: 'Copy', exact: true }).click()
  await packsPage(page).getByRole('menuitem', { name: /^The report/ }).click()
  await expect(packsPage(page).getByRole('button', { name: 'Copied', exact: true })).toBeVisible()
  const report = await app.evaluate(({ clipboard }) => clipboard.readText())
  expect(report).toMatch(/^Packs report — 12 packs/)
  expect(report).toMatch(/^Pack 1 — Sancho \(.*\), lowest \d+%/m)
  expect(report).toContain('Swaps (1):')
  expect(report).toMatch(/^ {2}\d\d:\d\d:\d\d {2}Pack 1 Aldonza → Sancho$/m)

  // And the run log has it for the timeline.
  await openActivity(page)
  await expect(logLine(page, 'Swap: Pack 1 Aldonza → Sancho')).toHaveCount(1)
})
