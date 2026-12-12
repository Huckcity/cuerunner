// Settings, as the window has them: a page of sentences at the foot of the rail, a sheet for
// each connection's own set-up, sound in the Sound sheet, and the lines a radio mic is judged
// by on the Packs page beside the packs.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { launchApp, closeApp } from './helpers'
import {
  chooseWord, closeSheet, connectionSwitch, goToPage, mainPage, openSettings, openSetup, openWord, packsPage, presses,
  rail, settingsRow, sheet, typeWord, word, wordEditor
} from './window'
import type { PlaybackDevHarness } from '../src/main/safety/devHarness'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
})

test.afterAll(async () => {
  await closeApp(app)
})

test.beforeEach(async () => {
  // Each test starts with nothing over the window, wherever the one before it stopped: a test
  // that failed with a word or a sheet open must not take the rest of the file with it.
  if (await wordEditor(page).count() > 0) await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)
  if (await sheet(page).count() > 0) await closeSheet(sheet(page))
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

/** The Sound sheet, opened from the Settings row that says where sound comes out. */
async function openSound(): Promise<Locator> {
  await openSettings(page)
  await settingsRow(page, 'Sound comes out of').getByRole('button', { name: 'Change', exact: true }).click()
  const sound = sheet(page, 'Sound')
  await expect(sound).toBeVisible()
  return sound
}

/** The sentence the Sound sheet opens with: the device and how it is run, each a word to press. */
function soundSentence(sound: Locator): Locator {
  return sound.locator('[data-step="sound"] .rd-so-say')
}

/** The Sound sheet's second step: the engine's own readings, for someone chasing a crackle. */
async function openEngineReadings(sound: Locator): Promise<Locator> {
  await sound.getByRole('button', { name: 'Chasing a crackle or a delay?' }).click()
  const engine = sound.locator('[data-step="engine"]')
  await expect(engine).toBeVisible()
  return engine
}

/** What the engine itself says it is running, read in main and not through the window. */
async function engineInfo() {
  const info = await app.evaluate(async () => {
    const harness: PlaybackDevHarness | undefined = globalThis.__cuerunnerDevHarness
    return harness ? harness.engineInfo() : null
  })
  expect(info).not.toBeNull()
  return info!
}

test('Settings is a page at the foot of the rail, and the running order comes back', async () => {
  await openSettings(page)
  await expect(rail(page).getByRole('button', { name: 'Settings', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('.rd-page[data-page="settings"]')).toBeVisible()
  // A page and not a dialog: nothing is over the window, and there is nothing to close.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(presses(page)).toHaveCount(0)

  await goToPage(page, 'Order')
  await expect(page.locator('.rd-page[data-page="settings"]')).toHaveCount(0)
})

test('the menu bar’s “The Settings page” goes there, whatever page is up', async () => {
  await goToPage(page, 'Order')
  // Ctrl+, is this item's accelerator; a window driven from here is sent the item itself.
  const accelerator = await app.evaluate(({ Menu, BrowserWindow }) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById('file-settings')
    item?.click(undefined, BrowserWindow.getAllWindows()[0])
    return item?.accelerator ?? null
  })
  expect(accelerator).toBe('CmdOrCtrl+,')
  await expect(mainPage(page)).toHaveAttribute('data-view', 'settings')
  await expect(rail(page).getByRole('button', { name: 'Settings', exact: true })).toHaveAttribute('aria-current', 'page')
})

test('settings are grouped by what is being set up', async () => {
  await openSettings(page)
  const settings = page.locator('.rd-page[data-page="settings"]')

  // How the show is run, the gear it talks to, and what is this computer's own, in that order.
  await expect(settings.getByRole('heading', { level: 3 })).toHaveText(['Running the show', 'Other gear', 'This computer'])

  // One row for each connection, each with its own switch and its own set-up.
  const gear = settings.locator('.rd-part').filter({ has: page.getByRole('heading', { name: 'Other gear' }) })
  await expect(gear.locator('.rd-row b')).toHaveText(['Remote control', 'MIDI', 'Tablet view', 'Network watch', 'Backup machine', 'Timecode'])
  await expect(gear.getByRole('switch')).toHaveCount(6)
  await expect(gear.getByRole('button', { name: 'Set up', exact: true })).toHaveCount(6)
  // None of them is on in a show nobody has set up, and each says what it is for.
  await expect(connectionSwitch(page, 'Tablet view')).toHaveAttribute('aria-checked', 'false')
  await expect(settingsRow(page, 'Tablet view')).toContainText('lets a tablet or phone follow the show')

  // Sound and updates are this computer's own, and each opens where it is kept.
  const own = settings.locator('.rd-part').filter({ has: page.getByRole('heading', { name: 'This computer' }) })
  await expect(own.locator('.rd-row')).toHaveText([/^Sound comes out of /, /CueRunner/, /^Something went wrong\?/])

  // A radio mic's lines are not here: they are on the Packs page, beside the packs.
  await expect(settings).not.toContainText(/battery|signal/i)
})

test('a set-up closes on Escape, and Settings is still the page under it', async () => {
  const remote = await openSetup(page, 'Remote control')
  await page.keyboard.press('Escape')
  await expect(remote).toHaveCount(0)
  await expect(mainPage(page)).toHaveAttribute('data-view', 'settings')

  // Its cross closes it too.
  const again = await openSetup(page, 'Remote control')
  await closeSheet(again)
  await expect(mainPage(page)).toHaveAttribute('data-view', 'settings')
})

test('a press beside a set-up closes it, and a word half typed is kept', async () => {
  const backup = await openSetup(page, 'Backup machine')
  const named = backup.locator('.rd-row').filter({ hasText: 'It is called' })
  const editor = await openWord(named.locator('.rd-tok').first())
  await editor.locator('input').fill('desk-half-typed')

  // The press lands on the dimmed window beside the sheet, with the word still open.
  await page.locator('.rd-veil').click({ position: { x: 5, y: 5 } })
  await expect(backup).toHaveCount(0)

  const reopened = await openSetup(page, 'Backup machine')
  await expect(reopened.locator('.rd-row').filter({ hasText: 'It is called' })).toContainText('It is called desk-half-typed')
  await closeSheet(reopened)
})

test('the firing guard is a word of its sentence, and is held inside the range it can take', async () => {
  await openSettings(page)
  const row = settingsRow(page, /^GO (ignores a second press|takes every press)/)
  await expect(row).toHaveText('GO ignores a second press within 0.3s.')

  // A value past the range is not kept as typed: the show takes the most the guard can be,
  // and the sentence says what the show really has.
  const editor = await openWord(word(row, '0.3s'))
  const field = editor.locator('input')
  await expect(field).toHaveAttribute('max', '2')
  await field.fill('99999')
  await field.press('Enter')
  await expect(editor).toHaveCount(0)
  await expect(row).toHaveText('GO ignores a second press within 2s.')

  // And a value inside the range is taken as it is.
  await typeWord(word(row, '2s'), 0.8)
  await expect(row).toHaveText('GO ignores a second press within 0.8s.')

  // 0 is the guard switched off, and the sentence says that instead of a time.
  await typeWord(word(row, '0.8s'), 0)
  await expect(row).toHaveText('GO takes every press, however close together.')
  await typeWord(word(row, 'takes every press'), 0.3)
  await expect(row).toHaveText('GO ignores a second press within 0.3s.')
})

test('MIDI is one set-up: the port cues send on, and the controllers that are heard', async () => {
  const midi = await openSetup(page, 'MIDI')

  // What goes out and what comes in are one subject, on one sheet.
  const out = midi.locator('.rd-row').filter({ hasText: 'MIDI cues are sent on' })
  await expect(out).toContainText('MIDI cues are sent on no port yet.')
  await expect(midi.locator('.rd-row').filter({ hasText: 'It listens to' })).toContainText('It listens to every controller.')
  await expect(midi.getByRole('switch', { name: 'Listen to MIDI' })).toHaveAttribute('aria-checked', 'false')

  // The port is chosen from what this computer has, and "no port" is always one of them.
  const editor = await openWord(word(out, 'no port yet'))
  await expect(editor.getByRole('button', { name: 'No port', exact: true })).toHaveAttribute('data-on', 'true')
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await closeSheet(midi)
})

test('Sound offers the device settings the engine can honour, each as a word', async () => {
  const sound = await openSound()
  const said = soundSentence(sound)
  await expect(said).toContainText("Sound comes out of this computer's usual output")

  // The device: the usual output is always offered, whatever else is plugged in.
  let editor = await openWord(said.locator('.rd-tok').first())
  await expect(editor.getByRole('button', { name: 'This computer\'s usual output', exact: true })).toHaveAttribute('data-on', 'true')
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)

  // Sample rate and buffer are the engine's settings, and each can be left to the device.
  const info = await engineInfo()
  const rate = `${Math.round(info.sampleRate / 100) / 10} kHz`
  editor = await openWord(word(said, rate))
  await expect(editor.getByRole('button', { name: 'The device\'s own rate', exact: true })).toHaveAttribute('data-on', 'true')
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)

  await expect(said).toContainText(/ with (a \S.* |the usual )buffer/)
  editor = await openWord(word(said, /^(the usual|very small|small|medium|large|very large)$/))
  await expect(editor.getByRole('button', { name: 'Let CueRunner choose', exact: true })).toHaveAttribute('data-on', 'true')
  await expect(editor.getByRole('button')).toHaveText([
    'Let CueRunner choose', /^Very small, \d+ ms: quickest, may crackle$/, /^Small, /, /^Medium, /, /^Large, /, /^Very large, \d+ ms: safest, slowest$/
  ])
  await expect(editor).toContainText('A small buffer answers GO sooner. A large one is the cure for crackles.')
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)

  // Keeping other apps off the device is the one thing the sentence does not say until asked.
  editor = await openWord(said.locator('.rd-tok-add'))
  await expect(editor.getByRole('button')).toHaveText(['Keep other apps off this device'])
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await closeSheet(sound)
})

