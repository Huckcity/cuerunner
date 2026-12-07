#!/usr/bin/env node
// Screenshots of the cues that are seen (ui/cue/picture*.tsx): picture, video, text,
// camera and lights, each with its words pressed, its picture dragged about on the small
// screen, and its sentences added and taken away for real.
//   CUERUNNER_OUT=/tmp/shots-cue-picture node scripts/shots/cue-picture.mjs <out-dir> [step ...]
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { start } from '../window-shots-lib.mjs'

const outDir = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), 'cuerunner-shots-cue-picture'))
const only = new Set(process.argv.slice(3))

// A picture and a short video with sound, made here so the script needs nothing but ffmpeg.
const media = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-cue-picture-media-'))
const png = path.join(media, 'sunset.png')
const webm = path.join(media, 'titles.webm')
const quiet = ['-hide_banner', '-loglevel', 'error', '-y']
execFileSync('ffmpeg', [...quiet, '-f', 'lavfi', '-i', 'gradients=size=1200x900:c0=0xff8a1f:c1=0x3b1c6e:x0=0:y0=0:x1=0:y1=900:duration=1', '-frames:v', '1', png])
execFileSync('ffmpeg', [...quiet, '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=6', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=6', '-ac', '2', '-c:v', 'libvpx', '-b:v', '600k', '-c:a', 'libvorbis', webm])

const { page, shot, step: run, rail, dark, answerOpenDialog, finish } = await start({ outDir })
const step = (name, body) => only.size === 0 || only.has(name) ? run(name, body) : Promise.resolve()

const panel = page.locator('.rd-cue')
const sentence = panel.locator('.rd-sentence').first()
const lines = panel.locator('.rd-lines .rd-line')
const pop = panel.locator('.rd-tok-pop')
const offer = label => panel.locator('.rd-adder button', { hasText: label })
const word = text => sentence.locator('.rd-tok', { hasText: text }).first()
const lineWord = text => panel.locator('.rd-lines .rd-tok', { hasText: text }).first()
const plus = () => sentence.locator('.rd-tok-add').click()
const pick = text => pop.locator('button', { hasText: text }).first().click()
const esc = () => page.keyboard.press('Escape')
const type = async value => { await pop.locator('input').first().fill(String(value)); await page.keyboard.press('Enter'); await page.waitForTimeout(120) }
const say = async label => {
  await page.waitForTimeout(150)
  console.log(`  ${label}: ${JSON.stringify((await sentence.innerText()).replace(/\s+/g, ' '))}`)
  const more = (await lines.allInnerTexts()).map(text => text.replace(/\s+/g, ' '))
  if (more.length > 0) console.log(`    lines: ${JSON.stringify(more)}`)
}
const offers = async () => console.log('    offers:', JSON.stringify(await panel.locator('.rd-adder button').allInnerTexts()))
const add = async label => {
  await page.locator('.rd-add > button').click()
  const menu = page.locator('.rd-add .rd-menu')
  const item = menu.getByRole('button', { name: label, exact: true })
  if (await item.count() === 0) await menu.locator('.rd-menu-more').click()
  await item.click()
  await page.waitForTimeout(300)
}
/** Drags from the middle of something by so many pixels. */
const drag = async (locator, dx, dy) => {
  const box = await locator.boundingBox()
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 })
  await page.mouse.move(x + dx, y + dy, { steps: 4 })
  await page.mouse.up()
  await page.waitForTimeout(150)
}
const both = async name => { await shot(name); await dark(); await shot(`${name}-dark`); await dark() }

await step('setup', async () => {
  // A screen to show things on, and some lights to light.
  await rail('Screens')
  await page.locator('[data-page="screens"] button', { hasText: 'A window on this screen' }).first().click()
  await page.waitForTimeout(800)
  await rail('Lights')
  await page.locator('[data-page="lights"] .rd-lx-add .rd-btn-main').click()
  await page.waitForTimeout(400)
  await rail('Order')
  await page.locator('.rd-press', { hasText: 'House music' }).first().click()
})

