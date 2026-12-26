/**
 * What a GO press may land on.
 *
 * GO is the one control an operator presses without looking, so the press has to land on
 * whatever is in front of them, and each surface that can be in front of them is on trial
 * here. The rule it is tried against depends on the surface:
 *
 * - A page is not in the way. The transport is on screen on every page of the Build room and
 *   in both dark rooms, so Space is GO there whatever control has the focus, and that control
 *   is not pressed as well.
 * - A sheet, and the pre-show check, stand the transport down: the operator is setting
 *   something up, not running it. Space does nothing to the show behind it, and its Escape
 *   closes it and nothing else. Closing it hands the keyboard back.
 * - An open menu or an open word keeps the keys typed into it: Space presses the choice that
 *   has the focus, and Escape puts the menu or the word down without stopping the show.
 *
 * A key held down is one press on every one of them: its repeats fire nothing and stop nothing.
 *
 * A text field keeps the space it is given: the rule is about surfaces taking a press
 * they were not asked for, not about typing.
 */
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  addCue, chooseRoom, connectionSwitch, cueAction, cueName, currentPage, expectNext, expectRunning,
  expectSelected, fileMenu, goButton, goToPage, mainPage, nameCue, openAddMenu, openCheck, openFileMenu, openFromRecent,
  openSetup, openWord, pressAt, presses, press, selectPress, sentence, setGuardWindow, sheet, standby,
  stopEverything, transport, typeWord, waitUntilNothingRuns, word, wordEditor, checkLamp, type PageName
} from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  // The first wait is far longer than any test here gives it, so "still running" is never a
  // race with the cue ending by itself.
  await selectPress(pressAt(page, 0))
  await typeWord(word(sentence(page), '2s'), 30)
  // These tests press GO one after another, and the firing window would drop a press that
  // follows the last test's as a bounce. That window is the trigger-guard spec's.
  await setGuardWindow(page, 0)
})

test.afterAll(async () => {
  await closeApp(app)
})

/** Nothing running, nothing open, the running order up, and the first cue selected: GO fires it or nothing did. */
async function standOnTheFirstCue(): Promise<void> {
  await stopEverything(page)
  if (await currentPage(page) !== 'Order') await goToPage(page, 'Order')
  await selectPress(pressAt(page, 0))
}

/**
 * GO fired once: the cue the selection stood on is running, and the selection has advanced
 * by one. A second GO would have started the next cue and left nothing selected.
 */
async function expectTheFirstCueFired(): Promise<void> {
  await expectRunning(pressAt(page, 0))
  await expectSelected(pressAt(page, 1))
  await expectRunning(pressAt(page, 1), false)
}

/** No GO landed: nothing is running and GO still names the first cue. */
async function expectNothingFired(): Promise<void> {
  await expect(transport(page)).toHaveAttribute('data-running', '0')
  await expect(standby(page)).toHaveText('1 Wait')
}

test('the space bar fires the cue the selection is standing on', async () => {
  await standOnTheFirstCue()
  await page.keyboard.press('Space')
  await expectTheFirstCueFired()
})

/** A key held down: the press, then the repeats the system sends until it is let go. */
async function hold(key: string, repeats = 5): Promise<void> {
  // Playwright sends a second down of a key that is still down as a repeat, as the system does.
  for (let i = 0; i <= repeats; i++) await page.keyboard.down(key)
  await page.keyboard.up(key)
}

test('the space bar held down is one GO', async () => {
  await standOnTheFirstCue()
  await hold('Space')
  await expectTheFirstCueFired()
})

test('Enter held down on the GO button is one GO', async () => {
  await standOnTheFirstCue()
  await goButton(page).focus()
  await hold('Enter')
  await expectTheFirstCueFired()
})

test('Escape held down closes an open word and does not go on to stop the show', async () => {
  await standOnTheFirstCue()
  await page.keyboard.press('Space')
  await expectTheFirstCueFired()
  await openWord(word(sentence(page), '2s'))
  await hold('Escape')
  await expect(wordEditor(page)).toHaveCount(0)
  await expectRunning(pressAt(page, 0))
})

for (const name of ['Script', 'Mics', 'Packs', 'Lights', 'Screens', 'Activity', 'Settings'] as PageName[]) {
  test(`the ${name} page is not in the way: the space bar is GO from it`, async () => {
    await standOnTheFirstCue()
    await goToPage(page, name)

    // The focus is on the rail button that was just pressed. The transport is still on screen.
    await page.keyboard.press('Space')

    await expect(transport(page)).toHaveAttribute('data-running', '1')
    await expect(standby(page)).toHaveText('2 Wait')
    await goToPage(page, 'Order')
    await expectTheFirstCueFired()
  })
}

