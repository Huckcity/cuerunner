#!/usr/bin/env node
// Screenshots of the File menu's sheets (redesign/FileSheets.tsx): history, compare, merge
// result, report a problem and the QLab import, each opened from the real File menu against
// real files, with the controls in them pressed.
//   RD_OUT=/tmp/rd-filework node scripts/rd-shots/filework.mjs <out-dir>
// The files it works on are written under /tmp/rd-filework-data, afresh on every run.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { start } from '../redesign-shots-lib.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const outDir = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), 'rd-shots-filework'))
const data = path.join(os.tmpdir(), 'rd-filework-data')
const { app, page, shot, step, dark, mode, press, answerOpenDialog, finish } = await start({ outDir, demo: false })

// ── The files ───────────────────────────────────────────────────────────────
fs.rmSync(data, { recursive: true, force: true })
const demoDir = path.join(root, 'resources/demo')
const demo = JSON.parse(fs.readFileSync(path.join(demoDir, 'Demo Show.cuerunner'), 'utf-8'))
const write = (file, show) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `${JSON.stringify(show, null, 2)}\n`) }
const copy = show => JSON.parse(JSON.stringify(show))
const folder = name => {
  const dir = path.join(data, name)
  fs.mkdirSync(dir, { recursive: true })
  for (const entry of fs.readdirSync(demoDir)) if (!entry.endsWith('.cuerunner')) fs.copyFileSync(path.join(demoDir, entry), path.join(dir, entry))
  return dir
}
const cueOf = (show, number) => show.cues.find(cue => cue.number === number)
const daysAgo = (days, hour, minute) => { const at = new Date(); at.setDate(at.getDate() - days); at.setHours(hour, minute, 0, 0); return at.toISOString() }

// A show nobody has saved a change to yet.
const fresh = path.join(folder('fresh'), 'The Long Rain.cuerunner')
write(fresh, { ...copy(demo), name: 'The Long Rain' })

// The same show with two weeks behind it, by two people on two computers.
const showDir = folder('show')
const base = { ...copy(demo), name: 'The Long Rain' }
const id = number => cueOf(base, number).id
base.history = [
  { at: daysAgo(16, 19, 42), by: 'maeve', machine: 'booth-mac', cues: base.cues.slice(0, 9).map(cue => ({ kind: 'added', id: cue.id, label: `${cue.number} ${cue.name}`.trim() })), settings: ['name', 'audio.outputDeviceId'] },
  { at: daysAgo(9, 20, 5), by: 'maeve', machine: 'booth-mac', cues: [
    ...base.cues.slice(9).map(cue => ({ kind: 'added', id: cue.id, label: `${cue.number} ${cue.name}`.trim() })),
    { kind: 'edited', id: id('3'), label: '3 Rain', fields: ['volume', 'fadeInDuration', 'loopCount'] },
    { kind: 'removed', id: 'gone-1', label: '6 Kettle' }
  ], settings: [] },
  { at: daysAgo(4, 18, 30), by: 'adam', machine: 'adam-desktop', cues: [
    { kind: 'edited', id: id('4'), label: '4 Thunder', fields: ['volume', 'preWait'] },
    { kind: 'moved', id: id('7'), label: '7 Phone answered' },
    { kind: 'edited', id: id('2'), label: '2 House music out', fields: ['duration', 'targets'] }
  ], settings: ['guard.windowMs', 'show.script.path', 'lighting.fixtures'] },
  { at: daysAgo(1, 14, 12), by: 'adam', machine: 'adam-desktop', cues: [{ kind: 'edited', id: id('14'), label: '14 Bows', fields: ['volume'] }], settings: [] },
  { at: daysAgo(1, 22, 48), by: 'maeve', machine: 'booth-mac', cues: [], settings: ['show.cast.performers', 'show.rf.sources'] }
]
const show = path.join(showDir, 'The Long Rain.cuerunner')
write(show, base)
const started = path.join(showDir, 'The Long Rain (start).cuerunner')
write(started, base)

