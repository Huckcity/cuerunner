// Everything that is held and moved, done with a held mouse the way a hand does it, and
// checked by what changed (and what must not have). A picture alone does not show a drag that
// was taken by something else, which is how the timeline's bars went unnoticed.
//   node scripts/rd-shots/drags.mjs <out dir>
// Other held drags are in their page's own script: timeline.mjs (bars, and the press itself),
// cue-control.mjs and cue-sound.mjs (curves), cue-picture.mjs (the stage), screens.mjs (line-up).
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { start } from '../redesign-shots-lib.mjs'

const outDir = process.argv[2] ?? '/tmp/rd-shots-drags'
const demo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../resources/demo')
const { page, shot, step, mode, click, press, answerOpenDialog, finish } = await start({ outDir })

const panel = page.locator('.rd-cue')
const pop = () => page.locator('.rd-tok-pop').last()
const bad = []
const check = (name, ok, detail = '') => {
  if (!ok) bad.push(name)
  console.log(`  ${ok ? 'ok ' : 'BAD'} ${name}${detail === '' ? '' : `: ${detail}`}`)
}

/** Holds at a point and moves by (dx, dy) in small moves with pauses, then lets go. */
const hold = async (x, y, dx, dy = 0, during) => {
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 1; i <= 12; i++) { await page.mouse.move(x + (dx * i) / 12, y + (dy * i) / 12); await page.waitForTimeout(25) }
  if (during !== undefined) await during()
  await page.mouse.up()
  await page.waitForTimeout(300)
}
const names = selector => page.locator(selector).allInnerTexts().then(list => list.map(text => text.split('\n')[0].trim()))
const pressNames = () => names('.rd-press .rd-title')

await step('slider-in-a-word', async () => {
  await press('Thunder').click()
  await page.waitForTimeout(500)
  const word = panel.locator('.rd-sentence .rd-tok', { hasText: '%' }).first()
  const before = await word.innerText()
  await word.click()
  const range = pop().locator('input[type=range]').first()
  const box = await range.boundingBox()
  const { min, max, value } = await range.evaluate(el => ({ min: Number(el.min), max: Number(el.max), value: Number(el.value) }))
  const at = box.x + 8 + ((value - min) / (max - min)) * (box.width - 16)
  await hold(at, box.y + box.height / 2, -70, 0, () => shot('01-level-held'))
  const after = await panel.locator('.rd-sentence .rd-tok', { hasText: '%' }).first().innerText()
  check('the level slider follows the hand', after !== before, `${before} → ${after}`)
  check('the word stays open after the slide', await page.locator('.rd-tok-pop').count() > 0)
  await page.keyboard.press('Escape')
})

// The waveform: everything on it is held or pressed where it is drawn.
const wave = panel.locator('.rd-sw')
const stage = panel.locator('.rd-sw-stage')
const stageBox = () => stage.boundingBox()
const stageNumber = name => stage.getAttribute(name).then(Number)
const lines = () => panel.locator('.rd-line').allInnerTexts()
const partLine = async () => (await lines()).find(line => line.startsWith('Starts')) ?? ''
const chip = index => wave.locator('.rd-sw-chip').nth(index)
const grip = index => wave.locator('.rd-sw-grip').nth(index)
const gripAt = index => grip(index).getAttribute('aria-valuenow').then(Number)
const settle = (ms = 300) => page.waitForTimeout(ms)

await step('waveform-ends', async () => {
  const box = await stageBox()
  // Both ends sit at the very ends of the file. Each is taken by its line, well away from its
  // tab: low down for the start, high up for the end.
  let said = false
  await hold(box.x + 3, box.y + box.height * 0.85, 70, 0, async () => {
    said = await wave.locator('.rd-sw-edge[data-edge="start"] .rd-sw-edge-time').isVisible()
    await shot('02-wave-start-held')
  })
  const started = await partLine()
  check('the start is held by its line at the very start of the file', /^Starts \d/.test(started), started || 'no "Starts" sentence')
  check('the start says its time while it is held', said)
  await hold(box.x + box.width - 3, box.y + box.height * 0.2, -80, 0)
  const ended = await partLine()
  check('the end is held by its line at the very end of the file', ended !== started && /ends at \d/.test(ended), ended)
  // And again from where they now stand, by their tabs.
  const tab = async edge => wave.locator(`.rd-sw-edge[data-edge="${edge}"] > i`).boundingBox()
  const startTab = await tab('start')
  await hold(startTab.x + startTab.width / 2, startTab.y + startTab.height / 2, -30, 0)
  const endTab = await tab('end')
  await hold(endTab.x + endTab.width / 2, endTab.y + endTab.height / 2, 24, 0)
  const again = await partLine()
  check('both ends move again from where they were left', again !== ended && /^Starts \d/.test(again) && /ends at \d/.test(again), `${ended} → ${again}`)
  // A press that does not travel moves nothing.
  const still = await tab('end')
  await page.mouse.click(still.x + still.width / 2, still.y + still.height / 2)
  await settle()
  check('an end that is only pressed stays where it is', (await partLine()) === again)
  await shot('03-wave-ends-moved')
  check('the running order did not move', (await pressNames()).indexOf('Thunder') === 3)
})

