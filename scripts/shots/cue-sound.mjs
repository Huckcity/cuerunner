#!/usr/bin/env node
// The cue panel for the sound cues: a sound file, a live input, a release. Drives the words,
// the adder and the instruments, in the light room and the dark one.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { start } from '../window-shots-lib.mjs'
const outDir = process.argv[2] ?? '/tmp/cuerunner-shots-cue-sound'
const { app, shot, step, dark, page, press, answerOpenDialog, finish } = await start({ outDir })

// The demo show again, as a bigger rig would have it: three outputs to choose between, and the
// things a cue has to say when something is off. Written beside copies of the demo's sounds.
function biggerShow() {
  const demo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../resources/demo')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-rd-sound-'))
  fs.cpSync(demo, dir, { recursive: true })
  const show = JSON.parse(fs.readFileSync(path.join(demo, 'Demo Show.cuerunner'), 'utf8'))
  show.name = 'Three outputs'
  show.audioSettings.outputPatches = [
    { id: 'p1', name: 'Mains', deviceId: '', channels: [0, 1], gainDb: 0, muted: false },
    { id: 'p2', name: 'Booth headphones', deviceId: '', channels: [2, 3], gainDb: 0, muted: false },
    { id: 'p3', name: 'Surrounds', deviceId: '', channels: [4, 5, 6, 7], gainDb: 0, muted: false }
  ]
  const named = name => show.cues.find(cue => cue.name === name)
  Object.assign(named('Rain'), { fadeOutDuration: 2000, trimSilence: true })
  Object.assign(named('Doorbell'), { filePath: 'doorbell-that-is-gone.flac', media: { path: 'doorbell-that-is-gone.flac', originalPath: '' } })
  show.cues.splice(show.cues.indexOf(named('Thunder')) + 1, 0, {
    id: 'rd-release-thunder', number: '4.5', name: 'Release the thunder', type: 'devamp', colorLabel: 'none', parentId: null,
    preWait: 0, postWait: 0, timelineOffset: 0, duration: 0, advance: 'none', isArmed: true, notes: '', targetCueId: named('Thunder').id
  })
  const file = path.join(dir, 'Three outputs.cuerunner')
  fs.writeFileSync(file, JSON.stringify(show, null, 2))
  return file
}

page.setDefaultTimeout(6000)
const panel = page.locator('.rd-cue')
const word = text => panel.locator('.rd-tok', { hasText: text }).first()
const offer = text => panel.locator('.rd-adder button', { hasText: text }).first()
const pop = () => panel.locator('.rd-tok-pop').first()
const close = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(150) }
/** The cue panel alone, at full size: the waveform is too small to read in a shot of the window. */
const closeUp = async name => {
  await page.waitForTimeout(400)
  await panel.screenshot({ path: path.join(outDir, `${name}.png`) })
  console.log(`  ${name}.png`)
}
const addCue = async label => {
  await page.locator('.rd-add > button').click()
  const item = page.locator('.rd-add .rd-menu button', { hasText: label }).first()
  if (!(await item.isVisible().catch(() => false))) await page.locator('.rd-add .rd-menu-more').click()
  await item.click()
  await page.waitForTimeout(400)
}

await step('audio', async () => {
  await press('House music').click()
  await page.waitForTimeout(900)
  await shot('01-audio-plain')

  // The sentence: level, how many times, a fade with a shape.
  await word('%').click(); await shot('02-audio-level-open'); await close()
  await panel.locator('.rd-sentence .rd-tok').nth(2).click()
  await pop().locator('button', { hasText: 'a number of times' }).click()
  await pop().locator('input').fill('3')
  await shot('03-audio-times'); await close()
  await word('2s').click()
  await pop().locator('input[type=number]').fill('2.5')
  await pop().locator('.rd-shape-pick button').nth(3).click()
  await shot('04-audio-fade-shape')
  await pop().locator('.rd-shape-pick button').nth(5).click()
  const handle = pop().locator('.rd-shape-handle').first()
  const box = await handle.boundingBox()
  await page.mouse.move(box.x + 7, box.y + 7); await page.mouse.down(); await page.mouse.move(box.x + 60, box.y - 20, { steps: 4 }); await page.mouse.up()
  await shot('05-audio-fade-own-curve'); await close()
})

