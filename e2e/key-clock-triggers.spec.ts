// A key and a time of day as ways of firing a cue, each a sentence under it. The key: taken by
// pressing it, refused where the app already answers it, and firing its cue from the running
// order. The time of day: the window's clock is handed in (`window.__cuerunnerClock`), so the
// spec decides what time it is: on time, and a time that went by while the machine was asleep,
// skipped or fired late as the sentence says.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import {
  addCue, addLine, chooseWord, cueName, expectRunning, expectSelected, line, logAbout, openActivity, openWord,
  pressNumbered, selectPress, sentence, typeWord, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

/**
 * Two waits, numbered 1 and 2, the second left selected. Each is long enough that one a
 * trigger fired is still running whenever the assertion gets to it, so "not running" means
 * it was never fired and not that it has already finished.
 */
async function twoWaits(): Promise<void> {
  for (let i = 0; i < 2; i++) {
    await addCue(page, 'Wait')
    await typeWord(word(sentence(page), '2s'), 30)
  }
}

test('a key fires its cue, and a key the app answers is refused with what it does', async () => {
  // A key is shown the way this machine's keyboard labels it: ⇧F7 on a Mac, Shift+F7 elsewhere.
  const mac = process.platform === 'darwin'
  const shown = mac ? '⇧F7' : 'Shift+F7'
  await twoWaits()

  await addLine(page, 'A key to fire it')
  const editor = wordEditor(page)
  const catcher = editor.getByRole('button', { name: 'Press the key now' })
  await expect(catcher).toBeFocused()

  // Space is GO: a trigger on it would fire twice. The press is taken here and fires nothing.
  await page.keyboard.press('Space')
  await expect(editor).toContainText('Space is the app’s key for GO.')
  await expect(page.locator('.rd-desk')).toHaveAttribute('data-running', '0')
  // A menu's key is named as the keyboard has it, never as the stored Mod+S.
  await editor.locator('input').fill('Mod+S')
  await expect(editor).toContainText(`${mac ? '⌘S' : 'Ctrl+S'} is the app’s key for save.`)
  // Neither was kept: the sentence still has no key, and its word is still open for one.
  await expect(word(line(page, /Also fires when/), 'a key')).toHaveAttribute('data-open', 'true')

  // Taken off the keyboard, the way an operator sets one.
  await catcher.focus()
  await page.keyboard.press('Shift+F7')
  await expect(editor).toHaveCount(0)
  await expect(line(page, `Also fires when ${shown} is pressed.`)).toHaveCount(1)
  // Choosing the key was not a press of it.
  await expectRunning(pressNumbered(page, '2'), false)

  // From the running order, not from a field: the key fires cue 2 and GO's place is left alone.
  await selectPress(pressNumbered(page, '1'))
  await page.keyboard.press('Shift+F7')
  await expectRunning(pressNumbered(page, '2'))
  await expectRunning(pressNumbered(page, '1'), false)
  await expectSelected(pressNumbered(page, '1'))
  await openActivity(page)
  await expect(logAbout(page, '2 Wait').filter({ hasText: `Triggered by the key ${shown}` })).toHaveCount(1)
})

test('a key is not taken from a field being typed in', async () => {
  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), '2s'), 30)
  await addLine(page, 'A key to fire it')
  // Typed, for a key this keyboard does not have to hand.
  const field = wordEditor(page).locator('input')
  await field.fill('F8')
  await field.press('Enter')
  await expect(line(page, 'Also fires when F8 is pressed.')).toHaveCount(1)

  await cueName(page).focus()
  await page.keyboard.press('F8')
  // A firing is written down as the key is heard, and nothing was.
  await openActivity(page)
  await expect(logAbout(page, '1 Wait')).toHaveCount(0)
  await expect(page.locator('.rd-desk')).toHaveAttribute('data-running', '0')

  // Out of the field, the same key fires it.
  await page.keyboard.press('F8')
  await expect(logAbout(page, '1 Wait').filter({ hasText: 'Triggered by the key F8' })).toHaveCount(1)
  await expect(page.locator('.rd-desk')).toHaveAttribute('data-running', '1')
})

interface HandedClock {
  /** Puts the clock at this time today, running on from there. */
  set: (hours: number, minutes: number, seconds: number) => Promise<void>
  /** Moves the clock on in one step, as a machine that slept does. */
  jump: (ms: number) => Promise<void>
  /** Waits until the app has looked at the clock again: what it holds now has been checked. */
  looked: () => Promise<void>
}