// Tuesday's copy, to compare with: some cues differ, one is missing, one is extra, a few settings.
const tuesday = copy(base)
cueOf(tuesday, '3').volume = 0.8
cueOf(tuesday, '3').fadeInDuration = 4000
cueOf(tuesday, '5').name = 'Door knock'
cueOf(tuesday, '9').advance = 'on-end'
cueOf(tuesday, '9').notes = 'Bring the house lights up first'
cueOf(tuesday, '12.2').volume = 0.4
tuesday.cues = tuesday.cues.filter(cue => cue.number !== '6')
tuesday.cues.splice(tuesday.cues.findIndex(cue => cue.number === '11') + 1, 0, { ...copy(cueOf(base, '5')), id: 'only-tuesday', number: '11.5', name: 'Dog barks' })
const bows = tuesday.cues.splice(tuesday.cues.findIndex(cue => cue.number === '14'), 1)[0]
tuesday.cues.splice(tuesday.cues.findIndex(cue => cue.number === '13'), 0, bows)
tuesday.triggerGuard = { ...tuesday.triggerGuard, windowMs: 800 }
tuesday.audioSettings = { ...tuesday.audioSettings, autoTrimSilence: true }
const older = path.join(showDir, 'The Long Rain (Tuesday).cuerunner')
write(older, tuesday)

// Another show altogether, and a file that is not a show.
const stranger = path.join(showDir, 'Panto 2025.cuerunner')
write(stranger, { ...copy(demo), id: 'another-show', name: 'Panto 2025', cues: demo.cues.slice(0, 4).map((cue, at) => ({ ...cue, id: `panto-${at}` })) })
const broken = path.join(showDir, 'Not a show.cuerunner')
fs.writeFileSync(broken, 'this is not a show')

// Maeve's copy, to merge: she changed what this show changes too, and some things of her own.
const maeve = copy(base)
cueOf(maeve, '4').name = 'Thunder (long)'
cueOf(maeve, '4').volume = 0.7
cueOf(maeve, '9').volume = 0.5
cueOf(maeve, '11').media = { ...cueOf(maeve, '11').media, path: 'bows.flac' }
maeve.cues.push({ ...copy(cueOf(base, '14')), id: 'maeve-new', number: '16', name: 'Walk-out music' })
const theirs = path.join(showDir, 'The Long Rain (Maeve).cuerunner')
write(theirs, maeve)
const merged = path.join(showDir, 'The Long Rain (merged).cuerunner')

// A QLab workspace, built by the import's own test helper, beside some of the audio it names.
const fx = path.join(data, 'fx')
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [
  path.join(root, 'src/main/import/archiveFixture.ts'), path.join(root, 'src/main/import/fakeQLab.ts'),
  '--bundle', '--platform=node', '--format=esm', `--outdir=${fx}`, '--out-extension:.js=.mjs', '--log-level=error'
])
const { pressNightWorkspace } = await import(pathToFileURL(path.join(fx, 'archiveFixture.mjs')).href)
const { startFakeQLab } = await import(pathToFileURL(path.join(fx, 'fakeQLab.mjs')).href)
const wav = file => {
  const frames = 12000
  const buffer = Buffer.alloc(44 + frames * 2)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + frames * 2, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(48000, 24); buffer.writeUInt32LE(96000, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36); buffer.writeUInt32LE(frames * 2, 40)
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, buffer)
}
const pressNight = path.join(data, 'Press Night', 'Press Night.qlab5')
fs.mkdirSync(path.dirname(pressNight), { recursive: true })
fs.writeFileSync(pressNight, pressNightWorkspace())
wav(path.join(data, 'Press Night', 'audio', 'walk-in.wav'))
wav(path.join(data, 'Press Night', 'audio', 'bows.wav'))
const stick = path.join(data, 'stick')
wav(path.join(stick, 'audio', 'door.wav'))
wav(path.join(stick, 'audio', 'gone.wav'))

