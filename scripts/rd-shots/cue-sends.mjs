#!/usr/bin/env node
// The cue panel for the cues that send to other gear: MIDI, OSC, show control, MIDI file,
// timecode. Adds each from the Add menu, drives its words, and shoots the panel in both rooms.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { start } from '../redesign-shots-lib.mjs'

const outDir = process.argv[2] ?? '/tmp/rd-shots-cue-sends'
const { app, shot, step, dark, page, press, answerOpenDialog } = await start({ outDir })

const panel = page.locator('.rd-cue')
const pop = panel.locator('.rd-tok-pop')
/** The panel alone, which is where everything here happens. */
const crop = async name => {
  await page.waitForTimeout(350)
  await panel.screenshot({ path: path.join(outDir, `${name}.png`) })
  console.log(`  ${name}.png`)
}
const add = async label => {
  await page.locator('.rd-add > button').click()
  const item = page.locator('.rd-add .rd-menu').getByRole('button', { name: label, exact: true })
  if (await item.count() === 0) await page.locator('.rd-add .rd-menu-more').click()
  await item.click()
  await page.waitForTimeout(350)
}
const word = text => panel.locator('.rd-tok', { hasText: text }).first()
const pick = text => pop.getByRole('button', { name: text, exact: true }).click()
const type = async value => { await pop.locator('input').first().fill(String(value)); await page.keyboard.press('Enter'); await page.waitForTimeout(150) }
const plus = () => panel.locator('.rd-sentence .rd-tok-add').click()
/** How far the panel has been dragged sideways by an editor opening: it should never be. */
const drift = async label => { const left = await panel.locator('.rd-cue-body').evaluate(el => el.scrollLeft); if (left !== 0) console.log(`  ! ${label}: the panel scrolled sideways by ${left}px`) }
const goAndBack = async row => { await page.locator('.rd-go').click(); await page.waitForTimeout(700); await press(row).click(); await page.waitForTimeout(300) }
const adder = label => panel.locator('.rd-adder button', { hasText: label }).click()

/** A small real MIDI file: a tempo track, a piano on channel 1, drums on channel 10. */
function writeMidiFile() {
  const u32 = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
  const named = text => [0x00, 0xff, 0x03, text.length, ...Buffer.from(text)]
  const end = [0x00, 0xff, 0x2f, 0x00]
  const track = body => [0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body]
  const notes = (status, list) => list.flatMap(note => [0x00, 0x90 | status, note, 100, 0x83, 0x60, 0x80 | status, note, 0])
  const bytes = [
    0x4d, 0x54, 0x68, 0x64, ...u32(6), 0, 1, 0, 3, 0x01, 0xe0,
    ...track([...named('Tempo'), 0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20, ...end]),
    ...track([...named('Piano'), ...notes(0, [60, 64, 67, 72, 67, 64, 60, 55, 60, 64, 67, 72, 67, 64, 60, 55]), ...end]),
    ...track([...named('Drums'), ...notes(9, [36, 38, 36, 38, 36, 38, 36, 38, 36, 38, 36, 38, 36, 38, 36, 38]), ...end])
  ]
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rd-cue-sends-')), 'Overture keys.mid')
  fs.writeFileSync(file, Buffer.from(bytes))
  return file
}

await press('House music').click()

await step('midi', async () => {
  await add('MIDI')
  await crop('midi-1-new')
  await word('a message to choose').click()
  await crop('midi-2-kinds')
  await pick('Note on')
  await word('60').click(); await type(64)
  await word(/^1$/).click()
  await crop('midi-3-channel')
  await pop.locator('.rd-sends-grid button', { hasText: /^10$/ }).click()
  await word('127').click(); await type(90)
  await word('MIDI port').click()
  await crop('midi-4-port')
  await pop.locator('input').fill('Desk MIDI'); await page.keyboard.press('Enter')
  await adder('Another message')
  await panel.locator('.rd-line .rd-tok', { hasText: 'note' }).first().click()
  await pick('Control change (CC)')
  await adder('Another message')
  await panel.locator('.rd-line', { hasText: 'Also note' }).locator('.rd-tok', { hasText: 'note' }).first().click()
  await pick('SysEx bytes')
  await word('bytes to type').click(); await type('F0 7F 7F 02 7F 01 31 32 00 F7')
  await adder('Another message')
  await panel.locator('.rd-line', { hasText: 'Also note' }).locator('.rd-tok', { hasText: 'note' }).first().click()
  await pick('Program change')
  await crop('midi-5-several')
  await panel.locator('.rd-line .rd-drop').last().click()
  await panel.locator('.rd-sends-now button').click()
  await page.waitForTimeout(500)
  await crop('midi-6-sent-now')
  await shot('midi-7-window')
  await word('90').click(); await drift('midi velocity'); await page.keyboard.press('Escape')
  await goAndBack('MIDI Cue')
  await crop('midi-8-last-run')
})

await step('osc', async () => {
  await add('OSC')
  await crop('osc-1-new')
  await word('/cue/1/start').click(); await type('/cue/3/go')
  await plus(); await crop('osc-2-plus')
  await pop.getByRole('button', { name: 'A value to send with it' }).click()
  await crop('osc-3-value')
  await drift('osc value')
  await pop.locator('input').fill('0.75'); await page.keyboard.press('Enter')
  await plus(); await pop.getByRole('button', { name: 'Another value' }).click()
  await pick('int'); await pop.locator('input').fill('2'); await page.keyboard.press('Enter')
  await plus(); await pop.getByRole('button', { name: 'Another value' }).click()
  await pick('text'); await pop.locator('input').fill('go'); await page.keyboard.press('Enter')
  await word('127.0.0.1:53000').click()
  await crop('osc-4-place')
  await pop.locator('input').fill('192.168.1.20:8000'); await page.keyboard.press('Enter')
  await adder('Another message')
  await type('/cue/4/go')
  await panel.locator('.rd-line .rd-tok-add').click()
  await pop.getByRole('button', { name: 'A value to send with it' }).click()
  await pick('true'); await page.keyboard.press('Enter')
  await crop('osc-5-two-messages')
  await panel.locator('.rd-sends-now button').click()
  await page.waitForTimeout(600)
  await crop('osc-6-sent-now')
  await goAndBack('OSC Cue')
  await crop('osc-9-last-run')
  // A second OSC cue is offered the first one's address.
  await add('OSC')
  await word('127.0.0.1:53000').click()
  await crop('osc-7-known-places')
  await pop.getByRole('button', { name: '192.168.1.20:8000' }).click()
  await crop('osc-8-second-cue')
})