/** Hands the window a clock that starts at this time today. */
async function clockAt(hours: number, minutes: number, seconds: number): Promise<HandedClock> {
  type State = { at: number; from: number; reads: number }
  const set = async (h: number, m: number, s: number): Promise<void> => {
    await page.evaluate(([hh, mm, ss]) => {
      const start = new Date()
      start.setHours(hh, mm, ss, 0)
      const w = window as unknown as { __cuerunnerClock?: () => number; __cuerunnerClockState?: { at: number; from: number; reads: number } }
      const state = w.__cuerunnerClockState ?? { at: 0, from: 0, reads: 0 }
      state.at = start.getTime()
      state.from = Date.now()
      w.__cuerunnerClockState = state
      w.__cuerunnerClock = () => { state.reads++; return state.at + (Date.now() - state.from) }
    }, [h, m, s])
  }
  const reads = (): Promise<number> =>
    page.evaluate(() => (window as unknown as { __cuerunnerClockState: State }).__cuerunnerClockState.reads)
  await set(hours, minutes, seconds)
  return {
    set,
    jump: async (ms: number) => {
      await page.evaluate(by => {
        (window as unknown as { __cuerunnerClockState: State }).__cuerunnerClockState.at += by
      }, ms)
    },
    looked: async () => {
      const before = await reads()
      await expect.poll(reads).toBeGreaterThan(before)
    }
  }
}

/** Adds a time of day to the selected cue, and how it treats a time the show was not open for. */
async function addClock(time: string, lateWithinMinutes?: number): Promise<void> {
  await addLine(page, 'A time of day')
  const field = wordEditor(page).locator('input')
  await field.fill(time)
  await field.press('Enter')
  const said = line(page, new RegExp(`Also fires at ${time} every day`))
  await expect(said).toContainText('If the show is not open at that moment, it is skipped.')
  if (lateWithinMinutes === undefined) return
  const editor = await openWord(word(said, 'is skipped'))
  await editor.getByRole('button', { name: 'fires late, if it is no more than' }).click()
  await editor.locator('input[type="number"]').fill(String(lateWithinMinutes))
  await page.keyboard.press('Enter')
  await expect(said).toContainText(`it fires up to ${lateWithinMinutes} min late.`)
}

test('a time of day fires its cue when the clock runs through it', async () => {
  await twoWaits()
  // Whatever time the machine running the spec thinks it is, here it is twenty past three.
  const clock = await clockAt(3, 20, 0)
  await addClock('03:30')
  await expect(line(page, /Also fires at/)).toHaveText(/Also fires at 03:30 every day\. If the show is not open at that moment, it is skipped\./)
  await clock.looked()
  await expectRunning(pressNumbered(page, '2'), false)

  // Two seconds before the time, and the clock runs through it.
  await clock.set(3, 29, 58)
  await expectRunning(pressNumbered(page, '2'), true)
  await expectRunning(pressNumbered(page, '1'), false)
  await openActivity(page)
  await expect(logAbout(page, '2 Wait').filter({ hasText: 'Triggered by the clock at 03:30:00' })).toHaveCount(1)
})

test('a time the machine slept through is skipped and said, or fired late within its grace', async () => {
  await twoWaits()
  const clock = await clockAt(4, 0, 0)
  await selectPress(pressNumbered(page, '1'))
  await addClock('04:10')
  await selectPress(pressNumbered(page, '2'))
  await addClock('04:10', 15)
  // The app has seen four o'clock with both times written: what follows is time it did not see.
  await clock.looked()

  // Asleep for a quarter of an hour: one check, fifteen minutes on.
  await clock.jump(15 * 60_000)
  await expectRunning(pressNumbered(page, '2'), true)
  await expectRunning(pressNumbered(page, '1'), false)
  await openActivity(page)
  const missed = logAbout(page, '1 Wait').filter({ hasText: 'missed its 04:10:00 time while the show was closed or the machine asleep — not fired' })
  await expect(missed).toHaveCount(1)
  await expect(missed).toHaveAttribute('data-problem', 'true')
  await expect(logAbout(page, '2 Wait').filter({ hasText: 'Triggered late by the clock: 04:10:00' })).toHaveCount(1)
})

test('a time that fires late can be put back to skipped, where it is said', async () => {
  await addCue(page, 'Wait')
  await addClock('19:30', 15)
  const said = line(page, /Also fires at 19:30/)
  await chooseWord(word(said, 'fires up to 15 min late'), 'is skipped')
  await expect(said).toContainText('it is skipped.')
})
