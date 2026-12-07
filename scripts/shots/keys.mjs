// The keyboard runs the show (Space is GO, Escape is Stop, P pauses, Delete deletes, the arrows
// move the selection), so typing must never reach it. Every kind of field is typed into with
// those very keys, and the show is checked to be as it was.
//   node scripts/shots/keys.mjs <out dir>
import { start } from '../window-shots-lib.mjs'

const outDir = process.argv[2] ?? '/tmp/cuerunner-shots-keys'
const { page, shot, step, press, click, rail, settings, finish } = await start({ outDir })

const panel = page.locator('.rd-cue')
const bad = []
const check = (name, ok, detail = '') => {
  if (!ok) bad.push(name)
  console.log(`  ${ok ? 'ok ' : 'BAD'} ${name}${detail === '' ? '' : `: ${detail}`}`)
}
const state = async () => ({
  live: await page.locator('.rd-press[data-live="true"]').count(),
  playing: await page.locator('.rd-transport [data-playing="true"], .rd-snd').count(),
  // By its id, since a row being renamed shows a field where its name was.
  selected: (await page.locator('.rd-press[data-sel="true"]').evaluateAll(rows => rows.map(row => row.dataset.press))).join(','),
  presses: await page.locator('.rd-press').count(),
  renaming: await page.locator('.rd-rename').count()
})
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** Types the keys that run the show into whatever has the focus. */
const typeShowKeys = async () => {
  for (const key of ['a', 'Space', 'p', '1', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'Delete', 'Backspace']) {
    await page.keyboard.press(key)
    await page.waitForTimeout(40)
  }
  await page.waitForTimeout(250)
}
const typedInto = async (name, focus, { leave = 'Escape' } = {}) => {
  const before = await state()
  await focus()
  await page.waitForTimeout(200)
  const tag = await page.evaluate(() => `${document.activeElement?.tagName.toLowerCase()}${document.activeElement?.className ? `.${String(document.activeElement.className).split(' ')[0]}` : ''}`)
  await typeShowKeys()
  const after = await state()
  check(`typing in ${name} leaves the show alone`, same({ ...before, renaming: 0 }, { ...after, renaming: 0 }), `focus on ${tag}; ${JSON.stringify(after)}`)
  if (leave !== null) await page.keyboard.press(leave)
  await page.waitForTimeout(250)
}

await step('fields-on-a-cue', async () => {
  await press('House music out').click()
  await page.waitForTimeout(400)
  // The typing changes the cue's name, so from here the cue is found as the selected one.
  const row = page.locator('.rd-press[data-sel="true"]')
  await typedInto('the cue’s name', () => panel.locator('.rd-cue-name').click(), { leave: 'Enter' })
  check('the name took what was typed', (await panel.locator('.rd-cue-name').inputValue()) !== 'House music out', await panel.locator('.rd-cue-name').inputValue())
  await typedInto('the cue’s note', () => panel.locator('textarea').first().click(), { leave: null })
  await row.click()
  await typedInto('a number in the sentence', () => panel.locator('.rd-sentence .rd-tok', { hasText: '6s' }).first().click())
  await typedInto('a choice in the sentence', async () => { await panel.locator('.rd-sentence .rd-tok', { hasText: 'silence' }).first().click(); await shot('01-word-open') })
  await typedInto('the row’s name', () => row.locator('.rd-title').dblclick(), { leave: 'Enter' })
  await panel.locator('.rd-cue-name').fill('House music out')
  await panel.locator('.rd-cue-name').press('Enter')
})

await step('a-word-open', async () => {
  // Escape with a word open closes the word and goes no further; Space on a choice chooses.
  await press('House music').click()
  await page.waitForTimeout(300)
  await page.keyboard.press('Space')
  await page.waitForTimeout(700)
  const playing = await state()
  check('Space on the running order is GO', playing.live > 0 || playing.playing > 0, JSON.stringify(playing))
  await press('House music').click()
  await panel.locator('.rd-sentence .rd-tok', { hasText: '%' }).first().click()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  const after = await state()
  check('Escape with a word open closes the word and does not stop the show', await page.locator('.rd-tok-pop').count() === 0 && (after.live > 0 || after.playing > 0), JSON.stringify(after))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(700)
  const stopped = await state()
  check('Escape with nothing open is Stop', stopped.live === 0, JSON.stringify(stopped))
})

await step('a-slider-does-not-hold-up-go', async () => {
  // A level being ridden is the one open thing that lets Space through.
  await press('Thunder').click()
  await panel.locator('.rd-sentence .rd-tok', { hasText: '%' }).first().click()
  await page.locator('.rd-tok-pop input[type=range]').first().focus()
  await page.keyboard.press('Space')
  await page.waitForTimeout(600)
  const going = await state()
  check('Space with the focus on a slider is still GO', going.live > 0, JSON.stringify(going))
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(600)
})