await step('msc', async () => {
  await add('Show control')
  await crop('msc-1-new')
  await word('the show’s desk').click()
  await crop('msc-2-who')
  await page.keyboard.press('Escape')
  await word('GO').click(); await crop('msc-3-command'); await pick('LOAD')
  await word('its next cue').click(); await type('12.5')
  await plus(); await pop.getByRole('button', { name: 'A cue list on that desk' }).click(); await type('2')
  await adder('Address one desk')
  await crop('msc-4-device')
  await drift('msc device')
  await type(3)
  await word('every kind of').click(); await pick('lighting gear')
  await panel.locator('.rd-sends-now button').click()
  await page.waitForTimeout(500)
  await crop('msc-5-addressed')
  await word('LOAD').click(); await pick('RESET')
  await crop('msc-6-reset')
})

await step('midi-file', async () => {
  await add('MIDI file')
  await crop('file-1-new')
  await answerOpenDialog(writeMidiFile())
  await word('a MIDI file to choose').click()
  await page.waitForTimeout(700)
  await crop('file-2-chosen')
  await word('3 tracks').click(); await crop('file-3-tracks'); await page.keyboard.press('Escape')
  await word('once').click(); await crop('file-4-loop'); await pick('a number of times'); await type(3)
  await adder('A different speed'); await type(1.5)
  await adder('Only part of the file'); await type(2)
  await word('the end').click(); await type(6)
  await adder('Another key'); await type(-2)
  await adder('Move or mute a channel')
  await crop('file-5-which-channel')
  await pop.locator('.rd-sends-grid button', { hasText: /^10$/ }).click()
  await crop('file-6-channel-out')
  await pick('Not sent at all')
  await adder('Move or mute a channel')
  await pop.locator('.rd-sends-grid button', { hasText: /^1$/ }).click()
  await pop.locator('.rd-sends-grid button', { hasText: /^3$/ }).click()
  await crop('file-7-everything')
  await shot('file-8-window')
})

await step('timecode', async () => {
  await add('Timecode')
  await crop('clock-1-new')
  await word('25 fps').click(); await crop('clock-2-rate'); await pick('29.97 drop-frame')
  await word('01:00:00;00').click()
  await pop.locator('input').fill('00:01:00:00')
  await crop('clock-3-not-a-frame')
  await type('10:00:00;00')
  await plus(); await pop.getByRole('button', { name: 'A time to stop at' }).click(); await type('10:02:30;00')
  await adder('LTC'); await crop('clock-4-ltc'); await type(5)
  await word('−12 dB').click(); await type(-18)
  await adder('Art-Net'); await type('127.0.0.1')
  await crop('clock-5-all-wires')
  // Run it on Art-Net alone, which needs no gear, to see its clock.
  await panel.locator('.rd-line', { hasText: 'MTC' }).locator('.rd-drop').click()
  await panel.locator('.rd-line', { hasText: 'LTC' }).locator('.rd-drop').click()
  await page.locator('.rd-go').click()
  await page.waitForTimeout(900)
  await press('Timecode').click()
  await page.waitForTimeout(700)
  await crop('clock-6-running')
  await panel.locator('.rd-sends-clock button', { hasText: 'Pause' }).click()
  await panel.locator('.rd-sends-clock input').fill('10:01:00;02')
  await panel.locator('.rd-sends-clock button', { hasText: 'Jump' }).click()
  await page.waitForTimeout(500)
  await crop('clock-7-held-and-moved')
  await shot('clock-8-window')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  await press('Timecode').click()
  await crop('clock-9-after')
  await panel.locator('.rd-line .rd-drop').first().click()
  await crop('clock-10-nowhere')
  await word('10:00:00;00').click(); await pick('the timecode coming in')
  await crop('clock-11-jam')
})

await step('dark', async () => {
  await dark()
  for (const [name, row] of [['midi', 'MIDI Cue'], ['osc', 'OSC Cue'], ['msc', 'Show Control'], ['file', 'Overture keys'], ['clock', 'Timecode']]) {
    await press(row).click()
    await crop(`dark-${name}`)
  }
  await press('MIDI Cue').click()
  await word('10').click(); await crop('dark-midi-channel'); await page.keyboard.press('Escape')
  await press('OSC Cue').click()
  await word('0.75').click(); await crop('dark-osc-value'); await page.keyboard.press('Escape')
  await shot('dark-window')
  // Two cues on one press: the second is a sentence in the first one's paragraph.
  await press('MIDI Cue').click()
  await word('wait for GO').click(); await pick('start the next one too')
  await crop('dark-paragraph')
  await dark()
  await crop('paragraph')
})

// The app can wait on a question at close after cues have been run; it is not left running.
const electronProcess = app.process()
await Promise.race([app.close(), new Promise(resolve => setTimeout(resolve, 5000))])
if (electronProcess.exitCode === null) electronProcess.kill('SIGKILL')
console.log(`Saved to ${outDir}`)
process.exit(0)