test('an engine with no device says so, and offers nothing to open again', async () => {
  const sound = await openSound()
  // The suite's engine is the silent backend: it has no device to open, and a configure there
  // is refused by design, so the lever is withheld rather than answered with a refusal nobody
  // can act on. This is the whole of what this lane can say about it: a revive needs a real
  // device, and device-smoke.mjs is where that runs.
  await expect(sound.locator('[data-step="sound"]')).toContainText('This copy is running silent, so nothing will be heard.')
  await expect(sound.getByRole('button', { name: 'Try again' })).toHaveCount(0)

  const engine = await openEngineReadings(sound)
  await expect(engine.locator('.rd-so-say')).toHaveText('This copy is running silent: it plays to no device at all.')
  await expect(engine.getByRole('button', { name: 'Open the device again' })).toHaveCount(0)
  await expect(engine).not.toContainText('The device would not open.')

  // Back to the first step, where the device is chosen.
  await engine.getByRole('button', { name: 'Sound', exact: true }).click()
  await expect(soundSentence(sound)).toBeVisible()
  await closeSheet(sound)
})

test('the engine’s readings are exactly what the engine says it is running', async () => {
  const info = await engineInfo()
  const sound = await openSound()
  const engine = await openEngineReadings(sound)
  const lines = engine.locator('.rd-so-line > p')

  // The readout is the engine's own numbers, so the operator can check a rig before a show
  // without trusting the window's memory of what it asked for.
  const count = (n: number, one: string, many: string): string => `${n.toLocaleString()} ${n === 1 ? one : many}`
  const ms = (value: number): string => `${value.toFixed(1)} ms`
  const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n.toLocaleString()} times`)
  const block = info.bufferFrames
  await expect(lines.nth(0)).toHaveText(
    `It runs at ${info.sampleRate.toLocaleString()} Hz`
    + (info.channels > 0 ? ` on ${count(info.channels, 'output', 'outputs')}` : '')
    + (block ? `, handing over ${block.toLocaleString()} samples at a time (${ms((block / info.sampleRate) * 1000)})` : '')
    + '.'
  )

  // The latency is either a number said with how it was arrived at, or it is honestly
  // unknown: never a number pretending to be measured.
  await expect(lines.nth(1)).toHaveText(
    info.latencySource === 'unknown' || info.latencyMs === null
      ? 'The device does not say how long sound takes to leave it.'
      : `Sound leaves the device about ${ms(info.latencyMs)} after it is played, `
        + (info.latencySource === 'measured' ? 'by the device\'s own measure.' : 'by an estimate from the buffer.')
  )

  // The dropouts line, against counters read beside it. The counters are the one reading that
  // moves on its own: a loaded runner can make even the silent backend miss a turn at any
  // moment (#85), and the line then honestly turns amber. So the line and the engine are read
  // together until they agree, and they must; "the machine never missed a turn" is not the
  // claim. Whether anything dropped out only ever goes from no to yes, so a missed turn
  // settles at the window's next reading.
  //
  // The silent backend also refuses every device request, including the one the window sends
  // when it opens, and that is not a fault anyone can act on, so it is not shown as one:
  // nothing says the device would not open, and no line is amber but the dropouts line, and
  // that one only when the engine's own counters say something dropped out.
  await expect(lines.nth(3)).toHaveText('Nothing is playing now.')
  await expect(engine).not.toContainText('The device would not open.')
  const dropouts = engine.locator('.rd-so-line').nth(2)
  await expect.poll(async () => {
    const media = (await engineInfo()).media
    const anything = media.xruns > 0 || media.decodeUnderruns > 0 || media.droppedFileChunks > 0
    const text = (await lines.nth(2).textContent()) ?? ''
    return {
      said: anything
        ? text.startsWith(`Since the engine started, the computer missed its turn ${times(media.xruns)} and a sound waited for its file ${times(media.decodeUnderruns)}`)
        : text === 'Nothing has dropped out since the engine started.',
      level: await dropouts.getAttribute('data-level') === (anything ? 'warn' : 'plain'),
      amberLines: await engine.locator('.rd-so-line[data-level="warn"]').count() === (anything ? 1 : 0)
    }
  }, { message: 'the dropouts line and the only amber line agree with the engine\'s own counters' })
    .toEqual({ said: true, level: true, amberLines: true })
  await closeSheet(sound)
})

test('the sound system is named only where there is one to choose, and ASIO is offered only on Windows', async () => {
  const sound = await openSound()
  const said = soundSentence(sound)

  // ASIO is a Windows driver model, and only a Windows build has anywhere to run it: elsewhere
  // the question is not asked at all, rather than asked and refused.
  if (process.platform === 'win32') {
    const editor = await openWord(word(said, 'Windows audio'))
    await expect(editor.locator('.rd-pick button')).toHaveText(['Windows audio', 'ASIO'])
    await expect(editor.locator('.rd-pick button').first()).toHaveAttribute('data-on', 'true')
    await page.keyboard.press('Escape')
    await expect(editor).toHaveCount(0)
  } else {
    await expect(said).not.toContainText(/through|ASIO|Windows audio/)
  }
  await closeSheet(sound)
})

test('a Windows show can ask for ASIO, and the ask is still there next time', async () => {
  test.skip(process.platform !== 'win32', 'ASIO is a Windows backend')

  let sound = await openSound()
  await chooseWord(word(soundSentence(sound), 'Windows audio'), 'ASIO')

  // The system belongs to the show, so it is still there next time, whatever this machine's
  // engine made of the request: the word holds the show's setting, and the engine's readings
  // are the engine's answer.
  await closeSheet(sound)
  sound = await openSound()
  await expect(word(soundSentence(sound), 'ASIO')).toHaveCount(1)

  // Back to where the platform started, for whatever runs after this.
  await chooseWord(word(soundSentence(sound), 'ASIO'), 'Windows audio')
  await expect(word(soundSentence(sound), 'Windows audio')).toHaveCount(1)
  await closeSheet(sound)
})

test('Sound can keep other apps off the device, and says what that costs', async () => {
  let sound = await openSound()
  let said = soundSentence(sound)
  await expect(said).not.toContainText('other apps')

  const plus = await openWord(said.locator('.rd-tok-add'))
  await plus.getByRole('button', { name: 'Keep other apps off this device', exact: true }).click()
  await expect(wordEditor(page)).toHaveCount(0)
  // The show asks for it. The suite's engine has no device to keep anything off, and the
  // sentence says that too, rather than claiming what the engine did not do.
  const kept = said.locator('.rd-tok', { hasText: /keep(ing)? other apps off it$/ })
  await expect(kept).toHaveCount(1)

  // The trade-off is stated where the choice is made, in the operator's terms: it takes the
  // device away from everything else on the machine, and says what that buys.
  const editor = await openWord(kept)
  await expect(editor.locator('.rd-pick button')).toHaveText(['Share it with other apps', 'Keep other apps off it'])
  await expect(editor.locator('.rd-pick button').nth(1)).toHaveAttribute('data-on', 'true')
  await expect(editor).toContainText('steadier timing')
  await expect(editor).toContainText('every output it has')
  await expect(editor).toContainText('Other apps go quiet meanwhile.')
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)

  // A device setting belongs to the show, so it is still there next time.
  await closeSheet(sound)
  sound = await openSound()
  said = soundSentence(sound)
  await expect(said.locator('.rd-tok', { hasText: /keep(ing)? other apps off it$/ })).toHaveCount(1)

  // Shared again, the sentence stops saying it, for whatever runs after this.
  await chooseWord(said.locator('.rd-tok', { hasText: /keep(ing)? other apps off it$/ }), 'Share it with other apps')
  await expect(said).not.toContainText('other apps')
  await expect(said.locator('.rd-tok-add')).toHaveCount(1)
  await closeSheet(sound)
})

test('the Packs page sets the lines a radio mic is judged by, and holds each inside what it can be', async () => {
  // The lines are said under the packs, so there has to be a pack: one with no receiver,
  // made by hand.
  await goToPage(page, 'Packs')
  await packsPage(page).getByRole('button', { name: 'Add one by hand', exact: true }).click()
  await packsPage(page).getByRole('menuitem', { name: /^Just a pack/ }).click()
  await closeSheet(sheet(page, 'Pack 1'))

  const levels = packsPage(page).locator('.rd-pk-levels')
  await expect(levels).toContainText('A battery at 25% or less needs a look, and at 10% or less is not ready.')
  // When a quiet pack counts as gone is rarely touched, so it is not said until asked for.
  await expect(levels).not.toContainText('counts as gone')
  const more = await openWord(levels.locator('.rd-tok-add'))
  await more.getByRole('button', { name: 'When a quiet pack counts as gone', exact: true }).click()
  // Six seconds is the usual, and the word arrives open. A show whose packs are switched off
  // between scenes wants longer, and that is a setting of the show's.
  await expect(word(levels, '6 seconds')).toHaveAttribute('data-open', 'true')
  await typeWord(word(levels, '6 seconds'), 30)
  await expect(levels).toContainText('A pack that says nothing for 30 seconds counts as gone.')

  await typeWord(word(levels, '10%'), 15)
  await expect(levels).toContainText('and at 15% or less is not ready.')

  // It is the show's, not the page's, so it is still there after the page has been left.
  await goToPage(page, 'Order')
  await goToPage(page, 'Packs')
  await expect(levels).toContainText('at 15% or less is not ready. A pack that says nothing for 30 seconds counts as gone.')

  // Zero would alarm on every poll. It is never written: the show takes the least the line
  // can be, and the sentence says what the show really has.
  await typeWord(word(levels, '30 seconds'), 0)
  await expect(levels).toContainText('A pack that says nothing for 2 seconds counts as gone.')
  // Something that is not a number changes nothing.
  await typeWord(word(levels, '2 seconds'), 'soon')
  await expect(levels).toContainText('A pack that says nothing for 2 seconds counts as gone.')
})

test("the ASIO choice has Steinberg's logo beside it, and the image loads", async () => {
  test.skip(process.platform !== 'win32', 'ASIO is only offered on Windows')
  const sound = await openSound()
  const editor = await openWord(word(soundSentence(sound), 'Windows audio'))
  const logo = editor.locator('.rd-so-asio img')
  await expect(logo).toBeVisible()
  await expect.poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await closeSheet(sound)
})