// ── Helpers ─────────────────────────────────────────────────────────────────
// The classic dialogs are still mounted beside the new sheets until the shell drops them.
await page.addStyleTag({ content: '.rd-classic .settings-overlay, .rd-classic .report-overlay { display: none !important; }' })
// "Save changes?" is answered "Don't save", and every save dialog with the path it is given.
await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1 }) })
const answerSave = file => app.evaluate(({ dialog }, chosen) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: chosen }) }, file)
const answerOpens = files => app.evaluate(({ dialog }, chosen) => {
  let asked = 0
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [chosen[Math.min(asked++, chosen.length - 1)]] })
}, files)
const refuseOpen = () => app.evaluate(({ dialog }) => { dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] }) })
const menu = async action => {
  await page.locator('.rd-mark').click()
  await page.locator(`.rd-file-menu button[data-action="${action}"]`).click()
  await page.waitForTimeout(500)
}
const open = async file => {
  await answerOpenDialog(file)
  await menu('open')
  await press('House music').waitFor()
  await page.waitForTimeout(700)
}
const save = async () => { await page.keyboard.press('Control+s'); await page.waitForTimeout(900) }
const rename = async (cue, name) => {
  await press(cue).click()
  await page.locator('.rd-cue-name').fill(name)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)
}
const sheet = page.locator('.rd-sheet')
const compare = page.locator('.rd-fs-compare')
const up = async () => console.log('  open:', await sheet.count(), 'sheet,', await compare.count(), 'compare,', await page.locator('.rd-veil').count(), 'veil')
const standing = async () => (await page.locator('.rd-cue-name').count()) > 0 ? page.locator('.rd-cue-name').inputValue() : '(no panel)'
const live = () => page.locator('.rd-press[data-live="true"]').count()
const say = async (label, locator) => console.log(`  ${label}:`, JSON.stringify((await locator.allInnerTexts()).map(text => text.replace(/\s+/g, ' ').trim())))

// ── History ─────────────────────────────────────────────────────────────────
await step('history-empty', async () => {
  await open(fresh)
  await menu('history')
  await shot('history-01-empty')
  // The sheet owns the keys: Space fires nothing behind it, Escape closes it and stops nothing.
  await page.keyboard.press('Space'); await page.waitForTimeout(300)
  console.log('  running after Space with the sheet up:', await live())
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  await up()
  await rename('Thunder', 'Big thunder')
  await save()
  await menu('history')
  await shot('history-02-one-save')
  await say('lead', sheet.locator('.rd-fs-lead'))
  await page.keyboard.press('Escape')
})

await step('history', async () => {
  await open(show)
  await rename('Thunder', 'Thunder crack')
  await rename('Doorbell', 'Doorbell, twice')
  await save()
  await rename('Bows', 'Bows and walk-out')
  await save()
  await rename('Phone', 'Telephone')
  await menu('history')
  await shot('history-03-days')
  await say('lead', sheet.locator('.rd-fs-lead'))
  await say('moments', sheet.locator('.rd-fs-moment-h'))
  await sheet.locator('.rd-fs-moment-h').nth(1).click()
  await shot('history-04-moment-open')
  await sheet.locator('.rd-fs-moment-h', { hasText: 'how GO and Stop behave' }).click()
  await shot('history-05-settings-moment')
  await sheet.locator('.rd-sheet-body').evaluate(el => { el.scrollTop = el.scrollHeight })
  await sheet.locator('.rd-fs-moment-h').nth(5).click()
  await sheet.locator('.rd-sheet-body').evaluate(el => { el.scrollTop = el.scrollHeight })
  await shot('history-06-foot')
  await say('open lines', sheet.locator('.rd-fs-lines li'))
  // A cue named in a save is pressed: the sheet closes and the order stands on it.
  await sheet.locator('.rd-fs-moment-h', { hasText: 'how GO and Stop behave' }).click()
  await sheet.locator('.rd-fs-lines .rd-link', { hasText: '7 Phone answered' }).click()
  await page.waitForTimeout(400)
  await up()
  console.log('  standing on:', await standing())
  await dark()
  await menu('history')
  await sheet.locator('.rd-fs-moment-h').nth(1).click()
  await shot('history-07-dark')
  await page.keyboard.press('Escape')
  await dark()
})

