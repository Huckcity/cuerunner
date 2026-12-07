#!/usr/bin/env node
// Regenerates the screenshots used by the public site (website/assets/guide).
//
//   npm run build && npm run screenshots
//   node scripts/capture-screenshots.mjs [directory to write to]
//
// Launches the built app, opens the demo show that ships with it, drives the window's own
// controls, and writes the PNGs. The figures are taken from the real app showing the real
// demo, so neither the site nor the demo can drift from the product; re-run after any change
// to the window.
//
//   CUERUNNER_E2E_OUT=<dir>  the electron-vite build to run (default: out), the same choice
//                            the e2e helpers have. Lets a scratch build be shot:
//                            `npx electron-vite build --outDir /tmp/x`, then CUERUNNER_E2E_OUT=/tmp/x.
//
// The capture is pinned to CSS pixels and runs on a display of its own (see
// scripts/virtual-display.mjs), so the figures are the same whichever desk it was started
// from — and no window appears on that desk while it runs. Nothing it sends leaves this
// computer: the sound desk, the lighting line, the OSC it is sent and the web request are all
// at 127.0.0.1.
import { _electron as electron } from '@playwright/test'
import { Client } from 'node-osc'
import dgram from 'node:dgram'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { underVirtualDisplay } from './virtual-display.mjs'

// Before anything is launched: on Linux this re-runs the script under Xvfb, so the window
// this capture drives is on a display nobody is looking at. The screen is big enough for the
// window at the scale it is drawn at below.
await underVirtualDisplay({ screen: '3200x2000x24' })

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const build = process.env.CUERUNNER_E2E_OUT ? path.resolve(process.env.CUERUNNER_E2E_OUT) : path.join(root, 'out')
const appEntry = path.join(build, 'main/index.js')
const outDir = path.resolve(process.argv[2] ?? path.join(root, 'website/assets/guide'))

if (!fs.existsSync(appEntry)) {
  console.error(`No build at ${appEntry}. Run: npm run build`)
  process.exit(1)
}
fs.mkdirSync(outDir, { recursive: true })

/** The window's size in CSS pixels: the size the app opens at. scripts/site-zoom.test.ts holds 01-window.png to it. */
const WINDOW = [1280, 772]

// The app gets a private user-data directory for the run, so the operator's own settings are
// never read, written or shown.
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-shots-'))

// Times of day are printed in several figures (what happened, a pack's history). They read as
// a show evening whenever the capture is run: the app is started in the whole-hour zone whose
// clock says eight in the evening now.
function eveningZone() {
  const ahead = (20 - new Date().getUTCHours() + 24) % 24
  return ahead <= 14 ? `Etc/GMT-${ahead}` : `Etc/GMT+${24 - ahead}`
}

// The figures show the app hearing OSC on its own port, 53000, and one copy of the app holds
// that port at a time. Another copy open on this computer would leave this one saying its
// remote control is in trouble, in every figure of the Activity page. So the port is waited
// for before the app is started, and the capture stops if it never comes free.
const OSC_PORT = 53000
const portFree = () => new Promise(resolve => {
  const probe = dgram.createSocket('udp4')
  probe.once('error', () => resolve(false))
  probe.bind(OSC_PORT, () => probe.close(() => resolve(true)))
})
for (let waited = 0; !(await portFree()); waited++) {
  if (waited === 0) console.log(`Waiting for port ${OSC_PORT}: another copy of the app is holding it.`)
  if (waited >= 180) {
    console.error(`Port ${OSC_PORT} is still in use. Close the other copy of the app and run this again.`)
    process.exit(1)
  }
  await new Promise(resolve => setTimeout(resolve, 1000))
}

// The sound desk the Mics figures talk to. An Allen & Heath SQ is reached over TCP — its MIDI
// port, the port its own protocol runs on, and the one a client says goodbye on — so something
// on this computer stands in for it: it takes the connections and answers each frame in kind,
// which is all the app asks of a desk before it calls it connected and sends it a scene.
const listen = (port, answer) => new Promise((resolve, reject) => {
  const server = net.createServer(socket => {
    socket.on('data', data => { if (answer) socket.write(data) })
    socket.on('error', () => {})
  })
  server.once('error', reject)
  server.listen(port, '127.0.0.1', () => resolve(server))
})
const deskPorts = [await listen(51325, false), await listen(51326, true), await listen(51321, false)]
const desk = { close: () => deskPorts.forEach(server => server.close()) }

