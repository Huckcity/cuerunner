// A cue says what was kept.
//
// A value typed into a field and then left used to give no sign that it took, and the field
// had to say so itself. A cue here has no fields that stand for what is stored: a value is a
// word of its sentence, the field it opens holds only what is being typed, and the word under
// it reads what the cue now holds. So the sign is the sentence: it says the new value as soon
// as the field reads as one, goes on saying it once the field is gone, and says the old one
// while the field holds nothing that can be kept.
//
// The same for a number that is kept only when its field is left (when a quiet pack counts as
// gone) is held in settings.spec.ts.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import { addCue, openWord, pressAt, selectPress, sentence, word, wordEditor } from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  await selectPress(pressAt(page, 0))
  await expect(sentence(page)).toHaveText('Wait 2s. Then wait for GO.')
})

test.afterEach(async () => {
  await closeApp(app)
})

test('a word says the value typed into it while its field is still open, and goes on saying it', async () => {
  const editor = await openWord(word(sentence(page), '2s'))
  const field = editor.locator('input')
  await expect(field).toHaveValue('2')
  await field.fill('4.5')

  // The field is still open, and the cue already says it: the word, and the row's length.
  await expect(word(sentence(page), '4.5s')).toBeVisible()
  await expect(word(sentence(page), '2s')).toHaveCount(0)
  await expect(pressAt(page, 0).locator('.rd-thing-time')).toHaveText('4.5s')

  await field.press('Enter')
  await expect(wordEditor(page)).toHaveCount(0)
  await expect(sentence(page)).toHaveText('Wait 4.5s. Then wait for GO.')

  // It took: the cue says it after another has been looked at, and its field opens on it.
  await selectPress(pressAt(page, 1))
  await expect(sentence(page)).toHaveText('Wait 2s. Then wait for GO.')
  await selectPress(pressAt(page, 0))
  await expect(sentence(page)).toHaveText('Wait 4.5s. Then wait for GO.')
  await expect((await openWord(word(sentence(page), '4.5s'))).locator('input')).toHaveValue('4.5')
})

test('a field holding nothing that can be kept changes nothing, and a value typed back leaves the cue as it was', async () => {
  const editor = await openWord(word(sentence(page), '2s'))
  const field = editor.locator('input')

  // Emptied on the way to another number: the word goes on saying what the cue holds.
  await field.fill('')
  await expect(word(sentence(page), '2s')).toBeVisible()
  await expect(pressAt(page, 0).locator('.rd-thing-time')).toHaveText('2s')

  // Typed away and typed back, the sentence ends where it began.
  await field.fill('9')
  await expect(word(sentence(page), '9s')).toBeVisible()
  await field.fill('2')
  await expect(word(sentence(page), '2s')).toBeVisible()
  await field.press('Enter')
  await expect(wordEditor(page)).toHaveCount(0)
  await expect(sentence(page)).toHaveText('Wait 2s. Then wait for GO.')
  await expect(pressAt(page, 0).locator('.rd-thing-time')).toHaveText('2s')

  // Left empty, the field is put down with nothing kept: the cue is not a wait of no length.
  await (await openWord(word(sentence(page), '2s'))).locator('input').fill('')
  await page.keyboard.press('Enter')
  await expect(wordEditor(page)).toHaveCount(0)
  await expect(sentence(page)).toHaveText('Wait 2s. Then wait for GO.')
})