// ── Compare ─────────────────────────────────────────────────────────────────
await step('compare', async () => {
  // From the foot of the history: the file is asked for at once.
  await answerOpenDialog(older)
  await menu('history')
  await sheet.locator('[data-action="history-compare"]').click()
  await compare.locator('.rd-fs-table').waitFor()
  await shot('compare-01-older-copy')
  await say('says', compare.locator('h2, .rd-fs-compare-sub'))
  await say('rows', compare.locator('.rd-fs-diff'))
  await compare.locator('.rd-fs-table').evaluate(el => { el.scrollTop = el.scrollHeight })
  await shot('compare-02-foot')
  // A difference is pressed: the cue is shown in the order.
  await compare.locator('button.rd-fs-diff', { hasText: 'Interval music' }).first().click()
  await page.waitForTimeout(400)
  await up()
  console.log('  standing on:', await standing())
  // Asked again with nothing changed: the same answer, and no file is asked for.
  await app.evaluate(({ dialog }) => { dialog.showOpenDialog = async () => { console.log('ASKED'); return { canceled: true, filePaths: [] } } })
  await menu('compare')
  console.log('  kept answer back:', await compare.locator('.rd-fs-table').count())
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  await dark()
  await menu('compare')
  await shot('compare-03-dark')
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  await dark()
  await menu('compare')
  // The file's name is the word that changes it.
  await answerOpenDialog(stranger)
  await compare.locator('h2 .rd-tok').click()
  await page.waitForTimeout(700)
  await shot('compare-04-another-show')
  await say('says', compare.locator('h2, .rd-fs-compare-sub'))
  await answerOpenDialog(show)
  await compare.locator('h2 .rd-tok').click()
  await page.waitForTimeout(700)
  await say('against its own last save', compare.locator('h2, .rd-fs-compare-sub'))
  await shot('compare-05-own-file')
  await answerOpenDialog(broken)
  await compare.locator('h2 .rd-tok').click()
  await page.waitForTimeout(700)
  await shot('compare-06-not-a-show')
  await refuseOpen()
  await compare.locator('[data-action="compare-choose"]').click()
  await page.waitForTimeout(400)
  await shot('compare-07-nothing-chosen')
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  // Opened and the picker cancelled: nothing is left standing.
  await menu('compare')
  await page.waitForTimeout(400)
  await up()
  // A setting's row goes to where it is set.
  await answerOpenDialog(older)
  await menu('compare')
  await compare.locator('.rd-fs-table').waitFor()
  await compare.locator('button.rd-fs-diff', { hasText: 'second press' }).click()
  await page.waitForTimeout(400)
  await up()
  console.log('  page after a setting row:', await page.locator('.rd-page').getAttribute('data-page'))
  await page.locator('.rd-rail > button', { hasText: 'Order' }).click()
})