await step('waveform-zoom', async () => {
  const box = await stageBox()
  const strip = wave.locator('.rd-sw-strip')
  check('no strip while the whole file is in view', await strip.count() === 0)
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.6)
  await page.mouse.wheel(0, -120)
  await settle()
  check('the wheel looks closer', await stageNumber('data-zoom') === 2, `zoom ${await stageNumber('data-zoom')}`)
  check('about the pointer, not from the start', await stageNumber('data-from') > 0, `window starts at ${await stageNumber('data-from')} ms`)
  check('the strip of the whole file appears', await strip.isVisible())
  await page.mouse.wheel(0, -120)
  await settle()
  check('and closer again', await stageNumber('data-zoom') === 4)

  const windowBox = await wave.locator('.rd-sw-strip-window').boundingBox()
  const before = await stageNumber('data-from')
  await hold(windowBox.x + windowBox.width / 2, windowBox.y + windowBox.height / 2, -60, 0, () => shot('04-wave-strip-held'))
  const dragged = await stageNumber('data-from')
  check('holding the strip’s window moves along the file', dragged < before, `${before} ms → ${dragged} ms`)
  const stripBox = await strip.boundingBox()
  await page.mouse.click(stripBox.x + stripBox.width - 16, stripBox.y + stripBox.height / 2)
  await settle()
  const jumped = await stageNumber('data-from')
  check('a press elsewhere on the strip brings the window there', jumped > dragged, `${dragged} ms → ${jumped} ms`)
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6)
  await page.mouse.wheel(-140, 0)
  await settle()
  check('a sideways scroll moves along the file', await stageNumber('data-from') < jumped, `${jumped} ms → ${await stageNumber('data-from')} ms`)

  const out = wave.locator('.rd-sw-zoom-btn[data-zoom="out"]')
  const inward = wave.locator('.rd-sw-zoom-btn[data-zoom="in"]')
  await out.click(); await settle(150)
  check('the bar’s button looks at more of the file', await stageNumber('data-zoom') === 2)
  await inward.click(); await settle(150)
  check('the bar’s button looks closer', await stageNumber('data-zoom') === 4)
  await stage.focus()
  await page.keyboard.press('-'); await page.keyboard.press('-'); await settle(150)
  check('minus looks at more of the file, back to all of it', await stageNumber('data-zoom') === 1 && await strip.count() === 0)
  check('with all of it in view there is no further out', await out.isDisabled())
  await page.keyboard.press('+'); await settle(150)
  check('plus looks closer', await stageNumber('data-zoom') === 2)
  await page.keyboard.press('-'); await settle()
  check('the running order did not move', (await pressNames()).indexOf('Thunder') === 3)
})