await step('picture', async () => {
  await add('Picture')
  await say('new picture')
  await offers()
  await shot('pic-01-new')
  await answerOpenDialog(png)
  await word('a picture to choose').click()
  await panel.locator('.rd-pc-media').waitFor()
  await page.waitForTimeout(500)
  await say('with a file')
  console.log('    name:', await panel.locator('.rd-cue-name').inputValue(), '| facts:', await panel.locator('.rd-pc-foot .rd-pc-facts').first().innerText())
  await shot('pic-02-file')

  // The sentence's own clauses: a time to stay up, a fade in that can dissolve, a fade out.
  await plus(); await pick('A time to stay up'); await type(12)
  await plus(); await pick('A fade in'); await type(2)
  await word('fading in').click(); await shot('pic-03-dissolve-word'); await pick('dissolving in')
  await plus(); await pick('A fade out'); await type(1.5)
  await say('timed and faded')

  // Dragged about on the small screen.
  await drag(panel.locator('.rd-pc-frame'), 46, -22)
  await say('moved')
  await drag(panel.locator('.rd-pc-handle').nth(2), -40, -30)
  await say('made smaller')
  await drag(panel.locator('.rd-pc-knob'), 60, 30)
  await say('turned')
  await shot('pic-04-dragged')
  await lineWord('fits inside').click(); await shot('pic-05-fit'); await pick('fills')
  await lineWord('°').click(); await type(10)
  await say('filled, turned 10')

  // The crop: the whole file, with its edges dragged in.
  await panel.locator('.rd-pc-chip', { hasText: 'Crop' }).click()
  await drag(panel.locator('.rd-pc-kept i[data-edge="left"]'), 50, 0)
  await drag(panel.locator('.rd-pc-kept i[data-edge="bottom"]'), 0, -30)
  await shot('pic-06-crop')
  await panel.locator('.rd-pc-chip', { hasText: 'Done' }).click()
  await say('cropped')
  await lineWord('off the').click(); await shot('pic-07-crop-numbers'); await esc()

  // The quiet row: each adds its sentence.
  await offer('A layer').click(); await type(3)
  await offer('See-through').click(); await pop.locator('input[type=range]').fill('0.6'); await esc()
  await offer('A blend').click(); await shot('pic-08-blend'); await pick('screen')
  await offer('the next GO').click()
  await say('layer, strength, blend, next GO')
  await offers()
  await both('pic-09-lines')

  // A move: where it is by a moment of its own play, dragged on the same screen.
  await offer('A move').click()
  await drag(panel.locator('.rd-pc-frame'), -90, 40)
  await lineWord('1s').click(); await type(4)
  await lineWord('steadily').click(); await shot('pic-10-easing'); await pick('gently')
  await offer('Another move').click()
  await drag(panel.locator('.rd-pc-handle').nth(2), 30, 24)
  await say('two moves')
  await panel.locator('.rd-pc-stage').scrollIntoViewIfNeeded()
  await both('pic-11-moves')
  await panel.locator('.rd-pc-chip', { hasText: 'Start' }).click()
  await shot('pic-12-moves-start')

  // Taken away again.
  for (const title of ['Take this move out', 'Take this move out']) await panel.locator(`.rd-drop[title="${title}"]`).first().click()
  await panel.locator('.rd-drop[title="Put it back where it started"]').click()
  for (let i = 0; i < 4; i++) await panel.locator('.rd-lines .rd-drop').first().click()
  await say('taken away')
  await offers()
  await shot('pic-13-plain-again')
})