/* ── The window ──────────────────────────────────────────────────────────── */

const app = await electron.launch({
  // Electron 28+ picks a Wayland session's compositor and ignores DISPLAY, so the pin goes on
  // the command line, and the capture runs under Xvfb. Same reason e2e/helpers.ts pins it.
  // The window is drawn at twice its CSS size, so a figure stays sharp on a high-density
  // screen and when the site enlarges it (website/docs/zoom.mjs reads figures under
  // assets/guide as 2x). The window's size is still set in CSS pixels.
  args: [appEntry, `--user-data-dir=${userDataDir}`, '--ozone-platform=x11', '--force-device-scale-factor=2'],
  env: { ...process.env, TZ: eveningZone() }
})
const page = await app.firstWindow()
await page.waitForLoadState('domcontentloaded')
await app.evaluate(({ BrowserWindow }, [width, height]) => { BrowserWindow.getAllWindows()[0].setContentSize(width, height) }, WINDOW)
page.setDefaultTimeout(8000)
page.on('pageerror', error => console.log('  page error:', error.message.slice(0, 300)))

const pause = ms => page.waitForTimeout(ms)
const resize = async (width, height) => {
  await app.evaluate(({ BrowserWindow }, size) => { BrowserWindow.getAllWindows()[0].setContentSize(size[0], size[1]) }, [width, height])
  await pause(350)
}

// The app is ended by this script, never left to ask about the unsaved show (which would wait
// for ever). The data directory is removed only once its process has gone: `exit` returns
// before Electron has finished writing there.
const end = async () => {
  const exited = new Promise(resolve => app.process().once('exit', resolve))
  await app.evaluate(({ app: electronApp }) => electronApp.exit(0)).catch(() => {})
  await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 5000))])
  desk.close()
  fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
// A step that fails leaves a picture of the window as it was, and no app behind it.
process.on('uncaughtException', async error => {
  console.error(error)
  const failed = path.join(os.tmpdir(), 'cuerunner-shots-failed.png')
  await page.screenshot({ path: failed }).catch(() => {})
  console.error(`The window as it was: ${failed}`)
  await end().catch(() => {})
  process.exit(1)
})

/** Writes one figure: the whole window, one part of it, or a box of it in CSS pixels. */
const shot = async (file, target) => {
  await pause(450)
  // 'device' keeps the pixels the window is drawn with, which the scale factor above pins to 2x.
  const options = { path: path.join(outDir, file), scale: 'device' }
  if (target === undefined) await page.screenshot(options)
  else if (typeof target === 'string') await page.locator(target).first().screenshot(options)
  else await page.screenshot({ ...options, clip: target })
  console.log(`  ${file}`)
}

/**
 * A part of the window from its top down to the foot of something inside it, so a page that
 * does not fill the window is not a figure that is half empty.
 */
const shotDownTo = async (file, part, last, room = 20) => {
  const box = await page.locator(part).first().boundingBox()
  const foot = await page.locator(last).last().boundingBox()
  await shot(file, { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, Math.ceil(foot.y + foot.height - box.y + room)) })
}