// ── Merge ───────────────────────────────────────────────────────────────────
await step('merge', async () => {
  await save()
  await answerOpens([theirs, started])
  await answerSave(merged)
  await menu('merge')
  await sheet.waitFor()
  await shot('merge-01-result')
  await say('lead', sheet.locator('.rd-fs-lead'))
  await say('notes', sheet.locator('.rd-fs-notes li'))
  await sheet.locator('.rd-tok').click()
  await shot('merge-02-whose-version')
  await sheet.locator('.rd-tok-pop button', { hasText: 'other show' }).click()
  await page.waitForTimeout(900)
  await shot('merge-03-other-shows-choices')
  await say('notes', sheet.locator('.rd-fs-notes li'))
  await sheet.locator('[data-action="merge-open"]').click()
  await page.waitForTimeout(900)
  await up()
  console.log('  merged show open, cue 4 is:', await press('Thunder').first().innerText().catch(() => '(not found)'))
  // Nothing on both sides: a merge with the copy it started from.
  await open(show)
  await answerOpens([started, started])
  await menu('merge')
  await sheet.waitFor()
  await shot('merge-04-nothing-to-decide')
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  // In the dark, with her changes against this show's last save.
  await dark()
  await answerOpens([theirs, started])
  await menu('merge')
  await sheet.waitFor()
  await sheet.locator('.rd-tok').click()
  await shot('merge-05-dark')
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  await dark()
  await up()
})

// ── Report a problem ────────────────────────────────────────────────────────
await step('report', async () => {
  await menu('report-problem')
  await sheet.locator('.rd-fs-report pre').filter({ hasText: /\S/ }).waitFor()
  await shot('report-01-open')
  await sheet.locator('.rd-fs-what').fill('The thunder played twice when I pressed GO once, just after the interval. It was fine in the dress rehearsal.')
  await page.waitForTimeout(700)
  console.log('  the words are in the report:', (await sheet.locator('.rd-fs-report pre').innerText()).includes('thunder played twice'))
  await page.keyboard.press('Space'); await page.waitForTimeout(200)
  console.log('  running after Space typed in the box:', await live())
  await answerSave(path.join(data, 'report.txt'))
  await sheet.locator('[data-action="report-save"]').click()
  await page.waitForTimeout(500)
  await shot('report-02-saved')
  console.log('  saved file exists:', fs.existsSync(path.join(data, 'report.txt')), '| status:', await sheet.locator('.rd-fs-status').innerText())
  await sheet.locator('[data-action="report-copy"]').click()
  await page.waitForTimeout(400)
  console.log('  after copy:', await sheet.locator('.rd-fs-status').innerText())
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  await up()
  await dark()
  await menu('report-problem')
  await sheet.locator('.rd-fs-report pre').filter({ hasText: /\S/ }).waitFor()
  await shot('report-03-dark')
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  await dark()
})

