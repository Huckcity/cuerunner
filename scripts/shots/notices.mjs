#!/usr/bin/env node
// Everything the app says unasked (ui/Notices.tsx), triggered the way it really happens
// where it can be: unsaved work kept by the real autosave and offered back after main's own
// crash handler reloads the window; a real failed open; a show whose grouping needs repair and whose sound
// names a device this machine has not got; a real update feed served from this script; the
// sound engine really killed. Two launches: the show's own notes, then the updates.
//   node scripts/shots/notices.mjs <outDir> [show|update]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { underVirtualDisplay } from '../virtual-display.mjs'
import { start } from '../window-shots-lib.mjs'

await underVirtualDisplay({ screen: '1600x1100x24' })

const outDir = process.argv[2] ?? '/tmp/cuerunner-shots-notices'
const only = process.argv[3] ?? 'all'
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-notices-'))

/** The app now running. If a run hangs, it is stopped by its own process and nothing is left behind. */
let running = null
setTimeout(() => {
  console.log('  ! took too long: stopping')
  try { running?.process().kill('SIGKILL') } catch { /* already gone */ }
  process.exit(1)
}, 225_000)

/** Lets a launch find files in its user-data folder: the lib makes the folder itself. */
let seed = null
const mkdtemp = fs.mkdtempSync
fs.mkdtempSync = (...args) => {
  const dir = mkdtemp(...args)
  if (seed !== null && String(args[0]).includes('cuerunner-rd-')) seed(dir)
  return dir
}

const card = page => page.locator('.rd-nt-card')
const say = async page => (await card(page).locator('.rd-nt-say').textContent().catch(() => null))
const log = (label, value) => console.log(`    ${label}: ${value}`)
/** Where GO sits against the middle of the window: 0 is dead centre. */
const goOffset = page => page.evaluate(() => {
  const go = document.querySelector('.rd-go').getBoundingClientRect()
  return Math.round((go.left + go.right) / 2 - window.innerWidth / 2)
})
/** What a card covers that it must not. */
const covers = page => page.evaluate(() => {
  const box = document.querySelector('.rd-nt-card, .rd-nt-pill')?.getBoundingClientRect()
  if (!box) return 'no card'
  const hit = selector => [...document.querySelectorAll(selector)].some(node => {
    const other = node.getBoundingClientRect()
    return other.width > 0 && box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom
  })
  return ['.rd-go', '.rd-key-stop', '.rd-lamp', '.rd-next', '.rd-rail', '.rd-desk'].filter(hit).join(' ') || 'nothing'
})