test('on the Settings page the press is GO’s, and the control under the focus is not pressed as well', async () => {
  await standOnTheFirstCue()
  await page.keyboard.press('Control+,')
  await expect(mainPage(page)).toHaveAttribute('data-view', 'settings')

  // A switch, which Space would flip: the one place a stolen space bar would be least
  // forgivable is a press that fires the show and changes a setting with it.
  const flip = connectionSwitch(page, 'Network watch')
  const before = await flip.getAttribute('aria-checked')
  await flip.focus()
  await page.keyboard.press('Space')

  await expect(transport(page)).toHaveAttribute('data-running', '1')
  await expect(flip).toHaveAttribute('aria-checked', before ?? '')
  await goToPage(page, 'Order')
  await expectTheFirstCueFired()
})

test('a sheet stands the transport down', async () => {
  await standOnTheFirstCue()
  const remote = await openSetup(page, 'Remote control')

  // The press comes from inside the sheet, with the focus on one of its words.
  await remote.locator('.rd-tok').first().focus()
  await page.keyboard.press('Space')

  await expect(remote).toBeVisible()
  await expectNothingFired()

  // Closing it hands the keyboard back to the show.
  await page.keyboard.press('Escape')
  await expect(remote).toHaveCount(0)
  await page.keyboard.press('Space')
  await goToPage(page, 'Order')
  await expectTheFirstCueFired()
})

test('the sheet’s Escape closes the sheet and nothing else', async () => {
  await standOnTheFirstCue()
  await page.keyboard.press('Space')
  await expectTheFirstCueFired()

  const remote = await openSetup(page, 'Remote control')
  await page.keyboard.press('Escape')

  // One press, one thing: the sheet closes, and the cue behind it is still running. An
  // Escape that also stopped the show would cut a cue nobody asked to cut.
  await expect(remote).toHaveCount(0)
  await expect(transport(page)).toHaveAttribute('data-running', '1')

  // With nothing open, the same key is the show's.
  await page.keyboard.press('Escape')
  await waitUntilNothingRuns(page)
})

test('the History sheet stands the transport down, and a press on its Close is not a GO as well', async () => {
  await standOnTheFirstCue()
  await fileMenu(page, 'history')
  const history = sheet(page, 'History')
  await expect(history).toBeVisible()

  await page.keyboard.press('Space')
  await expect(history).toBeVisible()
  await expectNothingFired()
  await expectSelected(pressAt(page, 0))

  // Space on the button that closes it presses that button, and that is all it does.
  await history.getByRole('button', { name: 'Close', exact: true }).focus()
  await page.keyboard.press('Space')
  await expect(history).toHaveCount(0)
  await expectNothingFired()

  await page.keyboard.press('Space')
  await expectTheFirstCueFired()
})

test('an open menu keeps the press: Space presses the choice under the focus, not GO', async () => {
  await standOnTheFirstCue()
  const menu = await openAddMenu(page)
  // The arrows walk the menu and leave the selection behind it where it was.
  for (const _ of ['Sound', 'Fade', 'Stop', 'Wait']) await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('button', { name: 'Wait', exact: true })).toBeFocused()
  await expectSelected(pressAt(page, 0))

  await page.keyboard.press('Space')

  // The choice was made and the show did not move: a third cue, after the first, nothing running.
  await expect(menu).toHaveCount(0)
  await expect(presses(page)).toHaveCount(3)
  await expectSelected(pressAt(page, 1))
  await expect(transport(page)).toHaveAttribute('data-running', '0')

  // The order goes back to its two cues for the tests after this one.
  await cueAction(page, 'Delete').click()
  await expect(presses(page)).toHaveCount(2)
})