await step('video', async () => {
  await add('Video')
  await say('new video')
  await answerOpenDialog(webm)
  await word('a video to choose').click()
  await panel.locator('video.rd-pc-media').waitFor()
  await page.waitForTimeout(900)
  await say('with a file')
  console.log('    name:', await panel.locator('.rd-cue-name').inputValue(), '| facts:', await panel.locator('.rd-pc-foot .rd-pc-facts').first().innerText())
  await offers()
  await shot('vid-01-file')
  await word('100%').click(); await pop.locator('input[type=range]').fill('0.7'); await shot('vid-02-volume'); await esc()
  await word('once').click(); await shot('vid-03-loop'); await pop.locator('input[type=number]').fill('3'); await page.keyboard.press('Enter')
  await say('70%, three times')

  await offer('Only part of it').click(); await type(1.5)
  await lineWord('its end').click(); await shot('vid-04-end'); await type(4.5)
  await offer('Hold its last frame').click()
  await offer('Sound to one side').click(); await pop.locator('input[type=range]').fill('-0.4'); await esc()
  await offer('How its sound fades').click(); await shot('vid-05-shape'); await pick('quick at first')
  await lineWord('gentle at both ends').click(); await pick('a curve of your own')
  await drag(pop.locator('.rd-shape-handle').first(), 20, -30)
  await shot('vid-06-own-curve'); await esc()
  await offer('Where its sound goes').click(); await shot('vid-07-route'); await esc()
  await say('route added, nothing changed')
  await lineWord('the main output').click(); await esc()
  await lineWord('straight through').click(); await pick('through a grid')
  await panel.locator('.rd-csd-grid td button').nth(1).click()
  await panel.locator('.rd-csd-grid-foot input').fill('0.5')
  await say('all of a video')
  await offers()
  await panel.locator('.rd-csd-grid').scrollIntoViewIfNeeded()
  await both('vid-08-sound')
  await panel.locator('.rd-cue-body').evaluate(el => { el.scrollTop = 0 })
  await both('vid-09-top')

  // Running: it can be held and moved about in.
  await page.locator('.rd-order').click({ position: { x: 5, y: 5 } }).catch(() => {})
  await page.keyboard.press('Space')
  await page.waitForTimeout(600)
  // GO moves on to the next cue: the one that is playing is chosen again to see it run.
  await page.locator('.rd-press', { hasText: 'titles' }).first().click()
  await page.waitForTimeout(900)
  console.log('    live controls:', await panel.locator('.rd-pc-live').count(), JSON.stringify(await panel.locator('.rd-pc-live').allInnerTexts()))
  await shot('vid-10-running')
  if (await panel.locator('.rd-pc-live .rd-pc-chip').count() > 0) {
    await panel.locator('.rd-pc-live .rd-pc-chip').click()
    await page.waitForTimeout(300)
    await shot('vid-11-held')
  }
  await esc(); await esc()
  await page.waitForTimeout(600)
  await page.locator('.rd-press', { hasText: 'titles' }).first().click()
  console.log('    ran:', JSON.stringify(await panel.locator('.rd-pc-ran').allInnerTexts()))
  for (let i = 0; i < 5; i++) await panel.locator('.rd-lines .rd-drop').first().click()
  await say('taken away')
})

await step('text', async () => {
  await add('Text')
  await say('new text')
  await offers()
  await panel.locator('.rd-pc-words').fill('ACT TWO\nThe same kitchen, a year on')
  await page.waitForTimeout(300)
  await shot('txt-01-words')
  await lineWord('IBM Plex Sans').click(); await shot('txt-02-font'); await pick('Georgia')
  await lineWord('96').click(); await type(72)
  await lineWord('white').click(); await shot('txt-03-colour'); await pop.locator('button[title="yellow"]').click(); await esc()
  await lineWord('regular').click(); await pick('bold italic')
  await lineWord('in the middle').click(); await shot('txt-04-place'); await pop.locator('button[title="bottom left"]').click()
  await drag(panel.locator('.rd-pc-frame'), 20, -14)
  await say('set')
  // Space typed into the words is a space, and fires nothing.
  await panel.locator('.rd-pc-words').click()
  await page.keyboard.press('End'); await page.keyboard.type(' or so')
  console.log('    words:', JSON.stringify(await panel.locator('.rd-pc-words').inputValue()), '| running:', await page.locator('.rd-press[data-live="true"]').count())
  await esc()
  await both('txt-05-set')
})