// ── 1. The show's own notes ─────────────────────────────────────────────────
async function show() {
  seed = null
  const { app, page, userDataDir, shot, step, dark, mode, answerOpenDialog } = await start({ outDir })
  running = app
  const recoveryFile = path.join(userDataDir, 'recovery.cuerunner')
  // A renderer that has really crashed cannot be driven from here afterwards (the window comes
  // back, but Playwright's hold on it does not). So main is told what Chromium would tell it:
  // its own handler records the crash and reloads the window, which is the path that matters.
  const crash = async () => {
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].webContents.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 133 })
    })
    await page.waitForTimeout(2500)
    await page.locator('.rd-desk').waitFor({ timeout: 15000 })
    await page.waitForTimeout(1200)
  }
  /** An edit, then the app's own half-minute autosave. */
  const editAndWait = async (press, name) => {
    await page.locator('.rd-press', { hasText: press }).first().click()
    await page.locator('.rd-cue-name').fill(name)
    await page.locator('.rd-cue-name').press('Enter')
    const before = fs.existsSync(recoveryFile) ? fs.statSync(recoveryFile).mtimeMs : 0
    for (let waited = 0; waited < 40; waited++) {
      await page.waitForTimeout(1000)
      if (fs.existsSync(recoveryFile) && fs.statSync(recoveryFile).mtimeMs > before) return true
    }
    return false
  }

  await step('playback', async () => {
    log('transport at rest', (await page.locator('.rd-nt-play').count()) === 0 ? 'no playback note' : await page.locator('.rd-nt-play-key').textContent())
    log('GO off centre by', `${await goOffset(page)} px`)
    await shot('01-rest-light')
    // The engine, killed the way a crash kills it.
    const killed = await app.evaluate(() => { const harness = globalThis.__cuerunnerDevHarness; if (!harness) return false; harness.killEngine(); return true })
    log('engine killed', killed)
    await page.locator('.rd-nt-play-key').waitFor({ timeout: 20000 })
    await page.waitForTimeout(4500)
    log('playback note', await page.locator('.rd-nt-play-key').textContent())
    log('hover text', await page.locator('.rd-nt-play-key').getAttribute('title'))
    log('GO off centre by', `${await goOffset(page)} px`)
    await shot('02-playback-light')
    await page.locator('.rd-nt-play-key').click()
    await shot('03-playback-open-light')
    await page.locator('.rd-order-head').click({ position: { x: 400, y: 10 } })
    log('popover after a press elsewhere', await page.locator('.rd-nt-play-pop').count())
    await mode('Show'); await page.waitForTimeout(900)
    log('GO off centre by (Show)', `${await goOffset(page)} px`)
    await page.locator('.rd-nt-play-key').click()
    await shot('04-playback-open-show')
    await page.locator('.rd-nt-play-pop .rd-link').click(); await page.waitForTimeout(500)
    await shot('05-playback-sound-sheet')
    await page.keyboard.press('Escape')
    await mode('Build'); await page.waitForTimeout(900)
  })

  // A show that was never saved to a file: the demo, edited.
  await step('recovery', async () => {
    log('autosave written', await editAndWait('Thunder', 'Thunder, closer'))
    await crash()
    log('after the crash', await say(page))
    log('covers', await covers(page))
    await shot('10-recovery-light')
    // The room is dimmed and does not answer: the file menu cannot be pressed through it.
    const blocked = await page.locator('.rd-mark').click({ timeout: 1500 }).then(() => false, () => true)
    log('room blocked while it is unanswered', blocked)
    await card(page).locator('.rd-link', { hasText: 'What is in it' }).click()
    await shot('11-recovery-detail-light')
    await page.keyboard.press('Escape')
    await card(page).getByRole('button', { name: 'Throw it away' }).click()
    await page.waitForTimeout(150)
    log('second press armed at once', !(await card(page).getByRole('button', { name: 'Yes, throw it away' }).isDisabled()))
    // Two quick presses in the same place: the second lands on "Go back".
    await page.waitForTimeout(800)
    await shot('12-recovery-sure-light')
    await card(page).getByRole('button', { name: 'Go back' }).click()
    log('snapshot still on disk after going back', fs.existsSync(recoveryFile))
    const throwBox = await card(page).getByRole('button', { name: 'Throw it away' }).boundingBox()
    await page.mouse.dblclick(throwBox.x + throwBox.width / 2, throwBox.y + throwBox.height / 2)
    await page.waitForTimeout(300)
    log('after a double press on "Throw it away"', fs.existsSync(recoveryFile) ? `kept (${(await card(page).locator('.rd-nt-choice .rd-btn').allTextContents()).join(' | ')})` : 'DELETED')
    await card(page).getByRole('button', { name: 'Bring it back' }).click()
    await page.locator('.rd-press', { hasText: 'Thunder, closer' }).first().waitFor({ timeout: 8000 })
    await page.waitForTimeout(500)
    log('brought back', await page.locator('.rd-press', { hasText: 'Thunder, closer' }).count() > 0)
    log('standing on', await page.locator('.rd-press[data-sel="true"] .rd-title').first().textContent().catch(() => '?'))
    log('unsaved mark', await page.locator('.rd-dirty').count())
    log('snapshot cleared', !fs.existsSync(recoveryFile))
    log('then', await say(page))
    log('covers', await covers(page))
    await shot('13-crash-light')
    await dark()
    await shot('14-crash-dark')
    // Put down, and picked up.
    await card(page).locator('.rd-nt-fold').click()
    await shot('15-pill-dark')
    await page.locator('.rd-nt-pill').click()
    await card(page).getByRole('button', { name: 'Report this' }).click(); await page.waitForTimeout(500)
    await shot('16-report-opened-dark')
    await page.keyboard.press('Escape'); await page.waitForTimeout(300)
    await card(page).getByRole('button', { name: 'OK', exact: true }).click()
    log('cards left', await card(page).count())
    await dark()
  })

  await step('show-notes', async () => {
    // The demo is unsaved: opening another show asks first. Answered "Don't save".
    await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1 }) })
    // A show whose grouping is damaged and whose sound names a device this machine has not got.
    const cue = (id, over = {}) => ({ id, number: '', name: id, type: 'wait', colorLabel: 'none', parentId: null, preWait: 0, postWait: 0, timelineOffset: 0, duration: 1000, advance: 'none', isArmed: true, notes: '', ...over })
    const broken = path.join(root, 'Village Hall Panto.cuerunner')
    fs.writeFileSync(broken, JSON.stringify({
      version: 1, id: 'w-rd-notices', name: 'Village Hall Panto', createdAt: '2026-01-01T00:00:00.000Z',
      audioSettings: { outputDeviceId: 'default', outputPatches: [
        { id: 'patch-1', name: 'Stage left', deviceId: 'usb-interface-not-here', channels: [0, 1], gainDb: 0, muted: false },
        { id: 'patch-2', name: 'Foyer', deviceId: 'usb-interface-not-here', channels: [2, 3], gainDb: 0, muted: false }
      ] },
      midiSettings: { outputPortName: '' },
      cues: [
        cue('g1', { type: 'group', mode: 'playlist', number: '1', name: 'Opening' }),
        cue('c1', { number: '2', name: 'Walk-in', parentId: 'g1' }),
        cue('o1', { number: '3', name: 'The stray', parentId: 'gone' }),
        cue('c2', { number: '4', name: 'Bows', parentId: 'g1' })
      ]
    }, null, 2))
    // A failed open first: a file that is not there.
    await answerOpenDialog(path.join(root, 'Not here.cuerunner'))
    await page.locator('.rd-mark').click()
    await page.locator('.rd-file-menu button[data-action="open"]').click()
    await card(page).waitFor({ timeout: 8000 })
    log('failed open', await say(page))
    await shot('20-failure-light')
    await mode('Show'); await page.waitForTimeout(900)
    log('in the Show room', `${await say(page)} / covers ${await covers(page)}`)
    await shot('21-failure-show')
    await mode('Build'); await page.waitForTimeout(900)
    await card(page).getByRole('button', { name: 'OK', exact: true }).click()

    await answerOpenDialog(broken)
    await page.locator('.rd-mark').click()
    await page.locator('.rd-file-menu button[data-action="open"]').click()
    await page.locator('.rd-press', { hasText: 'Opening' }).first().waitFor({ timeout: 8000 })
    await page.waitForTimeout(3500)
    log('after opening the damaged show', `${await say(page)} / ${await card(page).locator('.rd-nt-more').textContent()}`)
    log('waiting behind it', await card(page).locator('.rd-nt-next').textContent().catch(() => 'none'))
    log('covers', await covers(page))
    await shot('22-fallback-light')
    await card(page).locator('.rd-nt-next').click()
    log('next', await say(page))
    await shot('23-grouping-light')
    await card(page).getByRole('button', { name: 'See what changed' }).click()
    await shot('24-grouping-sheet-light')
    await page.keyboard.press('Escape')
    await card(page).locator('.rd-nt-next').click()
    await card(page).getByRole('button', { name: 'Open Sound' }).click(); await page.waitForTimeout(500)
    await shot('25-fallback-sound-sheet-light')
    await page.keyboard.press('Escape'); await page.waitForTimeout(300)
    // Put away what failed, so only the note that can wait is left.
    await card(page).getByRole('button', { name: 'OK', exact: true }).click(); await page.waitForTimeout(300)
    log('left standing', await say(page))
    await mode('Show'); await page.waitForTimeout(900)
    log('in the Show room', (await card(page).count()) > 0 ? `card: ${await say(page)}` : `pill: ${await page.locator('.rd-nt-pill').textContent().catch(() => 'none')}`)
    log('covers', await covers(page))
    await shot('26-waiting-in-show')
    await page.locator('.rd-nt-pill').click()
    await shot('27-waiting-read-in-show')
    await mode('Rehearse'); await page.waitForTimeout(900)
    log('in Rehearse', (await card(page).count()) > 0 ? `card: ${await say(page)}` : 'pill')
    await shot('28-waiting-rehearse')
    await mode('Build'); await page.waitForTimeout(900)
  })

  // A show that has a file: edited, kept, and this time thrown away. In the dark.
  await step('recovery-file', async () => {
    await dark()
    log('autosave written', await editAndWait('The stray', 'The stray, found'))
    await crash()
    log('after the crash', `${await say(page)} / ${await card(page).locator('.rd-nt-more').textContent()}`)
    log('choices', (await card(page).locator('.rd-nt-choice').allTextContents()).join(' | '))
    await shot('30-recovery-file-dark')
    await card(page).locator('.rd-link', { hasText: 'What is in it' }).click()
    await shot('31-recovery-file-detail-dark')
    await page.keyboard.press('Escape')
    await card(page).getByRole('button', { name: 'Throw it away' }).click()
    await page.waitForTimeout(900)
    await shot('32-recovery-sure-dark')
    await card(page).getByRole('button', { name: 'Yes, throw it away' }).click()
    await page.waitForTimeout(600)
    log('thrown away, snapshot gone', !fs.existsSync(recoveryFile))
    log('then', await say(page))
    await dark()
  })

  await app.close()
}