/** Goes to a page by its rail label: Order, Script, Mics, Packs, Lights, Screens. */
const rail = async view => { await page.locator('.rd-rail > button', { hasText: view }).click(); await pause(350) }
const activity = async () => { await page.locator('.rd-rail-foot button').nth(0).click(); await pause(350) }
/** A row of the running order, by its name exactly: a name is often a word of another row's note. */
const press = name => page.locator('.rd-press').filter({ has: page.locator('.rd-title', { hasText: new RegExp(`^${name}$`) }) }).first()
/** The cue panel, down to its row of colours: the rest of its height is empty. */
const shotPanel = file => shotDownTo(file, '.rd-cue', '.rd-cue .rd-colours', 22)
const panel = page.locator('.rd-cue')
const pop = page.locator('.rd-tok-pop')
/** A coloured word inside something, by what it says. */
const word = (scope, text) => page.locator(`${scope} .rd-tok`, { hasText: text }).first()
/** Opens a word, types into its field and keeps it with Enter. */
const type = async (locator, text) => {
  await locator.click()
  await pop.locator('input').first().fill(String(text))
  await page.keyboard.press('Enter')
  await pause(200)
}
/** Opens a word and takes one of its choices. */
const pick = async (locator, option) => {
  await locator.click()
  await pop.locator('button', { hasText: option }).first().click()
  await pause(200)
}
/** Moves a slider to a value, the way React hears a drag. */
const slide = (locator, value) => locator.evaluate((input, next) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(next))
  input.dispatchEvent(new Event('input', { bubbles: true }))
}, value)
/** One of the things a cue could also do, at the foot of its panel; the quiet line that folds them is opened first. */
const offer = async label => {
  const item = panel.locator('.rd-adder button', { hasText: label }).first()
  for (let folds = 0; folds < 4 && !(await item.isVisible().catch(() => false)); folds++) {
    await panel.locator('.rd-adder-open').last().click()
    await pause(150)
  }
  await item.click()
  await pause(250)
}
/** Adds a cue from the Add menu, after the one stood on. */
const addCue = async label => {
  await page.locator('.rd-add > button').click()
  const item = page.locator('.rd-add .rd-menu').getByRole('button', { name: label, exact: true })
  if (await item.count() === 0) await page.locator('.rd-add .rd-menu-more').click()
  await item.click()
  await pause(400)
}

// GO, with the second-press guard respected: two presses inside it (0.3s unless the show says
// otherwise) are one firing as far as the app is concerned.
let lastGo = 0
const go = async () => {
  const since = Date.now() - lastGo
  if (since < 450) await pause(450 - since)
  await page.locator('.rd-go').click()
  lastGo = Date.now()
}
const stop = async () => { await page.keyboard.press('Shift+Escape'); await pause(500) }

// Open the demo show that ships with the app, the way an operator does.
await page.locator('.rd-order').waitFor()
await page.locator('.rd-mark').click()
await page.locator('.rd-file-menu button[data-action="open-demo"]').click()
await press('House music').waitFor()
await pause(900)

// What happened so far is the app starting, which names this computer. The figures of the
// Activity page begin from a clear screen.
await activity()
const listening = await page.locator('[data-page="activity"]', { hasText: `Listening on port ${OSC_PORT}` }).waitFor().then(() => true, () => false)
if (!listening) {
  console.error(`Port ${OSC_PORT} was taken by another program while the app was starting. Run this again.`)
  await end()
  process.exit(1)
}
await page.locator('[data-page="activity"] .rd-ac-bar .rd-icon-btn[title^="Clear"]').click()
await rail('Order')

console.log(`Capturing to ${path.relative(root, outDir) || outDir}:`)

/* ── The window, and the running order ───────────────────────────────────── */

// The window with the show running: the first cue is playing, and GO has moved on to the
// press that fades it, which is the pairing an operator sees mid-show.
await press('House music').click()
await go()
await page.locator('.rd-press[data-live="true"]').first().waitFor()
await pause(2500)
await shot('01-window.png')

// The running order with one press opened: a group stood on shows what it does on a timeline.
await press('Scene change').click()
await pause(600)
await shot('02-cue-list.png', '.rd-order')

// And a press that does two things at different moments, by itself.
await press('Storm returns').click()
await pause(600)
await shot('07-timeline.png', '.rd-press[data-open="true"]')
await stop()

/* ── A sound cue ─────────────────────────────────────────────────────────── */

await press('Rain').click()
await panel.locator('.rd-sw-canvas').waitFor()
await pause(1200)
await shotPanel('03-inspector-audio.png')

// Several cues held at once: one sentence speaking for the set.
await press('Thunder').click({ modifiers: ['Shift'] })
await panel.locator('.rd-cue-count').waitFor()
await pause(300)
await shotPanel('24-several.png')
await press('Rain').click()
await pause(200)

/* ── The script ──────────────────────────────────────────────────────────── */