await step('camera', async () => {
  await add('Camera')
  await say('new camera')
  await offers()
  await word('a camera to choose').click()
  await shot('cam-01-choose')
  await pick('a stream on the network')
  await type('rtsp://192.168.1.20/live')
  await say('rtsp')
  await shot('cam-02-rtsp')
  await word('rtsp').click(); await type('http://192.168.1.20/video.mjpg')
  await say('http')
  await both('cam-03-stream')
})

await step('lights', async () => {
  // Two looks, saved from the Lights page, so the second has something to carry on from.
  await rail('Lights')
  const tile = name => page.locator('[data-page="lights"] .rd-lx-light').filter({ has: page.locator('.rd-lx-name', { hasText: new RegExp(`^${name}$`) }) })
  await tile('Par 1').click(); await tile('Par 2').click(); await tile('Par 3').click()
  await page.locator('[data-page="lights"] .rd-lx-bright input').fill('0.8')
  await page.locator('[data-page="lights"] .rd-lx-swatch[title="Blue"]').click()
  await page.locator('[data-page="lights"] .rd-lx-chip-new', { hasText: 'Group' }).click()
  await page.locator('.rd-lx-pop input').fill('Front wash')
  await page.keyboard.press('Enter')
  await page.locator('[data-page="lights"] .rd-lx-held .rd-btn-main', { hasText: 'Save as a cue' }).click()
  await page.waitForTimeout(400)
  await page.locator('[data-page="lights"] .rd-lx-chip', { hasText: 'None' }).click().catch(() => {})
  await tile('Par 1').click(); await tile('Par 4').click()
  await page.locator('[data-page="lights"] .rd-lx-swatch[title="Red"]').click()
  await page.locator('[data-page="lights"] .rd-lx-held .rd-btn', { hasText: 'Save as a new cue' }).click().catch(() =>
    page.locator('[data-page="lights"] .rd-lx-held .rd-btn-main', { hasText: 'Save as a cue' }).click())
  await page.waitForTimeout(400)
  await rail('Order')
  await page.locator('.rd-press:has(.rd-thing[data-type="light"])').last().click()
  await say('a look')
  await offers()
  await shot('lx-01-look')
  await lineWord('level').click(); await shot('lx-02-changed'); await esc()
  await offer('A light that keeps moving').click()
  await say('an effect')
  await lineWord('swells').click(); await shot('lx-03-wave'); await pick('flashes')
  await lineWord('once every').click(); await type(2)
  await lineWord('100%').click(); await pop.locator('input[type=range]').fill('0.8'); await esc()
  await lineWord('one after another').click(); await shot('lx-04-spread'); await esc()
  await lineWord('Front wash').click(); await shot('lx-05-target'); await pick('Par 4')
  await offer('Another moving light').click()
  await offer('A shape for the fade').click(); await pick('gentle at both ends'); await esc()
  await lineWord('gentle at both ends').click(); await pick('a curve of your own'); await shot('lx-06-curve'); await esc()
  await offer('Keep brighter levels').click()
  await say('all of a light cue')
  await offers()
  await both('lx-07-lines')
  await word('3s').click(); await type(5)
  await say('five seconds')

  // Run to its end, it says how its last run went.
  await word('5s').click(); await type(1)
  await page.locator('.rd-order').click({ position: { x: 5, y: 5 } }).catch(() => {})
  await page.locator('.rd-press:has(.rd-thing[data-type="light"])').last().click()
  await page.keyboard.press('Space')
  await page.waitForTimeout(2200)
  await page.locator('.rd-press:has(.rd-thing[data-type="light"])').last().click()
  console.log('    ran:', JSON.stringify(await panel.locator('.rd-pc-ran').allInnerTexts()))
  await panel.locator('.rd-cue-body').evaluate(el => { el.scrollTop = el.scrollHeight })
  await both('lx-08-ran')
  await esc(); await esc()
})

await finish()
