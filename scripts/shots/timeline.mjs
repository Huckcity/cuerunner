// An open press's timeline: each bar is slid sideways with the mouse, held and moved the way a
// hand does it, and the press itself must stay where it is in the running order.
//   node scripts/shots/timeline.mjs <out dir>
import { start } from '../window-shots-lib.mjs'

const outDir = process.argv[2] ?? '/tmp/cuerunner-shots-timeline'
const { page, shot, step, press, finish } = await start({ outDir })

const presses = () => page.locator('.rd-press .rd-title').allInnerTexts()
const lefts = () => page.locator('.rd-tl-clip').evaluateAll(clips => clips.map(clip => `${clip.style.left} ${clip.dataset.floating === 'true' ? '(follows the one before)' : ''}`.trim()))

/** Holds a bar and slides it by `dx`, in small moves with a pause, as a hand would. */
const slide = async (clip, dx) => {
  const box = await clip.boundingBox()
  const x = box.x + Math.min(box.width / 2, 30)
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 1; i <= 12; i++) { await page.mouse.move(x + (dx * i) / 12, y + (i % 2)); await page.waitForTimeout(25) }
  await shot(`slide-${dx > 0 ? 'right' : 'left'}-held`)
  await page.mouse.up()
  await page.waitForTimeout(300)
}

for (const name of ['Scene change', 'Storm returns']) {
  await step(name, async () => {
    await press(name).click()
    await page.waitForTimeout(500)
    const scope = page.locator('.rd-press', { hasText: name }).first()
    const before = { order: await presses(), bars: await lefts() }
    console.log(`  ${name}: bars ${before.bars.join(' | ')}`)
    await shot(`${name.toLowerCase().replace(/ /g, '-')}-open`)
    const clips = scope.locator('.rd-tl-clip:not([data-floating="true"])')
    const count = await clips.count()
    console.log(`  bars that can be slid: ${count}`)
    if (count === 0) return
    await slide(clips.last(), 140)
    const after = { order: await presses(), bars: await lefts() }
    console.log(`  after sliding right: bars ${after.bars.join(' | ')}`)
    console.log(`  bar moved: ${after.bars.join() !== before.bars.join()}, running order unchanged: ${after.order.join() === before.order.join()}`)
    await shot(`${name.toLowerCase().replace(/ /g, '-')}-slid`)
    await slide(clips.last(), -60)
    console.log(`  after sliding back a little: bars ${(await lefts()).join(' | ')}`)
    console.log(`  renaming opened by the drag: ${await page.locator('.rd-rename').count()}`)
  })
}

// The press itself is still picked up by its row, with a timeline open in it.
await step('row-still-moves', async () => {
  const before = await presses()
  await page.locator('.rd-press', { hasText: 'Storm returns' }).first().locator('.rd-title').dragTo(press('Clock strikes three'))
  await page.waitForTimeout(400)
  const after = await presses()
  console.log(`  dragging the row by its name moved the press: ${after.join() !== before.join()} (${after.slice(-5).join(' | ')})`)
  await shot('row-moved')
})

await finish()