// The demo ships its script, with its presses already pinned to their lines.
await rail('Script')
await page.locator('.rd-sc-line').first().waitFor()
await pause(700)
// The page has followed the press stood on. The line at the top edge is brought wholly on to
// the page, so the figure does not begin with half a line.
await page.locator('.rd-sc-lines').evaluate(lines => {
  const top = lines.getBoundingClientRect().top
  const first = [...lines.querySelectorAll('.rd-sc-line')].find(line => line.getBoundingClientRect().bottom > top + 1)
  if (first) lines.scrollTop += first.getBoundingClientRect().top - top - 10
})
await shot('15-script.png', '.rd-main')
await rail('Order')

/* ── Other ways a cue is fired ───────────────────────────────────────────── */

// A key, a time of day, and a message from other gear: the last is a real OSC message, sent
// to the port this copy of the app was seen to be listening on.
const client = new Client('127.0.0.1', OSC_PORT)
await press('Thunder').click()
await pause(400)
await offer('A key to fire it')
await page.keyboard.press('F7')
await pause(250)
await offer('A time of day')
await page.keyboard.type('19:30')
await page.keyboard.press('Enter')
await pause(250)
await offer('A message from other gear')
await pause(400)
client.send('/thunder/go')
await panel.locator('.rd-lines .rd-line', { hasText: '/thunder/go' }).waitFor()
// The panel is longer than the window is tall, and a figure cannot scroll: the window is
// grown for this one so the sentence and all three lines are in it.
await resize(WINDOW[0], 950)
await panel.locator('.rd-cue-body').evaluate(el => { el.scrollTop = 0 })
await page.mouse.move(640, 5)
await shotPanel('14-triggers.png')
await resize(...WINDOW)

/* ── What is connected, and what came in ─────────────────────────────────── */

// A desk sending OSC to the app, which is what this part of the page exists to show.
client.send('/eos/cue/12/fire')
client.send('/mixer/fader', 3, -6.5)
await pause(1100)
client.send('/eos/cue/13/fire')
client.send('/rf/pack12/battery', 42)
client.send('/mixer/fader', 3, -4)
await activity()
await page.locator('[data-page="activity"]').waitFor()
await pick(word('[data-page="activity"] .rd-ac-bar', 'everything'), 'what came in')
await page.locator('.rd-ac-line').nth(5).waitFor()
// Six lines do not need the whole window: it is made shorter for this one, so the figure is
// the page and not the empty part of its list.
await resize(WINDOW[0], 640)
await shot('12-show-monitor.png', '.rd-main')
await resize(...WINDOW)
await pick(word('[data-page="activity"] .rd-ac-bar', 'what came in'), 'everything')
await client.close()
await rail('Order')

/* ── Cues that reach outside the show ────────────────────────────────────── */

/** Names the cue stood on, in the box at the top of its panel. */
const nameCue = async name => {
  const box = panel.locator('.rd-cue-name')
  await box.fill(name)
  await box.press('Enter')
  await pause(250)
}
/** Fires the press stood on, then stands on it again: GO moves on. */
const run = async name => {
  await go()
  await pause(1200)
  await press(name).click()
  await panel.locator('.rd-ran').first().waitFor()
  await panel.locator('.rd-cue-body').evaluate(el => { el.scrollTop = 0 })
}

// A web request, at the end of the show, with something on this computer to answer it, so
// its panel shows what came back.
const answering = http.createServer((request, response) => {
  request.resume()
  request.on('end', () => { response.writeHead(200, { 'Content-Type': 'application/json' }); response.end('{"ok":true}') })
})
await new Promise((resolve, reject) => { answering.once('error', reject); answering.listen(8080, '127.0.0.1', resolve) })
await press('Bows out').click()
await addCue('Web request')
await nameCue('Lobby bell')
await word('.rd-cue .rd-sentence', 'a web address').click()
await pop.locator('input').fill('http://127.0.0.1:8080/bell/interval')
await page.keyboard.press('Enter')
await pause(250)
await run('Lobby bell')
await shotPanel('05-inspector-network.png')
await new Promise(resolve => answering.close(resolve))