test('the pre-show check stands the transport down', async () => {
  // A show whose one audio file is not on this machine: the lamp says there is something to
  // check, and the check that opens from it covers a show that may already be running.
  const showDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-go-press-'))
  const cuerunner = path.join(showDir, 'Go Press.cuerunner')
  fs.writeFileSync(
    cuerunner,
    JSON.stringify(
      {
        version: 1,
        id: 'w-go-press',
        name: 'Go Press',
        createdAt: new Date().toISOString(),
        audioSettings: { outputDeviceId: 'default' },
        midiSettings: { outputPortName: '' },
        cues: [
          {
            id: 'a1',
            number: '1',
            name: 'Walk-in Music',
            colorLabel: 'none',
            parentId: null,
            preWait: 0,
            postWait: 0,
            timelineOffset: 0,
            duration: 500,
            advance: 'none',
            isArmed: true,
            notes: '',
            type: 'audio',
            filePath: path.join(showDir, 'media', 'not-here.wav'),
            startTime: 0,
            endTime: null,
            fadeInDuration: 0,
            volume: 1,
            pan: 0,
            outputs: null,
            loopCount: 0,
            playbackRate: 1,
            trim: 1
          }
        ]
      },
      null,
      2
    )
  )

  let second: { app: ElectronApplication; page: Page; userDataDir: string } | null = null
  try {
    second = await launchApp()
    const other = second.page
    await openFromRecent(other, second.userDataDir, cuerunner)
    await expect(press(other, 'Walk-in Music')).toBeVisible()
    // Its own Wait cues: the cue under the selection has to be one that runs. What is
    // missing is the media the lamp is reporting, not the running order.
    await selectPress(press(other, 'Walk-in Music'))
    await addCue(other, 'Wait')
    await addCue(other, 'Wait')
    await typeWord(word(sentence(other), '2s'), 30)
    await expect(presses(other)).toHaveCount(3)

    // The selection is made before the order is covered.
    await selectPress(pressAt(other, 2))
    // The lost file is one of the things the lamp is counting.
    await expect(checkLamp(other)).toHaveText(/^\d+ to check$/)
    const check = await openCheck(other)
    await expect(check).toContainText('1 Walk-in Music has lost its file')
    await other.keyboard.press('Space')

    // The check owns the keyboard: the cue the selection was standing on has not moved.
    await expect(check).toBeVisible()
    await expect(transport(other)).toHaveAttribute('data-running', '0')

    // Putting it away hands the keyboard back to the show.
    await other.keyboard.press('Escape')
    await expect(check).toHaveCount(0)
    await expectSelected(pressAt(other, 2))
    await other.keyboard.press('Space')
    await expectRunning(pressAt(other, 2))
    await expect(standby(other)).toHaveText('End of the show')
  } finally {
    if (second !== null) await closeApp(second.app)
    fs.rmSync(showDir, { recursive: true, force: true })
  }
})

test('a text field keeps the space it is given', async () => {
  await standOnTheFirstCue()
  const name = cueName(page)
  await name.fill('Walk')
  await name.press('Space')

  // The space went into the name, and the show did not move: a field is the one surface
  // allowed to keep the press, because a space in a name is a space.
  await expect(name).toHaveValue('Walk ')
  await expectSelected(pressAt(page, 0))
  await expect(transport(page)).toHaveAttribute('data-running', '0')

  await nameCue(page, 'Wait')
})

test('an open word keeps the keys typed into it', async () => {
  await standOnTheFirstCue()
  // A word that offers choices: the focus is on the word, and nothing here is a text field.
  const editor = await openWord(word(sentence(page), 'wait for GO'))
  await page.keyboard.press('Space')
  await page.keyboard.press('p')

  await expect(editor).toBeVisible()
  await expectNothingFired()
  await expectSelected(pressAt(page, 0))

  // A word that is typed: the keys go into its field.
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  const typed = await openWord(word(sentence(page), '30s'))
  await typed.locator('input').press('Space')
  await typed.locator('input').press('p')
  await expect(typed).toBeVisible()
  await expectNothingFired()

  // What the field made of those keys is the field's business; the wait is typed back.
  await typed.locator('input').fill('30')
  await typed.locator('input').press('Enter')
  await expect(wordEditor(page)).toHaveCount(0)
  await expect(sentence(page)).toHaveText('Wait 30s. Then wait for GO.')
})

test('Escape puts an open menu or an open word down without stopping the show', async () => {
  // The menu's own Escape and the transport's Escape are the same key: put the menu
  // down is what the operator meant, and the cue behind it keeps playing.
  await standOnTheFirstCue()
  await page.keyboard.press('Space')
  await expectTheFirstCueFired()

  const add = await openAddMenu(page)
  await page.keyboard.press('Escape')
  await expect(add).toHaveCount(0)
  await expectRunning(pressAt(page, 0))

  const file = await openFileMenu(page)
  await page.keyboard.press('Escape')
  await expect(file).toHaveCount(0)
  await expectRunning(pressAt(page, 0))

  await selectPress(pressAt(page, 0))
  const editor = await openWord(word(sentence(page), 'wait for GO'))
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await expectRunning(pressAt(page, 0))

  // And with nothing open it is Stop again.
  await page.keyboard.press('Escape')
  await waitUntilNothingRuns(page)
})

for (const room of ['Rehearse', 'Show'] as const) {
  test(`the space bar is GO in the ${room} room, and Escape is Stop`, async () => {
    await standOnTheFirstCue()
    await chooseRoom(page, room)
    await expectNext(pressAt(page, 0))

    await page.keyboard.press('Space')
    await expectRunning(pressAt(page, 0))
    await expectNext(pressAt(page, 1))

    await page.keyboard.press('Escape')
    await waitUntilNothingRuns(page)
    await chooseRoom(page, 'Build')
  })
}
