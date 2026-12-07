// The Control cue, from the Add menu to the cues it acts on: a verb, the cues it is done to,
// and a GO that does that verb to them — start, jump to, skip — and then is over.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addCue, addList, chooseWord, expectDisarmed, expectRunning, expectSelected, go, goToList, listNames,
  lists, logLine, nameCue, openActivity, pickCues, press, pressNumbered, runningPresses, selectPress, sentence, setGuardWindow,
  standby, typeWord, undo, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

/** A wait long enough to still be running when it is read. */
async function addWait(name: string): Promise<void> {
  await addCue(page, 'Wait')
  await nameCue(page, name)
  await typeWord(word(sentence(page), '2s'), 30)
}

/** Three waits, then a Control cue after them, left selected. */
async function threeWaitsAndAControl(): Promise<void> {
  for (const name of ['One', 'Two', 'Three']) await addWait(name)
  await addCue(page, 'Control')
  await nameCue(page, 'Desk')
  await expect(pressNumbered(page, '4')).toHaveCount(1)
  // A new one starts cues, and has none to start yet.
  await expect(sentence(page)).toHaveText(/^Start a cue to choose\. Then wait for GO\./)
}

test('a Control cue starts every cue it names, and leaves the rest', async () => {
  await threeWaitsAndAControl()
  await pickCues(word(sentence(page), 'a cue to choose'), { number: '1' }, { number: '3' })
  await expect(sentence(page)).toHaveText(/^Start One and Three\. Then wait for GO\./)

  await go(page, 'key')

  await expectRunning(pressNumbered(page, '1'))
  await expectRunning(pressNumbered(page, '3'))
  await expectRunning(pressNumbered(page, '2'), false)
  // Why a cue nobody pressed for is running is said in the log.
  await openActivity(page)
  await expect(logLine(page, 'started by 4 · Desk')).toHaveCount(2)
})

test('Jump to moves the hand to a cue and fires nothing', async () => {
  await threeWaitsAndAControl()
  await chooseWord(word(sentence(page), 'Start'), 'Jump to')
  await expect(sentence(page)).toHaveText(/^Jump to a cue to choose without firing anything\./)
  // A jump lands on one cue: choosing it closes the list.
  await pickCues(word(sentence(page), 'a cue to choose'), { number: '2' })
  await expect(sentence(page)).toHaveText(/^Jump to Two without firing anything\./)

  await go(page, 'key')

  await expectSelected(pressNumbered(page, '2'))
  await expect(standby(page)).toHaveText('2 Two')
  await expect(runningPresses(page)).toHaveCount(0)
})

test('Skip takes its cues out of tonight’s show, as an edit that undo puts back', async () => {
  await threeWaitsAndAControl()
  await chooseWord(word(sentence(page), 'Start'), 'Skip')
  await pickCues(word(sentence(page), 'a cue to choose'), { number: '2' })
  await expect(sentence(page)).toHaveText(/^Skip Two, so GO passes it by\./)

  await go(page, 'key')

  await expectDisarmed(pressNumbered(page, '2'))
  await expectDisarmed(pressNumbered(page, '1'), false)

  await undo(page)
  await expectDisarmed(pressNumbered(page, '2'), false)
})

test('a Control cue aimed at nothing does nothing, and says so', async () => {
  await threeWaitsAndAControl()
  // Unfinished, the word reads as something still to do.
  await expect(word(sentence(page), 'a cue to choose').locator('.rd-unset')).toBeVisible()

  await go(page, 'key')

  await expect(runningPresses(page)).toHaveCount(0)
  await openActivity(page)
  await expect(logLine(page, 'no cue chosen')).toHaveCount(1)
})

test('across lists: Jump to moves its cue’s own list, and Start fires a cue in another list', async () => {
  // Presses here follow one another at once, on purpose.
  await setGuardWindow(page, 0)
  // Two lists: the first with cues 1–3, and Effects with 4 and 5, its hand left on 5.
  for (const name of ['One', 'Two', 'Three']) await addWait(name)
  await addList(page, 'Effects')
  await expect(lists(page)).toHaveCount(2)
  for (const name of ['Four', 'Five']) await addWait(name)
  await expectSelected(pressNumbered(page, '5'))
  const [first] = await listNames(page)
  await goToList(page, first)

  // In the first list, a Jump to aimed at cue 4 of the other list, and a Start aimed at cue 5.
  await selectPress(pressNumbered(page, '3'))
  await addCue(page, 'Control')
  await nameCue(page, 'Jump')
  await chooseWord(word(sentence(page), 'Start'), 'Jump to')
  await pickCues(word(sentence(page), 'a cue to choose'), { number: '4' })
  await expect(sentence(page)).toHaveText(/^Jump to Four without firing anything\./)
  await addCue(page, 'Control')
  await nameCue(page, 'Begin')
  await pickCues(word(sentence(page), 'a cue to choose'), { number: '5' })
  await expect(sentence(page)).toHaveText(/^Start Five\./)

  await selectPress(press(page, 'Jump'))
  await go(page, 'key')
  // The first list stays in front; its own hand went on to the next cue, as GO's does.
  await expect(lists(page).first()).toHaveAttribute('data-on', 'true')
  await expectSelected(press(page, 'Begin'))
  await go(page, 'key')

  // The other list's hand is on cue 4 now, and cue 5 — in that list — was started.
  await goToList(page, 'Effects')
  await expectSelected(pressNumbered(page, '4'))
  await expectRunning(pressNumbered(page, '5'))
})