await step('audio-lines', async () => {
  await offer('Play only part').click()
  await pop().locator('input').fill('0:02.5'); await page.keyboard.press('Enter')
  await word('at the end').click()
  await pop().locator('button', { hasText: 'at a time' }).click()
  await shot('06-audio-part-end-open')
  await pop().locator('input').fill('20'); await page.keyboard.press('Enter')
  await offer('silence').click()
  await offer('Speed').click()
  await pop().locator('input[type=range]').fill('1.25'); await shot('07-audio-speed-open'); await close()
  await offer('Loudness').click()
  await shot('08-audio-loudness-open')
  await pop().locator('.rd-btn').click(); await page.waitForTimeout(2500)
  await shot('09-audio-loudness-matched'); await close()
  await offer('Left or right').click()
  await pop().locator('input[type=range]').fill('-0.3'); await close()
  await shot('10-audio-lines')
  await panel.locator('.rd-cue-body').evaluate(node => { node.scrollTop = node.scrollHeight })
  await shot('11-audio-lines-foot')
})

await step('audio-route', async () => {
  await offer('Where it comes out').click()
  await shot('12-audio-way-open')
  await pop().locator('button', { hasText: 'grid' }).click()
  await panel.locator('.rd-cue-body').evaluate(node => { node.scrollTop = node.scrollHeight })
  await shot('13-audio-grid')
  const cells = panel.locator('.rd-csd-grid td button')
  await cells.nth(1).click()
  await panel.locator('.rd-csd-grid-foot input').fill('0.5')
  await panel.locator('.rd-cue-body').evaluate(node => { node.scrollTop = node.scrollHeight })
  await shot('14-audio-grid-picked')
  await cells.nth(1).click()
  await word('grid').click(); await pop().locator('button', { hasText: 'silent' }).click()
  await shot('15-audio-silent')
  await word('silent').click(); await pop().locator('button', { hasText: 'straight' }).click()
})

await step('audio-slices', async () => {
  await panel.locator('.rd-cue-body').evaluate(node => { node.scrollTop = 0 })
  await page.waitForTimeout(450)
  await panel.locator('.rd-sw-canvas').click({ position: { x: 150, y: 90 } })
  await shot('16-audio-cursor-split')
  await panel.locator('.rd-cue-body').evaluate(node => { node.scrollTop = node.scrollHeight })
  await offer('slices').click()
  await page.waitForTimeout(400)
  // The first cut is made from the foot of the panel: the waveform comes into view by itself,
  // with the new cut chosen and the keyboard on it.
  const revealed = await panel.evaluate(node => {
    const body = node.querySelector('.rd-cue-body').getBoundingClientRect()
    const stage = node.querySelector('.rd-sw-stage').getBoundingClientRect()
    return stage.top >= body.top - 1 && stage.bottom <= body.bottom + 1 && document.activeElement?.classList.contains('rd-sw-grip') === true
  })
  if (!revealed) throw new Error('the first cut did not bring the waveform into view with its cut focused')
  await shot('17-audio-sliced')
  await word('slices').click()
  await shot('18-audio-slices-open'); await close()
  await dark()
  await shot('19-audio-dark')
  await panel.locator('.rd-cue-body').evaluate(node => { node.scrollTop = node.scrollHeight })
  await shot('20-audio-dark-foot')
  await word('left').click(); await shot('21-audio-dark-pan-open'); await close()
  await dark()
})

await step('wave', async () => {
  // The waveform by itself, on a cue nothing has been done to: its ends held in, looked at
  // closer, cut into slices that each play their own way, and played until it holds in one.
  await press('Interval music').click()
  await page.waitForTimeout(1200)
  const stage = panel.locator('.rd-sw-stage')
  const at = async (fx, fy = 0.62) => { const box = await stage.boundingBox(); return [box.x + box.width * fx, box.y + box.height * fy] }
  const take = async (fx, fy, dx) => {
    const [x, y] = await at(fx, fy)
    await page.mouse.move(x, y)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) { await page.mouse.move(x + (dx * i) / 10, y); await page.waitForTimeout(25) }
    return async () => { await page.mouse.up(); await page.waitForTimeout(300) }
  }
  await shot('22-wave-plain'); await closeUp('22-wave-plain-close')

  await (await take(0.012, 0.8, 46))()
  const letGo = await take(0.988, 0.3, -70)
  await closeUp('23-wave-end-held-close')
  await letGo()
  await shot('23-wave-trimmed'); await closeUp('23-wave-trimmed-close')

  await page.mouse.move(...await at(0.6))
  await page.mouse.wheel(0, -120); await page.waitForTimeout(300)
  await page.mouse.wheel(0, -120); await page.waitForTimeout(500)
  await page.mouse.move(...await at(0.61))
  await shot('24-wave-zoomed'); await closeUp('24-wave-zoomed-close')
  const out = panel.locator('.rd-sw-zoom-btn[data-zoom="out"]')
  await out.click(); await out.click(); await page.waitForTimeout(400)

  for (const fx of [0.36, 0.6]) {
    await page.mouse.click(...await at(fx))
    if (fx === 0.36) await closeUp('25-wave-cursor-close')
    await panel.locator('.rd-sw-btn[data-act="cut"]').click()
    await page.waitForTimeout(300)
  }
  await closeUp('25-wave-cut-chosen-close')
  await page.mouse.click(...await at(0.5, 0.8))
  const chip = index => panel.locator('.rd-sw-chip').nth(index)
  const choose = async (index, words) => { await chip(index).click(); await panel.locator('.rd-sw-pop button', { hasText: words }).click(); await page.waitForTimeout(250) }
  await choose(1, 'held')
  await choose(2, 'skipped')
  await shot('26-wave-sliced'); await closeUp('26-wave-sliced-close')
  await chip(0).click()
  await shot('27-wave-chip-open'); await closeUp('27-wave-chip-open-close')
  await close()
  await dark()
  await shot('28-wave-sliced-dark'); await closeUp('28-wave-sliced-dark-close')
  await dark()

  // Playing: the music reaches the held slice and goes round in it, and the slice says so.
  await press('Interval music').click()
  await page.keyboard.press('Space')
  await page.waitForTimeout(300)
  await press('Interval music').click()
  await panel.locator('.rd-sw-turning').waitFor({ timeout: 15000 })
  await page.waitForTimeout(2800)
  await closeUp('29-wave-holding-close')
  if (Number(await stage.getAttribute('data-jumps')) < 1) throw new Error('the loop went round and no jump of the playhead was drawn')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(600)
})

