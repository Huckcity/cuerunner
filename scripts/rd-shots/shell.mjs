// Screenshots of what belongs to the window rather than to one page: the File menu, a second
// list made from the Add menu, the wall of buttons with its cue panel beside it, the Show and
// Rehearse rooms with several lists (a running order and a wall), and Settings from a dark room.
//   node scripts/rd-shots/shell.mjs <out dir>
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { start } from '../redesign-shots-lib.mjs'

const outDir = process.argv[2] ?? '/tmp/rd-shots-shell'
const demo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../resources/demo')
const { page, shot, step, mode, click, press, answerOpenDialog, finish } = await start({ outDir, expandAdders: false })

const count = selector => page.locator(selector).count()

await step('file-menu', async () => {
  await click('.rd-mark')
  console.log(`  items: ${(await page.locator('.rd-file-menu button span').allInnerTexts()).join(' | ')}`)
  await shot('01-file-menu')
  await page.keyboard.press('Escape')
})

await step('classic-left', async () => {
  console.log(`  classic hosts on the order page: ${await count('.rd-classic, .rd-classic-host, .rd-pfold')}`)
  await press('Thunder').click()
  await page.waitForTimeout(500)
  await shot('02-cue-panel')
  await page.locator('.rd-cue-body').evaluate(el => { el.scrollTop = el.scrollHeight })
  await shot('03-cue-panel-foot')
  await click('.rd-adder-open')
  await shot('03b-cue-panel-more-open')
  await click('.rd-cue .rd-adder button', { hasText: 'Left or right' })
  await shot('03b2-sentence-with-cross')
  console.log(`  crosses on the added sentence: ${await count('.rd-cue .rd-line > .rd-drop')}`)
  await click('.rd-cue .rd-line > .rd-drop')
  await page.waitForTimeout(250)
  console.log(`  after its cross: ${await count('.rd-cue .rd-line > .rd-drop')}`)
  await press('House music out').click()
  await page.waitForTimeout(400)
  await shot('03c-fade-panel')
})

await step('f6', async () => {
  await page.keyboard.press('F6')
  await page.waitForTimeout(500)
  console.log(`  F6 on the running order: ${await count('.rd-ls-tile')} buttons`)
  await shot('03d-f6-wall')
  await page.keyboard.press('F6')
  await page.waitForTimeout(500)
  console.log(`  F6 again: ${await count('.rd-ls-tile')} buttons, ${await count('.rd-press')} presses`)
})

await step('second-list', async () => {
  await click('.rd-add > .rd-btn')
  await click('.rd-add .rd-menu-more')
  await shot('04-add-more')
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
  console.log(`  buttons: ${await count('.rd-ls-tile')}, cue panel beside the wall: ${await count('.rd-cue')}`)
  await shot('05-wall-with-panel')
  await page.locator('.rd-ls-tile', { hasText: 'phone' }).first().locator('.rd-ls-tile-open').click({ force: true })
  await page.waitForTimeout(400)
  console.log(`  panel is about: ${await page.locator('.rd-cue-name').inputValue()}`)
  await shot('06-wall-button-open')
})

await step('show-room', async () => {
  await mode('Show')
  await page.waitForTimeout(1100)
  console.log(`  lists in the Show room: ${(await page.locator('.rd-ls-locked .rd-ls-name').allInnerTexts()).join(' | ')}`)
  console.log(`  locked wall: add menu ${await count('.rd-ls-add')}, pencils ${await count('.rd-ls-tile-open')}, buttons ${await count('.rd-ls-tile')}`)
  await shot('07-show-wall')
  await page.locator('.rd-ls-tile', { hasText: 'doorbell' }).first().click()
  await page.waitForTimeout(900)
  await shot('08-show-wall-playing')
  await page.locator('.rd-ls-locked .rd-ls-name').first().click()
  await page.waitForTimeout(700)
  console.log(`  running order in the Show room: ${await count('.rd-show')}`)
  await shot('09-show-order-with-lists')
  await page.keyboard.press('Escape')
})

await step('rehearse-room', async () => {
  await mode('Rehearse')
  await page.waitForTimeout(900)
  await shot('10-rehearse-with-lists')
})

await step('settings-from-dark', async () => {
  // Ctrl+, asks for Settings from a dark room: the window comes back to Build on that page.
  await page.keyboard.press('Control+,')
  await page.waitForTimeout(1200)
  console.log(`  room: ${await page.locator('.rd').getAttribute('data-mode')}, page: ${await page.locator('.rd-main').getAttribute('data-view')}`)
  await shot('11-settings-from-rehearse')
})

await step('one-list-again', async () => {
  await page.locator('.rd-rail > button', { hasText: 'Order' }).click()
  await page.waitForTimeout(400)
  await shot('12-order-two-lists')
})

await finish()