// ── 2. Updates ──────────────────────────────────────────────────────────────
async function update() {
  // A feed of this script's own, the way e2e/updates.spec.ts serves one: a release whose bytes
  // do not match what it promises, so nothing is ever installed.
  const payload = Buffer.from('not an installer: this feed never offers bytes that would pass\n')
  const wrong = createHash('sha512').update('some other release entirely').digest('base64')
  const notes = [
    '# [999.0.0](https://example.invalid/compare) (2026-12-01)', '',
    '### Features', '',
    '* **lights:** a look can be copied from one cue to the next ([abcdef1](https://example.invalid/commit/abcdef1))',
    '* **script:** lines can be marked for a follow spot', '',
    '### Bug Fixes', '',
    '* **sound:** a fade that ends as its sound ends no longer clicks', ''
  ].join('\n')
  const offered = { 'latest.yml': ['Cuerunner-Setup.exe'], 'latest-mac.yml': ['Cuerunner-mac.zip'], 'latest-linux.yml': ['Cuerunner.AppImage'] }
  const versions = 'versions/v999.0.0/'
  const asked = []
  const server = createServer((request, response) => {
    const name = decodeURIComponent(new URL(request.url ?? '/', 'http://feed').pathname.slice(1))
    asked.push(name)
    const files = name.startsWith('latest/') ? offered[name.slice('latest/'.length)] : undefined
    if (files !== undefined) {
      response.writeHead(200, { 'content-type': 'text/yaml' })
      response.end([
        'version: 999.0.0', 'files:',
        ...files.flatMap(file => [`  - url: ../${versions}${file}`, `    sha512: ${wrong}`, `    size: ${payload.length}`]),
        `path: ../${versions}${files[0]}`, `sha512: ${wrong}`, 'releaseNotes: |',
        ...notes.split('\n').map(line => (line === '' ? '' : `  ${line}`)),
        "releaseDate: '2026-12-01T00:00:00.000Z'", ''
      ].join('\n'))
      return
    }
    if (name.startsWith(versions)) { response.writeHead(200, { 'content-length': String(payload.length) }); response.end(payload); return }
    response.writeHead(404); response.end()
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))

  // What is new: the version this machine "ran before", and a changelog for the one it runs now.
  const version = JSON.parse(fs.readFileSync(path.resolve('node_modules/electron/package.json'), 'utf-8')).version
  const [major, minor] = version.split('.').map(Number)
  const previous = `${major}.${minor}.0-before`
  const changelog = path.join(root, 'CHANGELOG.md')
  fs.writeFileSync(changelog, [
    `# [${version}](x) (2026-12-01)`, '', '### Features', '',
    '* **order:** a press can be dragged onto another to join it', '* **packs:** battery warnings say how long is left', '',
    '### Bug Fixes', '', '* **show:** the standby press no longer rests on a heading', '',
    `# [${major}.${minor}.0-before](x) (2026-11-01)`, '', '* already seen'
  ].join('\n'))
  const appImage = path.join(root, 'Cuerunner.AppImage')
  fs.writeFileSync(appImage, 'a stand-in for the running AppImage\n')
  Object.assign(process.env, {
    CUERUNNER_UPDATE_FEED: `http://127.0.0.1:${server.address().port}/latest/`,
    CUERUNNER_UPDATE_LAUNCH_DELAY_MS: '9000',
    CUERUNNER_TEST_CHANGELOG: changelog,
    APPIMAGE: appImage,
    XDG_CACHE_HOME: path.join(root, 'cache')
  })
  seed = dir => fs.writeFileSync(path.join(dir, 'updates.json'), JSON.stringify({ lastSeenVersion: previous }))
  // A build outside the repo cannot find electron-updater, which main loads by name when it
  // first checks. It is given the repo's modules beside it.
  const build = path.resolve(process.env.CUERUNNER_OUT ?? process.env.RD_OUT ?? 'out')
  const modules = path.join(build, 'node_modules')
  if (!build.startsWith(process.cwd()) && !fs.existsSync(modules)) fs.symlinkSync(path.resolve('node_modules'), modules)

  const { app, page, shot, step, dark, mode } = await start({ outDir })
  running = app
  const mainSaid = []
  for (const stream of [app.process().stdout, app.process().stderr]) stream?.on('data', chunk => mainSaid.push(...String(chunk).split('\n').filter(Boolean)))
  /** A status pushed down the channel main pushes them on: for the states no feed here can reach. */
  const push = patch => app.evaluate(({ BrowserWindow }, status) => { BrowserWindow.getAllWindows()[0].webContents.send('update:events', status) }, patch)

  await step('whats-new', async () => {
    await card(page).waitFor({ timeout: 8000 })
    log('after an update', await say(page))
    await shot('40-whatsnew-light')
    await card(page).getByRole('button', { name: 'See what is new' }).click()
    await shot('41-whatsnew-sheet-light')
    await page.keyboard.press('Escape'); await page.waitForTimeout(400)
    log('after reading', (await card(page).count()) === 0 ? 'put away' : await say(page))
  })

  await step('update', async () => {
    await card(page).waitFor({ timeout: 30000 }).catch(async error => {
      const status = await page.evaluate(() => window.cuerunner.update.status())
      log('no update note; main says', JSON.stringify({ phase: status.phase, install: status.install, available: status.available?.version, message: status.message, lockout: status.lockout }))
      log('the feed was asked for', asked.join(', ') || 'nothing')
      log('asked by hand', JSON.stringify(await page.evaluate(() => window.cuerunner.update.check().then(answer => answer.ok ? { phase: answer.status.phase, message: answer.status.message } : answer, fault => String(fault)))).slice(0, 400))
      log('main said', mainSaid.filter(line => /update/i.test(line)).join(' ¦ ').slice(0, 900) || 'nothing about updates')
      throw error
    })
    log('launch check', await say(page))
    log('covers', await covers(page))
    await shot('50-update-light')
    await card(page).locator('.rd-link', { hasText: 'What it changes' }).click()
    await shot('51-update-notes-light')
    await page.keyboard.press('Escape')
    await dark()
    await shot('51b-update-dark')
    await card(page).locator('.rd-link', { hasText: 'What it changes' }).click()
    await shot('51c-update-notes-dark')
    await page.keyboard.press('Escape')
    await dark()
    // Never in the Show room; back when it is left.
    await mode('Show'); await page.waitForTimeout(900)
    log('in the Show room', `${await card(page).count()} cards, ${await page.locator('.rd-nt-pill').count()} pills`)
    await shot('52-update-held-back-in-show')
    await mode('Rehearse'); await page.waitForTimeout(900)
    log('in Rehearse', await say(page))
    await shot('53-update-rehearse')
    await mode('Build'); await page.waitForTimeout(900)
    // Asked for while a cue runs: held, and nothing fetched.
    await page.locator('.rd-go').click(); await page.waitForTimeout(700)
    await card(page).getByRole('button', { name: 'Get it' }).click(); await page.waitForTimeout(900)
    log('asked for mid-cue', `${await say(page)} / ${await card(page).locator('.rd-nt-more').textContent().catch(() => '')}`)
    await shot('54-update-held-light')
    await page.keyboard.press('Escape'); await page.waitForTimeout(1500)
    // Idle: the download runs and is refused for the checksum it does not match.
    await card(page).getByRole('button', { name: /Get it/ }).click(); await page.waitForTimeout(2500)
    log('downloaded bytes that do not match', `${await say(page)} / ${await card(page).locator('.rd-nt-more').textContent().catch(() => '')}`)
    await shot('55-update-refused-light')
  })

  await step('update-forced', async () => {
    const status = await page.evaluate(() => window.cuerunner.update.status())
    await push({ ...status, phase: 'downloading', progress: 0.42, message: null })
    await page.waitForTimeout(400)
    log('forced: downloading', `${await say(page)} / buttons: ${(await card(page).locator('.rd-btn').allTextContents()).join(', ') || 'none'}`)
    await shot('56-update-downloading-light')
    await push({ ...status, phase: 'downloaded', progress: 1, message: null })
    await page.waitForTimeout(400)
    log('forced: downloaded', `${await say(page)} / ${await card(page).locator('.rd-nt-more').textContent()}`)
    await shot('57-update-ready-light')
    await dark(); await shot('58-update-ready-dark'); await dark()
    // Restart with unsaved changes is refused on the note.
    // "What it changes" left the window on Settings; the running order is where a cue is renamed.
    await page.locator('.rd-rail > button', { hasText: 'Order' }).click(); await page.waitForTimeout(300)
    await page.locator('.rd-press', { hasText: 'Thunder' }).first().click()
    await page.locator('.rd-cue-name').fill('Thunder, nearer'); await page.locator('.rd-cue-name').press('Enter')
    await card(page).getByRole('button', { name: 'Restart now' }).click(); await page.waitForTimeout(300)
    log('restart with unsaved changes', await card(page).locator('.rd-nt-more').textContent())
    await shot('59-update-restart-refused-light')
    await push({ ...status, install: 'deb', phase: 'available', progress: null, message: 'This copy was installed from the .deb package, which cannot replace itself: download the new .deb and install it over this one. Your settings stay where they are.' })
    await page.waitForTimeout(400)
    log('forced: a copy that cannot replace itself', (await card(page).locator('.rd-btn').allTextContents()).join(', '))
    await shot('60-update-deb-light')
    await card(page).getByRole('button', { name: 'Later' }).click(); await page.waitForTimeout(300)
    log('after Later', `${await card(page).count()} cards`)
  })

  // The show was edited: closing asks first. Answered "Don't save".
  await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1 }) })
  await app.close()
  server.close()
}

if (only === 'all' || only === 'show') await show()
if (only === 'all' || only === 'update') await update()
fs.rmSync(root, { recursive: true, force: true })
console.log(`Saved to ${outDir}`)
process.exit(0)