// A script cue, run once so its panel shows what it wrote.
await addCue('Script')
await nameCue('Interval text')
await panel.locator('.rd-cc-code').click()
await page.keyboard.type("const out = await shell('echo bell')\nconsole.log(out.stdout)")
await run('Interval text')
await shotPanel('06-inspector-script.png')

// The cue that stops everything.
await press('Blackout').click()
await pause(400)
await shotPanel('11-inspector-stop.png')

/* ── What happened, with a failure in it ─────────────────────────────────── */

// From a clear screen, a few cues are run, then the web request again, with nothing listening
// now where it is sent: it fails, and the page says why among what else happened.
await activity()
await page.locator('[data-page="activity"] .rd-ac-bar .rd-icon-btn[title^="Clear"]').click()
await rail('Order')
await press('Rain').click()
await go()
await pause(1600)
await go()
await pause(1600)
await go()
await pause(1200)
await press('Lobby bell').click()
await go()
await pause(1500)
await stop()
await activity()
await page.locator('.rd-ac-line[data-problem="true"]').first().waitFor()
await shot('08-run-log.png', '.rd-main')
await rail('Order')
await press('House music').click()

/* ── Mics and the desk ───────────────────────────────────────────────────── */

const mx = '[data-page="mics"]'
await rail('Mics')
// The grid with a group under it is taller than the window opens at: it is grown so the whole
// page is in the figure, from the desk's sentence to the last row.
await resize(WINDOW[0], 980)
// The demo's two scenes use eight mics. They are named the way a plot names them, Enter
// walking down the list.
await page.locator(`${mx} input[data-mic]`).first().click()
for (const name of ['Anna', 'Tom', 'Ruth', 'Ben', 'Vicar', 'Bride', 'Groom', 'Best man']) {
  await page.keyboard.type(name)
  await page.keyboard.press('Enter')
  await pause(120)
}
await page.keyboard.press('Escape')
// The desk is an SQ, which is told which DCA each mic is on. Choosing it opens where it is.
await word(mx, 'a desk that takes OSC').click()
await pop.locator('button', { hasText: 'Allen & Heath SQ' }).first().click()
await pause(400)
await pop.locator('input').fill('127.0.0.1')
await page.keyboard.press('Enter')
await page.locator(`${mx} .rd-lead p`).filter({ hasNotText: 'connecting' }).waitFor()
await pause(600)
// The wedding party as one group, on in the scene it belongs to in place of its four mics.
await page.locator(`${mx} .rd-mx-more`).first().click()
await pause(200)
await page.keyboard.type('Wedding party')
await page.keyboard.press('Enter')
await pause(200)
await page.locator(`${mx} .rd-mx-members-of`).click()
await pause(300)
for (const name of ['Vicar', 'Bride', 'Groom', 'Best man']) await page.locator('.rd-mx-members button', { hasText: name }).click()
await page.locator('.rd-sheet > header .rd-icon-btn').click()
await pause(250)
for (const name of ['Vicar', 'Bride', 'Groom', 'Best man']) await page.locator(`${mx} .rd-mx-dot[aria-label="${name} in Wedding"]`).click()
await page.locator(`${mx} .rd-mx-dot[aria-label="Wedding party in Wedding"]`).click()
await pause(200)
// The first scene sent, so the page says what is on the desk.
await page.locator(`${mx} .rd-mx-send`).first().click()
await pause(900)
await page.mouse.move(640, 5)
await page.locator('.rd-page').evaluate(el => { el.scrollTop = 0 })
await shotDownTo('18-scenes.png', '.rd-main', `${mx} .rd-mx-more`, 28)
// The same page as the whole window, for the landing page. The show is saved first — to a
// file in this run's own folder, the save dialog answered for it — so the bar reads as a show
// with nothing waiting.
await app.evaluate(({ dialog }, file) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: file }) }, path.join(userDataDir, 'Demo Show.cuerunner'))
await page.keyboard.press('Control+s')
await page.locator('.rd-dirty').waitFor({ state: 'detached' })
await page.mouse.move(640, 5)
await shot('23-scenes-window.png')

