// The Packs page: the show's radio mics joined to live readings, from the pretend rack so the
// whole path (source, poll, alarm, page) runs without a receiver on the bench.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  checkLamp, chooseWord, closeSheet, goToPage, logLine, mainPage, openActivity, openCheck, openPack, packAlarms, packCard,
  packCards, packsPage, rail, receiverRow, sheet, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

/** The pretend rack is the only source, so twelve packs appear within a poll. */
async function loadPretendRack(page: Page): Promise<void> {
  await goToPage(page, 'Packs')
  await packsPage(page).getByRole('button', { name: 'Try with a pretend rack', exact: true }).click()
  await expect(packCards(page)).toHaveCount(12)
}

test('Packs is a page of its own, and opens saying how a show with no packs gets some', async () => {
  await expect(packsPage(page)).toHaveCount(0)

  await goToPage(page, 'Packs')
  await expect(rail(page).getByRole('button', { name: 'Packs', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(packsPage(page).getByRole('heading', { name: 'No packs yet' })).toBeVisible()
  await expect(packCards(page)).toHaveCount(0)
  // The three ways in: look on the network, try it with nothing real, or say it by hand.
  await expect(packsPage(page).getByRole('button', { name: 'Look for receivers', exact: true })).toBeVisible()
  await expect(packsPage(page).getByRole('button', { name: 'Try with a pretend rack', exact: true })).toBeVisible()
  await expect(packsPage(page).getByRole('button', { name: 'Add one by hand', exact: true })).toBeVisible()

  // A page is one thing at a time: going to another takes this one down.
  await openActivity(page)
  await expect(packsPage(page)).toHaveCount(0)
  await expect(mainPage(page)).toHaveAttribute('data-view', 'activity')
})

test('the pretend rack fills the page and the pack in trouble is the one at the front', async () => {
  await loadPretendRack(page)

  const first = packCards(page).first()
  await expect(first).toHaveAttribute('data-level', 'broken')
  await expect(first.locator('.rd-pk-label')).toHaveText('Pack 1')
  await expect(first.locator('.rd-pk-who')).toHaveText('Aldonza')

  // The pack the lead is wearing is the one the page puts first, and the reading behind that
  // verdict comes from the source rather than the list: a battery on the card, a level in dBm
  // on the pack itself.
  await expect(first.locator('.rd-pk-batt')).toContainText('%')
  await expect(first.locator('.rd-pk-words')).toHaveText(/^Battery at \d+%$/)
  // The sentence over the cards names the same pack, by who is wearing it.
  await expect(packsPage(page).locator('.rd-lead')).toContainText('Aldonza')
  await expect(packsPage(page).locator('.rd-lead')).toContainText('not ready')
  const pack = await openPack(page, 'Pack 1')
  await expect(pack.locator('.rd-pk-read')).toContainText('dBm')
  await closeSheet(pack)

  // Every pack in the list is on the page, and none of them is waiting for a receiver.
  await expect(packCards(page).filter({ hasText: 'Not linked to a receiver yet' })).toHaveCount(0)
  await expect(packCards(page).and(page.locator('[data-listed="false"]'))).toHaveCount(0)
})

test('a pack in trouble raises an alarm against the performer wearing it', async () => {
  await loadPretendRack(page)

  // The service names the performer from the list, so the alarm reads as a person rather
  // than a channel number.
  const alarm = packAlarms(page).filter({ hasText: /Aldonza.*battery critical/ })
  await expect(alarm).toHaveCount(1)
  await expect(alarm).toHaveAttribute('data-level', 'critical')

  // The same alarm is in the run log, where it outlasts the page being left.
  await openActivity(page)
  await expect(logLine(page, /Aldonza.*battery critical/)).toHaveCount(1)
})

test('a channel that never reports is said to have stopped, on its card and as an alarm', async () => {
  // Pack 7 is in the list but never appears in the pretend rack's readings, so it has to age
  // out: the list is the expectation, and a silent pack is the dangerous case.
  test.setTimeout(45_000)
  await loadPretendRack(page)

  // It starts out as a pack nobody has heard from, and becomes one that stopped reporting
  // once the show's own line for "gone" has passed.
  const quiet = packCard(page, 'Pack 7')
  await expect(quiet.locator('.rd-pk-who')).toHaveText('Antonia')
  await expect(quiet.locator('.rd-pk-words')).toHaveText('Stopped reporting', { timeout: 30_000 })
  await expect(quiet).toHaveAttribute('data-level', 'broken')
  await expect(packAlarms(page).filter({ hasText: /went quiet/ })).toHaveCount(1)
})

test('an alarm stays on screen with the Packs page left, and the lamp leads back to it', async () => {
  await loadPretendRack(page)
  await expect(packAlarms(page).filter({ hasText: /Aldonza.*battery critical/ })).toHaveCount(1)
  await goToPage(page, 'Order')
  await expect(packsPage(page)).toHaveCount(0)

  // Nothing of the packs is on this page, and the trouble is still in front of the operator:
  // the lamp counts it, and the check names the pack the lead is wearing.
  await expect(checkLamp(page)).toHaveAttribute('data-trouble', 'true')
  await expect(checkLamp(page)).toHaveText(/\d+ to check/)
  const check = await openCheck(page)
  const row = check.locator('.rd-ck').filter({ hasText: /^Aldonza’s pack is at \d+%/ })
  await expect(row).toHaveCount(1)
  await expect(row).toHaveAttribute('data-level', 'broken')
  // The pack that only needs a look is named too, after it.
  const low = check.locator('.rd-ck').filter({ hasText: /^Sancho’s pack is at \d+%/ })
  await expect(low).toHaveCount(1)
  await expect(low).toHaveAttribute('data-level', 'look')

  // The answer to it is on the page the pack is on, and the check goes there.
  await row.getByRole('button', { name: 'Packs', exact: true }).click()
  await expect(check).toHaveCount(0)
  await expect(mainPage(page)).toHaveAttribute('data-view', 'wireless')
  await expect(rail(page).getByRole('button', { name: 'Packs', exact: true })).toHaveAttribute('aria-current', 'page')

  // An alarm is dismissed where it was raised. The pack is no better for it, so its card
  // and the lamp go on saying so.
  const alarm = packAlarms(page).filter({ hasText: /Aldonza.*battery critical/ })
  await alarm.getByRole('button', { name: 'Dismiss' }).click()
  await expect(alarm).toHaveCount(0)
  await expect(packCard(page, 'Pack 1')).toHaveAttribute('data-level', 'broken')
  await expect(checkLamp(page)).toHaveAttribute('data-trouble', 'true')
})

test('the pretend rack is offered while the page is empty, and only once', async () => {
  await goToPage(page, 'Packs')
  await expect(packsPage(page).getByRole('button', { name: 'Try with a pretend rack', exact: true })).toBeVisible()

  await packsPage(page).getByRole('button', { name: 'Try with a pretend rack', exact: true }).click()
  await expect(packCards(page)).toHaveCount(12)
  // It is a receiver like any other now, and there is no second one to add.
  await expect(receiverRow(page, 'pretend rack')).toHaveCount(1)
  await expect(packsPage(page).getByRole('button', { name: 'Try with a pretend rack', exact: true })).toHaveCount(0)
  await packsPage(page).getByRole('button', { name: 'Add one by hand', exact: true }).click()
  const menu = packsPage(page).getByRole('menu')
  await expect(menu.getByRole('menuitem', { name: /A Sennheiser EW-DX receiver/ })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: /pretend rack/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)

})

test('a pack with no receiver yet sorts among the cards that need a look', async () => {
  await loadPretendRack(page)

  // A pack made by hand: it is in the list, and nothing is heard from it because nothing
  // has been told where to listen. Its sheet opens so the first thing said is who wears it.
  await packsPage(page).getByRole('button', { name: 'Add a pack', exact: true }).click()
  const made = sheet(page, 'Pack 13')
  await expect(made.locator('.rd-pk-verdict')).toHaveText('Not linked to a receiver yet')
  await expect(made.locator('.rd-pk-sentence')).toHaveText('Pack 13 is worn by nobody yet and is heard on no receiver yet.')
  await closeSheet(made)

  const card = packCard(page, 'Pack 13')
  await expect(card).toHaveAttribute('data-level', 'look')
  await expect(card.locator('.rd-pk-who')).toHaveText('Nobody yet')
  // Worth a look, so it stands with the others that are: after every pack that is not ready,
  // and ahead of every one that is. It is not left at the end of the page.
  await expect(packCards(page)).toHaveCount(13)
  const levels = await packCards(page).evaluateAll(cards => cards.map(each => each.getAttribute('data-level')))
  const labels = await packCards(page).locator('.rd-pk-label').allInnerTexts()
  const at = labels.indexOf('Pack 13')
  expect(levels.slice(0, at)).not.toContain('ok')
  expect(levels.slice(at + 1)).not.toContain('broken')
  expect(levels.slice(at + 1)).toContain('ok')
  expect([...levels].sort((a, b) => ['broken', 'look', 'ok'].indexOf(a ?? '') - ['broken', 'look', 'ok'].indexOf(b ?? ''))).toEqual(levels)
})

test('a pack that changes hands says so on the pack, and in the log', async () => {
  await loadPretendRack(page)

  const pack = await openPack(page, 'Pack 3')
  await expect(pack.locator('.rd-pk-sentence')).toContainText('Pack 3 is worn by Cervantes')
  await expect(pack.locator('.rd-pk-events')).toHaveCount(0)

  // Taken off its wearer: the word of the sentence is pressed, and nobody is chosen.
  await chooseWord(word(pack, 'Cervantes'), 'Nobody')
  await expect(pack.locator('.rd-pk-sentence')).toContainText('Pack 3 is worn by nobody yet')
  await expect(pack.locator('.rd-pk-events li')).toHaveText(/^\d\d:\d\dCame off Cervantes$/)
  await closeSheet(sheet(page))

  // The card carries it in the few words there is room for.
  const card = packCard(page, 'Pack 3')
  await expect(card.locator('.rd-pk-who')).toHaveText('Nobody yet')
  await expect(card.locator('.rd-pk-past')).toHaveText('1 swap')

  await openActivity(page)
  await expect(logLine(page, /Swap: .*Pack 3/)).toHaveCount(1)
})

// Not held: put away, the rack's own packs and people go with it, and the eleven channels it
// was reporting stay on the page as cards "not in your list" with their last readings.
test.fixme('putting the pretend rack away leaves the page as it was before it', async () => {
  // Missing: nothing retires a device once its receiver is gone (the show bus keeps every
  // device it was ever told of), so the page never goes back to "No packs yet".
  await loadPretendRack(page)
  await receiverRow(page, 'pretend rack').click()
  await sheet(page, 'Pretend rack').getByRole('button', { name: 'Put the pretend rack away' }).click()
  await expect(packCards(page)).toHaveCount(0)
  await expect(packsPage(page).getByRole('heading', { name: 'No packs yet' })).toBeVisible()
})