await step('waveform-slices', async () => {
  const box = await stageBox()
  const y = box.y + box.height * 0.65
  const cutHere = wave.locator('.rd-sw-btn[data-act="cut"]')
  const sentence = () => panel.locator('.rd-sentence').first().innerText()
  const pressesBefore = (await pressNames()).length
  check('nothing is offered until the drawing is pressed', await cutHere.count() === 0)
  const timeSaid = async () => (await wave.locator('.rd-sw-time').innerText()).replace(/\s+/g, ' ')
  await page.mouse.move(box.x + box.width * 0.2, y)
  await page.mouse.move(box.x + box.width * 0.42, y, { steps: 4 })
  await settle(150)
  check('the time under the pointer is said beside the file’s length', /^\d:\d\d\.\d of \d:\d\d\.\d$/.test(await timeSaid()), await timeSaid())
  await page.mouse.click(box.x + box.width * 0.42, y)
  await settle()
  await page.mouse.move(box.x + box.width * 0.5, box.y - 40)
  await settle(150)
  check('a press puts the cursor there, and its time stays when the pointer leaves', /^\d:\d\d\.\d of /.test(await timeSaid()) && await wave.locator('.rd-sw-btn[data-act="split"]').count() === 1, await timeSaid())
  await cutHere.click(); await settle()
  check('“Cut here” cuts at the cursor', await stageNumber('data-cuts') === 1 && /2\s*slices/.test(await sentence()), await sentence())
  check('with a cut at the cursor there is nothing left to cut', await cutHere.count() === 0)
  await page.mouse.dblclick(box.x + box.width * 0.6, y); await settle()
  check('a double-click cuts too', await stageNumber('data-cuts') === 2)
  await page.mouse.click(box.x + box.width * 0.3, y)
  await page.keyboard.press('m'); await settle()
  check('and so does M', await stageNumber('data-cuts') === 3 && /4\s*slices/.test(await sentence()), await sentence())

  // How a slice plays: its chip opens a pick.
  await page.mouse.click(box.x + box.width * 0.5, y)
  await chip(1).click(); await settle(200)
  check('a chip opens the choices', await wave.locator('.rd-sw-pop .rd-pick button').count() >= 7)
  await shot('05-wave-chip-open')
  await wave.locator('.rd-sw-pop button', { hasText: 'held' }).click(); await settle(200)
  check('a slice is made “held”', await chip(1).getAttribute('data-kind') === 'held' && /: held$/.test(await chip(1).getAttribute('aria-label')), await chip(1).getAttribute('aria-label'))
  await chip(2).click(); await settle(200)
  await wave.locator('.rd-sw-pop button', { hasText: 'skipped' }).click(); await settle(200)
  check('a slice is made “skipped”, and struck out on the drawing', await chip(2).getAttribute('data-kind') === 'skipped' && await wave.locator('.rd-sw-tint[data-kind="skipped"]').count() === 1)
  await chip(0).click(); await settle(200)
  await page.keyboard.press('3'); await settle(200)
  check('a number key in the open choices is that many times', /3 times|×3/.test(await chip(0).innerText()) && await wave.locator('.rd-sw-pop').count() === 0, await chip(0).innerText())
  await chip(0).click(); await settle(200)
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Escape'); await settle(200)
  check('Escape puts the choices away with nothing changed', await wave.locator('.rd-sw-pop').count() === 0 && /3 times|×3/.test(await chip(0).innerText()))
  await chip(3).click(); await settle(200)
  await wave.locator('.rd-sw-pop button', { hasText: 'more times' }).click(); await settle(200)
  await wave.locator('.rd-sw-pop input').fill('12')
  await page.keyboard.press('Enter'); await settle(200)
  check('more than four times is typed', /: 12 times$/.test(await chip(3).getAttribute('aria-label')) && await wave.locator('.rd-sw-pop').count() === 0, await chip(3).getAttribute('aria-label'))
  await shot('06-wave-held-and-skipped')

  // A cut is held by its grip, or anywhere down its line.
  const from = await gripAt(1)
  const gripBox = await grip(1).boundingBox()
  let timed = false
  await hold(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2, 26, 0, async () => { timed = await wave.locator('.rd-sw-at').isVisible(); await shot('07-wave-cut-held') })
  const byGrip = await gripAt(1)
  check('a cut is moved by its grip', byGrip > from, `${from} ms → ${byGrip} ms`)
  check('a held cut says its time', timed)
  const moved = await grip(1).boundingBox()
  await hold(moved.x + moved.width / 2, box.y + box.height * 0.8, -18, 0)
  await settle(400)
  const byLine = await gripAt(1)
  check('and by its line, lower down', byLine < byGrip, `${byGrip} ms → ${byLine} ms`)
  await page.keyboard.press('Shift+ArrowRight'); await settle(200)
  check('the arrows nudge the cut that was just held', await gripAt(1) === byLine + 100, `${byLine} ms → ${await gripAt(1)} ms`)

  // Taking a cut out: its cross, then Delete.
  const cross = wave.locator('.rd-sw-cut-x')
  check('the chosen cut wears a cross', await cross.count() === 1)
  await cross.click(); await settle()
  const told = await wave.locator('.rd-sw-said').innerText()
  check('the cross takes the cut out', await stageNumber('data-cuts') === 2 && /3\s*slices/.test(await sentence()), await sentence())
  check('and what became of its two slices is said', /one again/.test(told), told)
  await shot('08-wave-cut-removed')
  const first = await grip(0).boundingBox()
  await page.mouse.click(first.x + first.width / 2, first.y + first.height / 2)
  await page.keyboard.press('Delete'); await settle()
  check('Delete takes the chosen cut out', await stageNumber('data-cuts') === 1)
  check('the running order did not move', (await pressNames()).indexOf('Thunder') === 3 && (await pressNames()).length === pressesBefore, `${(await pressNames()).length} presses`)

  // Two cues from one, at the cursor.
  const presses = (await pressNames()).length
  await page.mouse.click(box.x + box.width * 0.5, y); await settle()
  await wave.locator('.rd-sw-btn[data-act="split"]').click(); await settle(500)
  const after = await pressNames()
  check('“Make two cues here” makes two', after.length === presses + 1, after.slice(2, 6).join(' | '))
  await shot('09-wave-two-cues')
})