// The Show room's scene sentence: which scene is on the desk, pressable to send another.
await page.getByRole('tablist', { name: 'Mode' }).getByRole('tab', { name: 'Show', exact: true }).click()
await page.locator('.rd-showmics').waitFor()
await page.locator('.rd-curtain[data-down="false"]').waitFor()
await pause(300)
await shot('25-show-mics.png', '.rd-show')
await page.getByRole('tablist', { name: 'Mode' }).getByRole('tab', { name: 'Build', exact: true }).click()
await page.locator(`${mx} .rd-lead-aside .rd-btn`).waitFor()
await page.locator('.rd-curtain[data-down="false"]').waitFor()
await pause(300)

// The desk's sheet: its port, the DCAs the show uses, and the keys on it that step the scenes.
await page.locator(`${mx} .rd-lead-aside .rd-btn`).click()
await pause(300)
await page.locator('.rd-sheet .rd-tok', { hasText: 'No key' }).first().click()
await pop.locator('.rd-mx-nums button', { hasText: /^3$/ }).click()
await pause(150)
await page.locator('.rd-sheet .rd-tok', { hasText: 'no key' }).first().click()
await pop.locator('input').fill('60')
await page.keyboard.press('Enter')
await pause(250)
await shotDownTo('19-show-settings.png', '.rd-sheet', '.rd-sheet .rd-rows', 36)
await page.locator('.rd-sheet > header .rd-icon-btn').click()
await pause(250)
await resize(...WINDOW)

/* ── Lights ──────────────────────────────────────────────────────────────── */

// The demo ships with no rig, so this capture adds a small one the way an operator would:
// six colour washes and two moving heads on line 1. The line is pointed at this computer
// before there is a light on it: the capture never puts DMX on whatever network it ran on.
const lx = '[data-page="lights"]'
const tile = name => page.locator(`${lx} .rd-lx-light`).filter({ has: page.locator('.rd-lx-name', { hasText: new RegExp(`^${name}$`) }) })
await rail('Lights')
await word(`${lx} .rd-blank`, 'to begin with').click()
await pause(300)
await page.locator(`${lx} .rd-sheet .rd-adder-open`).click()
await page.locator(`${lx} .rd-sheet .rd-adder button`, { hasText: 'Send a line somewhere' }).click()
await pause(250)
await page.locator(`${lx} .rd-sheet .rd-row .rd-tok`, { hasText: 'everything' }).first().click()
await pop.locator('button', { hasText: 'One address' }).click()
await pop.locator('input').fill('127.0.0.1')
await page.keyboard.press('Enter')
await pause(250)
await page.keyboard.press('Escape')
await pause(300)

await type(word(`${lx} .rd-lx-add`, '4'), 6)
await type(word(`${lx} .rd-lx-add`, 'Par'), 'Wash')
await page.locator(`${lx} .rd-lx-add .rd-btn-main`).click()
await pause(400)
// The sentence again, set for the two moving heads and left open above the rig.
await page.locator(`${lx} .rd-lead-aside .rd-btn`, { hasText: 'Add lights' }).click()
await pick(word(`${lx} .rd-lx-add`, 'colour (RGB)'), 'moving-head')
await type(word(`${lx} .rd-lx-add`, '4'), 2)
await type(word(`${lx} .rd-lx-add`, 'Par'), 'Spot')
await page.locator(`${lx} .rd-lx-add .rd-btn-main`).click()
await pause(400)
await page.locator(`${lx} .rd-lead-aside .rd-btn`, { hasText: 'Add lights' }).click()
await pause(300)
await shotDownTo('21-lighting-patch.png', '.rd-main', `${lx} .rd-lx-channel`, 44)
await page.locator(`${lx} .rd-lead-aside .rd-btn`, { hasText: 'Add lights' }).click()