// ── QLab ────────────────────────────────────────────────────────────────────
let qlab
await step('qlab-choose', async () => {
  qlab = await startFakeQLab({
    workspaces: [
      { id: 'WS-TOUR', name: 'Tour.qlab5', version: '5.4.1', lists: [{ uniqueID: 'L1', name: 'Main Cue List', cues: [
        { uniqueID: 'A1', number: '1', name: 'Overture', type: 'Audio', values: { fileTarget: '/Users/fm/Tour/audio/overture.wav', continueMode: 2 } },
        { uniqueID: 'F2', number: '2', name: 'Fade overture', type: 'Fade', values: { cueTargetID: 'A1', duration: 3, sliderLevels: [-120], stopTargetWhenDone: true } },
        { uniqueID: 'C3', number: '3', name: 'Live feed', type: 'Camera' }
      ] }] },
      { id: 'WS-LOCKED', name: 'Gala night.qlab5', version: '5.4.1', passcode: '1234', lists: [{ uniqueID: 'L1', name: 'Main Cue List', cues: [] }] }
    ]
  })
  await menu('import-qlab')
  await shot('qlab-01-choose')
  await sheet.locator('.rd-tok', { hasText: 'this computer' }).click()
  await shot('qlab-02-where')
  await sheet.locator('.rd-tok-pop input').fill('192.168.1.20')
  await page.keyboard.press('Enter')
  await sheet.locator('.rd-tok-add').click()
  await sheet.locator('.rd-tok-pop input').fill('1')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(200)
  await say('sentence', sheet.locator('.rd-fs-part .rd-say'))
  // Nothing is listening there.
  await sheet.locator('.rd-tok', { hasText: '192.168.1.20' }).click()
  await sheet.locator('.rd-tok-pop .rd-link').click()
  await sheet.locator('[data-action="qlab-find"]').click()
  await sheet.locator('.rd-fs-error').waitFor({ timeout: 15000 })
  await shot('qlab-03-nobody-there')
  await sheet.locator('.rd-tok', { hasText: /^1$/ }).click()
  await sheet.locator('.rd-tok-pop input').fill(String(qlab.port))
  await page.keyboard.press('Enter')
  await sheet.locator('[data-action="qlab-find"]').click()
  await sheet.locator('.rd-row').first().waitFor({ timeout: 15000 })
  await shot('qlab-04-found')
  await say('found', sheet.locator('.rd-row'))
  await sheet.locator('.rd-fs-pass').fill('1234')
  await shot('qlab-05-passcode')
  await sheet.locator('.rd-row', { hasText: 'Tour' }).locator('[data-action="qlab-live"]').click()
  await sheet.locator('.rd-fs-lead[data-testid="qlab-summary"]').waitFor({ timeout: 20000 })
  await shot('qlab-06-from-running')
  await say('lead', sheet.locator('.rd-fs-lead'))
  // A cue the import has something to say about is pressed, and the account can be read again.
  await sheet.locator('[data-notes="placeholder"] .rd-link').first().click()
  await page.waitForTimeout(400)
  await up()
  console.log('  standing on:', await standing())
  await menu('import-qlab')
  await shot('qlab-07-choose-after')
  await sheet.locator('[data-action="qlab-again"]').click()
  await page.waitForTimeout(300)
  console.log('  account back:', await sheet.locator('[data-testid="qlab-summary"]').count())
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
})

await step('qlab-file', async () => {
  await menu('import-qlab')
  await answerOpenDialog(pressNight)
  await sheet.locator('[data-action="qlab-file"]').click()
  await sheet.locator('.rd-fs-lead[data-testid="qlab-summary"]').waitFor({ timeout: 20000 })
  await shot('qlab-08-from-file')
  await say('lead', sheet.locator('.rd-fs-lead'))
  const body = sheet.locator('.rd-sheet-body')
  await body.evaluate(el => { el.scrollTop = 520 })
  await shot('qlab-09-notes')
  await sheet.locator('[data-notes="retimed"] .rd-link').first().click()
  await body.evaluate(el => { el.scrollTop = el.scrollHeight })
  await shot('qlab-10-foot')
  await say('types', sheet.locator('.rd-fs-types li'))
  await body.evaluate(el => { el.scrollTop = 0 })
  await answerOpenDialog(stick)
  await sheet.locator('[data-action="qlab-find-media"]').click()
  await page.waitForTimeout(900)
  await shot('qlab-11-found-in-folder')
  await say('after the folder', sheet.locator('.rd-fs-fine, .rd-fs-status'))
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  await up()
  await dark()
  await menu('import-qlab')
  await shot('qlab-12-dark-choose')
  await sheet.locator('[data-action="qlab-again"]').click()
  await shot('qlab-13-dark')
  await body.evaluate(el => { el.scrollTop = 520 })
  await shot('qlab-14-dark-notes')
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  await dark()
})

// ── The dark rooms, and the keys handed back ────────────────────────────────
await step('show-room', async () => {
  await open(show)
  await mode('Show')
  await page.waitForTimeout(900)
  await menu('history')
  await shot('room-01-history-in-show')
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  await up()
  await page.keyboard.press('Space'); await page.waitForTimeout(500)
  console.log('  Space is GO again, running:', await page.locator('[data-live="true"], [data-running="true"]').count())
  await page.keyboard.press('Escape')
})

await qlab?.close()
await finish()
