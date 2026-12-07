// A cue skipped tonight, read on its row: struck through and dimmed, a group the same way.
// And what a group's row says of its length: nothing while it is empty, and the end of the
// last thing inside it once it runs them together.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import {
  addClause, addCue, chooseWord, cueAction, cuePanel, expectDisarmed, press, pressAt, presses, selectPress, sentence,
  typeWord, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
})

test.afterAll(async () => {
  await closeApp(app)
})

/** How a row's name is drawn: struck through or not, and how strongly. */
function nameDrawn(row: Locator): Promise<{ struck: boolean; opacity: number }> {
  return row.locator('.rd-title').evaluate(title => ({
    struck: getComputedStyle(title).textDecorationLine.includes('line-through'),
    opacity: Number(getComputedStyle(title.closest('.rd-what')!).opacity)
  }))
}

test('a cue skipped tonight is struck through and dimmed on its row', async () => {
  await addCue(page, 'Wait')
  const row = pressAt(page, 0)
  await expectDisarmed(row, false)
  expect(await nameDrawn(row)).toEqual({ struck: false, opacity: 1 })

  // The new cue is the one held; the eye in the panel's head takes it out of tonight's show.
  await cueAction(page, 'Skip this cue tonight').click()

  await expectDisarmed(row)
  const drawn = await nameDrawn(row)
  expect(drawn.struck).toBe(true)
  expect(drawn.opacity).toBeLessThan(1)
  // The eye now reads as the way back, and says it is on.
  await expect(cueAction(page, 'Put this cue back in the show')).toHaveAttribute('data-on', 'true')
})

test('putting the cue back clears the mark', async () => {
  await cueAction(page, 'Put this cue back in the show').click()
  const row = pressAt(page, 0)
  await expectDisarmed(row, false)
  expect(await nameDrawn(row)).toEqual({ struck: false, opacity: 1 })
})

test('a group is marked the same way when it is skipped', async () => {
  // The Wait is the one held, so the new group lands after it, a press of its own.
  await addCue(page, 'Group')
  await expect(presses(page)).toHaveCount(2)
  const row = press(page, 'Group')
  await expectDisarmed(row, false)

  await cueAction(page, 'Skip this cue tonight').click()
  await expectDisarmed(row)
  expect((await nameDrawn(row)).struck).toBe(true)

  // A group with nothing inside it has no length to give: its row says it is empty.
  await expect(row.locator('.rd-thing-words')).toHaveText('empty')
  await expect(row.locator('.rd-thing-time')).toHaveCount(0)

  await cueAction(page, 'Put this cue back in the show').click()
  await expectDisarmed(row, false)
})

test('a group that runs its things together reads the end of the last of them', async () => {
  const row = press(page, 'Group')
  await selectPress(row)
  await chooseWord(word(sentence(page), 'one after another'), 'together, each at its own time')

  // First thing inside: a wait of 9s, from the moment of GO.
  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), '2s'), 9)
  await expect(row.locator('.rd-thing-time')).toHaveText('9s')

  // Second: a stop, 12s in. It takes no time itself, so the group now ends where it starts.
  await addCue(page, 'Stop')
  await addClause(page, 'A delay first')
  await wordEditor(page).locator('input').fill('12')
  await wordEditor(page).locator('input').press('Enter')
  await expect(sentence(page)).toContainText('After 12s, stop')

  // The group is still one press, with two things in it, and its row reads the later end.
  await expect(presses(page)).toHaveCount(2)
  await selectPress(row)
  await expect(cuePanel(page).locator('.rd-para-item')).toHaveCount(2)
  await expect(row.locator('.rd-thing-sum .rd-thing-time')).toHaveText('12s')

  // Bring the stop forward and the wait is the last thing to end again.
  await cuePanel(page).locator('.rd-para-name', { hasText: 'Stop' }).click()
  await typeWord(word(sentence(page), '12s'), 4)
  await selectPress(row)
  await expect(row.locator('.rd-thing-sum .rd-thing-time')).toHaveText('9s')
})