// A look, set by eye: the front three washes in blue, the back three in a warm amber, the
// spots up. It is held by hand, which is the moment Save as a cue is for.
for (const name of ['Wash 1', 'Wash 2', 'Wash 3']) await tile(name).click()
await slide(page.locator(`${lx} .rd-lx-bright input`), 0.8)
await page.locator(`${lx} .rd-lx-swatch[title="Blue"]`).click()
await page.locator(`${lx} .rd-lx-chip`, { hasText: 'None' }).click()
for (const name of ['Spot 1', 'Spot 2']) await tile(name).click()
await slide(page.locator(`${lx} .rd-lx-bright input`), 0.85)
await page.locator(`${lx} .rd-lx-chip`, { hasText: 'None' }).click()
for (const name of ['Wash 4', 'Wash 5', 'Wash 6']) await tile(name).click()
await slide(page.locator(`${lx} .rd-lx-bright input`), 1)
await page.locator(`${lx} .rd-lx-swatch[title="Warm"]`).click()
await pause(600)
await page.mouse.move(640, 760)
await shotDownTo('22-lighting-faders.png', '.rd-main', `${lx} .rd-lx-held`, 28)
await page.locator(`${lx} .rd-lx-held .rd-btn`, { hasText: 'Let go' }).click()
await rail('Order')

/* ── Slices ──────────────────────────────────────────────────────────────── */

// The demo's interval music cut where an operator cuts it — on its waveform, a cut at a time —
// with one slice held in a loop and one skipped, and a cue after it that lets the loop go.
// Then it is fired, and the figure is taken while it holds, so it shows the lit slice counting
// its passes and naming what releases it.
await press('Interval music').click()
await panel.locator('.rd-sw-canvas').waitFor()
await pause(1200)
const stage = panel.locator('.rd-sw-stage')
const at = async (fx, fy = 0.62) => { const box = await stage.boundingBox(); return [box.x + box.width * fx, box.y + box.height * fy] }
for (const fx of [0.3, 0.5, 0.73]) {
  await page.mouse.click(...await at(fx))
  await panel.locator('.rd-sw-btn[data-act="cut"]').click()
  await pause(300)
}
await page.mouse.click(...await at(0.9, 0.8))
const chip = index => panel.locator('.rd-sw-chip').nth(index)
const choose = async (index, words) => { await chip(index).click(); await panel.locator('.rd-sw-pop button', { hasText: words }).click(); await pause(250) }
await choose(1, 'held')
await choose(2, 'skipped')
await panel.locator('.rd-btn', { hasText: 'Release it later' }).click()
await pause(400)
await press('Interval music').click()
await go()
await press('Interval music').click()
await panel.locator('.rd-sw-turning').waitFor({ timeout: 20_000 })
await pause(3200)
await shot('20-slices.png', '.rd-cue .rd-sw')
await stop()

/* ── Packs ───────────────────────────────────────────────────────────────── */

// The pretend rack, so the figures show packs with readings and one in trouble.
const pk = '[data-page="packs"]'
const sheet = '.rd-sheet'
await rail('Packs')
await page.locator(`${pk} .rd-blank .rd-btn`, { hasText: 'Try with a pretend rack' }).click()
await page.locator(`${pk} .rd-pk-tile`).first().waitFor()
await pause(2600)
await page.mouse.move(640, 760)
await shotDownTo('13-wireless.png', '.rd-main', `${pk} .rd-pk-tile`, 10)

// One pack opened, on the word that says who wears it.
await page.locator(`${pk} .rd-pk-tile-main`).first().click()
await pause(400)
await page.locator(`${sheet} .rd-sentence .rd-tok`).nth(1).click()
await pause(300)
await shotDownTo('16-plot.png', sheet, `${sheet} .rd-pk-notes`, 24)
await page.keyboard.press('Escape')
await pause(200)
await page.keyboard.press('Escape')
await pause(300)

// A pack handed from one performer to another mid-show: the swap is what its sheet remembers.
await page.locator(`${pk} .rd-pk-tile-main`, { hasText: 'Barber' }).click()
await pause(400)
await page.locator(`${sheet} .rd-sentence .rd-tok`).nth(1).click()
await page.locator(`${sheet} .rd-pk-people input`).fill('Understudy')
await page.keyboard.press('Enter')
await pause(400)
await page.locator(`${sheet} .rd-pk-notes`).fill('Spare capsule in the pouch')
await page.locator(`${sheet} h2`).click()
await pause(2600)
await shotDownTo('17-report.png', sheet, `${sheet} .rd-pk-notes`, 24)
await page.keyboard.press('Escape')

/* ── Done ────────────────────────────────────────────────────────────────── */

await end()
console.log('Done.')