await step('press-to-reorder', async () => {
  const before = await pressNames()
  await press('Doorbell').locator('.rd-title').dragTo(press('Rain'))
  await page.waitForTimeout(400)
  const after = await pressNames()
  check('a press is picked up and put down elsewhere', after.join() !== before.join(), after.slice(0, 6).join(' | '))
  await shot('04-press-moved')
})

await step('lists', async () => {
  await click('.rd-add > .rd-btn')
  await click('.rd-add .rd-menu-more')
  await click('.rd-add .rd-menu-list')
  await page.waitForTimeout(300)
  await page.keyboard.type('Sound effects')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)
  await page.locator('.rd-ls .rd-tok', { hasText: 'running order' }).first().click()
  await click('.rd-ls .rd-pick button', { hasText: 'Wall of buttons' })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
  for (const file of ['doorbell.flac', 'phone.flac', 'thunder.flac']) {
    await answerOpenDialog(path.join(demo, file))
    await click('.rd-ls-add > .rd-btn')
    await click('.rd-ls-add .rd-menu button', { hasText: 'Sound' })
    await page.waitForTimeout(500)
  }
  const tiles = () => names('.rd-ls-tile')
  const tabs = () => names('.rd-ls-name')
  const tile = name => page.locator('.rd-ls-tile', { hasText: name }).first()
  const tab = name => page.locator('.rd-ls-name', { hasText: name }).first()

  const tilesBefore = await tiles()
  await tile('thunder').dragTo(tile('doorbell'))
  await page.waitForTimeout(400)
  check('a button on the wall is moved', (await tiles()).join() !== tilesBefore.join(), `${tilesBefore.join(', ')} → ${(await tiles()).join(', ')}`)
  await shot('05-tile-moved')

  const tabsBefore = await tabs()
  await tab('Sound effects').dragTo(tab('Main Cue List'), { targetPosition: { x: 6, y: 10 } })
  await page.waitForTimeout(400)
  check('a list is moved along the row of lists', (await tabs()).join() !== tabsBefore.join(), `${tabsBefore.join(', ')} → ${(await tabs()).join(', ')}`)
  await shot('06-list-moved')

  const count = (await tiles()).length
  await tile('phone').dragTo(tab('Main Cue List'))
  await page.waitForTimeout(500)
  check('a button is dropped onto another list', (await tiles()).length === count - 1, `${count} → ${(await tiles()).length} buttons`)
  await shot('07-tile-to-list')

  // In the Show room the wall is for firing: a held move picks nothing up.
  await mode('Show')
  await page.waitForTimeout(1100)
  const locked = await tiles()
  const first = await tile(locked[0]).boundingBox()
  await hold(first.x + 30, first.y + 20, 200, 0)
  check('the wall cannot be rearranged in the Show room', (await tiles()).join() === locked.join())
  await page.keyboard.press('Escape')
  await mode('Build')
  await page.waitForTimeout(600)
})

await step('volume', async () => {
  const range = page.locator('.rd-transport input.rd-so-vol, .rd-so-vol').first()
  const box = await range.boundingBox()
  const { min, max, value } = await range.evaluate(el => ({ min: Number(el.min), max: Number(el.max), value: Number(el.value) }))
  const at = box.x + 8 + ((value - min) / (max - min)) * (box.width - 16)
  await hold(at, box.y + box.height / 2, -40, 0, () => shot('08-volume-held'))
  const now = await range.evaluate(el => Number(el.value))
  check('the volume follows the hand', now < value, `${value} dB → ${now} dB`)
  await range.evaluate(el => el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
})

console.log(bad.length === 0 ? 'every drag did what the hand asked' : `BAD: ${bad.join('; ')}`)
await finish()