await step('the-waveform', async () => {
  // The waveform takes the keyboard when it is pressed, and has keys of its own (M, plus,
  // minus, Delete). Space and Escape are not among them: they still run the show.
  await press('Thunder').click()
  await page.waitForTimeout(800)
  const wave = panel.locator('.rd-sw')
  const stage = wave.locator('.rd-sw-stage')
  const box = await stage.boundingBox()
  const pressWave = async () => { await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.6); await page.waitForTimeout(200) }
  await pressWave()
  check('a press on the waveform gives it the keyboard', await stage.evaluate(el => el === document.activeElement))
  await page.keyboard.press('Space')
  await page.waitForTimeout(700)
  check('Space with the waveform focused is GO', (await state()).live > 0, JSON.stringify(await state()))
  await press('Thunder').click()
  await pressWave()
  await page.keyboard.press('m')
  await page.waitForTimeout(300)
  check('M with the waveform focused cuts at the playhead and does not stop the show', await stage.getAttribute('data-cuts') === '1' && (await state()).live > 0)
  // An open chip is an open word: what is typed stays with it.
  await wave.locator('.rd-sw-chip').first().click()
  await page.waitForTimeout(200)
  const before = await state()
  for (const key of ['p', 'a', 'ArrowDown', 'ArrowUp']) { await page.keyboard.press(key); await page.waitForTimeout(40) }
  await page.waitForTimeout(250)
  check('typing with a chip’s choices open leaves the show alone', same(before, await state()) && await wave.locator('.rd-sw-pop').count() === 1, JSON.stringify(await state()))
  await shot('05-chip-open')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  check('Escape with a chip’s choices open closes them and does not stop the show', await wave.locator('.rd-sw-pop').count() === 0 && (await state()).live > 0, JSON.stringify(await state()))
  await wave.locator('.rd-sw-chip').first().focus()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(700)
  check('Escape with a chip focused is Stop', (await state()).live === 0, JSON.stringify(await state()))
  const now = await state()
  await page.keyboard.press('Space')
  await page.waitForTimeout(600)
  check('Space with a chip focused is GO, and does not open its choices', (await state()).live > 0 && await wave.locator('.rd-sw-pop').count() === 0, JSON.stringify(now))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(600)
  // Put the cue back as it was.
  await press('Thunder').click()
  await wave.locator('.rd-sw-grip').first().focus()
  await page.keyboard.press('Delete')
  await page.waitForTimeout(300)
  check('Delete on a cut takes the cut out, not the cue', await stage.getAttribute('data-cuts') === '0' && (await state()).presses === before.presses, JSON.stringify(await state()))
})

await step('dark-rooms', async () => {
  for (const room of ['Rehearse', 'Show']) {
    await page.locator('.rd-modes button', { hasText: room }).click()
    await page.waitForTimeout(1100)
    await page.keyboard.press('Space')
    await page.waitForTimeout(700)
    const going = await page.locator('.rd-snd').count()
    check(`Space is GO in ${room}`, going > 0, `${going} playing`)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(600)
    check(`Escape is Stop in ${room}`, await page.locator('.rd-snd').count() === 0)
  }
  await page.locator('.rd-modes button', { hasText: 'Build' }).click()
  await page.waitForTimeout(700)
})

await step('buttons-keep-their-keys', async () => {
  // Enter on a focused button presses that button; it does not start renaming the cue.
  await press('Thunder').click()
  await page.locator('.rd-add > .rd-btn').focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  check('Enter on Add opens Add', await page.locator('.rd-add .rd-menu').count() > 0 && await page.locator('.rd-rename').count() === 0,
    `menu ${await page.locator('.rd-add .rd-menu').count()}, renaming ${await page.locator('.rd-rename').count()}`)
  await shot('02-enter-on-add')
  const before = await state()
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(200)
  const after = await state()
  check('the arrows in an open menu do not move the selection', before.selected === after.selected, `${before.selected} → ${after.selected}`)
  const focused = await page.evaluate(() => document.activeElement?.closest('.rd-menu') !== null ? document.activeElement.textContent : null)
  check('the arrows walk the menu', focused !== null, `focus on ${focused}`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  check('Escape closes the menu', await page.locator('.rd-add .rd-menu').count() === 0)
  if (await page.locator('.rd-rename').count() > 0) await page.keyboard.press('Escape')
})

await step('other-pages', async () => {
  await rail('Script')
  const scriptField = page.locator('.rd-main input[type=text], .rd-main input[type=search], .rd-main textarea').first()
  if (await scriptField.count() > 0) await typedInto('a field on the Script page', () => scriptField.click())
  await settings()
  await page.waitForTimeout(400)
  await typedInto('a number in Settings', () => page.locator('.rd-main .rd-tok', { hasText: 's' }).first().click())
  await shot('03-settings-word')
  await page.keyboard.press('Escape')
  // A sheet owns the keyboard while it is up.
  await page.locator('.rd-main .rd-link, .rd-main button', { hasText: 'Set up' }).first().click()
  await page.waitForTimeout(500)
  const sheet = await page.locator('.rd-sheet').count()
  const before = await state()
  await page.keyboard.press('Space')
  await page.keyboard.press('p')
  await page.waitForTimeout(400)
  const after = await state()
  check('Space and P do nothing behind an open sheet', sheet > 0 && same(before, after), `sheets ${sheet}; ${JSON.stringify(after)}`)
  const field = page.locator('.rd-sheet input:not([type=range]), .rd-sheet textarea').first()
  if (await field.count() > 0) await typedInto('a field in a sheet', () => field.click(), { leave: null })
  await shot('04-sheet')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  if (await page.locator('.rd-tok-pop').count() > 0) { await page.keyboard.press('Escape'); await page.waitForTimeout(300) }
  if (await page.locator('.rd-sheet').count() > 0) { await page.keyboard.press('Escape'); await page.waitForTimeout(300) }
  check('Escape closes the sheet', await page.locator('.rd-sheet').count() === 0)
  await rail('Order')
})

console.log(bad.length === 0 ? 'the keyboard did what was typed and nothing else' : `BAD: ${bad.join('; ')}`)
await finish()
