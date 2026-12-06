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

await step('waveform-grips', async () => {
  const canvas = panel.locator('.waveform-canvas')
  const box = await canvas.boundingBox()
  const lines = () => panel.locator('.rd-line').allInnerTexts()
  // The head's grip is drawn at the top of the left edge, the tail's at the foot of the right.
  let moved = false
  for (const y of [8, 12, 16, 22, 30]) {
    await hold(box.x + 5, box.y + y, 70, 0)
    if ((await lines()).some(line => line.startsWith('Starts'))) { moved = true; break }
  }
  check('the waveform’s head grip trims the start', moved, (await lines()).find(line => line.startsWith('Starts')) ?? 'no "Starts" sentence')
  await shot('02-waveform-head-moved')
  const startLine = (await lines()).find(line => line.startsWith('Starts')) ?? ''
  let tail = false
  for (const y of [8, 12, 16, 22, 30]) {
    await hold(box.x + box.width - 5, box.y + box.height - y, -80, 0)
    const now = (await lines()).find(line => line.startsWith('Starts')) ?? ''
    if (now !== startLine && /ends at \d/.test(now)) { tail = true; break }
  }
  check('the waveform’s tail grip trims the end', tail, (await lines()).find(line => line.startsWith('Starts')) ?? '')
  await shot('03-waveform-tail-moved')
  check('the running order did not move', (await pressNames()).indexOf('Thunder') === 3)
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