await step('input', async () => {
  await addCue('Live input')
  await shot('30-input-plain')
  await word('usual input').click(); await shot('31-input-device-open'); await close()
  await panel.locator('.rd-sentence .rd-tok').nth(1).click()
  await pop().locator('button').nth(1).click()
  await shot('32-input-channels-open'); await close()
  await panel.locator('.rd-sentence .rd-tok-add').click()
  await pop().locator('button', { hasText: 'A fade in' }).click()
  await pop().locator('input[type=number]').fill('2'); await close()
  await panel.locator('.rd-csd-later button', { hasText: 'Check its level' }).click()
  await page.waitForTimeout(900)
  await offer('Left or right').click(); await pop().locator('input[type=range]').fill('0.4'); await close()
  await offer('Where it comes out').click(); await pop().locator('button', { hasText: 'grid' }).click()
  await shot('33-input-full')
  await dark(); await shot('34-input-dark'); await dark()
})

await step('devamp', async () => {
  await addCue('Release loop')
  await shot('40-devamp-plain')
  await word('choose a cue').click()
  await shot('41-devamp-target-open')
  await pop().locator('button').first().click()
  await word('let it play on').click()
  await shot('42-devamp-mode-open')
  await pop().locator('button', { hasText: 'stop' }).click()
  await shot('43-devamp-aimed')
  await dark(); await shot('44-devamp-dark'); await dark()
})

await step('outputs', async () => {
  // A show with more than one output: the cue can be sent to one of them, and heard apart.
  await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false }) })
  await answerOpenDialog(biggerShow())
  await page.locator('.rd-mark').click()
  await page.locator('.rd-file-menu button[data-action="open"]').click()
  await press('Release the thunder').waitFor()
  await press('House music').click()
  await page.waitForTimeout(900)
  await shot('60-outputs-plain')
  await panel.locator('.rd-sw-btn', { hasText: 'Hear it' }).click()
  await shot('61-outputs-listen-ask')
  await panel.locator('.rd-sw-btn', { hasText: 'Booth' }).click()
  await page.waitForTimeout(500)
  await shot('62-outputs-listening')
  await panel.locator('.rd-sw-btn', { hasText: 'Stop listening' }).click().catch(() => {})
  // In a show with named outputs the line opens on where the sound goes.
  await offer('Where it comes out').click()
  await shot('63-outputs-patch-open')
  await pop().locator('button', { hasText: 'Surrounds' }).click()
  await word('straight through').click()
  await pop().locator('button', { hasText: 'grid' }).click()
  await panel.locator('.rd-cue-body').evaluate(node => { node.scrollTop = node.scrollHeight })
  await shot('64-outputs-grid-four')
  await dark(); await shot('65-outputs-grid-dark'); await dark()
})

await step('notes', async () => {
  // What a cue says when something is off: a fade out a loop never reaches, a file that is
  // gone, a release aimed at a sound that does not loop.
  await press('Rain').click(); await page.waitForTimeout(1200)
  await shot('70-note-loop-fade-out')
  await press('Doorbell').click(); await page.waitForTimeout(900)
  await shot('71-note-file-gone')
  await press('Release the thunder').click(); await page.waitForTimeout(400)
  await shot('72-note-nothing-to-release')
  await panel.locator('.rd-link', { hasText: 'Open it' }).click()
  await shot('73-note-opened-thunder')
})

await finish()
