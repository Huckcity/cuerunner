/**
 * A length is never written with a sixtieth second.
 *
 * A length split into minutes and seconds, with the seconds then rounded on their own, reads
 * 59.96 s as "60s" and 1:59.97 as "1:60". What is shown is rounded first, and the minutes are
 * taken from that. The row writes tenths only under ten seconds, where they can be told apart.
 */
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import { addCue, pressAt, sentence, typeWord } from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
  await addCue(page, 'Wait')
})

test.afterAll(async () => {
  await closeApp(app)
})

for (const [seconds, shown] of [
  ['59.96', '1:00'], ['119.97', '2:00'], ['59.4', '59s'], ['9.96', '10s'], ['9.94', '9.9s'], ['61', '1:01']
] as const) {
  test(`a wait of ${seconds} s reads ${shown} on its row`, async () => {
    // The wait's length is the one word of its sentence that is a time.
    await typeWord(sentence(page).locator('.rd-tok').first(), seconds)
    await expect(pressAt(page, 0).locator('.rd-thing-time')).toHaveText(shown)
  })
}
